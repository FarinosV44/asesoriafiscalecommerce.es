-- =====================================================================
-- European Commerce Compliance · Vigilancia VIES del área privada (D-097, docs/OPERATIONS.md)
--
-- La empresa guarda sus propios números de IVA (hasta 5 por empresa) y una tarea diaria del mantenimiento los consulta en el VIES de la
-- Comisión Europea. Se guarda el estado (activo / no activo) y la fecha de cada CAMBIO; cuando cambia, se avisa por correo a la empresa
-- y al equipo. NO aplicada en ningún proyecto. Va después de 20261208120000_offers_suplidos_discounts.sql y depende de
-- 20261203220000_foundations.sql (require_service_role, mfa_ok, not_anonymous, email_log), 20261203230000_app_domain.sql (entities,
-- my_entity_ids), 20261204100000_billing.sql (account_plan), 20261206170000_terms.sql (terms_ok), 20261207120000_app_entitlements.sql
-- (plan_allows, feature_min_plan) y 20261207200000_account_manager.sql (la lista vigente de feature_min_plan).
-- Reversión (solo sin datos reales): supabase/rollback/20261208170000_vies_watch.down.sql
--
-- Qué añade:
--  1. `email_log.kind` admite 'vies_status' (aviso de cambio de estado). Se añade sin pisar los tipos que otras migraciones ya sumaron.
--  2. `app_private.feature_min_plan` con la función 'vigilancia_vies' (plan Control; el propietario puede moverla cambiando esta lista
--     Y `FEATURE_MIN_PLAN` en src/content/plan-limits.ts, que una prueba ata). La lista repite TODAS las funciones vigentes: si otra
--     migración posterior a esta redefine la función, debe conservar 'vigilancia_vies' (tests/unit/vies-watch-migration.test.ts lo exige).
--  3. `public.vies_watches`: un número vigilado por fila. El cliente SOLO lee (RLS: miembros de la empresa, sin las ya quitadas);
--     escribe con `vies_watch_add` y `vies_watch_remove` (SECURITY DEFINER, search_path vacío, rol owner o admin, segundo factor, condiciones
--     aceptadas, plan que incluya la función, la forma del número por país, 5 números vigentes como máximo y 20 altas al día por empresa).
--     Quitar un número que ya tiene estado es lógico (`removed_at`) y el historial se conserva 30 días desde entonces; quitar uno que nunca se
--     comprobó lo borra de verdad. Borrar la empresa (o la cuenta) borra sus números y su historial EN CASCADA: no queda nada que conservar.
--  4. `public.vies_watch_checks`: historial, solo estado y fecha (`status`, `checked_at`), una fila por CAMBIO (y la primera comprobación
--     concluyente). Se borra con su número (cascada).
--  5. Funciones SOLO de service_role para la tarea programada: `vies_watch_due` (qué comprobar y qué avisos quedan pendientes),
--     `vies_watch_record` (anota un resultado concluyente y dice si cambió, con los destinatarios), `vies_watch_ack` (aviso entregado) y
--     `vies_watch_purge` (conservación de 30 días tras quitar un número). «No disponible» no se anota: no cambia ningún estado. Un número que el
--     VIES rechaza por forma se anota como 'rejected' y deja de consultarse cada día.
--
-- Mismos principios que 20261207130000_calendar.sql: RLS, política RESTRICTIVA mfa_required, terms_required_*, GRANT por columna, sin
-- is_admin(). El administrador del despacho no lee estas tablas por RLS.
-- =====================================================================

-- 1. Tipo de correo
do $$
declare
  v_def text;
begin
  select pg_get_constraintdef(c.oid) into v_def
    from pg_constraint c where c.conrelid = 'public.email_log'::regclass and c.conname = 'email_log_kind_check';
  if v_def is null then
    raise exception 'email_log_kind_check no existe';
  end if;
  if position('vies_status' in v_def) = 0 then
    v_def := replace(v_def, 'ARRAY[', 'ARRAY[''vies_status''::text, ');
    alter table public.email_log drop constraint email_log_kind_check;
    execute format('alter table public.email_log add constraint email_log_kind_check %s', v_def);
  end if;
end $$;

-- 2. Plan mínimo de cada función (D3) con 'vigilancia_vies' (plan Control). Misma lista que FEATURE_MIN_PLAN en src/content/plan-limits.ts.
create or replace function app_private.feature_min_plan(p_feature text) returns text
language sql immutable set search_path = '' as $$
  select case p_feature
    when 'diagnostico' then 'free'
    when 'registros' then 'free'
    when 'calendario' then 'free'
    when 'oss_manual' then 'free'
    when 'documentos' then 'free'
    when 'ficha_exportable' then 'control'
    when 'csv_generico' then 'control'
    when 'avisos_correo' then 'control'
    when 'csv_marketplaces' then 'control'
    when 'estimacion_iva' then 'control'
    when 'epr' then 'control'
    when 'productos' then 'control'
    when 'vigilancia_vies' then 'control'
    when 'api_privada' then 'empresa'
    when 'grupo' then 'empresa'
  end
$$;

-- Forma del número por país, SIN el prefijo y en mayúsculas: la misma tabla que SHAPES en src/lib/vies/format.ts (una prueba compara las dos).
create or replace function app_private.vies_vat_format_ok(p_country text, p_number text) returns boolean
language sql immutable set search_path = '' as $$
  select case p_country
    when 'AT' then p_number ~ '^U[0-9]{8}$'
    when 'BE' then p_number ~ '^[01][0-9]{9}$'
    when 'BG' then p_number ~ '^[0-9]{9,10}$'
    when 'CY' then p_number ~ '^[0-9]{8}[A-Z]$'
    when 'CZ' then p_number ~ '^[0-9]{8,10}$'
    when 'DE' then p_number ~ '^[0-9]{9}$'
    when 'DK' then p_number ~ '^[0-9]{8}$'
    when 'EE' then p_number ~ '^[0-9]{9}$'
    when 'ES' then p_number ~ '^[A-Z0-9][0-9]{7}[A-Z0-9]$'
    when 'FI' then p_number ~ '^[0-9]{8}$'
    when 'FR' then p_number ~ '^[0-9A-Z]{2}[0-9]{9}$'
    when 'GR' then p_number ~ '^[0-9]{9}$'
    when 'HR' then p_number ~ '^[0-9]{11}$'
    when 'HU' then p_number ~ '^[0-9]{8}$'
    when 'IE' then p_number ~ '^([0-9]{7}[A-Z]{1,2}|[0-9][A-Z+*][0-9]{5}[A-Z])$'
    when 'IT' then p_number ~ '^[0-9]{11}$'
    when 'LT' then p_number ~ '^([0-9]{9}|[0-9]{12})$'
    when 'LU' then p_number ~ '^[0-9]{8}$'
    when 'LV' then p_number ~ '^[0-9]{11}$'
    when 'MT' then p_number ~ '^[0-9]{8}$'
    when 'NL' then p_number ~ '^[0-9]{9}B[0-9]{2}$'
    when 'PL' then p_number ~ '^[0-9]{10}$'
    when 'PT' then p_number ~ '^[0-9]{9}$'
    when 'RO' then p_number ~ '^[0-9]{2,10}$'
    when 'SE' then p_number ~ '^[0-9]{12}$'
    when 'SI' then p_number ~ '^[0-9]{8}$'
    when 'SK' then p_number ~ '^[0-9]{10}$'
    when 'XI' then p_number ~ '^([0-9]{9}|[0-9]{12}|GD[0-9]{3}|HA[0-9]{3})$'
    else false
  end
$$;

-- 3. Números vigilados
create table public.vies_watches (
  id uuid primary key default gen_random_uuid(),
  -- Al borrar la empresa (o la cuenta) se borran sus números y su historial: no hay nada que conservar.
  entity_id uuid not null references public.entities (id) on delete cascade,
  -- País ISO (Grecia es GR; el prefijo EL solo lo usa el VIES). Los 27 de la UE y Irlanda del Norte.
  country text not null check (country in ('AT','BE','BG','CY','CZ','DE','DK','EE','ES','FI','FR','GR','HR','HU','IE','IT','LT','LU','LV','MT','NL','PL','PT','RO','SE','SI','SK','XI')),
  -- Sin el prefijo del país, en mayúsculas. La forma exacta por país se comprueba aquí y también en el servidor (src/lib/vies/format.ts).
  vat_number text not null check (vat_number ~ '^[A-Z0-9+*]{2,14}$'),
  -- Idioma de los avisos de este número ('en' | 'es'): el de la plataforma de quien lo añadió.
  lang text not null default 'en' check (lang in ('en', 'es')),
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Último estado CONCLUYENTE (null hasta la primera comprobación) y cuándo se comprobó. 'rejected': el VIES rechaza la forma del número;
  -- ya no se consulta cada día (la persona lo quita y lo vuelve a añadir si lo corrige).
  status text check (status in ('active', 'not_active', 'rejected')),
  checked_at timestamptz,
  -- Cuándo cambió por última vez, el estado anterior y si queda un aviso por enviar (se reintenta cada día hasta entregarlo).
  status_changed_at timestamptz,
  previous_status text check (previous_status in ('active', 'not_active')),
  alert_pending boolean not null default false,
  -- Último intento concluyente: el trabajo diario no repite un número antes de 20 horas.
  attempted_at timestamptz,
  -- Quitado por la persona. Desde esta fecha corren los 30 días de conservación.
  removed_at timestamptz,
  constraint vies_watches_format check (app_private.vies_vat_format_ok(country, vat_number)),
  constraint vies_watches_status_pair check ((status is null) = (checked_at is null)),
  constraint vies_watches_alert_needs_change check (not alert_pending or (status is not null and previous_status is not null and status_changed_at is not null))
);
create unique index vies_watches_live_unique on public.vies_watches (entity_id, country, vat_number) where removed_at is null;
create index vies_watches_entity_idx on public.vies_watches (entity_id) where removed_at is null;
create index vies_watches_due_idx on public.vies_watches (id) where removed_at is null;
create index vies_watches_entity_created_idx on public.vies_watches (entity_id, created_at desc);
create index vies_watches_purge_idx on public.vies_watches (removed_at) where removed_at is not null;

create table public.vies_watch_checks (
  id bigint generated always as identity primary key,
  watch_id uuid not null references public.vies_watches (id) on delete cascade,
  status text not null check (status in ('active', 'not_active', 'rejected')),
  checked_at timestamptz not null default now()
);
create index vies_watch_checks_watch_idx on public.vies_watch_checks (watch_id, checked_at desc);

-- RLS: el cliente lee lo de sus empresas (sin lo quitado); no escribe en ninguna de las dos tablas.
alter table public.vies_watches enable row level security;
alter table public.vies_watch_checks enable row level security;

create policy vies_watches_select on public.vies_watches for select to authenticated
  using (removed_at is null and entity_id = any (array(select app_private.my_entity_ids('viewer'))));
create policy vies_watch_checks_select on public.vies_watch_checks for select to authenticated
  using (watch_id in (select w.id from public.vies_watches w));

create policy mfa_required on public.vies_watches as restrictive for all to authenticated
  using ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))
  with check ((select app_private.mfa_ok()) and (select app_private.not_anonymous()));
create policy mfa_required on public.vies_watch_checks as restrictive for all to authenticated
  using ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))
  with check ((select app_private.mfa_ok()) and (select app_private.not_anonymous()));

-- Aceptación vigente de las condiciones (LEGAL-2, 20261206170000_terms.sql): la convención del repositorio pone las tres políticas
-- RESTRICTIVAS en toda tabla pública nueva. Aquí el cliente no tiene privilegios de escritura, así que no cambian nada hoy; quedan por si un
-- cambio futuro le diera escritura (tests/unit/terms-migration.test.ts las exige en toda migración que cree una tabla pública).
create policy terms_required_insert on public.vies_watches as restrictive for insert to authenticated with check ((select app_private.terms_ok()));
create policy terms_required_update on public.vies_watches as restrictive for update to authenticated using ((select app_private.terms_ok())) with check ((select app_private.terms_ok()));
create policy terms_required_delete on public.vies_watches as restrictive for delete to authenticated using ((select app_private.terms_ok()));
create policy terms_required_insert on public.vies_watch_checks as restrictive for insert to authenticated with check ((select app_private.terms_ok()));
create policy terms_required_update on public.vies_watch_checks as restrictive for update to authenticated using ((select app_private.terms_ok())) with check ((select app_private.terms_ok()));
create policy terms_required_delete on public.vies_watch_checks as restrictive for delete to authenticated using ((select app_private.terms_ok()));

revoke all on public.vies_watches, public.vies_watch_checks from public, anon, authenticated, service_role;
revoke all on sequence public.vies_watch_checks_id_seq from public, anon, authenticated, service_role;
grant select (id, entity_id, country, vat_number, lang, created_at, status, checked_at, status_changed_at, previous_status) on public.vies_watches to authenticated;
grant select (id, watch_id, status, checked_at) on public.vies_watch_checks to authenticated;
-- Sin privilegios de tabla para service_role: sus funciones son SECURITY DEFINER.

-- 4. Altas y bajas del cliente
create or replace function public.vies_watch_add(p_entity uuid, p_country text, p_number text, p_lang text default 'en') returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_owner uuid;
  v_id uuid;
begin
  if auth.uid() is null or not app_private.not_anonymous() or not app_private.mfa_ok() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if not app_private.terms_ok() then
    raise exception 'terms_not_accepted' using errcode = '42501';
  end if;
  if p_entity is null or not (p_entity = any (array(select app_private.my_entity_ids('admin')))) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  -- Bloquea la empresa: dos altas a la vez no pasan del tope.
  select e.billing_owner_id into v_owner from public.entities e where e.id = p_entity for update;
  if v_owner is null then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if not coalesce(app_private.plan_allows(v_owner, 'vigilancia_vies'), false) then
    raise exception 'vies_plan_required' using errcode = 'P0001';
  end if;
  if p_lang is null or p_lang not in ('en', 'es') then
    raise exception 'invalid lang' using errcode = '22023';
  end if;
  if p_country is null or p_number is null or not app_private.vies_vat_format_ok(p_country, p_number) then
    raise exception 'invalid number' using errcode = '22023';
  end if;
  if (select count(*) from public.vies_watches w where w.entity_id = p_entity and w.removed_at is null) >= 5 then
    raise exception 'hard_limit:vies_watches' using errcode = 'P0001';
  end if;
  -- Altas por empresa y día (cuentan también las quitadas): frena el sube-y-baja que llenaría la tabla.
  if (select count(*) from public.vies_watches w where w.entity_id = p_entity and w.created_at > pg_catalog.now() - interval '1 day') >= 20 then
    raise exception 'hard_limit:vies_watch_adds' using errcode = 'P0001';
  end if;
  insert into public.vies_watches (entity_id, country, vat_number, lang, added_by)
  values (p_entity, p_country, p_number, p_lang, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.vies_watch_remove(p_entity uuid, p_id uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_n integer;
begin
  if auth.uid() is null or not app_private.not_anonymous() or not app_private.mfa_ok() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if not app_private.terms_ok() then
    raise exception 'terms_not_accepted' using errcode = '42501';
  end if;
  if p_entity is null or p_id is null or not (p_entity = any (array(select app_private.my_entity_ids('admin')))) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  -- Nunca comprobado: no hay nada que conservar, se borra de verdad. Con estado: se anota la baja y el historial se conserva 30 días.
  delete from public.vies_watches w where w.id = p_id and w.entity_id = p_entity and w.removed_at is null and w.status is null;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    return true;
  end if;
  update public.vies_watches w set removed_at = pg_catalog.now(), alert_pending = false
   where w.id = p_id and w.entity_id = p_entity and w.removed_at is null;
  get diagnostics v_n = row_count;
  return v_n > 0;
end $$;

-- 5. Tarea programada (solo service_role)

-- Datos de un cambio para el aviso: el número, los estados, el idioma y quién lo recibe (propietarios y administradores de la empresa con
-- el correo confirmado). Sin comprobación de acceso: no se concede a nadie; la llaman las funciones de service_role de más abajo.
create or replace function app_private.vies_watch_context(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'id', w.id, 'country', w.country, 'number', w.vat_number, 'status', w.status, 'previous_status', w.previous_status,
    'status_changed_at', w.status_changed_at, 'lang', w.lang, 'entity_id', w.entity_id, 'billing_owner_id', e.billing_owner_id, 'entity_name', e.legal_name,
    'recipients', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('user_id', u.id, 'email', u.email, 'name', p.full_name) order by u.id)
        from public.entity_members m
        join auth.users u on u.id = m.user_id
        left join public.profiles p on p.id = m.user_id
       where m.entity_id = w.entity_id and m.role in ('owner', 'admin') and u.email is not null and u.email_confirmed_at is not null
    ), '[]'::jsonb)
  )
  from public.vies_watches w join public.entities e on e.id = w.entity_id
  where w.id = p_id and w.removed_at is null
$$;

-- Qué comprobar: números vigentes de empresas cuyo plan incluye la función, no comprobados en las últimas 20 horas o con un aviso pendiente,
-- por orden de id y con cursor. Los pendientes llevan además los datos del aviso, y `due_for_check` dice si TAMBIÉN toca consultar el VIES
-- (un aviso pendiente no congela el número). Los rechazados por forma (`rejected`) no se consultan más.
create or replace function public.vies_watch_due(p_after uuid default null, p_limit integer default 25) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
begin
  perform app_private.require_service_role();
  return coalesce((
    select pg_catalog.jsonb_agg(
             pg_catalog.jsonb_build_object('id', w.id, 'country', w.country, 'number', w.vat_number, 'status', w.status, 'alert_pending', w.alert_pending,
                                           'due_for_check', (w.attempted_at is null or w.attempted_at < pg_catalog.now() - interval '20 hours'),
                                           'alert', case when w.alert_pending then app_private.vies_watch_context(w.id) end)
             order by w.id)
      from (
        select x.* from public.vies_watches x
          join public.entities e on e.id = x.entity_id
         where x.removed_at is null
           and (p_after is null or x.id > p_after)
           and x.status is distinct from 'rejected'
           and (x.alert_pending or x.attempted_at is null or x.attempted_at < pg_catalog.now() - interval '20 hours')
           and coalesce(app_private.plan_allows(e.billing_owner_id, 'vigilancia_vies'), false)
         order by x.id
         limit v_limit
      ) w
  ), '[]'::jsonb);
end $$;

-- Anota un resultado CONCLUYENTE: 'active', 'not_active' o 'rejected' (el VIES rechaza la forma del número). «No disponible» no se anota. La
-- primera comprobación fija el estado sin avisar (no hay estado anterior); un cambio entre 'active' y 'not_active' guarda el anterior, deja el
-- aviso pendiente y escribe una fila de historial; 'rejected' se anota (con su fila de historial) pero nunca avisa. La hora es la del servidor.
create or replace function public.vies_watch_record(p_id uuid, p_status text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  w public.vies_watches%rowtype;
  v_changed boolean;
  v_first boolean;
  v_alert boolean;
begin
  perform app_private.require_service_role();
  if p_status is null or p_status not in ('active', 'not_active', 'rejected') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  select * into w from public.vies_watches x where x.id = p_id and x.removed_at is null for update;
  if not found then
    return pg_catalog.jsonb_build_object('found', false);
  end if;
  v_first := w.status is null;
  v_changed := not v_first and w.status is distinct from p_status;
  v_alert := v_changed and p_status in ('active', 'not_active') and w.status in ('active', 'not_active');
  update public.vies_watches x set
    status = p_status,
    checked_at = pg_catalog.now(),
    attempted_at = pg_catalog.now(),
    status_changed_at = case when v_first or v_changed then pg_catalog.now() else x.status_changed_at end,
    previous_status = case when v_changed and w.status in ('active', 'not_active') then w.status else x.previous_status end,
    alert_pending = case when v_alert then true else x.alert_pending end
  where x.id = p_id;
  if v_first or v_changed then
    insert into public.vies_watch_checks (watch_id, status) values (p_id, p_status);
  end if;
  return pg_catalog.jsonb_build_object('found', true, 'first', v_first, 'changed', v_alert,
                                       'alert', case when v_alert then app_private.vies_watch_context(p_id) end);
end $$;

-- El aviso ya se entregó (o se descartó por antiguo): se deja de reintentar.
create or replace function public.vies_watch_ack(p_id uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_n integer;
begin
  perform app_private.require_service_role();
  update public.vies_watches w set alert_pending = false where w.id = p_id and w.alert_pending;
  get diagnostics v_n = row_count;
  return v_n > 0;
end $$;

-- Conservación: 30 días desde que la persona quitó un número que ya tenía estado. El historial se va con él (cascada). Borrar la empresa o la
-- cuenta ya lo borra todo por la clave foránea.
create or replace function public.vies_watch_purge() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v integer;
begin
  perform app_private.require_service_role();
  delete from public.vies_watches w where w.removed_at is not null and w.removed_at < pg_catalog.now() - interval '30 days';
  get diagnostics v = row_count;
  return v;
end $$;

revoke all on function app_private.vies_vat_format_ok(text, text), app_private.vies_watch_context(uuid), app_private.feature_min_plan(text),
  public.vies_watch_add(uuid, text, text, text), public.vies_watch_remove(uuid, uuid),
  public.vies_watch_due(uuid, integer), public.vies_watch_record(uuid, text), public.vies_watch_ack(uuid), public.vies_watch_purge()
  from public, anon, authenticated, service_role;
grant execute on function public.vies_watch_add(uuid, text, text, text), public.vies_watch_remove(uuid, uuid) to authenticated;
grant execute on function public.vies_watch_due(uuid, integer), public.vies_watch_record(uuid, text), public.vies_watch_ack(uuid), public.vies_watch_purge() to service_role;
