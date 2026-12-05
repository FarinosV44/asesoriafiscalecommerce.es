-- =====================================================================
-- Reversión de supabase/migrations/20261207100000_calendar.sql (unidad D6, calendario)
--
-- SOLO para un proyecto sin datos reales: BORRA los enlaces .ics, el idioma de los recordatorios y los registros de envío de
-- tipo 'deadline_reminder' (para poder restaurar la restricción de `email_log.kind`). No toca nada más del dominio de D1.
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
drop function if exists app_private.calendar_feed_tokens_rotated();
alter table public.deadline_alert_prefs drop column if exists lang;
delete from public.email_log where kind = 'deadline_reminder';
alter table public.email_log drop constraint email_log_kind_check;
alter table public.email_log add constraint email_log_kind_check check (kind in (
  'welcome', 'login_alert', 'password_changed', 'mfa_enabled', 'mfa_disabled', 'auth_signup', 'auth_recovery'
));
commit;
