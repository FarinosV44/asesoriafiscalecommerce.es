-- =====================================================================
-- Reversión de supabase/migrations/20261206150000_text_caps.sql (auditoría de EPR y GPSR, F1)
--
-- Devuelve los tres checks de D1 a su definición original (longitud del texto recortado). No restaura los espacios que la
-- migración quitó de los datos previos (el recorte no se deshace). Idempotente.
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL, después de una
-- copia de seguridad, y se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar.
-- Probada en PGlite: tests/unit/text-caps-migration.test.ts.
-- =====================================================================
begin;
alter table public.entities drop constraint if exists entities_legal_name_check;
alter table public.entities add constraint entities_legal_name_check
  check (length(btrim(legal_name)) between 1 and 160);

alter table public.custom_deadlines drop constraint if exists custom_deadlines_title_check;
alter table public.custom_deadlines add constraint custom_deadlines_title_check
  check (length(btrim(title)) between 1 and 120);

alter table public.documents drop constraint if exists documents_title_check;
alter table public.documents add constraint documents_title_check
  check (length(btrim(title)) between 1 and 160);
commit;
