-- Documentos de la empresa subidos desde el área privada (unidad D8, docs/APP-DESIGN.md §1.6).
--
-- Modelo (auditoría de seguridad de D8, F3): el SERVIDOR de la aplicación es el ÚNICO que escribe objetos en el bucket
-- entity-documents (con la clave de servicio, desde src/server/documents/storage-writer.ts, y solo después de comprobar con la
-- sesión de la persona: origen, sesión con 2FA, pertenencia, rol y límites). El cliente NO tiene INSERT ni DELETE en el bucket:
-- las políticas restrictivas de D1 («sin INSERT ni DELETE de cliente» en storage.objects) quedan intactas. Por eso sha256,
-- size_bytes y verified_at son hechos comprobados por el servidor y la base de datos los contrasta con el objeto escrito.
--
-- Número: esta migración se renumeró a 20261207170000 (después de 20261206170000_terms, ya aplicada en el proyecto de ECC): usa
-- app_private.terms_ok() y current_terms_version() de esa migración, y no toca `documents_title_check` de text_caps (el CHECK de
-- título seguro es otra restricción, `documents_title_safe`).
--
--   1. public.document_register(...): alta de la fila de `documents`, SOLO para service_role (la tabla sigue sin INSERT para
--      `authenticated`). Recibe la persona que sube (p_user) y comprueba que es miembro con rol member o superior, que tiene
--      aceptadas las condiciones vigentes (H6: el mismo predicado que terms_ok(), pero sobre p_user porque service_role no tiene
--      sesión), la ruta
--      <entidad>/<uuid>.<ext> con extensión y tipo coherentes, una categoría que no sea de las reservadas al encargo, y que el
--      OBJETO EXISTE en storage.objects con el tamaño declarado (el tamaño sale de lo que escribió el servidor, no de nadie más).
--      evidence, uploaded_by_staff, engagement_id y retain_until no son parámetros. Los topes (2.000 por empresa, 10 GB por
--      cuenta, almacenamiento del plan) los sigue aplicando el disparador `documents_limits` de D1.
--   2. Borrado en tres pasos (H4, sin carrera entre comprobar y quitar el objeto): public.document_delete_begin(uuid) bloquea la
--      fila, comprueba que el cliente la puede gestionar (la misma condición que `documents_update`: ni lo subido por el personal,
--      ni lo probatorio, ni lo del encargo salvo owner y admin) y la MARCA (`documents.delete_started_at`); mientras la marca
--      sea reciente (10 minutos), admin_document_retention_set la rechaza. Una reserva repetida NO renueva una marca vigente. Después el servidor quita el objeto (único escritor del
--      bucket) y public.document_delete(uuid) borra la fila SOLO si el objeto ya no existe (F2): nunca queda un objeto vivo sin su
--      fila. Si falla la retirada del objeto, no hace falta desmarcar: la marca caduca sola y el reintento vuelve a empezar por
--      document_delete_begin; todo es reintentable.
--   3. documents.title (F7): CHECK con el mismo conjunto prohibido que `safeDisplayName` (src/lib/documents/rules.ts): control,
--      direccionales (bidi), saltos de línea y los caracteres que cierran un atributo (comilla doble) o rompen un contexto (menor y
--      mayor que, acento grave, barra invertida). El apóstrofo U+0027 se PERMITE (O'Brien, l'entreprise): el título solo se pinta
--      con el escape de React y el nombre de descarga es ASCII saneado; no hay ningún contexto de JavaScript en línea ni SQL
--      construido a mano que lo reciba. La política `documents_update` deja a un miembro cambiar el título por PostgREST, así que la
--      regla tiene que vivir también aquí.
--   4. public.admin_document_retention_set (F6 y H4, función de D1): no pasa a probatorio un documento cuyo objeto ya no está (un
--      borrado a medias dejaría «prueba» sin archivo) y rechaza todo cambio mientras haya un borrado en curso. Quien ya era
--      probatorio conserva sus opciones (alargar o acortar el plazo, desmarcar) aunque falte el objeto.
--   5. H3: el cliente ya no LEE objetos del bucket. Se retira la política permisiva `entity_documents_select` de storage.objects
--      (de 20261203230000, ya aplicada: no se edita, se retira aquí con DROP POLICY): el enlace de descarga lo firma el SERVIDOR
--      con la clave de servicio, después de leer la fila con la sesión de la persona (RLS decide si el documento existe para ella).
--      Las políticas restrictivas del bucket quedan: nada de lo que otra migración añada de forma permisiva abre este bucket.
--
-- Reversión: supabase/rollback/20261207170000_documents_client.down.sql. Depende de D1; no toca sus tablas.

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
  -- H6: el mismo predicado que app_private.terms_ok() (20261206170000_terms.sql), sobre p_user: service_role no tiene sesión.
  if not exists (select 1 from public.profiles p
                  where p.id = p_user
                    and p.terms_version = app_private.current_terms_version()
                    and p.business_declared_at is not null
                    and p.privacy_accepted_at is not null) then
    raise exception 'terms_not_accepted' using errcode = '42501';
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
-- 2. Borrado: reserva, objeto (servidor) y fila
-- =====================================================================
-- H4: marca de borrado en curso. La pone document_delete_begin con la fila bloqueada; admin_document_retention_set la respeta.
alter table public.documents add column delete_started_at timestamptz;
-- D3 (20261207120000, aplicada antes) dejó a service_role con UPDATE solo en las columnas de documents que existían entonces (GRANT por
-- columnas sin entity_id, size_bytes, sha256, storage_path ni verified_at): una columna posterior no lo tiene hasta concederlo. Se
-- concede aquí, como el resto de columnas que el servidor puede escribir, para que el resultado sea el mismo si D3 se vuelve a aplicar
-- después de esta (el bucle de D3 la incluiría) y para que la regla de D3 («service_role actualiza todo salvo los hechos comprobados»)
-- siga siendo cierta. Hoy no la escribe nadie con la clave de servicio: la pone document_delete_begin (SECURITY DEFINER).
grant update (delete_started_at) on public.documents to service_role;

-- Fila que el cliente puede gestionar (la misma condición que `documents_update`), BLOQUEADA hasta el fin de la transacción. Lo
-- probatorio y lo subido por el personal no. Auxiliar de document_delete_begin y document_delete (nadie más la ejecuta).
create or replace function app_private.document_for_client_delete(p_document uuid, out o_id uuid, out o_path text)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  select d.id, d.storage_path into o_id, o_path from public.documents d
   where d.id = p_document
     and d.entity_id = any (array(select app_private.my_entity_ids('member')))
     and not d.uploaded_by_staff and not d.evidence
     and ((d.engagement_id is null and d.category not in ('engagement_letter', 'payment_receipt', 'mandate'))
          or d.entity_id = any (array(select app_private.my_entity_ids('admin'))))
   for update;
end $$;
revoke all on function app_private.document_for_client_delete(uuid) from public, anon, authenticated, service_role;

-- Paso 1 (sesión de la persona): reserva el borrado y devuelve la ruta del objeto que el servidor tiene que quitar.
create or replace function public.document_delete_begin(p_document uuid) returns text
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
  select f.o_id, f.o_path into v_id, v_path from app_private.document_for_client_delete(p_document) f;
  if v_id is null then
    raise exception 'document_not_found' using errcode = 'P0001';
  end if;
  -- Re-auditoría (H4, renovación indefinida): la marca solo se pone si no hay una vigente. Una llamada repetida devuelve la ruta SIN
  -- renovarla, así quien repite document_delete_begin sin completar el borrado no puede retener admin_document_retention_set más de
  -- 10 minutos desde la primera reserva. Si la marca ha caducado (más de 10 minutos), el reintento la renueva.
  update public.documents set delete_started_at = now()
   where id = v_id and (delete_started_at is null or delete_started_at <= now() - interval '10 minutes');
  return v_path;
end $$;

-- Paso 3 (sesión de la persona): borra la fila, y solo con el objeto ya quitado del bucket (F2).
create or replace function public.document_delete(p_document uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := (select auth.uid());
  v_id uuid;
  v_path text;
begin
  if v_user is null or not (select app_private.mfa_ok()) or not (select app_private.not_anonymous()) then
    raise exception 'document_forbidden' using errcode = '42501';
  end if;
  if not app_private.terms_ok() then
    raise exception 'terms_not_accepted';
  end if;
  select f.o_id, f.o_path into v_id, v_path from app_private.document_for_client_delete(p_document) f;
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
  public.document_delete_begin(uuid), public.document_delete(uuid) from public, anon, authenticated, service_role;
grant execute on function public.document_register(uuid, uuid, text, text, text, text, integer, text, text, date, date) to service_role;
grant execute on function public.document_delete_begin(uuid), public.document_delete(uuid) to authenticated;

-- =====================================================================
-- 3. Título seguro (F7): el mismo conjunto prohibido que safeDisplayName en src/lib/documents/rules.ts
-- =====================================================================
alter table public.documents add constraint documents_title_safe
  check (title !~ '[\u0001-\u001f\u007f-\u009f­؜᠎​-‏ -‮⁠-⁯﻿￹-￻<>"`\\]');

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
  -- H4: con un borrado en curso (marcado por document_delete_begin hace menos de 10 minutos) no se cambia nada: el servidor puede
  -- estar quitando el objeto ahora mismo. Una marca vieja (un borrado que se quedó a medias) ya no bloquea.
  if v_old.delete_started_at is not null and v_old.delete_started_at > now() - interval '10 minutes' then
    raise exception 'document_delete_in_progress' using errcode = 'P0001';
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

-- =====================================================================
-- 5. El cliente no lee objetos del bucket (H3)
-- =====================================================================
-- La política permisiva de lectura es de 20261203230000_app_domain.sql (ya aplicada): se retira aquí. Quedan las restrictivas
-- (entity_documents_mfa_required, *_no_client_*, *_no_anon_select y entity_documents_select_guard), así que ni una política
-- permisiva genérica futura abre este bucket. El servidor firma las descargas con la clave de servicio (service_role se salta la
-- RLS de storage) y SOLO después de leer la fila con la sesión de la persona. Las funciones SECURITY DEFINER de esta migración y
-- las de D1 leen storage.objects con los privilegios de su propietario, no con la política de lectura del cliente.
drop policy entity_documents_select on storage.objects;
