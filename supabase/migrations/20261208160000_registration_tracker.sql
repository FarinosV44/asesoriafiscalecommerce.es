-- =====================================================================
-- European Commerce Compliance · seguimiento del alta de cada encargo y lista de documentos (D-095; docs/APP-DESIGN.md §1.2)
--
-- Qué añade (todo cuelga de `engagements`, el encargo de gestión; NO duplica `cases`, `documents` ni las notificaciones existentes):
--  1. public.registration_trackers (una fila por encargo): el tipo de empresa que decide la lista de documentos
--     (non_eu, eu o eu_with_nif). Se crea al primer cambio del personal; sin fila el cliente no ve seguimiento.
--  2. public.registration_phases: las siete fases del alta (documentos recibidos, NIF provisional, NIF definitivo, alta en IVA (036), ROI
--     solicitado, activo en VIES, listo para recibir stock) con estado (pending, done, not_applicable), fecha del hito y nota opcional del
--     equipo. `revision` sube con cada cambio real y sirve de clave de idempotencia del correo al cliente.
--  3. public.registration_checklist: estado por documento de la lista (pending, received, not_applicable). Los textos de cada documento
--     viven en src/server/registration/checklist-content.ts (el id es el contrato); aquí solo se guarda el estado.
--  4. email_log.kind admite `registration_phase` (aviso al cliente cuando el equipo cambia una fase). Se AÑADE al check vigente leyendo su
--     definición, como hizo 20261207160000_services.sql, para no pisar los tipos de otras unidades.
--
-- Seguridad: RLS activada; el cliente SOLO lee (owner y admin de la empresa, y nunca de un encargo en borrador: misma regla que
-- `engagements_select`); no tiene INSERT, UPDATE ni DELETE. El personal escribe únicamente con tres funciones SECURITY DEFINER con
-- search_path vacío, solo para service_role, que exigen administrador activo, auditan en la misma transacción (solo ids y estados, nunca la
-- nota) y rechazan un encargo cerrado o en borrador. El orden de las fases lo impone la base de datos (espejo de src/lib/registration/phases.ts):
-- una fase solo se completa si todas las anteriores están completas o no aplican, y solo se reabre si ninguna posterior lo está.
-- Mismas defensas que el resto: política RESTRICTIVA mfa_required y las tres terms_required_* (tests/unit/terms-migration.test.ts).
--
-- NO aplicada en ningún proyecto. Va después de 20261208120000. Reversión: supabase/rollback/20261208160000_registration_tracker.down.sql
-- =====================================================================

create or replace function app_private.registration_phase_ids() returns text[]
language sql immutable set search_path = '' as $$
  select array['documents_received', 'nif_provisional', 'nif_definitive', 'vat_registration', 'roi_requested', 'vies_active', 'ready_for_stock']::text[]
$$;

create table public.registration_trackers (
  engagement_id uuid primary key references public.engagements (id) on delete cascade,
  company_type text check (company_type in ('non_eu', 'eu', 'eu_with_nif')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger registration_trackers_updated before update on public.registration_trackers for each row execute function public.set_updated_at();

create table public.registration_phases (
  engagement_id uuid not null references public.registration_trackers (engagement_id) on delete cascade,
  phase text not null check (phase in ('documents_received', 'nif_provisional', 'nif_definitive', 'vat_registration', 'roi_requested', 'vies_active', 'ready_for_stock')),
  status text not null default 'pending' check (status in ('pending', 'done', 'not_applicable')),
  occurred_on date check (occurred_on is null or occurred_on between date '2000-01-01' and date '2100-12-31'),
  -- Nota del equipo que VE el cliente: una línea, sin caracteres de control ni de dirección de texto (mismo criterio que cases.title).
  note text check (note is null or (length(note) between 1 and 300 and note = btrim(note)
                   and note !~ '[\u0001-\u001f\u007f-\u009f\u200e\u200f\u061c\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]')),
  revision integer not null default 1 check (revision >= 1),
  -- Sin clave foránea: el dato sobrevive al borrado de la cuenta de quien lo puso (como admin_audit_log.admin_id).
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (engagement_id, phase),
  constraint registration_phase_done_has_date check ((status = 'done') = (occurred_on is not null)),
  constraint registration_phase_na_only check (status <> 'not_applicable' or phase in ('nif_provisional', 'nif_definitive', 'vat_registration', 'roi_requested'))
);

create table public.registration_checklist (
  engagement_id uuid not null references public.registration_trackers (engagement_id) on delete cascade,
  item text not null check (item ~ '^[a-z][a-z0-9_]{1,39}$'),
  status text not null default 'pending' check (status in ('pending', 'received', 'not_applicable')),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (engagement_id, item)
);

alter table public.registration_trackers enable row level security;
alter table public.registration_phases enable row level security;
alter table public.registration_checklist enable row level security;

-- Lectura: owner y admin de la empresa del encargo, nunca un borrador (la subconsulta pasa por la RLS de engagements, que dice lo mismo).
create policy registration_trackers_select on public.registration_trackers for select to authenticated
  using (exists (select 1 from public.engagements e
                  where e.id = engagement_id and e.status <> 'draft' and e.entity_id = any (array(select app_private.my_entity_ids('admin')))));
create policy registration_phases_select on public.registration_phases for select to authenticated
  using (exists (select 1 from public.engagements e
                  where e.id = engagement_id and e.status <> 'draft' and e.entity_id = any (array(select app_private.my_entity_ids('admin')))));
create policy registration_checklist_select on public.registration_checklist for select to authenticated
  using (exists (select 1 from public.engagements e
                  where e.id = engagement_id and e.status <> 'draft' and e.entity_id = any (array(select app_private.my_entity_ids('admin')))));

do $$
declare
  t text;
begin
  foreach t in array array['registration_trackers', 'registration_phases', 'registration_checklist']
  loop
    execute format('create policy mfa_required on public.%I as restrictive for all to authenticated'
                   ' using ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))'
                   ' with check ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))', t);
    -- El cliente no escribe (sin privilegios): las tres restrictivas de LEGAL-2 quedan por si un cambio futuro le diera escritura.
    execute format('create policy terms_required_insert on public.%I as restrictive for insert to authenticated with check ((select app_private.terms_ok()))', t);
    execute format('create policy terms_required_update on public.%I as restrictive for update to authenticated using ((select app_private.terms_ok())) with check ((select app_private.terms_ok()))', t);
    execute format('create policy terms_required_delete on public.%I as restrictive for delete to authenticated using ((select app_private.terms_ok()))', t);
  end loop;
end $$;

revoke all on public.registration_trackers, public.registration_phases, public.registration_checklist from public, anon, authenticated, service_role;
-- Privilegios por COLUMNA: el cliente no lee updated_by (quién del equipo hizo el cambio). La aplicación pide siempre columnas explícitas.
grant select (engagement_id, company_type, created_at, updated_at) on public.registration_trackers to authenticated;
grant select (engagement_id, phase, status, occurred_on, note, revision, updated_at) on public.registration_phases to authenticated;
grant select (engagement_id, item, status, updated_at) on public.registration_checklist to authenticated;
grant select on public.registration_trackers, public.registration_phases, public.registration_checklist to service_role;

-- email_log.kind: se añade `registration_phase` sin reescribir la lista (otras unidades amplían el mismo check).
do $$
declare
  v_def text;
begin
  select pg_get_constraintdef(c.oid) into v_def
    from pg_constraint c where c.conrelid = 'public.email_log'::regclass and c.conname = 'email_log_kind_check';
  if v_def is null then
    raise exception 'email_log_kind_check no existe';
  end if;
  if position('registration_phase' in v_def) = 0 then
    v_def := replace(v_def, 'ARRAY[', 'ARRAY[''registration_phase''::text, ');
    alter table public.email_log drop constraint email_log_kind_check;
    execute format('alter table public.email_log add constraint email_log_kind_check %s', v_def);
  end if;
end $$;

-- =====================================================================
-- Escritura del personal (solo service_role, administrador activo, auditoría en la misma transacción)
-- =====================================================================

-- Tipo de empresa del encargo (decide la lista de documentos). p_type null lo quita. Devuelve si cambió algo.
create or replace function public.admin_registration_type_set(p_admin uuid, p_admin_email text, p_engagement uuid, p_type text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_status text;
  v_before text;
begin
  perform app_private.require_service_role();
  perform app_private.assert_admin(p_admin);
  if p_type is not null and p_type not in ('non_eu', 'eu', 'eu_with_nif') then
    raise exception 'registration_type_invalid' using errcode = '22023';
  end if;
  select e.status into v_status from public.engagements e where e.id = p_engagement for share;
  if v_status is null then
    raise exception 'registration_engagement_missing' using errcode = 'P0001';
  end if;
  if v_status = 'draft' then
    raise exception 'registration_engagement_draft' using errcode = 'P0001';
  end if;
  if v_status in ('ended', 'declined', 'cancelled') then
    raise exception 'engagement_closed' using errcode = 'P0001';
  end if;
  insert into public.registration_trackers (engagement_id) values (p_engagement) on conflict (engagement_id) do nothing;
  select t.company_type into v_before from public.registration_trackers t where t.engagement_id = p_engagement for update;
  if v_before is not distinct from p_type then
    return false;
  end if;
  update public.registration_trackers t set company_type = p_type where t.engagement_id = p_engagement;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'registration.type', '/admin/gestion/' || p_engagement::text || '/', p_engagement::text,
          jsonb_build_object('from', v_before, 'to', p_type));
  return true;
end $$;

-- Una fase del alta. `done` exige fecha (no futura, hora de Madrid); `not_applicable` solo en las fases que pueden no aplicar. Orden: ver cabecera.
-- Devuelve si hubo cambio real, la revisión de la fase y si CAMBIÓ EL ESTADO (no solo la fecha o la nota): el correo al cliente solo sale
-- si o_status_changed. Poner «pendiente» una fase sin fila no hace nada.
create or replace function public.admin_registration_phase_set(
  p_admin uuid, p_admin_email text, p_engagement uuid, p_phase text, p_status text, p_on date, p_note text
) returns table (o_changed boolean, o_revision integer, o_status_changed boolean)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ids text[] := app_private.registration_phase_ids();
  v_idx integer := array_position(app_private.registration_phase_ids(), p_phase);
  v_eng_status text;
  v_old public.registration_phases%rowtype;
  v_today date := (now() at time zone 'Europe/Madrid')::date;
  v_note text := nullif(btrim(p_note), '');
  v_on date;
  v_open integer;
  v_rev integer;
begin
  perform app_private.require_service_role();
  perform app_private.assert_admin(p_admin);
  if v_idx is null or p_status is null or p_status not in ('pending', 'done', 'not_applicable') then
    raise exception 'registration_phase_invalid' using errcode = '22023';
  end if;
  if v_note is not null and length(v_note) > 300 then
    raise exception 'registration_note_invalid' using errcode = '22023';
  end if;
  v_on := case when p_status = 'done' then p_on else null end;
  if p_status = 'done' and (v_on is null or v_on > v_today or v_on < date '2000-01-01') then
    raise exception 'registration_phase_date' using errcode = 'P0001';
  end if;
  if p_status = 'not_applicable' and p_phase not in ('nif_provisional', 'nif_definitive', 'vat_registration', 'roi_requested') then
    raise exception 'registration_phase_na' using errcode = 'P0001';
  end if;
  select e.status into v_eng_status from public.engagements e where e.id = p_engagement for share;
  if v_eng_status is null then
    raise exception 'registration_engagement_missing' using errcode = 'P0001';
  end if;
  if v_eng_status = 'draft' then
    raise exception 'registration_engagement_draft' using errcode = 'P0001';
  end if;
  if v_eng_status in ('ended', 'declined', 'cancelled') then
    raise exception 'engagement_closed' using errcode = 'P0001';
  end if;
  insert into public.registration_trackers (engagement_id) values (p_engagement) on conflict (engagement_id) do nothing;
  -- Bloqueo del seguimiento: dos cambios a la vez del mismo encargo se ordenan y cada uno ve el estado del anterior.
  perform 1 from public.registration_trackers t where t.engagement_id = p_engagement for update;
  if p_status in ('done', 'not_applicable') then
    select count(*) into v_open
      from unnest(v_ids[1:v_idx - 1]) as q (ph)
     where not exists (select 1 from public.registration_phases r
                        where r.engagement_id = p_engagement and r.phase = q.ph and r.status in ('done', 'not_applicable'));
    if v_open > 0 then
      raise exception 'registration_phase_order' using errcode = 'P0001';
    end if;
  else
    select count(*) into v_open
      from public.registration_phases r
     where r.engagement_id = p_engagement and r.status in ('done', 'not_applicable')
       and array_position(v_ids, r.phase) > v_idx;
    if v_open > 0 then
      raise exception 'registration_phase_reopen' using errcode = 'P0001';
    end if;
  end if;
  -- Cronología: una fase hecha no puede tener una fecha anterior a la de una fase anterior hecha ni posterior a la de una posterior hecha.
  if p_status = 'done' and exists (
       select 1 from public.registration_phases r
        where r.engagement_id = p_engagement and r.status = 'done' and r.phase <> p_phase
          and ((array_position(v_ids, r.phase) < v_idx and r.occurred_on > v_on) or (array_position(v_ids, r.phase) > v_idx and r.occurred_on < v_on))) then
    raise exception 'registration_phase_date_order' using errcode = 'P0001';
  end if;
  select * into v_old from public.registration_phases r where r.engagement_id = p_engagement and r.phase = p_phase;
  if found and v_old.status = p_status and v_old.occurred_on is not distinct from v_on and v_old.note is not distinct from v_note then
    return query select false, v_old.revision, false;
    return;
  end if;
  if not found and p_status = 'pending' and v_note is null then
    return query select false, 0, false;
    return;
  end if;
  v_rev := coalesce(v_old.revision, 0) + 1;
  insert into public.registration_phases (engagement_id, phase, status, occurred_on, note, revision, updated_by)
  values (p_engagement, p_phase, p_status, v_on, v_note, v_rev, p_admin)
  on conflict (engagement_id, phase) do update
    set status = excluded.status, occurred_on = excluded.occurred_on, note = excluded.note, revision = excluded.revision,
        updated_by = excluded.updated_by, updated_at = now();
  -- Solo ids y estados: nunca la nota (la ve el cliente, pero no tiene por qué quedar copiada en la auditoría).
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'registration.phase', '/admin/gestion/' || p_engagement::text || '/', p_engagement::text,
          jsonb_build_object('phase', p_phase, 'from', coalesce(v_old.status, 'pending'), 'to', p_status));
  return query select true, v_rev, coalesce(v_old.status, 'pending') <> p_status;
end $$;

-- Estado de un documento de la lista. El id de documento lo valida la aplicación contra su contenido; aquí solo su forma.
create or replace function public.admin_registration_item_set(p_admin uuid, p_admin_email text, p_engagement uuid, p_item text, p_status text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_eng_status text;
  v_before text;
begin
  perform app_private.require_service_role();
  perform app_private.assert_admin(p_admin);
  if p_item is null or p_item !~ '^[a-z][a-z0-9_]{1,39}$' or p_status is null or p_status not in ('pending', 'received', 'not_applicable') then
    raise exception 'registration_item_invalid' using errcode = '22023';
  end if;
  select e.status into v_eng_status from public.engagements e where e.id = p_engagement for share;
  if v_eng_status is null then
    raise exception 'registration_engagement_missing' using errcode = 'P0001';
  end if;
  if v_eng_status = 'draft' then
    raise exception 'registration_engagement_draft' using errcode = 'P0001';
  end if;
  if v_eng_status in ('ended', 'declined', 'cancelled') then
    raise exception 'engagement_closed' using errcode = 'P0001';
  end if;
  insert into public.registration_trackers (engagement_id) values (p_engagement) on conflict (engagement_id) do nothing;
  perform 1 from public.registration_trackers t where t.engagement_id = p_engagement for update;
  select c.status into v_before from public.registration_checklist c where c.engagement_id = p_engagement and c.item = p_item;
  if coalesce(v_before, 'pending') = p_status then
    return false;
  end if;
  insert into public.registration_checklist (engagement_id, item, status, updated_by)
  values (p_engagement, p_item, p_status, p_admin)
  on conflict (engagement_id, item) do update set status = excluded.status, updated_by = excluded.updated_by, updated_at = now();
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'registration.item', '/admin/gestion/' || p_engagement::text || '/', p_engagement::text,
          jsonb_build_object('item', p_item, 'from', coalesce(v_before, 'pending'), 'to', p_status));
  return true;
end $$;

revoke all on function app_private.registration_phase_ids() from public, anon, authenticated;
revoke all on function public.admin_registration_type_set(uuid, text, uuid, text), public.admin_registration_phase_set(uuid, text, uuid, text, text, date, text),
  public.admin_registration_item_set(uuid, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.admin_registration_type_set(uuid, text, uuid, text), public.admin_registration_phase_set(uuid, text, uuid, text, text, date, text),
  public.admin_registration_item_set(uuid, text, uuid, text, text) to service_role;
