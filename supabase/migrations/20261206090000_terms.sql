-- =====================================================================
-- LEGAL-2 · Aceptación obligatoria de las condiciones y del encargo de tratamiento (D-062; docs/LAUNCH-PLAN.md §2.7).
--
-- Una sola versión (TERMS_VERSION de src/content/site.ts) para /condiciones/ y /encargo-tratamiento/ (y /en/terms/, /en/dpa/).
-- Quien no tiene aceptada la versión VIGENTE no usa /app/ (la guarda está en src/server/session.ts) y pasa por
-- /aceptar-condiciones/. Al subir la versión, una migración nueva redefine app_private.current_terms_version() y todos, también
-- los usuarios existentes, vuelven a aceptar (una prueba ata las dos fuentes: tests/unit/terms-migration.test.ts).
--
-- Qué guarda:
--   * profiles.terms_version / terms_accepted_at / business_declared_at: la aceptación VIGENTE de cada persona y la declaración de
--     que usa la plataforma en el ámbito de una actividad empresarial o profesional (B2B). Las tres columnas van juntas (restricción).
--     Sin GRANT de update al cliente: solo se escriben por el alta (handle_new_user, con los metadatos del formulario) o por
--     public.accept_terms. La hora la pone el servidor (now()); la versión debe ser exactamente la vigente.
--   * public.terms_acceptances: historial de SOLO INSERCIÓN (versión, hora y origen de cada aceptación). No se guarda la IP ni el
--     agente de usuario: el texto de privacidad de la plataforma no lo recoge como dato tratado para esta finalidad (minimización,
--     art. 5.1.c RGPD); si el letrado lo quiere como prueba reforzada, se añade con la información previa en la política.
--     Se borra con la cuenta (cascada): no se conserva tras la baja.
--
-- No toca la aceptación de la política de privacidad (profiles.privacy_*), que sigue en accept_privacy_policy.
-- Reversión: supabase/rollback/20261206090000_terms.down.sql (borra las columnas y el historial: los datos de aceptación se pierden).
-- =====================================================================

-- Versión vigente de las condiciones: fuente ÚNICA en SQL para el alta y para accept_terms. Debe coincidir con TERMS_VERSION de
-- src/content/site.ts (lo comprueba tests/unit/terms-migration.test.ts); al publicar otra versión, una migración nueva la redefine.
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
  accepted_at timestamptz not null default now(),
  -- Siempre verdadera: sin la declaración empresarial no hay aceptación.
  business_declared boolean not null check (business_declared),
  source text not null check (source in ('signup', 'accept_page'))
);
create index terms_acceptances_user_idx on public.terms_acceptances (user_id, accepted_at desc);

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
-- 3. Alta: metadatos del formulario (correo) → aceptación vigente + historial
--    Misma regla que la política de privacidad: solo vale con las marcas Y la versión VIGENTE; la hora es now() del servidor.
-- =====================================================================
create or replace function app_private.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ok boolean := coalesce(new.raw_user_meta_data ->> 'privacy_accepted', '') = 'true'
              and (new.raw_user_meta_data ->> 'privacy_policy_version') is not distinct from app_private.current_privacy_version();
  v_terms boolean := coalesce(new.raw_user_meta_data ->> 'terms_accepted', '') = 'true'
                 and coalesce(new.raw_user_meta_data ->> 'business_declared', '') = 'true'
                 and (new.raw_user_meta_data ->> 'terms_version') is not distinct from app_private.current_terms_version();
  v_rows int;
begin
  insert into public.profiles (id, privacy_accepted_at, privacy_policy_version, terms_version, terms_accepted_at, business_declared_at)
  values (new.id,
          case when v_ok then now() end, case when v_ok then app_private.current_privacy_version() end,
          case when v_terms then app_private.current_terms_version() end, case when v_terms then now() end, case when v_terms then now() end)
  on conflict (id) do nothing;
  get diagnostics v_rows = row_count;
  if v_terms and v_rows = 1 then
    insert into public.terms_acceptances (user_id, terms_version, business_declared, source)
    values (new.id, app_private.current_terms_version(), true, 'signup');
  end if;
  return new;
end $$;

-- Si al confirmarse el correo el metadato ya no lleva la marca (p. ej. Google vincula una cuenta creada por otra persona y sin
-- confirmar), o el metadato la pierde, se borra la aceptación del PERFIL: quien la dio no es quien ahora controla la cuenta. El
-- historial no se toca (es de solo inserción y deja constancia de lo ocurrido).
create or replace function app_private.clear_privacy_on_identity_change() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old boolean := coalesce(old.raw_user_meta_data ->> 'privacy_accepted', '') = 'true';
  v_new boolean := coalesce(new.raw_user_meta_data ->> 'privacy_accepted', '') = 'true';
  v_old_terms boolean := coalesce(old.raw_user_meta_data ->> 'terms_accepted', '') = 'true';
  v_new_terms boolean := coalesce(new.raw_user_meta_data ->> 'terms_accepted', '') = 'true';
begin
  if (old.email_confirmed_at is null and new.email_confirmed_at is not null and not v_new) or (v_old and not v_new) then
    update public.profiles set privacy_accepted_at = null, privacy_policy_version = null where id = new.id;
  end if;
  if (old.email_confirmed_at is null and new.email_confirmed_at is not null and not v_new_terms) or (v_old_terms and not v_new_terms) then
    update public.profiles set terms_version = null, terms_accepted_at = null, business_declared_at = null where id = new.id;
  end if;
  return new;
end $$;

-- =====================================================================
-- 4. Aceptación por el propio usuario (alta con Google, subida de versión, inicio de sesión sin aceptación)
-- =====================================================================
-- Solo para la versión vigente, con la declaración empresarial en verdadero, para quien llama (nunca para otro identificador) y
-- solo si esa versión aún no consta. Con segundo factor, solo aal2; nunca una sesión anónima. Devuelve true solo si registró
-- una aceptación nueva (false también en un doble envío: el llamante comprueba el perfil).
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
  insert into public.terms_acceptances (user_id, terms_version, business_declared, source)
  values (auth.uid(), v_current, true, 'accept_page');
  return true;
end $$;

revoke all on function public.accept_terms(text, boolean) from public, anon, authenticated;
grant execute on function public.accept_terms(text, boolean) to authenticated;
