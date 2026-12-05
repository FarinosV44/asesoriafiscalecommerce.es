-- =====================================================================
-- Reversión de supabase/migrations/20261203230000_app_domain.sql (unidad D1)
--
-- SOLO para un proyecto sin datos reales: BORRA todas las tablas del dominio y sus datos, y devuelve las tablas de los
-- cimientos (cases, open_client_case, email_log.kind, usage_counters.metric) al estado de 20261203220000_foundations.sql.
-- Con datos reales, la reversión se hace con migraciones correctoras hacia delante (APP-DESIGN §2.10).
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL, después de
-- una copia de seguridad, y se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a
-- aplicar. ANTES, vaciar y borrar el bucket entity-documents con la API de Storage o el panel (Supabase no deja borrar
-- objetos ni buckets con SQL): si el bucket sigue existiendo, el script se detiene sin tocar nada.
-- Todo va en UNA transacción: si algo falla (también con psql sin --single-transaction), no queda a medias.
-- Probada en PGlite: tests/unit/app-domain-migration.test.ts (aplicar, revertir, comparar con los cimientos y volver a
-- aplicar; y fallo atómico con el bucket presente).
-- =====================================================================
begin;

do $$
begin
  if exists (select 1 from storage.buckets where id = 'entity-documents') then
    raise exception 'Borra antes el bucket entity-documents con la API de Storage (vaciándolo primero)';
  end if;
end $$;

-- Storage
drop policy if exists entity_documents_select on storage.objects;
drop policy if exists entity_documents_mfa_required on storage.objects;
drop policy if exists entity_documents_no_client_insert on storage.objects;
drop policy if exists entity_documents_no_client_update on storage.objects;
drop policy if exists entity_documents_no_client_delete on storage.objects;
drop policy if exists entity_documents_no_anon_select on storage.objects;
drop policy if exists entity_documents_select_guard on storage.objects;

-- Correos y métricas que solo existen con el dominio.
delete from public.email_log where kind in ('deadline_reminder', 'document_expiry', 'service_payment_received', 'service_payment_refunded');
alter table public.email_log drop constraint email_log_kind_check;
alter table public.email_log add constraint email_log_kind_check check (kind in (
  'welcome', 'login_alert', 'password_changed', 'mfa_enabled', 'mfa_disabled', 'auth_signup', 'auth_recovery'
));
alter table public.usage_counters drop constraint usage_counters_metric_check;
alter table public.usage_counters add constraint usage_counters_metric_check check (metric ~ '^[a-z][a-z0-9_]{0,39}$');

-- Expedientes: políticas, función y columnas como en los cimientos.
drop policy if exists cases_select on public.cases;
create policy cases_select on public.cases for select to authenticated
  using (client_id = auth.uid() or (assigned_to = auth.uid() and app_private.is_assigned_staff(id)));
drop policy if exists cases_insert_client on public.cases;
create policy cases_insert_client on public.cases for insert to authenticated
  with check (client_id = auth.uid() and status = 'requested' and assigned_to is null);
drop trigger if exists cases_domain_guard on public.cases;
drop function if exists public.open_client_case(uuid, text, text, text);
create function public.open_client_case(p_service_id text, p_title text, p_body text) returns uuid
language plpgsql volatile security invoker set search_path = public, pg_temp as $$
declare
  v_case uuid;
begin
  if auth.uid() is null or not app_private.not_anonymous() then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  insert into public.cases (client_id, service_id, title) values (auth.uid(), p_service_id, p_title) returning id into v_case;
  insert into public.case_messages (case_id, author_id, body) values (v_case, auth.uid(), p_body);
  return v_case;
end $$;
revoke all on function public.open_client_case(text, text, text) from public, anon, authenticated;
grant execute on function public.open_client_case(text, text, text) to authenticated;

-- Tablas del dominio (orden: de las que referencian a las referidas). Antes de quitar cases.entity_id/engagement_id.
drop table if exists public.deadline_alert_prefs, public.service_payments, public.documents, public.oss_sales,
  public.sales_imports, public.custom_deadlines, public.deadline_marks, public.country_registrations;
alter table public.cases drop column if exists engagement_id, drop column if exists entity_id;
drop table if exists public.engagements, public.provider_capabilities, public.entity_members, public.entities;

-- Funciones del dominio.
drop function if exists public.sales_import_commit(uuid, uuid, text, text, text, integer, text[], integer, integer, jsonb, jsonb);
drop function if exists public.create_entity(text, text, text);
drop function if exists public.delete_entity(uuid);
drop function if exists public.entity_contacts(uuid);
drop function if exists public.admin_set_provider_capability(uuid, text, text, boolean, timestamptz, text, boolean);
drop function if exists public.admin_registrations_hand_back(uuid, text, uuid);
drop function if exists public.admin_document_retention_set(uuid, text, uuid, boolean, date, text);
drop function if exists app_private.documents_retention_lock();
drop function if exists app_private.service_payments_transition();
drop function if exists app_private.my_entity_ids(text);
drop function if exists app_private.my_accessible_entity_ids();
drop function if exists app_private.is_reserved_provider_name(text);
drop function if exists public.admin_engagement_create(uuid, text, uuid, text[], text[], text, text[], boolean, uuid);
drop function if exists public.admin_engagement_update(uuid, text, uuid, jsonb);
drop function if exists public.admin_engagement_transition(uuid, text, uuid, text, text);
drop function if exists public.service_payments_purge();
drop function if exists public.engagements_purge();
drop function if exists app_private.cases_domain_guard();
drop function if exists app_private.country_registrations_guard();
drop function if exists app_private.documents_limits();
drop function if exists app_private.documents_retention_hold();
drop function if exists app_private.engagements_guard();
drop function if exists app_private.entities_guard_update();
drop function if exists app_private.entities_limits();
drop function if exists app_private.entity_members_guard();
drop function if exists app_private.entity_row_cap();
drop function if exists app_private.same_entity_refs();
drop function if exists app_private.set_author();
drop function if exists app_private.account_has_app_engagement(uuid);
drop function if exists app_private.assert_admin(uuid);
drop function if exists app_private.plan_limit(uuid, text);
drop function if exists app_private.can_manage_entity(uuid);
drop function if exists app_private.can_edit_entity(uuid);
drop function if exists app_private.can_access_entity(uuid);
drop function if exists app_private.entity_role(uuid);
drop function if exists app_private.valid_engagement_scopes(text[]);
drop function if exists app_private.valid_countries(text[]);
drop function if exists app_private.valid_names(text[]);

commit;
