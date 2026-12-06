-- =====================================================================
-- European Commerce Compliance · gestor de cuenta dedicado del plan Empresa (unidad CONTROL-INCLUDED, D-078; docs/APP-DESIGN.md §2.16)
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
   where m.entity_id = p_entity and s.active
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
     where not exists (select 1 from public.entity_account_managers m where m.entity_id = e.id)
       and app_private.account_plan(e.billing_owner_id) = 'empresa'
     order by e.created_at, e.id
     limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

revoke all on function public.admin_set_account_manager(uuid, text, uuid, uuid), public.admin_empresa_without_manager(uuid, integer),
  public.entity_account_manager(uuid) from public, anon, authenticated;
grant execute on function public.admin_set_account_manager(uuid, text, uuid, uuid), public.admin_empresa_without_manager(uuid, integer) to service_role;
grant execute on function public.entity_account_manager(uuid) to authenticated;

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
