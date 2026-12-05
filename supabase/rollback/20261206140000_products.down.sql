-- =====================================================================
-- Reversión de supabase/migrations/20261206140000_products.sql (unidad GPSR)
--
-- SOLO para un proyecto sin datos reales: BORRA products y sus datos y la restricción única que esta migración añadió a
-- country_registrations. No toca nada más del dominio de D1. Con datos reales, la reversión se hace con migraciones correctoras hacia delante (APP-DESIGN §2.10).
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL, después de una
-- copia de seguridad, y se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar.
-- Se revierte ANTES que la de D1 (esta depende de entities y country_registrations). Probada en PGlite:
-- tests/unit/products-migration.test.ts y foundations-migration.test.ts (reversión de todas en orden inverso).
-- =====================================================================
begin;
drop table if exists public.products;
alter table public.country_registrations drop constraint if exists country_registrations_id_entity_kind_key;
commit;
