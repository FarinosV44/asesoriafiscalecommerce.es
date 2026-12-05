-- =====================================================================
-- Reversión de supabase/migrations/20261206130000_epr.sql (unidad EPR)
--
-- SOLO para un proyecto sin datos reales: BORRA epr_quantities y sus datos y las dos funciones de la migración. No toca
-- nada del dominio de D1. Con datos reales, la reversión se hace con migraciones correctoras hacia delante (APP-DESIGN §2.10).
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL, después de una
-- copia de seguridad, y se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar.
-- Se revierte ANTES que la de D1 (esta depende de entities). Probada en PGlite: tests/unit/epr-migration.test.ts y
-- foundations-migration.test.ts (reversión de todas en orden inverso).
-- =====================================================================
begin;
drop table if exists public.epr_quantities;
drop function if exists app_private.epr_quantities_overlap();
drop function if exists app_private.epr_period_months(text);
commit;
