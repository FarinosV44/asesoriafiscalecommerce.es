-- Documentos de la empresa subidos desde el área privada (unidad D8, docs/APP-DESIGN.md §1.6).
--
-- Modelo (auditoría de seguridad de D8, F3): el SERVIDOR de la aplicación es el ÚNICO que escribe objetos en el bucket
-- entity-documents (con la clave de servicio, desde src/server/documents/storage-writer.ts, y solo después de comprobar con la
-- sesión de la persona: origen, sesión con 2FA, pertenencia, rol y límites). El cliente NO tiene INSERT ni DELETE en el bucket:
-- las políticas restrictivas de D1 («sin INSERT ni DELETE de cliente» en storage.objects) quedan intactas. Por eso sha256,
-- size_bytes y verified_at son hechos comprobados por el servidor y la base de datos los contrasta con el objeto escrito.
--
--   1. public.document_register(...): alta de la fila de `documents`, SOLO para service_role (la tabla sigue sin INSERT para
--      `authenticated`). Recibe la persona que sube (p_user) y comprueba que es miembro con rol member o superior, la ruta
--      <entidad>/<uuid>.<ext> con extensión y tipo coherentes, una categoría que no sea de las reservadas al encargo, y que el
--      OBJETO EXISTE en storage.objects con el tamaño declarado (el tamaño sale de lo que escribió el servidor, no de nadie más).
--      evidence, uploaded_by_staff, engagement_id y retain_until no son parámetros. Los topes (2.000 por empresa, 10 GB por
--      cuenta, almacenamiento del plan) los sigue aplicando el disparador `documents_limits` de D1.
--   2. public.document_delete(uuid): borrado de la fila desde la sesión de la persona, solo de lo que el cliente puede gestionar
--      (la misma condición que `documents_update`: ni lo subido por el personal, ni lo probatorio, ni lo del encargo salvo owner y
--      admin) y SOLO si el objeto ya no existe en el bucket (F2): nunca queda un objeto vivo sin su fila. Orden de borrado de la
--      aplicación: primero el objeto (el servidor), luego la fila; reintentable.
--   3. documents.title (F7): CHECK con el mismo conjunto prohibido que `safeDisplayName` (src/lib/documents/rules.ts): control,
--      direccionales (bidi), saltos de línea y los caracteres que cierran un atributo o una cadena. La política `documents_update`
--      deja a un miembro cambiar el título por PostgREST, así que la regla tiene que vivir también aquí.
--   4. public.admin_document_retention_set (F6, función de D1): no pasa a probatorio un documento cuyo objeto ya no está (un
--      borrado a medias dejaría «prueba» sin archivo). Quien ya era probatorio conserva sus opciones (alargar o acortar el plazo,
--      desmarcar) aunque falte el objeto.
--
-- Reversión: supabase/rollback/20261206080000_documents_client.down.sql. Depende de D1; no toca sus tablas.

-- =====================================================================
-- 1. Alta de la fila (solo servidor)
-- =====================================================================
create or replace function public.document_register(
  p_entity uuid, p_user uuid, p_path text, p_title text, p_category text, p_mime text, p_size integer, p_sha256 text,
  p_country text default null, p_issued_on date default null, p_expires_on date default null
) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_ext text;
  v_id uuid;
begin
  perform app_private.require_service_role();
  if p_entity is null or p_user is null
     or not exists (select 1 from public.entity_members m
                     where m.entity_id = p_entity and m.user_id = p_user and m.role in ('owner', 'admin', 'member')) then
    raise exception 'document_forbidden' using errcode = '42501';
  end if;
  v_ext := lower(substring(coalesce(p_path, '') from '\.([a-z]+)$'));
  if p_path is null
     or p_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png|webp)$'
     or p_path not like p_entity::text || '/%'
     or not coalesce((v_ext, p_mime) in (('pdf', 'application/pdf'), ('jpg', 'image/jpeg'), ('png', 'image/png'), ('webp', 'image/webp')), false)
     or p_category is null
     or p_category not in ('registration_certificate', 'vat_certificate', 'tax_residence_certificate', 'power_of_attorney',
                           'filing_receipt', 'authority_letter', 'product_technical', 'declaration_of_conformity', 'contract', 'other')
     or p_title is null or length(btrim(p_title)) not between 1 and 160
     or p_size is null or p_size not between 1 and 10485760
     or p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$'
     or (p_country is not null and p_country !~ '^[A-Z]{2}$')
     or (p_expires_on is not null and p_issued_on is not null and p_expires_on < p_issued_on) then
    raise exception 'document_invalid' using errcode = 'P0001';
  end if;
  -- El objeto tiene que estar ya escrito, con el tamaño declarado. (CASE: el orden de evaluación de AND no está garantizado.)
  if not exists (select 1 from storage.objects o
                  where o.bucket_id = 'entity-documents' and o.name = p_path
                    and case when (o.metadata ->> 'size') ~ '^[0-9]+$' then (o.metadata ->> 'size')::bigint end = p_size) then
    raise exception 'document_object_missing' using errcode = 'P0001';
  end if;
  begin
    insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, country, issued_on,
                                  expires_on, uploaded_by, uploaded_by_staff, evidence, verified_at)
    values (p_entity, p_path, btrim(p_title), p_category, p_mime, p_size, p_sha256, p_country, p_issued_on, p_expires_on,
            p_user, false, false, now())
    returning id into v_id;
  exception when unique_violation then
    raise exception 'document_duplicate' using errcode = 'P0001';
  end;
  return v_id;
end $$;

-- =====================================================================
-- 2. Borrado de la fila (sesión de la persona; solo con el objeto ya quitado)
-- =====================================================================
create or replace function public.document_delete(p_document uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := (select auth.uid());
  v_id uuid;
  v_path text;
begin
  -- SECURITY DEFINER se salta las políticas restrictivas de la tabla: el segundo factor y la sesión no anónima se exigen aquí.
  if v_user is null or not (select app_private.mfa_ok()) or not (select app_private.not_anonymous()) then
    raise exception 'document_forbidden' using errcode = '42501';
  end if;
  -- LEGAL-2: sin la aceptación vigente de las condiciones no se escribe nada por las RPC del cliente (terms_ok se crea en
  -- 20261206170000_terms.sql; se resuelve al ejecutar, no al crear la función).
  if not app_private.terms_ok() then
    raise exception 'terms_not_accepted';
  end if;
  -- La misma condición que documents_update: lo que el cliente puede gestionar. Lo probatorio y lo subido por el personal no.
  select d.id, d.storage_path into v_id, v_path from public.documents d
   where d.id = p_document
     and d.entity_id = any (array(select app_private.my_entity_ids('member')))
     and not d.uploaded_by_staff and not d.evidence
     and ((d.engagement_id is null and d.category not in ('engagement_letter', 'payment_receipt', 'mandate'))
          or d.entity_id = any (array(select app_private.my_entity_ids('admin'))))
   for update;
  if v_id is null then
    raise exception 'document_not_found' using errcode = 'P0001';
  end if;
  -- F2: la fila no se borra mientras su objeto siga en el bucket (el servidor lo quita antes).
  if exists (select 1 from storage.objects o where o.bucket_id = 'entity-documents' and o.name = v_path) then
    raise exception 'document_object_exists' using errcode = 'P0001';
  end if;
  delete from public.documents where id = v_id;
end $$;

revoke all on function public.document_register(uuid, uuid, text, text, text, text, integer, text, text, date, date),
  public.document_delete(uuid) from public, anon, authenticated, service_role;
grant execute on function public.document_register(uuid, uuid, text, text, text, text, integer, text, text, date, date) to service_role;
grant execute on function public.document_delete(uuid) to authenticated;

-- =====================================================================
-- 3. Título seguro (F7): el mismo conjunto prohibido que safeDisplayName en src/lib/documents/rules.ts
-- =====================================================================
alter table public.documents add constraint documents_title_safe
  check (title !~ '[\u0001-\u001f\u007f-\u009f­؜᠎​-‏ -‮⁠-⁯﻿￹-￻<>"''`\\]');

-- =====================================================================
-- 4. Lo probatorio exige un objeto que exista (F6)
-- =====================================================================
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
  -- Un borrado a medias (el objeto ya quitado y la fila todavía no) no se puede convertir en «prueba» sin archivo.
  if p_evidence and not v_old.evidence and not exists (select 1 from storage.objects o where o.bucket_id = 'entity-documents' and o.name = v_old.storage_path) then
    raise exception 'document_object_missing' using errcode = 'P0001';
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
