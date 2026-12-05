-- =====================================================================
-- Reversión de supabase/migrations/20261205130000_cron.sql
--
-- Borra las dos funciones de la concesión y su tabla (solo contiene reservas con caducidad: no hay datos que conservar).
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL del proyecto y
-- se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar.
-- Probada en PGlite: tests/unit/cron-migration.test.ts.
-- =====================================================================

drop function if exists public.cron_lease_acquire(text, integer, uuid);
drop function if exists public.cron_lease_release(text, uuid);
drop table if exists app_private.cron_runs;
