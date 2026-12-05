-- =====================================================================
-- Reversión de supabase/migrations/20261205140000_subscription_events.sql
--
-- Borra la función del admin y la tabla de eventos de suscripción (motivos de baja incluidos: son datos de la propia
-- aplicación, sin obligación de conservarlos; exportar antes si se quieren). No está en supabase/migrations a propósito: el CLI
-- nunca la ejecuta. Se ejecuta a mano y se borra la fila de la migración de supabase_migrations.schema_migrations si se va a
-- volver a aplicar. Probada en PGlite: tests/unit/subscription-events-migration.test.ts.
-- =====================================================================

drop function if exists public.admin_list_cancellations(integer);
drop table if exists public.subscription_events;
alter table public.subscriptions drop column if exists cancel_at;
