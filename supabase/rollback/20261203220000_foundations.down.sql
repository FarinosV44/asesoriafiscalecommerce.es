-- =====================================================================
-- Reversión de supabase/migrations/20261203220000_foundations.sql
--
-- SOLO para un proyecto sin datos reales (p. ej. si la migración se aplicó en un proyecto equivocado o hay que rehacerla
-- antes de abrir la plataforma): BORRA todas las tablas de los cimientos y sus datos. No está en supabase/migrations a
-- propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL del proyecto, después de una copia de seguridad,
-- y se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar.
--
-- Deliberadamente NO restaura los privilegios por defecto de Supabase (ALL a anon/authenticated sobre lo nuevo de
-- "public") ni el EXECUTE global para PUBLIC en funciones nuevas: dejarlos endurecidos es más seguro y la migración los
-- vuelve a fijar igual.
-- Probada en PGlite: tests/unit/foundations-migration.test.ts (aplicar, revertir y volver a aplicar).
-- =====================================================================

drop trigger if exists on_auth_user_created on auth.users;
drop trigger if exists on_auth_user_identity_change on auth.users;

drop table if exists public.case_messages, public.cases, public.email_log, public.usage_counters, public.subscriptions,
  public.stripe_webhook_events, public.advisory_requests, public.admin_backup_attempts, public.admin_audit_log,
  public.profiles, public.staff cascade;

drop function if exists public.set_marketing_consent(boolean);
drop function if exists public.accept_privacy_policy(text);
drop function if exists public.open_client_case(text, text, text);
drop function if exists public.claim_stripe_event(text, text, timestamptz, text, text);
drop function if exists public.email_log_claim(uuid, text, text, integer, text[], integer, integer);
drop function if exists public.email_log_purge();
drop function if exists public.admin_backup_reserve(uuid);
drop function if exists public.admin_backup_clear(uuid);
drop function if exists public.advisory_requests_purge();
drop function if exists public.advisory_request_create(text, text, text, text, text, text, text, text, text, text, text, integer);
drop function if exists public.advisory_ack_claim(uuid, text, integer, integer);
drop function if exists public.admin_list_advisory_requests(text, text, timestamptz, uuid, integer);
drop function if exists public.admin_advisory_request_detail(uuid);
drop function if exists public.admin_update_advisory_request(uuid, uuid, text, text, text, text);
drop function if exists public.admin_overview();
drop function if exists public.admin_list_users(text, text, timestamptz, uuid, integer);
drop function if exists public.admin_user_detail(uuid);
drop function if exists public.set_updated_at();

drop schema if exists app_private cascade;
