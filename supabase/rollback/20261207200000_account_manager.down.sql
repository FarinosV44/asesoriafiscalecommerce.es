-- =====================================================================
-- Reversión de supabase/migrations/20261207200000_account_manager.sql (gestor de cuenta del plan Empresa, D-081)
--
-- Quita la tabla de gestores asignados (SE PIERDEN las asignaciones: copia de seguridad antes si importan), las tres funciones nuevas, devuelve
-- admin_engagement_create y _update a la definición de app_domain (M1) y devuelve app_private.feature_min_plan a la lista de D3 (sin 'grupo': una función desconocida vuelve a ser un error). No toca `staff`
-- ni `entities`. No está en supabase/migrations a propósito: el CLI nunca la ejecuta; se lanza a mano en el editor SQL y se borra la
-- fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar. Idempotente.
-- Probada en PGlite: tests/unit/account-manager-migration.test.ts.
-- =====================================================================
begin;

drop function if exists public.admin_empresa_without_manager(uuid, integer);
drop function if exists public.entity_account_manager(uuid);
drop function if exists public.admin_set_account_manager(uuid, text, uuid, uuid);
drop table if exists public.entity_account_managers;

-- M1: las dos funciones de encargos vuelven EXACTAMENTE a la definición de 20261203230000_app_domain.sql (sin `includes_app` en la auditoría
-- de alta ni la fila `engagement.app_toggle`). Las filas de auditoría ya escritas se quedan: el registro es de solo anexado.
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
          jsonb_build_object('entity', p_entity, 'scopes', to_jsonb(p_scopes), 'mode', p_mode));
  return query select v_id, v_ref;
end $$;

-- Cambio de datos de un encargo no cerrado. p_patch solo admite las claves de la lista; las ausentes no cambian y un
-- null las vacía. El estado cambia solo con admin_engagement_transition.
create or replace function public.admin_engagement_update(p_admin uuid, p_admin_email text, p_id uuid, p_patch jsonb) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_status text;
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
  select e.status into v_status from public.engagements e where e.id = p_id for update;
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
  return true;
end $$;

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
  end
$$;

commit;
