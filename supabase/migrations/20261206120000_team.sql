-- =====================================================================
-- European Commerce Compliance · usuarios de la empresa (unidad TEAM; docs/LAUNCH-PLAN.md §2.2, docs/TEAM.md)
--
-- NO aplicada en ningún proyecto. EXIGE las migraciones de cimientos (email_log, mfa_ok, not_anonymous), dominio (entities,
-- entity_members, plan_limit) y cobro (plan_limit real) aplicadas antes. No depende de la de ofertas (solo del orden de ficheros).
--
-- Qué hace:
--  1. public.entity_invitations: invitación a unirse a una empresa con un rol (admin, member o viewer). El correo del invitado NO
--     se guarda en claro: solo su sha256 (email_key, normalizado con lower de la colación C + btrim, igual que el correo
--     verificado de la cuenta al aceptar; solo se admiten direcciones ASCII) y una pista para reconocerlo en la lista (email_hint:
--     primera letra, tres puntos medios y dominio; se guarda con la fila y se borra con ella). email_key es un dato personal
--     seudonimizado (la misma dirección da la misma huella), no anónimo: se trata como tal (docs/TEAM.md). El enlace lleva un token de 32 bytes aleatorios; en la base solo su sha256 (token_hash, único). Caduca a los
--     7 días. Una invitación pendiente por empresa y correo (reinvitar ROTA el enlace y renueva la caducidad); como mucho 20
--     pendientes por empresa; y miembros + pendientes de la cuenta ≤ plan_limit(propietario, 'seats').
--  2. public.entity_team_events: traza mínima (quién hizo qué sobre qué cuenta; nunca correos) de invitar, revocar, aceptar,
--     cambiar rol, quitar y salir. Se borra a los 90 días, como las invitaciones decididas. app_private.team_invite_sends: una fila
--     por correo de invitación enviado (empresa + huella + hora) para el tope por dirección y empresa; se borra a los 2 días.
--  3. Todo pasa por funciones SECURITY DEFINER con search_path fijo. Las del cliente (team_*) las ejecuta solo authenticated (ni
--     service_role) y comprueban dentro de la base: sesión no anónima, segundo factor (mfa_ok), pertenencia y rol; sin parámetro
--     de reloj (la caducidad usa now()). La búsqueda previa al inicio de sesión (team_invitation_lookup) y el barrido de caducidad
--     (team_invitations_expire_due; su p_now nunca adelanta el reloj de la base) solo los ejecuta service_role.
--     Invitar toma el bloqueo de plazas del dominio (seats:<propietario>), cuenta como mucho 3 correos por dirección y EMPRESA en
--     24 h y exige 60 s entre dos envíos a la misma dirección desde la misma empresa (revocar no reinicia ninguno; nada se comparte
--     entre empresas). Si un admin deja de serlo (lo degradan, lo quitan o se va),
--     las invitaciones que seguían pendientes de él se revocan; si es su CUENTA la que se borra, las pendientes que
--     envió se revocan (disparador) y la invitación aceptada por una cuenta que se borra se elimina con su huella y su pista.
--  4. Nadie escribe en entity_members salvo las funciones SECURITY DEFINER (create_entity, aceptar, cambiar rol, quitar, salir):
--     esta migración retira de service_role el INSERT, UPDATE y DELETE directos que le daba el dominio.
--  5. email_log.kind admite 'entity_invite'.
--
-- Reglas de rol: el propietario (owner) es único, no se degrada, no se quita y no sale (transferir la propiedad queda fuera).
-- El propietario gestiona a todos; un admin solo invita, cambia y quita a member y viewer (no concede ni toca el rol admin).
-- Nadie cambia su propio rol ni se quita a sí mismo (para eso, team_leave).
--
-- Mismos principios que 20261203220000_foundations.sql: RLS en todo, política restrictiva mfa_required, GRANT mínimo.
-- Reversión (solo sin datos): supabase/rollback/20261206120000_team.down.sql.
-- =====================================================================

-- =====================================================================
-- 1. Correos
-- =====================================================================
alter table public.email_log drop constraint email_log_kind_check;
alter table public.email_log add constraint email_log_kind_check check (kind in (
  'welcome', 'login_alert', 'password_changed', 'mfa_enabled', 'mfa_disabled', 'auth_signup', 'auth_recovery',
  'deadline_reminder', 'document_expiry', 'service_payment_received', 'service_payment_refunded',
  'entity_invite'
));

-- =====================================================================
-- 2. Tablas
-- =====================================================================
create table public.entity_invitations (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities (id) on delete cascade,
  -- sha256 hexadecimal de lower(btrim(correo)). El correo en claro no existe en la base.
  email_key text not null check (email_key ~ '^[0-9a-f]{64}$'),
  -- Pista para reconocer a quién se invitó: primera letra + tres puntos medios + @ + dominio (en minúsculas). Se guarda con la fila.
  email_hint text not null check (char_length(email_hint) <= 260 and email_hint ~ ('^.' || repeat(chr(8226), 3) || '@[^@]{3,253}$')),
  role text not null check (role in ('admin', 'member', 'viewer')),
  -- sha256 hexadecimal del token del enlace (NUNCA el token).
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  -- Quien invitó la primera vez (no cambia al reinvitar) y quien envió el último enlace (null si nadie ha reenviado).
  invited_by uuid references public.profiles (id) on delete set null,
  resent_by uuid references public.profiles (id) on delete set null,
  send_count smallint not null default 1 check (send_count between 1 and 10),
  created_at timestamptz not null default now(),
  last_sent_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  revoked_at timestamptz,
  revoked_by uuid references public.profiles (id) on delete set null,
  constraint team_inv_expires_after_creation check (expires_at > created_at),
  constraint team_inv_state check (
    (status = 'pending' and accepted_at is null and revoked_at is null)
    or (status = 'accepted' and accepted_at is not null and revoked_at is null)
    or (status = 'revoked' and revoked_at is not null and accepted_at is null)
    or (status = 'expired' and accepted_at is null and revoked_at is null)
  )
);
-- Una pendiente por empresa y correo.
create unique index entity_invitations_one_pending on public.entity_invitations (entity_id, email_key) where status = 'pending';
create index entity_invitations_entity_idx on public.entity_invitations (entity_id, created_at desc);
create index entity_invitations_sweep_idx on public.entity_invitations (expires_at) where status = 'pending';

create table public.entity_team_events (
  id bigint generated always as identity primary key,
  entity_id uuid not null references public.entities (id) on delete cascade,
  -- Seudónimos: se anulan al borrar la cuenta (la traza de la empresa se conserva sin la persona).
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null check (action in ('invite', 'reinvite', 'revoke', 'accept', 'role_change', 'remove', 'leave')),
  target_user_id uuid references public.profiles (id) on delete set null,
  invitation_id uuid,
  role text check (role in ('owner', 'admin', 'member', 'viewer')),
  created_at timestamptz not null default now()
);
create index entity_team_events_entity_idx on public.entity_team_events (entity_id, id desc);
create index entity_team_events_purge_idx on public.entity_team_events (created_at);

-- Un correo de invitación enviado (a una huella de dirección desde una empresa) por fila: base del tope por dirección y empresa y del
-- enfriamiento. Por empresa A PROPÓSITO: ningún estado se comparte entre empresas (así una empresa no puede agotar ni sondear lo
-- que hicieron otras con esa dirección). Revocar una invitación NO borra estas filas. Sin más datos.
create table app_private.team_invite_sends (
  id bigint generated always as identity primary key,
  entity_id uuid not null references public.entities (id) on delete cascade,
  email_key text not null check (email_key ~ '^[0-9a-f]{64}$'),
  sent_at timestamptz not null default now()
);
create index team_invite_sends_key_idx on app_private.team_invite_sends (entity_id, email_key, sent_at desc);
create index team_invite_sends_purge_idx on app_private.team_invite_sends (sent_at);
alter table app_private.team_invite_sends enable row level security;
revoke all on app_private.team_invite_sends from public, anon, authenticated, service_role;

-- =====================================================================
-- 3. Ayudas internas (app_private: no se conceden a nadie)
-- =====================================================================

-- Huella del correo: la misma función guarda y compara (aquí y al aceptar), así no hay diferencias de normalización.
-- lower(... collate "C") solo pliega ASCII: no depende de la configuración regional del servidor ni plega letras no ASCII (İ, K de Kelvin).
create or replace function app_private.team_email_key(p_email text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(lower(btrim(p_email) collate "C"), 'UTF8')), 'hex')
$$;

-- Pista del correo ya normalizado: primera letra, tres puntos medios (U+2022) y dominio.
create or replace function app_private.team_email_hint(p_email text) returns text
language sql immutable set search_path = '' as $$
  select left(p_email, 1) || repeat(chr(8226), 3) || '@' || split_part(p_email, '@', 2)
$$;

-- Normaliza y valida un correo de entrada: solo ASCII imprimible (así no hay homógrafos ni caracteres invisibles), una línea, sin
-- caracteres de control, una sola arroba, dominio con punto, ≤ 254.
create or replace function app_private.team_normalise_email(p_email text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := lower(btrim(coalesce(p_email, '')) collate "C");
begin
  -- Misma forma que isValidAddress (src/server/email/resend.ts): lo que aquí vale, se puede enviar; nada de «{{» ni «}}».
  if length(v) > 254 or v ~ '[^ -~]' or v ~ '\{\{|\}\}'
     or v !~ '^[^@[:space:][:cntrl:]<>",;:()\\\[\]'']{1,64}@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' then
    raise exception 'team_invalid_data' using errcode = '22023', hint = 'email';
  end if;
  return v;
end $$;

-- Plazas ocupadas por la cuenta del propietario: usuarios DISTINTOS de sus empresas (por huella de su correo) más invitaciones
-- pendientes y vigentes (por huella). Quien ya ocupa una plaza (miembro de otra empresa suya o invitado a otra) no suma otra.
create or replace function app_private.team_seat_keys(p_owner uuid) returns setof text
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(app_private.team_email_key(u.email), 'u:' || m.user_id::text)
    from public.entity_members m
    join public.entities e on e.id = m.entity_id
    left join auth.users u on u.id = m.user_id
   where e.billing_owner_id = p_owner
  union
  select i.email_key
    from public.entity_invitations i
    join public.entities e on e.id = i.entity_id
   where e.billing_owner_id = p_owner and i.status = 'pending' and i.expires_at > now()
$$;

-- Guarda de la tabla (vale para cualquier camino de escritura, también el propietario de la base):
--  · INSERT: solo 'pending'; bloquea la fila de la empresa y aplica los topes (20 pendientes vigentes, 30 altas en 24 h) y las
--    plazas del plan (miembros + pendientes ≤ seats).
--  · UPDATE: lo decidido es final; pendiente → aceptada, revocada o caducada sin tocar el enlace; reinvitar (seguir pendiente)
--    exige un hash nuevo y send_count + 1; empresa, huella del correo y fecha de alta no cambian nunca.
create or replace function app_private.entity_invitations_guard() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_owner uuid;
  v_limit bigint;
  v_n bigint;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pending' then
      raise exception 'team_invitation_immutable' using errcode = 'P0001', hint = 'insert_status';
    end if;
    select e.billing_owner_id into v_owner from public.entities e where e.id = new.entity_id for update;
    if v_owner is null then
      raise exception 'team_invalid_data' using errcode = '22023', hint = 'entity';
    end if;
    select count(*) into v_n from public.entity_invitations i where i.entity_id = new.entity_id and i.status = 'pending' and i.expires_at > now();
    if v_n >= 20 then
      raise exception 'hard_limit:team_invitations' using errcode = 'P0001', hint = 'Como mucho 20 invitaciones pendientes por empresa';
    end if;
    select count(*) into v_n from public.entity_invitations i where i.entity_id = new.entity_id and i.created_at > now() - interval '24 hours';
    if v_n >= 30 then
      raise exception 'hard_limit:team_invitations_daily' using errcode = 'P0001', hint = 'Como mucho 30 invitaciones nuevas al día por empresa';
    end if;
    v_limit := app_private.plan_limit(v_owner, 'seats');
    if v_limit is not null
       and not exists (select 1 from app_private.team_seat_keys(v_owner) k where k = new.email_key)
       and (select count(*) from app_private.team_seat_keys(v_owner)) >= v_limit then
      raise exception 'plan_limit:seats' using errcode = 'P0001';
    end if;
    return new;
  end if;

  -- N1: una pendiente cuyo remitente borra su cuenta (ON DELETE SET NULL anula invited_by o resent_by) NO sigue pendiente: pasa a
  -- revocada por el sistema (revoked_by nulo) y queda la traza sin autor. Un enlace no sobrevive a la cuenta de quien lo envió.
  if old.status = 'pending' and new.status = 'pending'
     and ((old.invited_by is not null and new.invited_by is null) or (old.resent_by is not null and new.resent_by is null)) then
    new.status := 'revoked';
    new.revoked_at := now();
    new.revoked_by := null;
    insert into public.entity_team_events (entity_id, actor_id, action, invitation_id, role) values (old.entity_id, null, 'revoke', old.id, old.role);
  end if;
  -- Borrar una cuenta anula (ON DELETE SET NULL) quién invitó, reenvió, aceptó o revocó: es lo único que se admite sobre una fila decidida.
  if (to_jsonb(new) - array['invited_by', 'resent_by', 'accepted_by', 'revoked_by']) = (to_jsonb(old) - array['invited_by', 'resent_by', 'accepted_by', 'revoked_by'])
     and (new.resent_by is null or new.resent_by = old.resent_by)
     and (new.invited_by is null or new.invited_by = old.invited_by)
     and (new.accepted_by is null or new.accepted_by = old.accepted_by)
     and (new.revoked_by is null or new.revoked_by = old.revoked_by) then
    return new;
  end if;
  if old.status <> 'pending' then
    raise exception 'team_invitation_immutable' using errcode = 'P0001', hint = 'final';
  end if;
  if new.entity_id is distinct from old.entity_id or new.email_key is distinct from old.email_key
     or new.email_hint is distinct from old.email_hint or new.created_at is distinct from old.created_at then
    raise exception 'team_invitation_immutable' using errcode = 'P0001', hint = 'identity';
  end if;
  if new.status = 'pending' then
    if new.token_hash = old.token_hash or new.send_count <> old.send_count + 1 then
      raise exception 'team_invitation_immutable' using errcode = 'P0001', hint = 'resend_must_rotate';
    end if;
  elsif new.token_hash is distinct from old.token_hash or new.role is distinct from old.role
        or new.send_count is distinct from old.send_count or new.expires_at is distinct from old.expires_at then
    raise exception 'team_invitation_immutable' using errcode = 'P0001', hint = 'decided';
  end if;
  return new;
end $$;
create trigger entity_invitations_guard before insert or update on public.entity_invitations
  for each row execute function app_private.entity_invitations_guard();

-- Supresión: si se borra la cuenta que ACEPTÓ una invitación (ON DELETE SET NULL anula accepted_by), la fila entera se elimina, con su
-- huella y su pista del correo: lo único que las unía a la persona. Solo se dispara con ese anulamiento; las demás filas decididas
-- siguen su plazo de 90 días.
create or replace function app_private.entity_invitations_erase_accepted() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  delete from public.entity_invitations where id = new.id;
  return null;
end $$;
create trigger entity_invitations_erase_accepted after update of accepted_by on public.entity_invitations
  for each row when (old.accepted_by is not null and new.accepted_by is null and new.status = 'accepted')
  execute function app_private.entity_invitations_erase_accepted();

-- Comprobación común de las funciones del cliente: sesión real, no anónima y con segundo factor si la cuenta lo tiene.
create or replace function app_private.team_require_user() returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not app_private.not_anonymous() or not app_private.mfa_ok() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  return v_uid;
end $$;

-- Comprueba el rol, bloquea la fila de la empresa (serializa invitaciones, aceptaciones y cambios de plazas de esa empresa) y vuelve
-- a comprobar con el bloqueo ya tomado. Se mira ANTES de bloquear para que quien no es miembro no pueda retener bloqueos ajenos.
create or replace function app_private.team_lock_entity(p_entity uuid, p_managers boolean) returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_role text;
begin
  v_role := app_private.entity_role(p_entity);
  if v_role is null or (p_managers and v_role not in ('owner', 'admin')) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  perform 1 from public.entities e where e.id = p_entity for update;
  v_role := app_private.entity_role(p_entity);
  if v_role is null or (p_managers and v_role not in ('owner', 'admin')) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  return v_role;
end $$;

create or replace function app_private.team_role_rank(p_role text) returns integer
language sql immutable set search_path = '' as $$
  select case p_role when 'owner' then 0 when 'admin' then 1 when 'member' then 2 when 'viewer' then 3 else 9 end
$$;

-- Revoca las invitaciones que seguían pendientes de quien deja de gestionar la empresa (degradado, quitado o que se va), tanto las que
-- invitó como aquellas cuyo último enlace envió él (reenvío): su enlace no sobrevive a su permiso. Deja la traza de cada una con p_actor como autor. Solo esa empresa.
create or replace function app_private.team_revoke_by(p_entity uuid, p_user uuid, p_actor uuid) returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_n integer;
begin
  with r as (
    update public.entity_invitations set status = 'revoked', revoked_at = now(), revoked_by = p_actor
     where entity_id = p_entity and status = 'pending' and (invited_by = p_user or resent_by = p_user)
    returning id, role
  ), ev as (
    insert into public.entity_team_events (entity_id, actor_id, action, invitation_id, role)
    select p_entity, p_actor, 'revoke', r.id, r.role from r
    returning 1
  )
  select count(*) into v_n from ev;
  return v_n;
end $$;

-- =====================================================================
-- 4. RLS: activada, sin políticas ni privilegios (todo por funciones)
-- =====================================================================
alter table public.entity_invitations enable row level security;
alter table public.entity_team_events enable row level security;
create policy mfa_required on public.entity_invitations as restrictive for all to authenticated
  using ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))
  with check ((select app_private.mfa_ok()) and (select app_private.not_anonymous()));
create policy mfa_required on public.entity_team_events as restrictive for all to authenticated
  using ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))
  with check ((select app_private.mfa_ok()) and (select app_private.not_anonymous()));
revoke all on public.entity_invitations, public.entity_team_events from public, anon, authenticated, service_role;

-- Nadie escribe en entity_members directamente: solo las funciones SECURITY DEFINER. Se mantiene el SELECT del servidor.
revoke insert, update, delete on public.entity_members from service_role;

-- =====================================================================
-- 5. Funciones del cliente (authenticated)
-- =====================================================================

-- Invitar (o reinvitar: rota el enlace). Solo owner y admin; el rol admin solo lo concede el owner. p_token_hash es el sha256 del
-- token que generó el servidor; el token en claro nunca llega aquí. Devuelve también el nombre de la empresa y el de quien invita
-- (de la base) para el texto del correo: el cliente no los aporta.
create or replace function public.team_invite(p_entity uuid, p_email text, p_role text, p_token_hash text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := app_private.team_require_user();
  v_email text;
  v_key text;
  v_role text;
  v_owner uuid;
  v_company text;
  v_inviter text;
  inv public.entity_invitations;
  v_resend boolean := false;
begin
  if p_entity is null or p_role is null or p_role not in ('admin', 'member', 'viewer')
     or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'team_invalid_data' using errcode = '22023';
  end if;
  v_email := app_private.team_normalise_email(p_email);
  v_key := app_private.team_email_key(v_email);

  v_role := app_private.team_lock_entity(p_entity, true);
  select e.billing_owner_id, e.legal_name into v_owner, v_company from public.entities e where e.id = p_entity;
  -- Mismo bloqueo que el disparador de plazas del dominio (seats:<propietario>), antes de contar: una invitación y una entrada de
  -- otra empresa del mismo propietario no se cruzan. Orden de bloqueos: empresa, plazas, dirección.
  perform pg_advisory_xact_lock(hashtextextended('seats:' || v_owner::text, 7102));
  if p_role = 'admin' and v_role <> 'owner' then
    raise exception 'permission denied' using errcode = '42501', hint = 'admin_role_owner_only';
  end if;
  if exists (select 1 from public.entity_members m join auth.users u on u.id = m.user_id
              where m.entity_id = p_entity and app_private.team_email_key(u.email) = v_key) then
    raise exception 'team_already_member' using errcode = 'P0001';
  end if;

  select * into inv from public.entity_invitations i where i.entity_id = p_entity and i.email_key = v_key and i.status = 'pending' for update;
  if found and inv.expires_at <= now() then
    update public.entity_invitations set status = 'expired' where id = inv.id;
    inv := null;
  end if;
  -- Tope por dirección Y EMPRESA (sin estado compartido entre empresas: no hay forma de agotarlo ni de sondearlo desde otra): como
  -- mucho 3 correos de invitación a la misma huella en 24 h desde esta empresa, con altas y reenvíos, y 60 s entre dos envíos. Se
  -- cuenta en team_invite_sends, así revocar y volver a invitar no los reinicia. La fila de la empresa, ya bloqueada, serializa.
  if (select count(*) from app_private.team_invite_sends x where x.entity_id = p_entity and x.email_key = v_key and x.sent_at > now() - interval '24 hours') >= 3 then
    raise exception 'team_address_limit' using errcode = 'P0001';
  end if;
  if exists (select 1 from app_private.team_invite_sends x where x.entity_id = p_entity and x.email_key = v_key and x.sent_at > now() - interval '60 seconds') then
    raise exception 'team_resend_cooldown' using errcode = 'P0001';
  end if;
  if inv.id is not null then
    -- Reinvitar: otro enlace (el anterior deja de valer), otro rol si se pide y plazo nuevo. Un tope de reenvíos frena el abuso.
    -- Quien invitó la primera vez sigue constando (invited_by); quien envía este enlace queda en resent_by.
    if inv.role = 'admin' and v_role <> 'owner' then
      raise exception 'permission denied' using errcode = '42501', hint = 'admin_role_owner_only';
    end if;
    if inv.send_count >= 10 then
      raise exception 'team_resend_limit' using errcode = 'P0001';
    end if;
    update public.entity_invitations
       set token_hash = p_token_hash, role = p_role, expires_at = now() + interval '7 days', send_count = send_count + 1,
           last_sent_at = now(), resent_by = v_uid
     where id = inv.id returning * into inv;
    v_resend := true;
  else
    insert into public.entity_invitations (entity_id, email_key, email_hint, role, token_hash, invited_by, expires_at)
    values (p_entity, v_key, app_private.team_email_hint(v_email), p_role, p_token_hash, v_uid, now() + interval '7 days')
    returning * into inv;
  end if;
  insert into app_private.team_invite_sends (entity_id, email_key) values (p_entity, v_key);
  insert into public.entity_team_events (entity_id, actor_id, action, invitation_id, role)
  values (p_entity, v_uid, case when v_resend then 'reinvite' else 'invite' end, inv.id, inv.role);
  select p.full_name into v_inviter from public.profiles p where p.id = v_uid;
  return jsonb_build_object('id', inv.id, 'entity_id', inv.entity_id, 'role', inv.role, 'expires_at', inv.expires_at,
                            'send_count', inv.send_count, 'resend', v_resend, 'company_name', v_company, 'inviter_name', v_inviter);
end $$;

-- Equipo de una empresa: lo ve cualquier miembro (nombres y roles). Correos, invitaciones, plazas y traza, solo owner y admin.
create or replace function public.team_list(p_entity uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := app_private.team_require_user();
  v_role text := app_private.entity_role(p_entity);
  v_manager boolean;
  v_owner uuid;
  v_members jsonb;
  v_invites jsonb := '[]'::jsonb;
  v_events jsonb := '[]'::jsonb;
  v_seats jsonb := null;
begin
  if p_entity is null or v_role is null then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  v_manager := v_role in ('owner', 'admin');
  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', m.user_id, 'role', m.role, 'joined_at', m.created_at, 'full_name', p.full_name,
           'email', case when v_manager then u.email end, 'is_me', m.user_id = v_uid)
         order by app_private.team_role_rank(m.role), m.created_at, m.user_id), '[]'::jsonb)
    into v_members
    from public.entity_members m
    join public.profiles p on p.id = m.user_id
    left join auth.users u on u.id = m.user_id
   where m.entity_id = p_entity;
  if v_manager then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', i.id, 'role', i.role, 'email_hint', i.email_hint, 'invited_by', i.invited_by, 'resent_by', i.resent_by,
             'status', case when i.status = 'pending' and i.expires_at <= now() then 'expired' else i.status end,
             'created_at', i.created_at, 'last_sent_at', i.last_sent_at, 'expires_at', i.expires_at, 'send_count', i.send_count)
           order by i.created_at desc, i.id), '[]'::jsonb)
      into v_invites
      from (
        -- TODAS las pendientes (siempre acotadas por los topes: 20 vigentes y 30 altas al día; el barrido borra las caducadas) más las
        -- 30 últimas decididas: un historial largo de revocadas no puede esconder una pendiente que haya que revocar.
        (select * from public.entity_invitations x where x.entity_id = p_entity and x.status = 'pending')
        union all
        (select * from public.entity_invitations x where x.entity_id = p_entity and x.status <> 'pending' order by x.created_at desc, x.id limit 30)
      ) i;
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', ev.id, 'action', ev.action, 'actor_id', ev.actor_id, 'target_user_id', ev.target_user_id, 'invitation_id', ev.invitation_id,
             'role', ev.role, 'created_at', ev.created_at) order by ev.id desc), '[]'::jsonb)
      into v_events
      from (select * from public.entity_team_events x where x.entity_id = p_entity order by x.id desc limit 50) ev;
    select e.billing_owner_id into v_owner from public.entities e where e.id = p_entity;
    v_seats := jsonb_build_object('used', (select count(*) from app_private.team_seat_keys(v_owner)),
                                  'limit', app_private.plan_limit(v_owner, 'seats'));
  end if;
  return jsonb_build_object('my_role', v_role, 'members', v_members, 'invitations', v_invites, 'seats', v_seats, 'events', v_events);
end $$;

-- Revocar una invitación pendiente. Idempotente (false si ya estaba revocada o caducada); una aceptada no se revoca (se quita al miembro).
create or replace function public.team_revoke_invitation(p_entity uuid, p_invitation uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := app_private.team_require_user();
  v_role text;
  inv public.entity_invitations;
begin
  if p_entity is null or p_invitation is null then
    raise exception 'team_invalid_data' using errcode = '22023';
  end if;
  v_role := app_private.team_lock_entity(p_entity, true);
  select * into inv from public.entity_invitations i where i.id = p_invitation and i.entity_id = p_entity for update;
  if not found then
    raise exception 'team_invitation_not_found' using errcode = 'P0002';
  end if;
  if inv.role = 'admin' and v_role <> 'owner' then
    raise exception 'permission denied' using errcode = '42501', hint = 'admin_role_owner_only';
  end if;
  if inv.status = 'accepted' then
    raise exception 'team_invitation_unavailable' using errcode = 'P0001', hint = 'accepted';
  end if;
  if inv.status <> 'pending' then
    return false;
  end if;
  update public.entity_invitations set status = 'revoked', revoked_at = now(), revoked_by = v_uid where id = inv.id;
  insert into public.entity_team_events (entity_id, actor_id, action, invitation_id, role) values (p_entity, v_uid, 'revoke', inv.id, inv.role);
  return true;
end $$;

-- Aceptar por token: la cuenta con sesión cuyo correo VERIFICADO coincide (lower + btrim, igualdad exacta) con el invitado. Un solo
-- uso (la invitación pasa a aceptada); repetir con la misma cuenta devuelve el mismo resultado. Si ya era miembro, se consume sin
-- cambiar su rol. Las plazas las vuelve a comprobar el disparador de entity_members.
create or replace function public.team_accept(p_token_hash text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := app_private.team_require_user();
  v_entity uuid;
  inv public.entity_invitations;
  v_email text;
  v_confirmed timestamptz;
  v_current text;
  v_name text;
  v_was_member boolean;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'team_invitation_not_found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_uid and p.privacy_accepted_at is not null) then
    raise exception 'privacy_not_accepted' using errcode = '42501';
  end if;
  -- Mismo orden de bloqueos que team_invite: primero la empresa, luego la invitación.
  select i.entity_id into v_entity from public.entity_invitations i where i.token_hash = p_token_hash;
  if v_entity is null then
    raise exception 'team_invitation_not_found' using errcode = 'P0002';
  end if;
  perform 1 from public.entities e where e.id = v_entity for update;
  select * into inv from public.entity_invitations i where i.token_hash = p_token_hash for update;
  if not found then
    raise exception 'team_invitation_not_found' using errcode = 'P0002';
  end if;
  select e.legal_name into v_name from public.entities e where e.id = inv.entity_id;
  if inv.status = 'accepted' and inv.accepted_by = v_uid then
    -- Repetir la aceptación solo vale mientras siga siendo miembro; si lo quitaron, el enlace ya no sirve («no disponible»).
    v_current := app_private.entity_role(inv.entity_id);
    if v_current is null then
      raise exception 'team_invitation_unavailable' using errcode = 'P0001', hint = 'accepted';
    end if;
    return jsonb_build_object('entity_id', inv.entity_id, 'legal_name', v_name, 'role', v_current, 'already_member', true);
  end if;
  if inv.status <> 'pending' or inv.expires_at <= now() then
    raise exception 'team_invitation_unavailable' using errcode = 'P0001', hint = case when inv.status = 'pending' then 'expired' else inv.status end;
  end if;
  select u.email, u.email_confirmed_at into v_email, v_confirmed from auth.users u where u.id = v_uid;
  if v_email is null or v_confirmed is null then
    raise exception 'team_email_mismatch' using errcode = 'P0001', hint = 'unverified';
  end if;
  if app_private.team_email_key(v_email) <> inv.email_key then
    raise exception 'team_email_mismatch' using errcode = 'P0001';
  end if;
  v_current := app_private.entity_role(inv.entity_id);
  v_was_member := v_current is not null;
  update public.entity_invitations set status = 'accepted', accepted_at = now(), accepted_by = v_uid where id = inv.id;
  if v_current is null then
    insert into public.entity_members (entity_id, user_id, role, invited_by) values (inv.entity_id, v_uid, inv.role, inv.invited_by);
    v_current := inv.role;
  end if;
  insert into public.entity_team_events (entity_id, actor_id, action, target_user_id, invitation_id, role)
  values (inv.entity_id, v_uid, 'accept', v_uid, inv.id, v_current);
  return jsonb_build_object('entity_id', inv.entity_id, 'legal_name', v_name, 'role', v_current, 'already_member', v_was_member);
end $$;

-- Cambiar el rol de un miembro. Owner: a cualquiera salvo a sí mismo y al owner. Admin: solo entre member y viewer. Devuelve false
-- si el rol ya era ese.
create or replace function public.team_change_role(p_entity uuid, p_user uuid, p_role text) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := app_private.team_require_user();
  v_role text;
  v_target text;
begin
  if p_entity is null or p_user is null or p_role is null or p_role not in ('admin', 'member', 'viewer') then
    raise exception 'team_invalid_data' using errcode = '22023';
  end if;
  v_role := app_private.team_lock_entity(p_entity, true);
  select m.role into v_target from public.entity_members m where m.entity_id = p_entity and m.user_id = p_user for update;
  if v_target is null then
    raise exception 'team_member_not_found' using errcode = 'P0002';
  end if;
  if v_target = 'owner' then
    raise exception 'team_owner_protected' using errcode = 'P0001';
  end if;
  if p_user = v_uid then
    raise exception 'team_self_change' using errcode = 'P0001';
  end if;
  if v_role <> 'owner' and (p_role = 'admin' or v_target = 'admin') then
    raise exception 'permission denied' using errcode = '42501', hint = 'admin_role_owner_only';
  end if;
  if v_target = p_role then
    return false;
  end if;
  update public.entity_members set role = p_role where entity_id = p_entity and user_id = p_user;
  if v_target = 'admin' then
    perform app_private.team_revoke_by(p_entity, p_user, v_uid);
  end if;
  -- La empresa nunca se queda sin quien la gestione (el owner cuenta y no se puede quitar: esto es defensa en profundidad).
  if not exists (select 1 from public.entity_members m where m.entity_id = p_entity and m.role in ('owner', 'admin')) then
    raise exception 'team_last_admin' using errcode = 'P0001';
  end if;
  insert into public.entity_team_events (entity_id, actor_id, action, target_user_id, role) values (p_entity, v_uid, 'role_change', p_user, p_role);
  return true;
end $$;

-- Quitar a un miembro (mismas reglas de rol que cambiar el rol). Libera su plaza. Idempotente: false si ya no es miembro.
create or replace function public.team_remove_member(p_entity uuid, p_user uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := app_private.team_require_user();
  v_role text;
  v_target text;
begin
  if p_entity is null or p_user is null then
    raise exception 'team_invalid_data' using errcode = '22023';
  end if;
  v_role := app_private.team_lock_entity(p_entity, true);
  select m.role into v_target from public.entity_members m where m.entity_id = p_entity and m.user_id = p_user for update;
  if v_target is null then
    return false;
  end if;
  if v_target = 'owner' then
    raise exception 'team_owner_protected' using errcode = 'P0001';
  end if;
  if p_user = v_uid then
    raise exception 'team_self_change' using errcode = 'P0001';
  end if;
  if v_role <> 'owner' and v_target = 'admin' then
    raise exception 'permission denied' using errcode = '42501', hint = 'admin_role_owner_only';
  end if;
  delete from public.entity_members where entity_id = p_entity and user_id = p_user;
  perform app_private.team_revoke_by(p_entity, p_user, v_uid);
  if not exists (select 1 from public.entity_members m where m.entity_id = p_entity and m.role in ('owner', 'admin')) then
    raise exception 'team_last_admin' using errcode = 'P0001';
  end if;
  insert into public.entity_team_events (entity_id, actor_id, action, target_user_id, role) values (p_entity, v_uid, 'remove', p_user, v_target);
  return true;
end $$;

-- Salir de una empresa. El owner no puede (transferir la propiedad queda fuera de esta unidad).
create or replace function public.team_leave(p_entity uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := app_private.team_require_user();
  v_role text;
begin
  if p_entity is null then
    raise exception 'team_invalid_data' using errcode = '22023';
  end if;
  v_role := app_private.team_lock_entity(p_entity, false);
  if v_role = 'owner' then
    raise exception 'team_owner_protected' using errcode = 'P0001';
  end if;
  delete from public.entity_members where entity_id = p_entity and user_id = v_uid;
  perform app_private.team_revoke_by(p_entity, v_uid, v_uid);
  if not exists (select 1 from public.entity_members m where m.entity_id = p_entity and m.role in ('owner', 'admin')) then
    raise exception 'team_last_admin' using errcode = 'P0001';
  end if;
  insert into public.entity_team_events (entity_id, actor_id, action, target_user_id, role) values (p_entity, v_uid, 'leave', v_uid, v_role);
  return true;
end $$;

-- =====================================================================
-- 6. Funciones del servidor (service_role)
-- =====================================================================

-- Datos mínimos para la página /invitacion/<token>/ y /invitacion/continuar/: nombre de la empresa, rol, estado efectivo y el nombre
-- (de perfil, puede ser null) de quien envió el enlace, para que la persona vea quién la invita antes de aceptar. Sin correo. Quien
-- tiene el enlace ya sabe que se lo enviaron; no se devuelve el identificador de esa persona. null si no existe o el hash no vale
-- (misma respuesta). No escribe.
create or replace function public.team_invitation_lookup(p_token_hash text, p_now timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  inv public.entity_invitations;
  v_name text;
  v_inviter text;
begin
  perform app_private.require_service_role();
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select * into inv from public.entity_invitations i where i.token_hash = p_token_hash;
  if not found then
    return null;
  end if;
  select e.legal_name into v_name from public.entities e where e.id = inv.entity_id;
  select p.full_name into v_inviter from public.profiles p where p.id = coalesce(inv.resent_by, inv.invited_by);
  return jsonb_build_object('legal_name', v_name, 'inviter_name', v_inviter, 'role', inv.role, 'expires_at', inv.expires_at,
                            'status', case when inv.status = 'pending' and inv.expires_at <= coalesce(p_now, now()) then 'expired' else inv.status end);
end $$;

-- Barrido (cron): las pendientes con el enlace vencido pasan a caducada; las decididas hace más de 90 días se borran (su huella y su
-- pista de correo son datos personales), igual que la traza de la empresa (entity_team_events, 90 días) y los registros de envío
-- por dirección (2 días). Devuelve cuántas caducó. Idempotente. p_now solo puede ATRASAR el reloj: el efectivo es el menor entre
-- p_now y now(), así un valor del futuro no caduca ni borra nada antes de tiempo.
create or replace function public.team_invitations_expire_due(p_now timestamptz default null) returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_now timestamptz := least(coalesce(p_now, now()), now());
  v_n integer;
begin
  perform app_private.require_service_role();
  update public.entity_invitations set status = 'expired' where status = 'pending' and expires_at <= v_now;
  get diagnostics v_n = row_count;
  delete from public.entity_invitations
   where status <> 'pending' and coalesce(accepted_at, revoked_at, expires_at) < v_now - interval '90 days';
  delete from public.entity_team_events where created_at < v_now - interval '90 days';
  delete from app_private.team_invite_sends where sent_at < v_now - interval '2 days';
  return v_n;
end $$;

-- =====================================================================
-- 7. GRANT mínimo
-- =====================================================================
revoke all on function
  app_private.team_email_key(text), app_private.team_normalise_email(text), app_private.team_seat_keys(uuid),
  app_private.entity_invitations_guard(), app_private.team_require_user(), app_private.team_role_rank(text),
  app_private.team_lock_entity(uuid, boolean), app_private.team_email_hint(text), app_private.team_revoke_by(uuid, uuid, uuid), app_private.entity_invitations_erase_accepted()
  from public, anon, authenticated, service_role;

revoke all on function
  public.team_invite(uuid, text, text, text), public.team_list(uuid), public.team_revoke_invitation(uuid, uuid),
  public.team_accept(text), public.team_change_role(uuid, uuid, text), public.team_remove_member(uuid, uuid), public.team_leave(uuid),
  public.team_invitation_lookup(text, timestamptz), public.team_invitations_expire_due(timestamptz)
  from public, anon, authenticated, service_role;

grant execute on function
  public.team_invite(uuid, text, text, text), public.team_list(uuid), public.team_revoke_invitation(uuid, uuid),
  public.team_accept(text), public.team_change_role(uuid, uuid, text), public.team_remove_member(uuid, uuid), public.team_leave(uuid)
  to authenticated;

grant execute on function public.team_invitation_lookup(text, timestamptz), public.team_invitations_expire_due(timestamptz) to service_role;
