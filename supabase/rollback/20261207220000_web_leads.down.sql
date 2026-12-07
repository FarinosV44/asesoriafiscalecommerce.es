-- =====================================================================
-- Reversión de supabase/migrations/20261207220000_web_leads.sql (solicitudes web en Supabase, D-087)
--
-- Quita la función de purga y la tabla `web_leads`. ATENCIÓN: borra las solicitudes guardadas en la base de datos. Si la app sigue
-- desplegada con el almacén en Supabase, volverá a escribir solo en disco (copia de respaldo) y registrará el fallo de la base; exporta
-- antes lo que quieras conservar (por ejemplo, con el editor SQL: select * from public.web_leads). No está en supabase/migrations a
-- propósito: el CLI nunca la ejecuta; se lanza a mano en el editor SQL y se borra la fila de la migración de
-- supabase_migrations.schema_migrations si se va a volver a aplicar. Idempotente.
-- =====================================================================
begin;

drop function if exists public.web_leads_purge();
drop table if exists public.web_leads;

commit;
