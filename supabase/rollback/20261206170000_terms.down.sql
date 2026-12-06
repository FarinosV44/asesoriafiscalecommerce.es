-- =====================================================================
-- Reversión de supabase/migrations/20261206170000_terms.sql
--
-- Quita las políticas terms_required_*, app_private.terms_ok(), la RPC accept_terms, el historial terms_acceptances, las tres
-- columnas de aceptación de profiles y la función de versión vigente; devuelve create_entity, delete_entity y open_client_case a la
-- definición de 20261203230000_app_domain.sql (create_entity vuelve a exigir solo la política de privacidad) y handle_new_user y
-- clear_privacy_on_identity_change a la de 20261203220000_foundations.sql (el alta vuelve a registrar la política con la marca del
-- formulario). Los datos de aceptación de las condiciones SE PIERDEN: expórtalos antes si hacen falta como prueba.
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL del proyecto y se borra la
-- fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar. Como es la última migración que
-- toca estas funciones, se revierte ANTES que cualquier migración anterior.
-- Probada en PGlite: tests/unit/terms-migration.test.ts (aplicar, revertir, comparar el esquema y volver a aplicar).
-- =====================================================================

do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'cases', 'case_messages', 'entities', 'country_registrations', 'deadline_marks',
                           'custom_deadlines', 'sales_imports', 'oss_sales', 'documents', 'deadline_alert_prefs',
                           'epr_quantities', 'products']
  loop
    execute format('drop policy if exists terms_required_insert on public.%I', t);
    execute format('drop policy if exists terms_required_update on public.%I', t);
    execute format('drop policy if exists terms_required_delete on public.%I', t);
  end loop;
end $$;

-- RPC del cliente: definición de 20261203230000_app_domain.sql.
create or replace function public.create_entity(p_legal_name text, p_country text, p_vat_number text) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null or not app_private.not_anonymous() or not app_private.mfa_ok() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_uid and p.privacy_accepted_at is not null) then
    raise exception 'privacy_not_accepted' using errcode = '42501';
  end if;
  insert into public.entities (billing_owner_id, legal_name, country_of_establishment, vat_number)
  values (v_uid, btrim(coalesce(p_legal_name, '')), upper(btrim(coalesce(p_country, ''))),
          nullif(upper(regexp_replace(coalesce(p_vat_number, ''), '[[:space:].-]', '', 'g')), ''))
  returning id into v_id;
  insert into public.entity_members (entity_id, user_id, role) values (v_id, v_uid, 'owner');
  return v_id;
end $$;

create or replace function public.delete_entity(p_entity uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not app_private.not_anonymous() or not app_private.mfa_ok()
     or app_private.entity_role(p_entity) is distinct from 'owner' then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  perform 1 from public.entities e where e.id = p_entity for update;
  if exists (select 1 from public.engagements e where e.entity_id = p_entity) then
    raise exception 'entity_has_engagements' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.service_payments s where s.entity_id = p_entity) then
    raise exception 'entity_has_payments' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.cases c where c.entity_id = p_entity) then
    raise exception 'entity_has_cases' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.documents d where d.entity_id = p_entity) then
    raise exception 'entity_has_documents' using errcode = 'P0001';
  end if;
  delete from public.entities e where e.id = p_entity;
  return true;
end $$;

create or replace function public.open_client_case(p_entity uuid, p_service_id text, p_title text, p_body text) returns uuid
language plpgsql volatile security invoker set search_path = public, pg_temp as $$
declare
  v_case uuid;
begin
  if auth.uid() is null or not app_private.not_anonymous() then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if p_entity is null or not app_private.can_edit_entity(p_entity) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  insert into public.cases (client_id, entity_id, service_id, title) values (auth.uid(), p_entity, p_service_id, p_title) returning id into v_case;
  insert into public.case_messages (case_id, author_id, body) values (v_case, auth.uid(), p_body);
  return v_case;
end $$;

drop function if exists app_private.terms_ok();
drop function if exists public.accept_terms(text, boolean);

-- Las funciones de alta vuelven a la definición de 20261203220000_foundations.sql (antes de dejar caer lo que usan).
create or replace function app_private.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ok boolean := coalesce(new.raw_user_meta_data ->> 'privacy_accepted', '') = 'true'
              and (new.raw_user_meta_data ->> 'privacy_policy_version') is not distinct from app_private.current_privacy_version();
begin
  insert into public.profiles (id, privacy_accepted_at, privacy_policy_version)
  values (new.id, case when v_ok then now() end, case when v_ok then app_private.current_privacy_version() end)
  on conflict (id) do nothing;
  return new;
end $$;

create or replace function app_private.clear_privacy_on_identity_change() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old boolean := coalesce(old.raw_user_meta_data ->> 'privacy_accepted', '') = 'true';
  v_new boolean := coalesce(new.raw_user_meta_data ->> 'privacy_accepted', '') = 'true';
begin
  if (old.email_confirmed_at is null and new.email_confirmed_at is not null and not v_new) or (v_old and not v_new) then
    update public.profiles set privacy_accepted_at = null, privacy_policy_version = null where id = new.id;
  end if;
  return new;
end $$;

-- TEAM: team_require_user vuelve a la definición de 20261206120000_team.sql (sin terms_ok, que se borra abajo).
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

drop table if exists public.terms_acceptances;
drop function if exists app_private.terms_acceptances_append_only();
alter table public.profiles
  drop constraint if exists terms_acceptance_complete,
  drop column if exists terms_version,
  drop column if exists terms_accepted_at,
  drop column if exists business_declared_at;
drop function if exists app_private.current_terms_version();
