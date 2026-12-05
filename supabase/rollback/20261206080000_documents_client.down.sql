-- =====================================================================
-- Reversión de supabase/migrations/20261206080000_documents_client.sql (unidad D8)
--
-- Quita las dos funciones y las políticas de storage que abren la subida y el borrado desde la sesión de la persona, y
-- restablece las restrictivas de D1 («sin INSERT ni DELETE de cliente» en entity-documents). No toca datos: las filas de
-- `documents` y los objetos del bucket se quedan donde están.
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL del proyecto y
-- se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar.
-- Probada en PGlite: tests/unit/documents-client-migration.test.ts.
-- =====================================================================

begin;

drop policy if exists entity_documents_client_insert on storage.objects;
drop policy if exists entity_documents_client_delete on storage.objects;
drop policy if exists entity_documents_insert_guard on storage.objects;
drop policy if exists entity_documents_delete_guard on storage.objects;
drop policy if exists entity_documents_no_anon_insert on storage.objects;
drop policy if exists entity_documents_no_anon_delete on storage.objects;

-- Las de D1, tal cual estaban.
create policy entity_documents_no_client_insert on storage.objects as restrictive for insert to anon, authenticated
  with check (bucket_id <> 'entity-documents');
create policy entity_documents_no_client_delete on storage.objects as restrictive for delete to anon, authenticated
  using (bucket_id <> 'entity-documents');

drop function if exists public.document_register(uuid, text, text, text, text, integer, text, text, date, date);
drop function if exists public.document_delete(uuid);

commit;
