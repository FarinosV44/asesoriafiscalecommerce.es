-- =====================================================================
-- Reversión de supabase/migrations/20261207100000_calendar.sql (unidad D6, calendario)
--
-- SOLO para un proyecto sin datos reales: BORRA los enlaces .ics y el idioma de los recordatorios. No toca `email_log` (el tipo
-- 'deadline_reminder' es de D1) ni nada más del dominio de D1.
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL, después de una
-- copia de seguridad, y se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar.
-- Se revierte ANTES que la de D1 (depende de entity_members y deadline_alert_prefs). Probada en PGlite:
-- tests/unit/calendar-migration.test.ts y app-domain-migration.test.ts (reversión de todas en orden inverso).
-- =====================================================================
begin;
drop function if exists public.deadline_reminder_sources(uuid, integer);
drop function if exists public.calendar_feed_resolve(text);
drop function if exists app_private.calendar_bundle(uuid);
drop table if exists public.calendar_feed_tokens;
alter table public.country_registrations drop constraint if exists reg_date_range;
alter table public.custom_deadlines drop constraint if exists custom_deadlines_due_range;
alter table public.custom_deadlines drop constraint if exists custom_deadlines_title_plain;
drop function if exists app_private.calendar_feed_tokens_rotated();
alter table public.deadline_alert_prefs drop column if exists lang;
commit;
