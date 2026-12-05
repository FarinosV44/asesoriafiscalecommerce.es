-- =====================================================================
-- Reversión de supabase/migrations/20261206090000_terms.sql
--
-- Quita la RPC accept_terms, el historial terms_acceptances, las tres columnas de aceptación de profiles y la función de versión
-- vigente, y devuelve handle_new_user y clear_privacy_on_identity_change a la definición de los cimientos (solo política de
-- privacidad). Los datos de aceptación de las condiciones SE PIERDEN: expórtalos antes si hacen falta como prueba. No está en
-- supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL del proyecto y se borra la fila de
-- la migración de supabase_migrations.schema_migrations si se va a volver a aplicar.
-- Probada en PGlite: tests/unit/terms-migration.test.ts (aplicar, revertir y volver a aplicar).
-- =====================================================================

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

drop table if exists public.terms_acceptances;
drop function if exists app_private.terms_acceptances_append_only();
alter table public.profiles
  drop constraint if exists terms_acceptance_complete,
  drop column if exists terms_version,
  drop column if exists terms_accepted_at,
  drop column if exists business_declared_at;
drop function if exists app_private.current_terms_version();
