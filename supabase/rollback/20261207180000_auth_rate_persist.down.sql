-- =====================================================================
-- Reversión de supabase/migrations/20261207180000_auth_rate_persist.sql (R1, D-077)
--
-- Quita la función de recuento persistente por dirección. No toca datos (la migración no creó tablas ni columnas): `email_log` queda
-- como está. Tras revertir, el servidor sigue funcionando: `sentToday` falla («no se pudo saber») y se aplican solo los límites en memoria.
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL, después de una copia de
-- seguridad, y se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar.
-- Idempotente. Probada en PGlite: tests/unit/auth-rate-persist-migration.test.ts.
-- =====================================================================
begin;
drop function if exists public.auth_access_sends_today(text, text);
commit;
