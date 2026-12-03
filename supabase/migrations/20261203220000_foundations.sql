-- =====================================================================
-- European Commerce Compliance · cimientos de la plataforma (D-054, unidad U2)
--
-- Estado FINAL consolidado de lo genérico de Asesoría Fiscal Digital (AFD), sin su dominio de autónomo (facturas,
-- documentos, VeriFactu, declaraciones, asistente, conciliación…). No se encadenan las 27 migraciones de AFD.
--
-- Principios (los mismos que AFD):
--  * RLS activada en TODAS las tablas. Sin política = denegado.
--  * Un cliente solo ve sus filas (auth.uid()).
--  * Política RESTRICTIVA mfa_required en todas las tablas salvo staff: quien tiene un factor verificado solo opera con
--    un JWT aal2, y una sesión anónima de Supabase no opera nunca (staff queda fuera: la guarda de /admin necesita leer
--    la propia fila con aal1).
--  * El personal (staff) solo accede con MFA (aal2) a expedientes asignados y abiertos (el profesional, además, al perfil
--    de ese cliente). El administrador NO lee datos de clientes por RLS: solo con las funciones admin_* de service_role,
--    tras requireAdmin() en el servidor y con rastro en admin_audit_log.
--  * Las escrituras sensibles (suscripciones, webhooks, correos, solicitudes de encargo, auditoría) solo las hace el
--    servidor con service_role, y casi siempre a través de funciones.
--  * Cada función SECURITY DEFINER fija su search_path y lleva su propio REVOKE; las de servidor comprueban además el
--    rol del JWT (app_private.require_service_role).
--  * GRANT explícito y mínimo al final (revocar primero; los GRANT por columna solo valen sin privilegio de tabla).
--
-- NO aplicada en ningún proyecto. Se aplica en el proyecto Supabase PROPIO de ECC (nunca en el de AFD), por la persona
-- responsable, con `supabase db push` tras revisarla. Reversión: supabase/rollback/20261203220000_foundations.down.sql
-- (solo para un proyecto sin datos reales: borra todas las tablas de esta migración).
-- =====================================================================

-- Sin extensiones: gen_random_uuid() y hashtextextended() son del núcleo de Postgres (≥ 13).
create schema if not exists app_private;

-- Privilegios por defecto: lo que el propietario de las migraciones cree después ya no nace con privilegios para
-- anon/authenticated (Supabase concede ALL en "public" por defecto) ni con EXECUTE para PUBLIC (valor global de Postgres;
-- se revoca sin `in schema`, que es la única forma de quitarlo). Cada tabla o función nueva lleva su GRANT explícito.
-- Límite conocido: solo afecta a objetos creados por este rol (postgres), no a los de supabase_admin.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$ begin new.updated_at = now(); return new; end $$;

-- Defensa en profundidad para las funciones de servidor: además del REVOKE, exigen el rol del JWT.
create or replace function app_private.require_service_role() returns void
language plpgsql stable set search_path = '' as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'permission denied' using errcode = '42501';
  end if;
end $$;

-- =====================================================================
-- 1. Personal (staff) y funciones de autorización
-- =====================================================================
create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'professional', 'support')),
  display_name text not null check (length(display_name) between 1 and 120),
  -- Titulación/colegiación verificada documentalmente; null = sin verificar (no se muestra).
  verified_credentials text check (length(verified_credentials) <= 300),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create or replace function app_private.aal2() returns boolean
language sql stable set search_path = '' as $$ select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2' $$;

create or replace function app_private.staff_role() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select s.role from public.staff s where s.user_id = auth.uid() and s.active
$$;

-- Sin app_private.is_admin(): el administrador NO lee datos de clientes por RLS desde el navegador. El backoffice lee
-- solo con funciones de service_role (admin_*), que el servidor llama tras requireAdmin() y que dejan rastro en
-- admin_audit_log. La guarda de /admin solo necesita leer la propia fila de staff (política staff_self).

-- Inicios de sesión anónimos de Supabase (JWT con is_anonymous = true): sin acceso a datos de cliente ni a las RPC.
create or replace function app_private.not_anonymous() returns boolean
language sql stable set search_path = '' as $$ select not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) $$;

-- Versión vigente de la política de privacidad: fuente ÚNICA en SQL para el alta y para accept_privacy_policy. Debe
-- coincidir con PRIVACY_POLICY_VERSION de src/content/site.ts (lo comprueba tests/unit/privacy-acceptance.test.ts); al
-- publicar otra versión, una migración nueva redefine esta función.
create or replace function app_private.current_privacy_version() returns text
language sql immutable set search_path = '' as $$ select '2026-12-03'::text $$;

-- Segundo factor en la BASE DE DATOS: con un factor verificado, solo vale un JWT aal2.
create or replace function app_private.mfa_ok() returns boolean
language sql stable security definer set search_path = public, auth, pg_temp as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
$$;

-- =====================================================================
-- 2. Perfil de la empresa cliente (sin los campos fiscales del autónomo de AFD)
-- =====================================================================
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (length(full_name) <= 120),
  company_name text check (length(company_name) between 1 and 160),
  -- País de establecimiento: ISO 3166-1 alfa-2 en mayúsculas (la lista cerrada la valida la aplicación).
  country_of_establishment text check (country_of_establishment ~ '^[A-Z]{2}$'),
  -- NIF-IVA o identificador fiscal extranjero, normalizado por el servidor: mayúsculas y sin espacios, puntos ni guiones.
  vat_number text check (vat_number ~ '^[A-Z0-9]{2,20}$'),
  onboarding_step text not null default 'start' check (onboarding_step ~ '^[a-z0-9_]{1,30}$'),
  -- Consentimientos: solo los fija el servidor (trigger de alta / set_marketing_consent / accept_privacy_policy).
  marketing_consent_at timestamptz,
  privacy_accepted_at timestamptz,
  privacy_policy_version text check (privacy_policy_version ~ '^[A-Za-z0-9._-]{1,32}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint privacy_version_requires_acceptance check (privacy_policy_version is null or privacy_accepted_at is not null)
);
create trigger profiles_updated before update on public.profiles for each row execute function public.set_updated_at();

-- Crea el perfil al registrarse. La aceptación de la política solo consta si el metadato lleva la marca
-- `privacy_accepted` Y la versión VIGENTE (app_private.current_privacy_version); si no, queda vacía y la app la pedirá en
-- /aceptar-condiciones/. La hora la pone el servidor (now()). Datos mal formados no rompen el alta: se ignoran.
create or replace function app_private.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ok boolean := coalesce(new.raw_user_meta_data ->> 'privacy_accepted', '') = 'true'
              and (new.raw_user_meta_data ->> 'privacy_policy_version') is not distinct from app_private.current_privacy_version();
begin
  insert into public.profiles (id, privacy_accepted_at, privacy_policy_version)
  values (new.id, case when v_ok then now() end, case when v_ok then app_private.current_privacy_version() end)
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function app_private.handle_new_user();

-- Consentimiento comercial: el usuario lo da o lo retira; la hora la pone el servidor. Con segundo factor, solo aal2;
-- nunca una sesión anónima.
create or replace function public.set_marketing_consent(p_granted boolean) returns void
language sql volatile security definer set search_path = public, pg_temp as $$
  update public.profiles
     set marketing_consent_at = case when p_granted then now() end
   where id = auth.uid() and app_private.mfa_ok() and app_private.not_anonymous()
$$;

-- Aceptación de la política de privacidad por el propio usuario (p. ej. alta con Google). Solo si aún no consta y solo
-- para la versión vigente (app_private.current_privacy_version). Nunca una sesión anónima.
create or replace function public.accept_privacy_policy(p_version text) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_current constant text := app_private.current_privacy_version();
  v_rows int;
begin
  if auth.uid() is null or p_version is distinct from v_current then
    return false;
  end if;
  if not app_private.mfa_ok() or not app_private.not_anonymous() then
    return false;
  end if;
  update public.profiles
     set privacy_accepted_at = now(), privacy_policy_version = v_current
   where id = auth.uid() and privacy_accepted_at is null;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end $$;

-- Si al confirmarse el correo el metadato ya no lleva privacy_accepted = 'true' (p. ej. Google vincula una cuenta creada
-- por otra persona y sin confirmar), o el metadato pierde la marca, se borra la aceptación: quien la dio no es quien ahora
-- controla la cuenta.
create or replace function app_private.clear_privacy_on_identity_change() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old boolean := coalesce(old.raw_user_meta_data ->> 'privacy_accepted', '') = 'true';
  v_new boolean := coalesce(new.raw_user_meta_data ->> 'privacy_accepted', '') = 'true';
begin
  if (old.email_confirmed_at is null and new.email_confirmed_at is not null and not v_new) or (v_old and not v_new) then
    update public.profiles set privacy_accepted_at = null, privacy_policy_version = null where id = new.id;
  end if;
  return new;
end $$;
create trigger on_auth_user_identity_change after update of email_confirmed_at, raw_user_meta_data on auth.users
  for each row execute function app_private.clear_privacy_on_identity_change();

-- =====================================================================
-- 3. Expedientes (servicios profesionales) y mensajes
-- =====================================================================
create table public.cases (
  id uuid primary key default gen_random_uuid(),
  -- RESTRICT a propósito: una cuenta con expedientes no se borra sin pasar por el procedimiento de supresión (U10,
  -- docs/PLATFORM-PORT.md), que decide qué se conserva del encargo y qué se borra o se anonimiza.
  client_id uuid not null references public.profiles (id) on delete restrict,
  service_id text not null check (service_id ~ '^[a-z0-9_-]{1,60}$'),
  title text not null check (length(title) between 1 and 200),
  status text not null default 'requested' check (status in ('requested', 'quoted', 'accepted', 'in_progress', 'waiting_client', 'closed', 'cancelled')),
  -- Si se borra la cuenta del miembro del personal, el expediente queda sin asignar (no se bloquea el borrado).
  assigned_to uuid references public.staff (user_id) on delete set null,
  quoted_amount numeric(12, 2) check (quoted_amount >= 0),
  engagement_signed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cases_client_idx on public.cases (client_id, created_at desc);
create index cases_assigned_idx on public.cases (assigned_to) where status not in ('closed', 'cancelled');
create index cases_updated_idx on public.cases (updated_at desc, id desc);
create trigger cases_updated before update on public.cases for each row execute function public.set_updated_at();

/**
 * ¿Puede el usuario actual ver el PERFIL de este cliente? El propio titular, o un profesional activo, con MFA y asignado a
 * un expediente abierto del cliente. Diferencia deliberada con is_assigned_staff: el personal de soporte asignado ve el
 * expediente y sus mensajes, pero no la ficha de empresa del cliente (mínimo dato). El admin no lee por aquí.
 */
create or replace function app_private.can_access_client(p_client uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_client = auth.uid()
      or (app_private.aal2() and app_private.staff_role() = 'professional' and exists (
            select 1 from public.cases c
             where c.client_id = p_client and c.assigned_to = auth.uid()
               and c.status not in ('closed', 'cancelled')))
$$;

/** ¿Es el usuario actual personal activo (cualquier rol), con MFA, asignado a este expediente abierto? */
create or replace function app_private.is_assigned_staff(p_case uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select app_private.aal2()
     and app_private.staff_role() is not null
     and exists (
           select 1 from public.cases c
            where c.id = p_case and c.assigned_to = auth.uid()
              and c.status not in ('closed', 'cancelled'))
$$;

create table public.case_messages (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  -- Null = autor con la cuenta ya borrada (el mensaje se conserva con el expediente). Al insertar, siempre auth.uid().
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (length(body) between 1 and 10000),
  -- Respuesta del personal pendiente de avisar por correo (la fija solo el servidor).
  email_status text not null default 'not_applicable' check (email_status in ('not_applicable', 'pending', 'sent')),
  emailed_at timestamptz,
  created_at timestamptz not null default now()
);
create index case_messages_case_idx on public.case_messages (case_id, created_at);
create index case_messages_author_idx on public.case_messages (author_id, created_at);

-- Límite de escritura ATÓMICO de mensajes de clientes: 20 por hora y 100 por día por autor (todos sus expedientes), bajo
-- un bloqueo consultivo por autor. Cubre también un INSERT de muchas filas en una sola sentencia (PostgREST): el
-- disparador BEFORE de cada fila ve las filas anteriores de la misma sentencia. No cuenta el personal (staff) ni el
-- servidor (sin auth.uid()).
create or replace function app_private.case_messages_client_limit() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_hour integer;
  v_day integer;
begin
  if auth.uid() is null or new.author_id is null or exists (select 1 from public.staff s where s.user_id = new.author_id) then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.author_id::text, 7002));
  select count(*) filter (where created_at > clock_timestamp() - make_interval(hours => 1)), count(*)
    into v_hour, v_day
    from public.case_messages
   where author_id = new.author_id
     and created_at > clock_timestamp() - make_interval(hours => 24);
  if v_hour >= 20 or v_day >= 100 then
    raise exception 'message_rate_limit' using errcode = 'P0001', hint = 'Como mucho 20 mensajes por hora y 100 al día';
  end if;
  return new;
end $$;
create trigger case_messages_client_limit before insert on public.case_messages
  for each row execute function app_private.case_messages_client_limit();

-- Límite diario ATÓMICO de altas del propio cliente (3 en 24 h, bajo un bloqueo consultivo por cliente). Vale para
-- cualquier camino del cliente; las altas del personal o del servidor no cuentan.
create or replace function app_private.cases_client_daily_limit() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_count integer;
begin
  if auth.uid() is null or new.client_id is distinct from auth.uid() then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.client_id::text, 7001));
  select count(*) into v_count
    from public.cases
   where client_id = new.client_id
     and created_at > clock_timestamp() - make_interval(hours => 24);
  if v_count >= 3 then
    raise exception 'case_daily_limit' using errcode = 'P0001', hint = 'Como mucho 3 expedientes al día por cliente';
  end if;
  return new;
end $$;
create trigger cases_client_daily_limit before insert on public.cases
  for each row execute function app_private.cases_client_daily_limit();

-- Expediente y primer mensaje juntos o nada. SECURITY INVOKER: se aplican RLS (también mfa_required), los GRANT por
-- columna y el límite diario.
create or replace function public.open_client_case(p_service_id text, p_title text, p_body text) returns uuid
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

-- =====================================================================
-- 4. Suscripciones y uso (solo escribe el servidor: webhook de Stripe y conciliación)
-- =====================================================================
create table public.subscriptions (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- Planes de suscripción de ECC (decididos con el estudio de competencia, docs/COMPETITIVE-FEATURES.md): gratuito,
  -- Control y Empresa. «Gestión» NO es una suscripción: se paga por encargo (advisory_requests / cases).
  -- Misma lista en admin_list_users; un plan nuevo exige migración.
  plan text not null default 'free' check (plan in ('free', 'control', 'empresa')),
  status text not null default 'active' check (status in ('active', 'trialing', 'past_due', 'canceled', 'incomplete', 'unpaid')),
  billing_interval text check (billing_interval in ('month', 'year')),
  -- Cambio programado (bajada a fin de periodo): solo entre planes de pago.
  pending_plan text check (pending_plan in ('control', 'empresa')),
  pending_interval text check (pending_interval in ('month', 'year')),
  pending_change_at timestamptz,
  stripe_customer_id text unique check (length(stripe_customer_id) <= 255),
  stripe_subscription_id text unique check (length(stripe_subscription_id) <= 255),
  stripe_schedule_id text check (length(stripe_schedule_id) <= 255),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  reconciled_at timestamptz,
  updated_at timestamptz not null default now()
);
create index subscriptions_reconcile_idx on public.subscriptions (reconciled_at nulls first) where stripe_customer_id is not null;
create index subscriptions_updated_idx on public.subscriptions (updated_at desc, user_id desc);
create trigger subscriptions_updated before update on public.subscriptions for each row execute function public.set_updated_at();

create table public.usage_counters (
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- AAAA-MM (cuota mensual) o AAAA-MM-DD (topes diarios).
  period text not null check (period ~ '^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$'),
  -- TODO(U7): la lista cerrada de métricas sale de los límites de los planes; de momento, solo formato.
  metric text not null check (metric ~ '^[a-z][a-z0-9_]{0,39}$'),
  value bigint not null default 0 check (value >= 0),
  primary key (user_id, period, metric)
);

-- Ledger idempotente de webhooks de Stripe.
create table public.stripe_webhook_events (
  event_id text primary key check (length(event_id) <= 255),
  type text not null check (length(type) <= 100),
  stripe_created_at timestamptz,
  received_at timestamptz not null default now(),
  status text not null default 'received' check (status in ('received', 'processing', 'processed', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  processed_at timestamptz,
  last_error text check (length(last_error) <= 2000),
  related_customer_id text,
  related_subscription_id text,
  updated_at timestamptz not null default now()
);
create index stripe_webhook_events_open_idx on public.stripe_webhook_events (status, updated_at) where status <> 'processed';
create trigger stripe_webhook_events_updated before update on public.stripe_webhook_events for each row execute function public.set_updated_at();

-- 'process' (se reclama), 'in_progress' (otro lo procesa; uno atascado más de 15 min se reclama) o 'already_processed'.
create or replace function public.claim_stripe_event(p_event_id text, p_type text, p_stripe_created_at timestamptz, p_customer_id text, p_subscription_id text)
returns text language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_status text;
begin
  perform app_private.require_service_role();
  insert into public.stripe_webhook_events (event_id, type, stripe_created_at, related_customer_id, related_subscription_id)
  values (p_event_id, p_type, p_stripe_created_at, p_customer_id, p_subscription_id)
  on conflict (event_id) do nothing;
  update public.stripe_webhook_events set status = 'processing', attempts = attempts + 1
   where event_id = p_event_id
     and (status in ('received', 'failed') or (status = 'processing' and updated_at < now() - interval '15 minutes'));
  if found then return 'process'; end if;
  select status into v_status from public.stripe_webhook_events where event_id = p_event_id;
  if v_status = 'processed' then return 'already_processed'; end if;
  return 'in_progress';
end $$;

-- =====================================================================
-- 5. Correos automáticos de servicio y seguridad (sin los tipos de VeriFactu de AFD)
--
-- Un registro por correo que la app decide enviar: solo el tipo, el titular, una clave de idempotencia, el estado, las
-- fechas y el id que devuelve Resend; nunca el destinatario, el asunto ni el contenido. Conservación: 12 meses.
-- =====================================================================
create table public.email_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- auth_signup / auth_recovery: correos de acceso propios (confirmación del alta y nueva contraseña), mismos nombres
  -- que el código portado de AFD (src/server/auth/email-access.ts).
  kind text not null check (kind in (
    'welcome', 'login_alert', 'password_changed', 'mfa_enabled', 'mfa_disabled', 'auth_signup', 'auth_recovery'
  )),
  dedupe_key text not null check (char_length(dedupe_key) between 1 and 200),
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'suppressed')),
  attempts smallint not null default 1 check (attempts between 0 and 10),
  provider_id text check (provider_id is null or char_length(provider_id) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  constraint email_log_dedupe unique (user_id, dedupe_key)
);
create index email_log_user_kind_idx on public.email_log (user_id, kind, created_at desc);
create index email_log_created_idx on public.email_log (created_at);

-- Reserva atómica (bloqueo por titular): 'duplicate' si la clave existe (salvo fallido o colgado > 15 min, que se
-- reintenta hasta p_max_attempts); 'suppressed' si se llegó al tope diario del tipo (p_daily_max, por defecto 20, nunca
-- más de 50; SIN fila, id null) o si en la ventana hay un correo de p_quiet_kinds (con fila); 'claimed' en otro caso.
-- Devuelve la fecha de la reserva (el contenido del correo usa esa fecha en cada reintento).
create or replace function public.email_log_claim(
  p_user_id uuid,
  p_kind text,
  p_dedupe_key text,
  p_window_seconds integer default null,
  p_quiet_kinds text[] default null,
  p_max_attempts integer default 3,
  p_daily_max integer default null
) returns table (id uuid, outcome text, attempts integer, created_at timestamptz)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_row public.email_log%rowtype;
  v_daily_max integer := least(greatest(coalesce(p_daily_max, 20), 1), 50);
begin
  perform app_private.require_service_role();
  if p_user_id is null or p_kind is null or p_dedupe_key is null then
    raise exception 'email_log_claim: argumentos obligatorios' using errcode = '22004';
  end if;

  -- Conservación (12 meses): un lote acotado por llamada, sin esperar a filas bloqueadas por otra transacción.
  delete from public.email_log d
   where d.id in (select o.id from public.email_log o where o.created_at < now() - interval '12 months' limit 200 for update skip locked);

  perform pg_advisory_xact_lock(hashtextextended('email_log:' || p_user_id::text, 0));

  select * into v_row from public.email_log l where l.user_id = p_user_id and l.dedupe_key = p_dedupe_key;
  if found then
    if v_row.attempts < p_max_attempts
       and (v_row.status = 'failed' or (v_row.status = 'pending' and v_row.updated_at < now() - interval '15 minutes')) then
      update public.email_log l set status = 'pending', attempts = l.attempts + 1, updated_at = now()
       where l.id = v_row.id returning l.attempts into v_row.attempts;
      return query select v_row.id, 'claimed'::text, v_row.attempts::integer, v_row.created_at;
    else
      return query select v_row.id, 'duplicate'::text, v_row.attempts::integer, v_row.created_at;
    end if;
    return;
  end if;

  -- Tope diario alcanzado: 'suppressed' SIN escribir fila (id null). Así las peticiones por encima del tope no hacen
  -- crecer la tabla; una repetición de la misma clave se vuelve a evaluar (y sigue suprimida mientras dure el tope).
  if (select count(*) from public.email_log l
       where l.user_id = p_user_id and l.kind = p_kind and l.status in ('pending', 'sent', 'failed')
         and l.created_at > now() - interval '24 hours') >= v_daily_max then
    return query select null::uuid, 'suppressed'::text, 0, now();
    return;
  end if;

  -- Ventana de silencio (p. ej. un aviso de inicio de sesión cada 10 minutos): queda registrada, así la misma clave
  -- devuelve 'duplicate' y no se vuelve a evaluar; pero como mucho 50 filas por titular, tipo y día (de cualquier
  -- estado): por encima, 'suppressed' sin fila.
  if p_window_seconds is not null and p_window_seconds > 0 and exists (
        select 1 from public.email_log l
         where l.user_id = p_user_id
           and l.kind = any (coalesce(p_quiet_kinds, array[p_kind]))
           and l.status in ('pending', 'sent')
           and l.created_at > now() - make_interval(secs => p_window_seconds)) then
    if (select count(*) from public.email_log l
         where l.user_id = p_user_id and l.kind = p_kind and l.created_at > now() - interval '24 hours') >= 50 then
      return query select null::uuid, 'suppressed'::text, 0, now();
      return;
    end if;
    insert into public.email_log (user_id, kind, dedupe_key, status, attempts)
    values (p_user_id, p_kind, p_dedupe_key, 'suppressed', 0)
    returning * into v_row;
    return query select v_row.id, 'suppressed'::text, 0, v_row.created_at;
    return;
  end if;

  insert into public.email_log (user_id, kind, dedupe_key) values (p_user_id, p_kind, p_dedupe_key) returning * into v_row;
  return query select v_row.id, 'claimed'::text, v_row.attempts::integer, v_row.created_at;
end $$;

-- Purga todo lo de más de 12 meses (tarea programada; la reserva ya purga por lotes). Devuelve las filas borradas.
create or replace function public.email_log_purge() returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_n integer;
begin
  perform app_private.require_service_role();
  with d as (delete from public.email_log where created_at < now() - interval '12 months' returning 1) select count(*)::int into v_n from d;
  return v_n;
end $$;

-- =====================================================================
-- 6. Backoffice: registro de auditoría (solo inserción) y límite de la contraseña de emergencia
--
-- Quién es administrador: public.staff (role = 'admin', active). El cliente solo puede LEER su propia fila (o todas si
-- es admin con MFA) y no tiene INSERT, UPDATE ni DELETE: nadie se concede el rol. El alta la hace el titular con
-- service_role o desde el panel SQL.
-- =====================================================================
create table public.admin_audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  -- Sin clave foránea: el registro sobrevive aunque se borre la cuenta del admin.
  admin_id uuid not null,
  admin_email text check (length(admin_email) <= 320),
  action text not null check (action ~ '^[a-z][a-z0-9_.]{0,59}$'),
  path text check (length(path) <= 200),
  target_id text check (length(target_id) <= 80),
  -- Solo metadatos (filtros usados, nº de filas). Nunca datos fiscales ni contenido.
  meta jsonb not null default '{}' check (pg_column_size(meta) <= 2048)
);
create index admin_audit_log_at_idx on public.admin_audit_log (at desc, id desc);
create index admin_audit_log_admin_idx on public.admin_audit_log (admin_id, at desc);

-- Solo inserción, también para service_role y el propietario: UPDATE, DELETE o TRUNCATE fallan. Una purga por
-- retención exigirá una migración explícita.
create or replace function app_private.admin_audit_log_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'admin_audit_log is append-only (% not allowed)', tg_op using errcode = '42501';
end $$;
create trigger admin_audit_log_append_only before update or delete or truncate on public.admin_audit_log
  for each statement execute function app_private.admin_audit_log_append_only();

-- Contraseña de emergencia del backoffice: se reserva un intento ANTES de comparar (dos peticiones en paralelo no pasan
-- del límite) y se borran los intentos del usuario al acertar.
create table public.admin_backup_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  at timestamptz not null default now()
);
create index admin_backup_attempts_user_idx on public.admin_backup_attempts (user_id, at desc);

-- true = intento reservado (se puede comparar); false = bloqueado (≥ 5 intentos en 15 min).
create or replace function public.admin_backup_reserve(p_user uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_n integer;
begin
  perform app_private.require_service_role();
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  delete from public.admin_backup_attempts where at < now() - interval '1 day';
  select count(*) into v_n from public.admin_backup_attempts where user_id = p_user and at > now() - interval '15 minutes';
  if v_n >= 5 then
    return false;
  end if;
  insert into public.admin_backup_attempts (user_id) values (p_user);
  return true;
end $$;

create or replace function public.admin_backup_clear(p_user uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform app_private.require_service_role();
  delete from public.admin_backup_attempts where user_id = p_user;
end $$;

-- =====================================================================
-- 7. Solicitudes de encargo profesional (adaptación de advisory_requests de AFD a ECC)
--
-- Peticiones de un servicio profesional de ECC (representación fiscal, OSS/IOSS, EPR…) desde la web o la plataforma.
-- Mismo modelo que AFD:
--  * Nadie desde el navegador: RLS sin políticas y sin GRANT para anon ni authenticated (ni un admin con MFA).
--  * El servidor guarda con advisory_request_create (límite por correo normalizado, atómico; sin tope global, para que
--    un abuso no bloquee solicitudes legítimas). El acuse tiene su propio cupo (advisory_ack_claim). El backoffice lee y
--    actualiza con funciones de service_role; cada cambio deja su fila en admin_audit_log en la misma transacción.
--  * Retención: descartadas o cerradas, 12 meses desde el cierre; abiertas sin encargo y sin movimiento, 12 meses desde la
--    última actualización; las activas pasan a la conservación del encargo (no se purgan).
--  * Cobro: el admin puede guardar el enlace de pago de Stripe que envía con la hoja de encargo (solo la URL). El pago no
--    sustituye la aceptación del encargo (D-045). No se crea ningún cobro desde la base de datos.
-- Diferencias con AFD: sin `tier` (planes «Con asesor») ni NIF español; con empresa, país, NIF-IVA e idioma.
-- =====================================================================
create table public.advisory_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Servicio del catálogo de ECC (slug) o null = consulta general de encargo.
  service_id text check (service_id ~ '^[a-z0-9-]{1,60}$'),
  -- Idioma de la página desde la que se pidió (mismos que src/lib/leads/schema.ts).
  locale text not null default 'es' check (locale in ('es', 'en', 'fr', 'de', 'it', 'nl')),
  name text not null check (length(name) between 2 and 120),
  -- Misma regla que isValidAddress (correo), en minúsculas.
  email text not null check (
    length(email) <= 254 and email = lower(email)
    and email ~ '^[^[:space:]@<>"'',;:()\\\[\]]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
  ),
  -- Huella SHA-256 del correo normalizado (sin +alias; en Gmail, sin puntos): límites por correo y cupo de acuses.
  email_key text not null check (email_key ~ '^[0-9a-f]{64}$'),
  phone text check (length(phone) between 6 and 40),
  company_name text check (length(company_name) between 1 and 160),
  country text check (country ~ '^[A-Z]{2}$'),
  vat_number text check (vat_number ~ '^[A-Z0-9]{2,20}$'),
  message text not null check (length(message) between 15 and 2000),
  consent_version text not null check (consent_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  consent_at timestamptz not null default now(),
  status text not null default 'nueva' check (status in ('nueva', 'contactada', 'encargo_enviado', 'activa', 'cerrada', 'descartada')),
  closed_at timestamptz,
  payment_link text check (payment_link ~ '^https://(buy|checkout)\.stripe\.com/[A-Za-z0-9_/=-]{1,200}$'),
  admin_note text check (length(admin_note) <= 2000),
  notified_at timestamptz,
  acknowledged_at timestamptz,
  ack_claimed_at timestamptz
);
create index advisory_requests_created_idx on public.advisory_requests (created_at desc, id desc);
create index advisory_requests_status_idx on public.advisory_requests (status, created_at desc);
create index advisory_requests_email_key_idx on public.advisory_requests (email_key, created_at desc);
create index advisory_requests_ack_idx on public.advisory_requests (ack_claimed_at desc) where ack_claimed_at is not null;

create or replace function public.advisory_requests_purge() returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v integer;
begin
  perform app_private.require_service_role();
  delete from public.advisory_requests r
   where (r.status in ('descartada', 'cerrada') and r.closed_at < now() - interval '12 months')
      or (r.status in ('nueva', 'contactada', 'encargo_enviado') and r.updated_at < now() - interval '12 months');
  get diagnostics v = row_count;
  return v;
end $$;

-- Alta con límite: hasta p_per_email solicitudes por correo normalizado en 24 h ('created' con su id o 'limited_email').
create or replace function public.advisory_request_create(
  p_service_id text,
  p_name text,
  p_email text,
  p_email_key text,
  p_phone text,
  p_company_name text,
  p_country text,
  p_vat_number text,
  p_message text,
  p_consent_version text,
  p_locale text default 'es',
  p_per_email integer default 3
) returns table (id uuid, outcome text)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_per_email integer := least(greatest(coalesce(p_per_email, 3), 1), 10);
  v_id uuid;
begin
  perform app_private.require_service_role();
  perform pg_advisory_xact_lock(hashtext('advisory_requests:' || coalesce(p_email_key, '')));
  perform public.advisory_requests_purge();
  if (select count(*) from public.advisory_requests r where r.email_key = p_email_key and r.created_at > now() - interval '24 hours') >= v_per_email then
    return query select null::uuid, 'limited_email'::text;
    return;
  end if;
  insert into public.advisory_requests (service_id, locale, name, email, email_key, phone, company_name, country, vat_number, message, consent_version)
  values (
    nullif(p_service_id, ''),
    coalesce(nullif(p_locale, ''), 'es'),
    btrim(p_name),
    v_email,
    p_email_key,
    nullif(btrim(coalesce(p_phone, '')), ''),
    nullif(btrim(coalesce(p_company_name, '')), ''),
    nullif(upper(btrim(coalesce(p_country, ''))), ''),
    nullif(upper(regexp_replace(coalesce(p_vat_number, ''), '[[:space:].-]', '', 'g')), ''),
    btrim(p_message),
    p_consent_version
  )
  returning advisory_requests.id into v_id;
  return query select v_id, 'created'::text;
end $$;

-- Cupo de acuses: como mucho p_per_key por correo normalizado en 24 h y p_global en total en 24 h. Reserva el acuse de la
-- solicitud p_id una sola vez. Si devuelve false, no se envía acuse (la solicitud sigue guardada).
create or replace function public.advisory_ack_claim(p_id uuid, p_email_key text, p_per_key integer default 1, p_global integer default 50) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_per_key integer := least(greatest(coalesce(p_per_key, 1), 1), 5);
  v_global integer := least(greatest(coalesce(p_global, 50), 1), 500);
  v_rows integer;
begin
  perform app_private.require_service_role();
  perform pg_advisory_xact_lock(hashtext('advisory_requests:ack'));
  if (select count(*) from public.advisory_requests r where r.ack_claimed_at > now() - interval '24 hours') >= v_global then
    return false;
  end if;
  if (select count(*) from public.advisory_requests r where r.email_key = p_email_key and r.ack_claimed_at > now() - interval '24 hours') >= v_per_key then
    return false;
  end if;
  update public.advisory_requests r set ack_claimed_at = now() where r.id = p_id and r.email_key = p_email_key and r.ack_claimed_at is null;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end $$;

create or replace function public.admin_list_advisory_requests(
  p_status text default null,
  p_search text default null,
  p_after_created timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 50
) returns table (
  id uuid, created_at timestamptz, updated_at timestamptz, service_id text, name text, email text,
  company_name text, country text, status text, has_payment_link boolean
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_search text := nullif(lower(left(btrim(coalesce(p_search, '')), 100)), '');
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 201);
begin
  perform app_private.require_service_role();
  if p_status is not null and p_status not in ('nueva', 'contactada', 'encargo_enviado', 'activa', 'cerrada', 'descartada') then
    raise exception 'estado no válido';
  end if;
  return query
  select r.id, r.created_at, r.updated_at, r.service_id, r.name, r.email, r.company_name, r.country, r.status, r.payment_link is not null
  from public.advisory_requests r
  where (p_status is null or r.status = p_status)
    and (v_search is null
         or position(v_search in lower(r.name)) > 0
         or position(v_search in r.email) > 0
         or position(v_search in lower(coalesce(r.company_name, ''))) > 0
         or r.id::text = v_search)
    and (p_after_created is null or (r.created_at, r.id) < (p_after_created, coalesce(p_after_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
  order by r.created_at desc, r.id desc
  limit v_limit;
end $$;

create or replace function public.admin_advisory_request_detail(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
begin
  perform app_private.require_service_role();
  select to_jsonb(r) into v from public.advisory_requests r where r.id = p_id;
  return v;
end $$;

create or replace function public.admin_update_advisory_request(
  p_id uuid,
  p_admin uuid,
  p_admin_email text,
  p_status text,
  p_payment_link text,
  p_note text
) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_before text;
  v_link text := nullif(btrim(coalesce(p_payment_link, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  perform app_private.require_service_role();
  if p_status is null or p_status not in ('nueva', 'contactada', 'encargo_enviado', 'activa', 'cerrada', 'descartada') then
    raise exception 'estado no válido';
  end if;
  if not exists (select 1 from public.staff s where s.user_id = p_admin and s.role = 'admin' and s.active) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  select r.status into v_before from public.advisory_requests r where r.id = p_id for update;
  if v_before is null then
    return false;
  end if;
  update public.advisory_requests
     set status = p_status, payment_link = v_link, admin_note = v_note, updated_at = now(),
         closed_at = case
           when p_status not in ('descartada', 'cerrada') then null
           when v_before in ('descartada', 'cerrada') then coalesce(closed_at, now())
           else now()
         end
   where id = p_id;
  -- Auditoría en la misma transacción. Solo metadatos: nunca el enlace ni la nota.
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'advisory.update', '/admin/solicitudes/' || p_id::text || '/', p_id::text,
          jsonb_build_object('from', v_before, 'to', p_status, 'payment_link', v_link is not null, 'note_chars', coalesce(length(v_note), 0)));
  return true;
end $$;

-- =====================================================================
-- 8. Lecturas transversales del backoffice (solo service_role, tras requireAdmin() en el servidor)
--
-- Principio de mínimo dato: ni NIF-IVA (solo si consta), ni contenido de mensajes, ni importes. Sin los contadores de
-- facturas y documentos de AFD (ECC no tiene esas tablas en esta fase).
-- =====================================================================
create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
begin
  perform app_private.require_service_role();
  select jsonb_build_object(
    'users_total', (select count(*) from public.profiles),
    'signups_7d', (select count(*) from public.profiles where created_at >= now() - interval '7 days'),
    'signups_30d', (select count(*) from public.profiles where created_at >= now() - interval '30 days'),
    -- Plan efectivo: solo cuenta el de pago si la suscripción está al corriente.
    'users_by_plan', coalesce((
      select jsonb_object_agg(plan, n) from (
        select case when s.status in ('active', 'trialing') then s.plan else 'free' end as plan, count(*) as n
        from public.profiles p left join public.subscriptions s on s.user_id = p.id
        group by 1
      ) t), '{}'::jsonb),
    'subscriptions_by_status', coalesce((
      select jsonb_agg(jsonb_build_object('plan', plan, 'status', status, 'n', n)) from (
        select plan, status, count(*) as n from public.subscriptions group by 1, 2
      ) t), '[]'::jsonb),
    'cases_open', (select count(*) from public.cases where status not in ('closed', 'cancelled')),
    'advisory_requests_open', (select count(*) from public.advisory_requests where status in ('nueva', 'contactada', 'encargo_enviado'))
  ) into v;
  return v;
end $$;

-- Usuarios: búsqueda por correo, nombre, empresa o uuid; filtro por plan efectivo; paginación por clave (created_at, id)
-- sin OFFSET (la clave de continuación se devuelve tal cual, con microsegundos).
create or replace function public.admin_list_users(
  p_search text default null,
  p_plan text default null,
  p_after_created timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 50
) returns table (
  id uuid, email text, full_name text, company_name text, country_of_establishment text, created_at timestamptz,
  last_sign_in_at timestamptz, plan text, status text, cases bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_search text := nullif(lower(left(trim(coalesce(p_search, '')), 100)), '');
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 201);
begin
  perform app_private.require_service_role();
  if p_plan is not null and p_plan not in ('free', 'control', 'empresa') then
    raise exception 'plan no válido';
  end if;
  return query
  with page as (
    select p.id, u.email::text as email, p.full_name, p.company_name, p.country_of_establishment, p.created_at, u.last_sign_in_at,
           case when s.status in ('active', 'trialing') then s.plan else 'free' end as plan,
           coalesce(s.status, 'none') as status
    from public.profiles p
    left join auth.users u on u.id = p.id
    left join public.subscriptions s on s.user_id = p.id
    where (v_search is null
           or position(v_search in lower(coalesce(u.email, ''))) > 0
           or position(v_search in lower(coalesce(p.full_name, ''))) > 0
           or position(v_search in lower(coalesce(p.company_name, ''))) > 0
           or p.id::text = v_search)
      and (p_plan is null or (case when s.status in ('active', 'trialing') then s.plan else 'free' end) = p_plan)
      and (p_after_created is null or (p.created_at, p.id) < (p_after_created, coalesce(p_after_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
    order by p.created_at desc, p.id desc
    limit v_limit
  )
  select g.id, g.email, g.full_name, g.company_name, g.country_of_establishment, g.created_at, g.last_sign_in_at, g.plan, g.status,
         (select count(*) from public.cases c where c.client_id = g.id)
  from page g
  order by g.created_at desc, g.id desc;
end $$;

-- Ficha de un usuario: metadatos de cuenta y contadores. Del NIF-IVA solo si consta (has_vat_number), nunca el valor.
create or replace function public.admin_user_detail(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
begin
  perform app_private.require_service_role();
  select jsonb_build_object(
    'id', p.id,
    'email', u.email,
    'email_confirmed_at', u.email_confirmed_at,
    'last_sign_in_at', u.last_sign_in_at,
    'created_at', p.created_at,
    'full_name', p.full_name,
    'company_name', p.company_name,
    'country_of_establishment', p.country_of_establishment,
    'has_vat_number', p.vat_number is not null,
    'onboarding_step', p.onboarding_step,
    'marketing_consent_at', p.marketing_consent_at,
    'privacy_accepted_at', p.privacy_accepted_at,
    'privacy_policy_version', p.privacy_policy_version,
    'subscription', (
      select jsonb_build_object('plan', s.plan, 'status', s.status, 'billing_interval', s.billing_interval,
                                'current_period_end', s.current_period_end, 'cancel_at_period_end', s.cancel_at_period_end,
                                'pending_plan', s.pending_plan, 'stripe_customer_id', s.stripe_customer_id, 'updated_at', s.updated_at)
      from public.subscriptions s where s.user_id = p.id),
    'cases_total', (select count(*) from public.cases c where c.client_id = p.id),
    'cases_open', (select count(*) from public.cases c where c.client_id = p.id and c.status not in ('closed', 'cancelled'))
  ) into v
  from public.profiles p left join auth.users u on u.id = p.id
  where p.id = p_id;
  return v;
end $$;

-- =====================================================================
-- 9. RLS
-- =====================================================================
alter table public.staff enable row level security;
alter table public.profiles enable row level security;
alter table public.cases enable row level security;
alter table public.case_messages enable row level security;
alter table public.subscriptions enable row level security;
alter table public.usage_counters enable row level security;
alter table public.stripe_webhook_events enable row level security;
alter table public.email_log enable row level security;
alter table public.admin_audit_log enable row level security;
alter table public.admin_backup_attempts enable row level security;
alter table public.advisory_requests enable row level security;

-- Ninguna política de cliente da acceso al administrador: el backoffice lee con las funciones admin_* (service_role).

-- staff: cada miembro ve solo su propia fila (la guarda de /admin la lee). Sin escritura de cliente.
create policy staff_self on public.staff for select to authenticated using (user_id = auth.uid());

-- profiles: titular o profesional asignado a un expediente abierto; solo el titular edita.
create policy profiles_select on public.profiles for select to authenticated using (app_private.can_access_client(id));
create policy profiles_update_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Expedientes y mensajes: el cliente siempre ve los suyos; el personal solo si está activo, con MFA y asignado a un
-- expediente abierto.
create policy cases_select on public.cases for select to authenticated
  using (client_id = auth.uid() or (assigned_to = auth.uid() and app_private.is_assigned_staff(id)));
create policy cases_insert_client on public.cases for insert to authenticated
  with check (client_id = auth.uid() and status = 'requested' and assigned_to is null);
create policy messages_select on public.case_messages for select to authenticated
  using (app_private.is_assigned_staff(case_id)
      or exists (select 1 from public.cases c where c.id = case_id and c.client_id = auth.uid()));
create policy messages_insert on public.case_messages for insert to authenticated
  with check (author_id = auth.uid() and (
    app_private.is_assigned_staff(case_id)
    or exists (select 1 from public.cases c where c.id = case_id and c.client_id = auth.uid() and c.status not in ('closed', 'cancelled'))));

create policy subscriptions_select on public.subscriptions for select to authenticated using (user_id = auth.uid());
create policy usage_select on public.usage_counters for select to authenticated using (user_id = auth.uid());
create policy email_log_select on public.email_log for select to authenticated using (user_id = auth.uid());
-- stripe_webhook_events, admin_audit_log, admin_backup_attempts y advisory_requests: sin políticas (solo service_role).

-- Segundo factor y sesiones anónimas: política RESTRICTIVA en todas las tablas salvo staff (también en las de solo
-- servidor, como defensa en profundidad si algún día se les concede algo). Con un factor verificado, solo aal2; una
-- sesión anónima (is_anonymous) no opera nunca.
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'cases', 'case_messages', 'subscriptions', 'usage_counters', 'stripe_webhook_events',
                           'email_log', 'admin_audit_log', 'admin_backup_attempts', 'advisory_requests']
  loop
    execute format('create policy mfa_required on public.%I as restrictive for all to authenticated'
                   ' using ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))'
                   ' with check ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))', t);
  end loop;
end $$;

-- =====================================================================
-- 10. GRANTs explícitos
-- Supabase concede por defecto ALL sobre lo nuevo de "public" a anon, authenticated y service_role: primero se revoca
-- todo y después se concede lo mínimo. Columnas reservadas al servidor (sin GRANT al cliente): consentimientos del
-- perfil; precio, encargo, asignación y estado de expedientes; estado de correo de los mensajes.
-- =====================================================================
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema app_private from public, anon, authenticated;

grant usage on schema public to authenticated;
grant usage on schema app_private to authenticated;
-- Solo las funciones que las políticas llaman directamente; aal2(), staff_role() y current_privacy_version() solo las
-- usan otras funciones SECURITY DEFINER (con los privilegios del propietario) y las de trigger no necesitan EXECUTE.
grant execute on function app_private.mfa_ok(), app_private.not_anonymous(),
  app_private.can_access_client(uuid), app_private.is_assigned_staff(uuid) to authenticated;
grant execute on function public.set_marketing_consent(boolean), public.accept_privacy_policy(text),
  public.open_client_case(text, text, text) to authenticated;

grant select on public.staff, public.subscriptions, public.usage_counters, public.email_log to authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, company_name, country_of_establishment, vat_number, onboarding_step) on public.profiles to authenticated;
grant select on public.cases to authenticated;
grant insert (client_id, service_id, title) on public.cases to authenticated;
grant select on public.case_messages to authenticated;
grant insert (case_id, author_id, body) on public.case_messages to authenticated;

-- service_role: lo que necesita el servidor, nada más donde la tabla es sensible.
revoke all on public.staff, public.profiles, public.cases, public.case_messages, public.subscriptions, public.usage_counters,
  public.stripe_webhook_events, public.email_log, public.admin_audit_log, public.admin_backup_attempts, public.advisory_requests
  from service_role;
grant select, insert, update, delete on public.staff, public.profiles, public.cases, public.case_messages, public.subscriptions,
  public.usage_counters, public.stripe_webhook_events to service_role;
-- email_log: solo se escribe con email_log_claim; el servidor anota el resultado.
grant select on public.email_log to service_role;
grant update (status, provider_id, sent_at, updated_at) on public.email_log to service_role;
-- admin_audit_log: solo inserción (además del disparador append-only).
grant select, insert on public.admin_audit_log to service_role;
grant select, insert, delete on public.admin_backup_attempts to service_role;
-- advisory_requests: alta, purga y cambios por función; el servidor solo anota los avisos enviados.
grant select on public.advisory_requests to service_role;
grant update (notified_at, acknowledged_at) on public.advisory_requests to service_role;

grant execute on function public.claim_stripe_event(text, text, timestamptz, text, text),
  public.email_log_claim(uuid, text, text, integer, text[], integer, integer), public.email_log_purge(),
  public.admin_backup_reserve(uuid), public.admin_backup_clear(uuid),
  public.advisory_requests_purge(),
  public.advisory_request_create(text, text, text, text, text, text, text, text, text, text, text, integer),
  public.advisory_ack_claim(uuid, text, integer, integer),
  public.admin_list_advisory_requests(text, text, timestamptz, uuid, integer), public.admin_advisory_request_detail(uuid),
  public.admin_update_advisory_request(uuid, uuid, text, text, text, text),
  public.admin_overview(), public.admin_list_users(text, text, timestamptz, uuid, integer), public.admin_user_detail(uuid)
  to service_role;

-- =====================================================================
-- 11. Perfiles que falten: usuarios de Auth creados antes de esta migración (el disparador no existía). Idempotente.
-- No se presume aceptación de la política: privacy_accepted_at queda vacío y la app la pedirá.
-- =====================================================================
insert into public.profiles (id)
select u.id from auth.users u
 where not exists (select 1 from public.profiles p where p.id = u.id)
on conflict (id) do nothing;
