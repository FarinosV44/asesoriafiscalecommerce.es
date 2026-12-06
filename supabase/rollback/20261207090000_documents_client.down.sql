-- =====================================================================
-- Reversión de supabase/migrations/20261207090000_documents_client.sql (unidad D8)
--
-- Quita las funciones (document_register, document_delete_begin, document_delete y el auxiliar), la columna de borrado en curso y
-- el CHECK del título, devuelve `admin_document_retention_set` a la definición de D1 (sin la comprobación de objeto ni la de
-- borrado en curso) y restablece la política de lectura `entity_documents_select` de storage.objects tal como la creó D1 (H3). Las
-- políticas de INSERT y DELETE de storage de D1 nunca se tocaron. No toca datos: las filas de `documents` (salvo la columna
-- delete_started_at) y los objetos del bucket se quedan donde están.
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL del proyecto y
-- se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar.
-- Probada en PGlite: tests/unit/documents-client-migration.test.ts.
-- =====================================================================

begin;

alter table public.documents drop constraint if exists documents_title_safe;

drop function if exists public.document_register(uuid, uuid, text, text, text, text, integer, text, text, date, date);
drop function if exists public.document_delete(uuid);
drop function if exists public.document_delete_begin(uuid);
drop function if exists app_private.document_for_client_delete(uuid);
alter table public.documents drop column if exists delete_started_at;

-- La lectura del cliente en el bucket, como la dejó 20261203230000_app_domain.sql (la retiró la migración).
drop policy if exists entity_documents_select on storage.objects;
create policy entity_documents_select on storage.objects for select to authenticated
  using (bucket_id = 'entity-documents'
         and exists (select 1 from public.documents d where d.storage_path = objects.name));

-- La de D1, tal cual estaba.
create or replace function public.admin_document_retention_set(
  p_admin uuid, p_admin_email text, p_document uuid, p_evidence boolean, p_retain_until date, p_reason text
) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_old public.documents%rowtype;
begin
  perform app_private.require_service_role();
  perform app_private.assert_admin(p_admin);
  if p_evidence is null or length(btrim(coalesce(p_reason, ''))) not between 5 and 500 then
    raise exception 'document_retention_reason_required' using errcode = '22023';
  end if;
  select * into v_old from public.documents d where d.id = p_document for update;
  if not found then
    return false;
  end if;
  perform set_config('app_private.retention_override', 'on', true);
  update public.documents d set evidence = p_evidence, retain_until = p_retain_until where d.id = p_document;
  perform set_config('app_private.retention_override', 'off', true);
  -- Solo metadatos: nunca el texto del motivo.
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'document.retention', '/admin/documentos/' || p_document::text || '/', p_document::text,
          jsonb_build_object('evidence_from', v_old.evidence, 'evidence_to', p_evidence,
                             'retain_until_earlier', v_old.retain_until is not null and (p_retain_until is null or p_retain_until < v_old.retain_until),
                             'reason_chars', length(btrim(p_reason))));
  return true;
end $$;

commit;
