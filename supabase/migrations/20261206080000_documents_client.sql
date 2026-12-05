-- Documentos de la empresa subidos desde el área privada (unidad D8, docs/APP-DESIGN.md §1.6).
--
-- D1 (20261203230000_app_domain.sql) dejó la subida y el borrado de documentos solo para service_role. D8 se construye con la
-- sesión de la persona (RLS y políticas de storage son la autorización; el servidor de la aplicación no usa la clave de
-- servicio), así que esta migración abre, de forma ESTRECHA, justo lo que hace falta y nada más:
--
--   1. public.document_register(...): alta de la fila de `documents` (la única vía de alta; la tabla sigue sin INSERT para
--      `authenticated`). Exige sesión con segundo factor, rol member o superior en la empresa, ruta <entity>/<uuid>.<ext> con
--      extensión y tipo coherentes y una categoría que no sea de las reservadas al encargo. El propietario de la fila sale de
--      auth.uid(); evidence, uploaded_by_staff, engagement_id y retain_until no son parámetros. Los topes (2.000 por empresa,
--      10 GB por cuenta, almacenamiento del plan) los sigue aplicando el disparador `documents_limits` de D1.
--   2. public.document_delete(uuid): borrado de la fila, solo de lo que el cliente puede gestionar (la misma condición que
--      `documents_update`: ni lo subido por el personal, ni lo probatorio, ni lo del encargo salvo owner y admin).
--   3. storage.objects (bucket entity-documents): INSERT solo de un objeto cuya ruta tiene ya su fila de `documents`, registrada
--      por la propia persona hace menos de 30 minutos y gestionable por ella; DELETE solo de un objeto cuya fila existe y es
--      gestionable por ella. Se sustituyen las políticas restrictivas «sin INSERT/DELETE de cliente» de D1 por otras
--      restrictivas con esa misma condición: una política permisiva genérica posterior sigue sin poder abrir el bucket. UPDATE
--      de objetos sigue cerrado (sin sobrescribir ni mover).
--
-- Orden de borrado que usa la aplicación: primero el objeto (la política exige que la fila exista), luego la fila. Si la fila
-- no se borra, el objeto ya no está y reintentar lo termina; nunca queda un objeto visible sin fila.
--
-- Reversión: supabase/rollback/20261206080000_documents_client.down.sql. Depende de D1; no toca sus tablas.

-- =====================================================================
-- 1. Alta de la fila
-- =====================================================================
create or replace function public.document_register(
  p_entity uuid, p_path text, p_title text, p_category text, p_mime text, p_size integer, p_sha256 text,
  p_country text default null, p_issued_on date default null, p_expires_on date default null
) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := (select auth.uid());
  v_ext text;
  v_id uuid;
begin
  -- SECURITY DEFINER se salta las políticas restrictivas de la tabla: el segundo factor y la sesión no anónima se exigen aquí.
  if v_user is null or not (select app_private.mfa_ok()) or not (select app_private.not_anonymous()) then
    raise exception 'document_forbidden' using errcode = '42501';
  end if;
  if p_entity is null or not (p_entity = any (array(select app_private.my_entity_ids('member')))) then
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
  begin
    insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, country, issued_on,
                                  expires_on, uploaded_by, uploaded_by_staff, evidence, verified_at)
    values (p_entity, p_path, btrim(p_title), p_category, p_mime, p_size, p_sha256, p_country, p_issued_on, p_expires_on,
            v_user, false, false, now())
    returning id into v_id;
  exception when unique_violation then
    raise exception 'document_duplicate' using errcode = 'P0001';
  end;
  return v_id;
end $$;

-- =====================================================================
-- 2. Borrado de la fila
-- =====================================================================
create or replace function public.document_delete(p_document uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := (select auth.uid());
  v_id uuid;
begin
  if v_user is null or not (select app_private.mfa_ok()) or not (select app_private.not_anonymous()) then
    raise exception 'document_forbidden' using errcode = '42501';
  end if;
  -- La misma condición que documents_update: lo que el cliente puede gestionar. Lo probatorio y lo subido por el personal no.
  select d.id into v_id from public.documents d
   where d.id = p_document
     and d.entity_id = any (array(select app_private.my_entity_ids('member')))
     and not d.uploaded_by_staff and not d.evidence
     and ((d.engagement_id is null and d.category not in ('engagement_letter', 'payment_receipt', 'mandate'))
          or d.entity_id = any (array(select app_private.my_entity_ids('admin'))))
   for update;
  if v_id is null then
    raise exception 'document_not_found' using errcode = 'P0001';
  end if;
  delete from public.documents where id = v_id;
end $$;

revoke all on function public.document_register(uuid, text, text, text, text, integer, text, text, date, date),
  public.document_delete(uuid) from public, anon, authenticated;
grant execute on function public.document_register(uuid, text, text, text, text, integer, text, text, date, date),
  public.document_delete(uuid) to authenticated;

-- =====================================================================
-- 3. Storage: bucket entity-documents
-- =====================================================================
drop policy entity_documents_no_client_insert on storage.objects;
drop policy entity_documents_no_client_delete on storage.objects;

-- Permisivas (lo que se abre). La subconsulta sobre `documents` aplica su RLS (la fila tiene que ser visible para quien sube) y
-- usa el índice único de storage_path; los conjuntos de entidades se calculan una vez por consulta (InitPlan), como en D1/N1.
create policy entity_documents_client_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'entity-documents'
              and exists (select 1 from public.documents d
                           where d.storage_path = objects.name
                             and d.uploaded_by = (select auth.uid())
                             and d.created_at > now() - interval '30 minutes'
                             and d.entity_id = any (array(select app_private.my_entity_ids('member')))
                             and not d.uploaded_by_staff and not d.evidence
                             and ((d.engagement_id is null and d.category not in ('engagement_letter', 'payment_receipt', 'mandate'))
                                  or d.entity_id = any (array(select app_private.my_entity_ids('admin'))))));
create policy entity_documents_client_delete on storage.objects for delete to authenticated
  using (bucket_id = 'entity-documents'
         and exists (select 1 from public.documents d
                      where d.storage_path = objects.name
                        and d.entity_id = any (array(select app_private.my_entity_ids('member')))
                        and not d.uploaded_by_staff and not d.evidence
                        and ((d.engagement_id is null and d.category not in ('engagement_letter', 'payment_receipt', 'mandate'))
                             or d.entity_id = any (array(select app_private.my_entity_ids('admin'))))));

-- Restrictivas (el techo): en este bucket, ninguna política permisiva, ni la de arriba ni una genérica posterior, abre más que
-- esta misma condición. anon, sin más: el bucket no admite ni su INSERT ni su DELETE (como las de D1, sin subconsulta: anon
-- no tiene privilegios sobre `documents` y la consulta fallaría con «permission denied» en lugar de no dar filas).
create policy entity_documents_no_anon_insert on storage.objects as restrictive for insert to anon
  with check (bucket_id <> 'entity-documents');
create policy entity_documents_no_anon_delete on storage.objects as restrictive for delete to anon
  using (bucket_id <> 'entity-documents');
create policy entity_documents_insert_guard on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'entity-documents'
              or exists (select 1 from public.documents d
                          where d.storage_path = objects.name
                            and d.uploaded_by = (select auth.uid())
                            and d.created_at > now() - interval '30 minutes'
                            and d.entity_id = any (array(select app_private.my_entity_ids('member')))
                            and not d.uploaded_by_staff and not d.evidence
                            and ((d.engagement_id is null and d.category not in ('engagement_letter', 'payment_receipt', 'mandate'))
                                 or d.entity_id = any (array(select app_private.my_entity_ids('admin'))))));
create policy entity_documents_delete_guard on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'entity-documents'
         or exists (select 1 from public.documents d
                     where d.storage_path = objects.name
                       and d.entity_id = any (array(select app_private.my_entity_ids('member')))
                       and not d.uploaded_by_staff and not d.evidence
                       and ((d.engagement_id is null and d.category not in ('engagement_letter', 'payment_receipt', 'mandate'))
                            or d.entity_id = any (array(select app_private.my_entity_ids('admin'))))));
