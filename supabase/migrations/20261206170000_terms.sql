-- =====================================================================
-- LEGAL-2 · Aceptación obligatoria de las condiciones y del encargo de tratamiento (D-062, D-072; docs/LAUNCH-PLAN.md §2.7).
--
-- Una sola versión (TERMS_VERSION de src/content/site.ts) para /condiciones/ y /encargo-tratamiento/ (y /en/terms/, /en/dpa/).
-- Quien no tiene aceptada la versión VIGENTE no usa /app/ (la guarda está en src/server/session.ts) y pasa por
-- /aceptar-condiciones/. Al subir la versión, una migración nueva redefine app_private.current_terms_version() y todos, también
-- los usuarios existentes, vuelven a aceptar (una prueba ata las dos fuentes: tests/unit/terms-migration.test.ts).
--
-- Va DETRÁS de todas las migraciones que crean tablas del cliente (la política terms_required las recorre todas). Una tabla nueva
-- en la que el cliente pueda escribir necesita su terms_required: tests/unit/terms-rls.test.ts la exige leyendo el catálogo.
--
-- Qué guarda:
--   * profiles.terms_version / terms_accepted_at / business_declared_at: la aceptación VIGENTE de cada persona y la declaración de
--     que usa la plataforma en el ámbito de una actividad empresarial o profesional (B2B). Las tres columnas van juntas (restricción).
--     Sin GRANT de update al cliente: solo las escribe public.accept_terms (hora del servidor; versión exactamente la vigente).
--   * public.terms_acceptances: historial de SOLO INSERCIÓN (versión, hora y suceso: aceptación en la pantalla o anulación). No se
--     guarda la IP ni el agente de usuario: el texto de privacidad de la plataforma no lo recoge como dato tratado para esta
--     finalidad (minimización, art. 5.1.c RGPD); si el letrado lo quiere como prueba reforzada, se añade con la información previa
--     en la política. Se borra con la cuenta (cascada): no se conserva tras la baja.
--
-- D-072 (decisión del propietario, 06/12/2026): marcar casillas en el formulario de alta NO es aceptar. Todo el mundo acepta las
-- condiciones, la declaración empresarial y la política de privacidad en /aceptar-condiciones/, ya con sesión (correo confirmado o
-- Google): quien rellena el alta puede no ser quien controla el buzón (pre-registro con la dirección de otra persona). Por eso el
-- alta (handle_new_user) ya no registra ninguna aceptación a partir de los metadatos, tampoco la de la política de privacidad.
--
-- Aceptación exigida también en la BASE DE DATOS (auditoría de LEGAL-2, M1): app_private.terms_ok() y políticas RESTRICTIVAS
-- terms_required_insert / _update / _delete en toda tabla de public en la que el cliente (authenticated) puede escribir, y la misma
-- comprobación en las RPC del cliente que escriben datos (create_entity, delete_entity, open_client_case). La LECTURA queda abierta:
-- quien no ha aceptado sigue pudiendo ver y exportar lo suyo. Exentas, a propósito: accept_terms y accept_privacy_policy (son la
-- aceptación), set_marketing_consent (retirar un consentimiento nunca se condiciona) y lo que no pasa por estas tablas (cerrar
-- sesión, segundo factor y contraseña son de GoTrue; las solicitudes de exportación y supresión las atiende el servidor).
--
-- Reversión: supabase/rollback/20261206170000_terms.down.sql (borra columnas, historial y políticas: los datos de aceptación se
-- pierden).
-- =====================================================================

-- Versión vigente de las condiciones: fuente ÚNICA en SQL para accept_terms y terms_ok. Debe coincidir con TERMS_VERSION de
-- src/content/site.ts (lo comprueba tests/unit/terms-migration.test.ts); al publicar otra versión, una migración nueva la redefine
-- y se despliega JUNTO con el cambio de TERMS_VERSION (orden en docs/DEPLOY-HOSTINGER.md).
create or replace function app_private.current_terms_version() returns text
language sql immutable set search_path = '' as $$ select '2026-12-05'::text $$;
revoke all on function app_private.current_terms_version() from public, anon, authenticated;

-- =====================================================================
-- 1. Aceptación vigente en el perfil
-- =====================================================================
alter table public.profiles
  add column terms_version text check (terms_version ~ '^[A-Za-z0-9._-]{1,32}$'),
  add column terms_accepted_at timestamptz,
  add column business_declared_at timestamptz,
  add constraint terms_acceptance_complete check (
    (terms_version is null) = (terms_accepted_at is null) and (terms_version is null) = (business_declared_at is null)
  );
-- Sin GRANT de update de estas columnas al cliente (el privilegio de update de profiles es por columnas, ver cimientos).

-- =====================================================================
-- 2. Historial de solo inserción
-- =====================================================================
create table public.terms_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  terms_version text not null check (terms_version ~ '^[A-Za-z0-9._-]{1,32}$'),
  -- Hora del suceso (la del servidor).
  recorded_at timestamptz not null default now(),
  -- Siempre verdadera: sin la declaración empresarial no hay aceptación (en una anulación, la de la aceptación anulada).
  business_declared boolean not null check (business_declared),
  -- accept_page: aceptación en /aceptar-condiciones/ (accept_terms). voided: la aceptación de esa versión dejó de valer
  -- (el correo de la cuenta se confirmó después de aceptarla: quien aceptó puede no ser quien controla el buzón).
  source text not null check (source in ('accept_page', 'voided'))
);
create index terms_acceptances_user_idx on public.terms_acceptances (user_id, recorded_at desc);

create or replace function app_private.terms_acceptances_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'terms_acceptances es de solo inserción (append-only)' using errcode = '42501';
end $$;
create trigger terms_acceptances_immutable before update on public.terms_acceptances
  for each row execute function app_private.terms_acceptances_append_only();

alter table public.terms_acceptances enable row level security;
create policy terms_acceptances_select_own on public.terms_acceptances for select to authenticated using (user_id = auth.uid());
-- Mismo segundo factor y misma exclusión de sesiones anónimas que el resto de tablas del cliente.
create policy mfa_required on public.terms_acceptances as restrictive for all to authenticated
  using ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))
  with check ((select app_private.mfa_ok()) and (select app_private.not_anonymous()));

revoke all on public.terms_acceptances from anon, authenticated, service_role;
grant select on public.terms_acceptances to authenticated;
-- El servidor solo lee (soporte, prueba ante una reclamación); nunca modifica ni borra.
grant select on public.terms_acceptances to service_role;

-- =====================================================================
-- 3. Alta: perfil vacío, sin aceptación de nada (D-072)
--    Los metadatos del alta los escribe quien rellena el formulario, que puede no ser quien controla el buzón: no prueban nada.
-- =====================================================================
create or replace function app_private.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end $$;

-- Al confirmarse el correo de una cuenta (sin confirmar hasta ahora), lo aceptado antes no vale: quien lo aceptó pudo ser otra
-- persona (pre-registro con una dirección ajena). Con la confirmación de correo activada nadie tiene sesión antes de confirmar, así
-- que normalmente no hay nada que borrar; es defensa en profundidad. Los metadatos ya no cuentan para nada. Si se borra una
-- aceptación de condiciones, el historial lo anota (suceso «voided»).
create or replace function app_private.clear_privacy_on_identity_change() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_version text;
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    select p.terms_version into v_version from public.profiles p where p.id = new.id for update;
    update public.profiles
       set privacy_accepted_at = null, privacy_policy_version = null,
           terms_version = null, terms_accepted_at = null, business_declared_at = null
     where id = new.id and (privacy_accepted_at is not null or terms_version is not null);
    if v_version is not null then
      insert into public.terms_acceptances (user_id, terms_version, business_declared, source) values (new.id, v_version, true, 'voided');
    end if;
  end if;
  return new;
end $$;

-- =====================================================================
-- 4. Aceptación por el propio usuario (/aceptar-condiciones/: alta, subida de versión, inicio de sesión sin aceptación)
-- =====================================================================
-- Solo para la versión vigente, con la declaración empresarial en verdadero, para quien llama (nunca para otro identificador) y
-- solo si esa versión aún no consta. Con segundo factor, solo aal2; nunca una sesión anónima. Devuelve true solo si registró
-- una aceptación nueva (false también en un doble envío: el llamante comprueba el perfil).
-- Historial acotado (auditoría de LEGAL-2, L2): si en los últimos 10 minutos ya consta una aceptación de la misma versión por la
-- misma persona (y no se ha anulado después), el perfil se actualiza pero no se añade otra fila (la existente ya prueba la
-- aceptación de esa versión). Con el alta sin aceptación (D-072) y la anulación solo al confirmar el correo, borrar la aceptación
-- del perfil ya no está al alcance del usuario; el tope es defensa en profundidad.
create or replace function public.accept_terms(p_version text, p_business boolean) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_current constant text := app_private.current_terms_version();
  v_rows int;
begin
  if auth.uid() is null or p_version is distinct from v_current or p_business is distinct from true then
    return false;
  end if;
  if not app_private.mfa_ok() or not app_private.not_anonymous() then
    return false;
  end if;
  update public.profiles
     set terms_version = v_current, terms_accepted_at = now(), business_declared_at = now()
   where id = auth.uid() and terms_version is distinct from v_current;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    return false;
  end if;
  -- Una anulación posterior ('voided') hace que la siguiente aceptación sí se anote: puede ser de otra persona.
  if not exists (select 1 from public.terms_acceptances a
                  where a.user_id = auth.uid() and a.terms_version = v_current and a.source = 'accept_page'
                    and a.recorded_at > now() - interval '10 minutes'
                    and not exists (select 1 from public.terms_acceptances v
                                     where v.user_id = a.user_id and v.source = 'voided' and v.recorded_at >= a.recorded_at)) then
    insert into public.terms_acceptances (user_id, terms_version, business_declared, source)
    values (auth.uid(), v_current, true, 'accept_page');
  end if;
  return true;
end $$;

revoke all on function public.accept_terms(text, boolean) from public, anon, authenticated;
grant execute on function public.accept_terms(text, boolean) to authenticated;

-- =====================================================================
-- 5. Aceptación exigida en la base de datos (M1)
-- =====================================================================
-- ¿Tiene quien llama la aceptación vigente? Condiciones de la versión vigente con la declaración empresarial y la política de
-- privacidad aceptada: lo mismo que hasCurrentAcceptance de src/lib/auth/terms.ts. Solo mira el perfil PROPIO (auth.uid()).
-- SECURITY DEFINER para leer el perfil sin depender de su RLS; search_path vacío y todo cualificado.
create or replace function app_private.terms_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
     where p.id = auth.uid()
       and p.terms_version = app_private.current_terms_version()
       and p.business_declared_at is not null
       and p.privacy_accepted_at is not null
  )
$$;
revoke all on function app_private.terms_ok() from public, anon, authenticated;
-- Las políticas la evalúan con el rol de quien consulta.
grant execute on function app_private.terms_ok() to authenticated;

-- Políticas RESTRICTIVAS por orden (INSERT, UPDATE, DELETE; SELECT queda abierto) en cada tabla de public en la que authenticated
-- tiene algún privilegio de escritura. La lista la vigila tests/unit/terms-rls.test.ts contra el catálogo.
-- profiles: el usuario solo edita sus datos básicos (nombre, empresa, país, NIF-IVA, paso de incorporación) y eso es parte de /app;
-- la aceptación misma la escriben accept_terms y accept_privacy_policy (SECURITY DEFINER: no pasan por la RLS). Un UPDATE de
-- profiles sin aceptación no falla: no cambia ninguna fila (la copia de datos del alta en el retorno de Google o del enlace se
-- repite en la incorporación, ya con la aceptación).
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'cases', 'case_messages', 'entities', 'country_registrations', 'deadline_marks',
                           'custom_deadlines', 'sales_imports', 'oss_sales', 'documents', 'deadline_alert_prefs',
                           'epr_quantities', 'products']
  loop
    execute format('create policy terms_required_insert on public.%I as restrictive for insert to authenticated'
                   ' with check ((select app_private.terms_ok()))', t);
    execute format('create policy terms_required_update on public.%I as restrictive for update to authenticated'
                   ' using ((select app_private.terms_ok())) with check ((select app_private.terms_ok()))', t);
    execute format('create policy terms_required_delete on public.%I as restrictive for delete to authenticated'
                   ' using ((select app_private.terms_ok()))', t);
  end loop;
end $$;

-- RPC del cliente que escriben: la misma exigencia, con un error claro ('terms_not_accepted') en lugar del fallo genérico de RLS.
-- create_entity: antes solo exigía la política de privacidad (que se podía aceptar sola con accept_privacy_policy).
create or replace function public.create_entity(p_legal_name text, p_country text, p_vat_number text) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null or not app_private.not_anonymous() or not app_private.mfa_ok() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if not app_private.terms_ok() then
    raise exception 'terms_not_accepted' using errcode = '42501';
  end if;
  insert into public.entities (billing_owner_id, legal_name, country_of_establishment, vat_number)
  values (v_uid, btrim(coalesce(p_legal_name, '')), upper(btrim(coalesce(p_country, ''))),
          nullif(upper(regexp_replace(coalesce(p_vat_number, ''), '[[:space:].-]', '', 'g')), ''))
  returning id into v_id;
  insert into public.entity_members (entity_id, user_id, role) values (v_id, v_uid, 'owner');
  return v_id;
end $$;

-- delete_entity: SECURITY DEFINER, así que la RLS no la frena; el borrado de los datos de una empresa es parte de /app. La supresión
-- de la cuenta entera (derecho del interesado) no pasa por aquí: la atiende el servidor (U10).
create or replace function public.delete_entity(p_entity uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not app_private.not_anonymous() or not app_private.mfa_ok()
     or app_private.entity_role(p_entity) is distinct from 'owner' then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if not app_private.terms_ok() then
    raise exception 'terms_not_accepted' using errcode = '42501';
  end if;
  perform 1 from public.entities e where e.id = p_entity for update;
  if exists (select 1 from public.engagements e where e.entity_id = p_entity) then
    raise exception 'entity_has_engagements' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.service_payments s where s.entity_id = p_entity) then
    raise exception 'entity_has_payments' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.cases c where c.entity_id = p_entity) then
    raise exception 'entity_has_cases' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.documents d where d.entity_id = p_entity) then
    raise exception 'entity_has_documents' using errcode = 'P0001';
  end if;
  delete from public.entities e where e.id = p_entity;
  return true;
end $$;

-- open_client_case: SECURITY INVOKER (la RLS ya lo frenaría); se comprueba antes para devolver el error claro.
create or replace function public.open_client_case(p_entity uuid, p_service_id text, p_title text, p_body text) returns uuid
language plpgsql volatile security invoker set search_path = public, pg_temp as $$
declare
  v_case uuid;
begin
  if auth.uid() is null or not app_private.not_anonymous() then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not app_private.terms_ok() then
    raise exception 'terms_not_accepted' using errcode = '42501';
  end if;
  if p_entity is null or not app_private.can_edit_entity(p_entity) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  insert into public.cases (client_id, entity_id, service_id, title) values (auth.uid(), p_entity, p_service_id, p_title) returning id into v_case;
  insert into public.case_messages (case_id, author_id, body) values (v_case, auth.uid(), p_body);
  return v_case;
end $$;

-- =====================================================================
-- 6. Usuarios de la empresa (TEAM, 20261206120000_team.sql): toda RPC del cliente (invitar, aceptar, revocar, cambiar el rol,
--    quitar y salir) empieza por app_private.team_require_user(); se redefine aquí para que exija también la aceptación vigente,
--    sin copiar cada función. La prueba del catálogo (terms-rls) comprueba el cuerpo de esta función.
-- =====================================================================
create or replace function app_private.team_require_user() returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not app_private.not_anonymous() or not app_private.mfa_ok() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if not app_private.terms_ok() then
    raise exception 'terms_not_accepted' using errcode = '42501';
  end if;
  return v_uid;
end $$;
