-- =====================================================================
-- Reversión de supabase/migrations/20261206210000_registrations_hardening.sql (auditoría de seguridad de D5: L3, I1, I2)
--
-- Quita el disparador de protección de documentos probatorios y las constraints añadidas a country_registrations. No toca datos.
-- Idempotente.
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL, después de una
-- copia de seguridad, y se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar.
-- Probada en PGlite: tests/unit/registrations-hardening-migration.test.ts.
-- =====================================================================
begin;
drop trigger if exists country_registrations_evidence_hold on public.country_registrations;
drop function if exists app_private.registration_evidence_hold();
alter table public.country_registrations drop constraint if exists reg_country_not_pseudo;
alter table public.country_registrations drop constraint if exists reg_oss_eu_only;
alter table public.country_registrations drop constraint if exists reg_identifier_plain;
alter table public.country_registrations drop constraint if exists reg_free_text_no_bidi;
alter table public.country_registrations drop constraint if exists reg_names_trimmed;
commit;
