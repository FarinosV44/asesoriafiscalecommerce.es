-- =====================================================================
-- European Commerce Compliance · gestor de cuenta dedicado del plan Empresa (unidad CONTROL-INCLUDED, D-081; docs/APP-DESIGN.md §2.16)
--
-- «Interlocutor dedicado» (empresa.contact): el personal asigna, por empresa, un gestor de cuenta (una persona de `staff`) y el cliente
-- lo ve en Inicio y en /app/servicios/ si su plan efectivo es Empresa. NO aplicada en ningún proyecto. Va después de
-- 20261207180000 (R1) y de las pendientes de D8. Depende de 20261203220000_foundations.sql (staff, admin_audit_log, require_service_role),
-- 20261203230000_app_domain.sql (entities, can_access_entity, assert_admin), 20261204100000_billing.sql (account_plan) y
-- 20261207120000_app_entitlements.sql (feature_min_plan). Reversión: supabase/rollback/20261207200000_account_manager.down.sql
--
-- Qué añade:
--  1. public.entity_account_managers (entity_id PK, staff_user_id, assigned_by, assigned_at): un gestor por empresa. RLS activada SIN
--     políticas, sin ningún privilegio para anon ni authenticated (ni lectura): el cliente solo lee por entity_account_manager(). Solo
--     service_role la lee (listados del panel); se escribe únicamente con admin_set_account_manager.
--  2. public.admin_set_account_manager(p_admin, p_admin_email, p_entity, p_staff): fija o quita (p_staff null) el gestor. Solo
--     service_role, administrador activo; el gestor ha de ser personal ACTIVO con rol admin o professional; la empresa ha de existir.
--     Audita (account_manager.set / account_manager.clear) en la misma transacción, con metadatos (ids), nunca nombres ni correos.
--  3. public.entity_account_manager(p_entity): «Tu gestor de cuenta» para el cliente, como entity_contacts: solo nombre visible y
--     credencial verificada del personal ACTIVO asignado, con sesión no anónima, segundo factor y acceso a la empresa. No devuelve
--     teléfono ni correo personales: el perfil de personal no tiene canal de contacto propio y no se inventa ninguno.
--  4. public.admin_empresa_without_manager(p_admin, p_limit): empresas cuyo propietario de facturación tiene el plan Empresa
--     (account_plan) y aún sin gestor, para el aviso del panel. Solo service_role y administrador activo.
--  5. app_private.feature_min_plan con la función nueva 'grupo' (vista de grupo /app/grupo/, plan Empresa), espejo de FEATURE_MIN_PLAN.
--
-- Mismos principios que 20261203220000_foundations.sql: SECURITY DEFINER con search_path vacío (todo con esquema), REVOKE propio
-- y nada concedido a anon.
-- =====================================================================

create table public.entity_account_managers (
  entity_id uuid primary key references public.entities (id) on delete cascade,
  -- Si la persona sale del personal, la fila se va con ella y la empresa vuelve a quedar sin gestor (el panel la marca).
  staff_user_id uuid not null references public.staff (user_id) on delete cascade,
  assigned_by uuid not null,
  assigned_at timestamptz not null default now()
);
create index entity_account_managers_staff_idx on public.entity_account_managers (staff_user_id);

alter table public.entity_account_managers enable row level security;
revoke all on public.entity_account_managers from public, anon, authenticated, service_role;
grant select on public.entity_account_managers to service_role;

-- Aceptación vigente de las condiciones (LEGAL-2, 20261206170000_terms.sql): la convención del repositorio pone las tres políticas RESTRICTIVAS
-- en toda tabla pública nueva. Aquí el cliente no tiene ningún privilegio ni política permisiva, así que no cambian nada hoy; quedan por si
-- un cambio futuro le diera escritura (tests/unit/terms-migration.test.ts las exige en toda migración que cree una tabla pública).
create policy terms_required_insert on public.entity_account_managers as restrictive for insert to authenticated
  with check ((select app_private.terms_ok()));
create policy terms_required_update on public.entity_account_managers as restrictive for update to authenticated
  using ((select app_private.terms_ok())) with check ((select app_private.terms_ok()));
create policy terms_required_delete on public.entity_account_managers as restrictive for delete to authenticated
  using ((select app_private.terms_ok()));

create or replace function public.admin_set_account_manager(p_admin uuid, p_admin_email text, p_entity uuid, p_staff uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_before uuid;
begin
  perform app_private.require_service_role();
  perform app_private.assert_admin(p_admin);
  if p_entity is null or not exists (select 1 from public.entities e where e.id = p_entity) then
    return false;
  end if;
  select m.staff_user_id into v_before from public.entity_account_managers m where m.entity_id = p_entity for update;
  if p_staff is null then
    delete from public.entity_account_managers m where m.entity_id = p_entity;
    if v_before is not null then
      insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
      values (p_admin, left(p_admin_email, 320), 'account_manager.clear', '/admin/gestion/', p_entity::text,
              jsonb_build_object('from', v_before));
    end if;
    return true;
  end if;
  if not exists (select 1 from public.staff s where s.user_id = p_staff and s.active and s.role in ('admin', 'professional')) then
    raise exception 'account_manager_not_staff' using errcode = '22023';
  end if;
  insert into public.entity_account_managers (entity_id, staff_user_id, assigned_by)
  values (p_entity, p_staff, p_admin)
  on conflict (entity_id) do update set staff_user_id = excluded.staff_user_id, assigned_by = excluded.assigned_by, assigned_at = now();
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'account_manager.set', '/admin/gestion/', p_entity::text,
          jsonb_build_object('from', v_before, 'to', p_staff));
  return true;
end $$;

create or replace function public.entity_account_manager(p_entity uuid) returns table (display_name text, verified_credentials text)
language sql stable security definer set search_path = '' as $$
  select s.display_name, s.verified_credentials
    from public.entity_account_managers m join public.staff s on s.user_id = m.staff_user_id
   where m.entity_id = p_entity and s.active and s.role in ('admin', 'professional')
     and app_private.not_anonymous() and app_private.mfa_ok() and app_private.can_access_entity(p_entity)
$$;

create or replace function public.admin_empresa_without_manager(p_admin uuid, p_limit integer default 50)
returns table (entity_id uuid, legal_name text, billing_owner_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.require_service_role();
  perform app_private.assert_admin(p_admin);
  return query
    select e.id, e.legal_name, e.billing_owner_id
      from public.entities e
     where not exists (
             select 1 from public.entity_account_managers m join public.staff s on s.user_id = m.staff_user_id
              where m.entity_id = e.id and s.active and s.role in ('admin', 'professional'))
       and app_private.account_plan(e.billing_owner_id) = 'empresa'
     order by e.created_at, e.id
     limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

revoke all on function public.admin_set_account_manager(uuid, text, uuid, uuid), public.admin_empresa_without_manager(uuid, integer),
  public.entity_account_manager(uuid) from public, anon, authenticated;
grant execute on function public.admin_set_account_manager(uuid, text, uuid, uuid), public.admin_empresa_without_manager(uuid, integer) to service_role;
grant execute on function public.entity_account_manager(uuid) to authenticated;

-- Quién concede Control (revisión de seguridad de CONTROL-INCLUDED, M1). `includes_app` de un encargo da el plan Control a toda la cuenta del
-- propietario mientras esté activo, y hasta ahora la auditoría no decía quién lo puso ni cuándo cambió. Se redefinen las dos funciones de
-- app_domain (cuerpos idénticos salvo lo marcado «M1»; mismas firmas, así que los privilegios se conservan):
--   - admin_engagement_create: la fila `engagement.create` lleva también `includes_app`.
--   - admin_engagement_update: si el parche cambia `includes_app`, una fila propia `engagement.app_toggle` con el valor anterior y el nuevo
--     y el estado del encargo (el cambio solo concede Control cuando el encargo está activo). Solo booleanos y estado, nunca texto libre.
-- La reversión (supabase/rollback/20261207200000_account_manager.down.sql) restaura las dos funciones tal como estaban en app_domain.
create or replace function public.admin_engagement_create(
  p_admin uuid, p_admin_email text, p_entity uuid, p_scopes text[], p_countries text[], p_mode text,
  p_collaborator_names text[], p_includes_app boolean, p_advisory_request_id uuid
) returns table (id uuid, reference text)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_year text := to_char(now() at time zone 'Europe/Madrid', 'YYYY');
  v_n integer;
  v_ref text;
  v_id uuid;
begin
  perform app_private.require_service_role();
  perform app_private.assert_admin(p_admin);
  if p_includes_app is null then
    raise exception 'engagement_includes_app_required' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('engagements:reference', 7120));
  select coalesce(max(split_part(e.reference, '-', 4)::integer), 0) + 1 into v_n
    from public.engagements e where e.reference like 'ECC-E-' || v_year || '-%';
  v_ref := 'ECC-E-' || v_year || '-' || lpad(v_n::text, 4, '0');
  insert into public.engagements (entity_id, reference, advisory_request_id, scopes, countries, mode, collaborator_names, includes_app)
  values (p_entity, v_ref, p_advisory_request_id, p_scopes, coalesce(p_countries, '{}'), p_mode, coalesce(p_collaborator_names, '{}'),
          p_includes_app)
  returning engagements.id into v_id;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'engagement.create', '/admin/encargos/' || v_id::text || '/', v_id::text,
          jsonb_build_object('entity', p_entity, 'scopes', to_jsonb(p_scopes), 'mode', p_mode, 'includes_app', p_includes_app)); -- M1
  return query select v_id, v_ref;
end $$;

create or replace function public.admin_engagement_update(p_admin uuid, p_admin_email text, p_id uuid, p_patch jsonb) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_status text;
  v_app_before boolean; -- M1
  v_keys text[];
  p jsonb := coalesce(p_patch, '{}'::jsonb);
begin
  perform app_private.require_service_role();
  perform app_private.assert_admin(p_admin);
  if jsonb_typeof(p) <> 'object' then
    raise exception 'engagement_patch_invalid' using errcode = '22023';
  end if;
  select array_agg(k order by k) into v_keys from jsonb_object_keys(p) k;
  if exists (select 1 from unnest(coalesce(v_keys, '{}')) k where k not in (
       'scopes', 'countries', 'mode', 'collaborator_names', 'includes_app', 'conflict_checked_at', 'kyc_completed_at',
       'engagement_letter_signed_at', 'mandate_signed_at', 'starts_on', 'ends_on', 'recurring_fee_cents', 'recurring_unit',
       'payment_link')) then
    raise exception 'engagement_patch_invalid' using errcode = '22023';
  end if;
  select e.status, e.includes_app into v_status, v_app_before from public.engagements e where e.id = p_id for update; -- M1
  if v_status is null then
    return false;
  end if;
  if v_status in ('ended', 'declined', 'cancelled') then
    raise exception 'engagement_closed' using errcode = 'P0001';
  end if;
  update public.engagements e set
    scopes = case when p ? 'scopes' then array(select jsonb_array_elements_text(p -> 'scopes')) else e.scopes end,
    countries = case when p ? 'countries' then array(select jsonb_array_elements_text(p -> 'countries')) else e.countries end,
    mode = case when p ? 'mode' then p ->> 'mode' else e.mode end,
    collaborator_names = case when p ? 'collaborator_names' then array(select jsonb_array_elements_text(p -> 'collaborator_names')) else e.collaborator_names end,
    includes_app = case when p ? 'includes_app' then (p ->> 'includes_app')::boolean else e.includes_app end,
    conflict_checked_at = case when p ? 'conflict_checked_at' then (p ->> 'conflict_checked_at')::timestamptz else e.conflict_checked_at end,
    kyc_completed_at = case when p ? 'kyc_completed_at' then (p ->> 'kyc_completed_at')::timestamptz else e.kyc_completed_at end,
    engagement_letter_signed_at = case when p ? 'engagement_letter_signed_at' then (p ->> 'engagement_letter_signed_at')::timestamptz else e.engagement_letter_signed_at end,
    mandate_signed_at = case when p ? 'mandate_signed_at' then (p ->> 'mandate_signed_at')::timestamptz else e.mandate_signed_at end,
    starts_on = case when p ? 'starts_on' then (p ->> 'starts_on')::date else e.starts_on end,
    ends_on = case when p ? 'ends_on' then (p ->> 'ends_on')::date else e.ends_on end,
    recurring_fee_cents = case when p ? 'recurring_fee_cents' then (p ->> 'recurring_fee_cents')::integer else e.recurring_fee_cents end,
    recurring_unit = case when p ? 'recurring_unit' then p ->> 'recurring_unit' else e.recurring_unit end,
    payment_link = case when p ? 'payment_link' then nullif(btrim(p ->> 'payment_link'), '') else e.payment_link end
  where e.id = p_id;
  -- Solo metadatos: qué claves cambiaron, nunca los valores (enlace de pago, cuota).
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'engagement.update', '/admin/encargos/' || p_id::text || '/', p_id::text,
          jsonb_build_object('keys', to_jsonb(coalesce(v_keys, '{}'))));
  -- M1: quién concedió o quitó Control por encargo. Solo si el parche cambia de verdad el valor.
  if p ? 'includes_app' and (p ->> 'includes_app')::boolean is distinct from v_app_before then
    insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
    values (p_admin, left(p_admin_email, 320), 'engagement.app_toggle', '/admin/encargos/' || p_id::text || '/', p_id::text,
            jsonb_build_object('from', v_app_before, 'to', (p ->> 'includes_app')::boolean, 'status', v_status));
  end if;
  return true;
end $$;

-- Plan mínimo de cada función (D3) con 'grupo' (vista de grupo, plan Empresa). Misma lista que FEATURE_MIN_PLAN en src/content/plan-limits.ts.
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
    when 'api_privada' then 'empresa'
    when 'grupo' then 'empresa'
  end
$$;
