-- =====================================================================
-- Reversión de supabase/migrations/20261205120000_admin.sql
--
-- Quita las funciones del backoffice (suscripciones y expedientes) y la columna staff.totp_factor_id (el vínculo con el factor TOTP, que se pierde: al reaplicar hay que volver a vincularlo). No toca más tablas ni datos. No está
-- en supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL del proyecto y se borra
-- la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar.
-- Probada en PGlite: tests/unit/admin-migration.test.ts (aplicar, revertir y volver a aplicar).
-- =====================================================================

drop function if exists public.admin_list_subscriptions(text, text, timestamptz, uuid, integer);
drop function if exists public.admin_list_cases(text, text, timestamptz, uuid, integer);
drop function if exists public.admin_case_detail(uuid);
drop function if exists public.admin_reply_case(uuid, uuid, text, text, text);
drop function if exists public.admin_set_case_status(uuid, uuid, text, text);
drop function if exists public.admin_assign_case(uuid, uuid, text, uuid);
drop function if exists public.admin_list_staff();
drop function if exists public.admin_mark_message_emailed(uuid, uuid, text);
drop function if exists app_private.assert_active_admin(uuid);
-- Quita la columna del factor vinculado: tras revertir, la guarda de /admin (que la lee) deniega a todos hasta reaplicar.
alter table public.staff drop column if exists totp_factor_id;
