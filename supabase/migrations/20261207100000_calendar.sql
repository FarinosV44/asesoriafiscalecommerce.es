-- =====================================================================
-- European Commerce Compliance · calendario del área privada (unidad D6, docs/APP-DESIGN.md §1.2, §4.5, §2.11)
--
-- Lo que añade al dominio de D1 (que ya trae deadline_marks, custom_deadlines y deadline_alert_prefs):
--  1. `email_log.kind` admite 'deadline_reminder' (recordatorios de plazos por correo; mismo registro de envíos, misma
--     clave de idempotencia única por titular).
--  2. `deadline_alert_prefs.lang`: idioma del recordatorio ('en' | 'es'). No hay otro sitio donde guardar el idioma de una
--     persona para un correo que sale de una tarea programada (sin cookie ni petición).
--  3. `calendar_feed_tokens`: enlace .ics personal (una fila por miembro y empresa). SOLO se guarda el resumen SHA-256 del
--     secreto (el secreto lo genera el servidor y se enseña una vez); el cliente puede escribirlo pero no leerlo.
--     Dejar de ser miembro borra el enlace (clave foránea a entity_members).
--  4. Dos funciones SOLO de service_role, para rutas que no llevan sesión de persona:
--       calendar_feed_resolve(hash)             el .ics: devuelve los datos de UNA empresa (la del enlace) o null.
--       deadline_reminder_sources(after, limit) la tarea programada: empresas con avisos activos, plan que los incluye
--                                               (Control) y destinatarios (miembros con preferencias).
--     Ninguna se concede a anon ni a authenticated. Devuelven solo las columnas que usan los módulos puros del calendario.
--
-- Mismos principios que D1: RLS, política RESTRICTIVA mfa_required, GRANT por columna, sin is_admin(). NO aplicada en
-- ningún proyecto. Depende de 20261203220000_foundations.sql, 20261203230000_app_domain.sql y 20261204100000_billing.sql.
-- Reversión (solo sin datos reales): supabase/rollback/20261207100000_calendar.down.sql
-- =====================================================================

-- 1. Tipo de correo
alter table public.email_log drop constraint email_log_kind_check;
alter table public.email_log add constraint email_log_kind_check check (kind in (
  'welcome', 'login_alert', 'password_changed', 'mfa_enabled', 'mfa_disabled', 'auth_signup', 'auth_recovery', 'deadline_reminder'
));

-- 2. Idioma del recordatorio
alter table public.deadline_alert_prefs add column lang text not null default 'en' check (lang in ('en', 'es'));
grant insert (lang) on public.deadline_alert_prefs to authenticated;
grant update (lang) on public.deadline_alert_prefs to authenticated;

-- 3. Enlace .ics personal
create table public.calendar_feed_tokens (
  entity_id uuid not null,
  user_id uuid not null,
  -- SHA-256 en hexadecimal del secreto (43 caracteres base64url, 256 bits). Nunca el secreto.
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  rotated_at timestamptz,
  last_used_at timestamptz,
  primary key (entity_id, user_id),
  foreign key (entity_id, user_id) references public.entity_members (entity_id, user_id) on delete cascade
);

-- Rotar el secreto reinicia «último uso» y anota cuándo.
create or replace function app_private.calendar_feed_tokens_rotated() returns trigger
language plpgsql volatile set search_path = pg_temp as $$
begin
  new.rotated_at := now();
  new.last_used_at := null;
  return new;
end $$;
create trigger calendar_feed_tokens_rotated before update of token_hash on public.calendar_feed_tokens
  for each row execute function app_private.calendar_feed_tokens_rotated();

alter table public.calendar_feed_tokens enable row level security;
create policy calendar_feed_tokens_own on public.calendar_feed_tokens for all to authenticated
  using (user_id = (select auth.uid()) and entity_id = any (array(select app_private.my_entity_ids('viewer'))))
  with check (user_id = (select auth.uid()) and entity_id = any (array(select app_private.my_entity_ids('viewer'))));
create policy mfa_required on public.calendar_feed_tokens as restrictive for all to authenticated
  using ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))
  with check ((select app_private.mfa_ok()) and (select app_private.not_anonymous()));

revoke all on public.calendar_feed_tokens from anon, authenticated, service_role;
-- El cliente no lee token_hash: ni siquiera su propio resumen.
grant select (entity_id, user_id, created_at, rotated_at, last_used_at) on public.calendar_feed_tokens to authenticated;
grant insert (entity_id, user_id, token_hash) on public.calendar_feed_tokens to authenticated;
grant update (token_hash) on public.calendar_feed_tokens to authenticated;
grant delete on public.calendar_feed_tokens to authenticated;
-- Sin privilegios de tabla para service_role: sus dos funciones son SECURITY DEFINER.

-- 4. Datos de una empresa para el calendario (solo las columnas que usan calendarInputFor, personalCalendar y los correos).
-- Sin comprobación de acceso: no se concede a nadie; la llaman las dos funciones de service_role de más abajo.
create or replace function app_private.calendar_bundle(p_entity uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'entity', (select jsonb_build_object('id', e.id, 'legal_name', e.legal_name, 'country_of_establishment', e.country_of_establishment,
                                         'intra_eu_operations', e.intra_eu_operations, 'intrastat_obliged', e.intrastat_obliged,
                                         'created_at', e.created_at)
                 from public.entities e where e.id = p_entity),
    'registrations', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'country', r.country, 'kind', r.kind, 'stream', r.stream,
                                                                    'status', r.status, 'granted_on', r.granted_on, 'valid_until', r.valid_until,
                                                                    'representative', r.representative))
                                 from public.country_registrations r where r.entity_id = p_entity), '[]'::jsonb),
    'marks', coalesce((select jsonb_agg(jsonb_build_object('deadline_key', m.deadline_key, 'state', m.state))
                         from public.deadline_marks m where m.entity_id = p_entity), '[]'::jsonb),
    'custom', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'due_on', c.due_on, 'country', c.country, 'done_at', c.done_at))
                          from public.custom_deadlines c where c.entity_id = p_entity), '[]'::jsonb)
  )
$$;

-- El .ics: el resumen del secreto → los datos de SU empresa (o null si no existe). Anota el último uso como mucho una vez por hora.
create or replace function public.calendar_feed_resolve(p_hash text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_entity uuid;
  v_user uuid;
begin
  perform app_private.require_service_role();
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select t.entity_id, t.user_id into v_entity, v_user from public.calendar_feed_tokens t where t.token_hash = p_hash;
  if not found then
    return null;
  end if;
  update public.calendar_feed_tokens t set last_used_at = now()
   where t.entity_id = v_entity and t.user_id = v_user and (t.last_used_at is null or t.last_used_at < now() - interval '1 hour');
  return app_private.calendar_bundle(v_entity);
end $$;

-- La tarea de recordatorios: empresas con al menos un destinatario con preferencias de plazos, cuyo plan incluye los avisos por
-- correo (Control; con el cobro sin aplicar todo está abierto, como en app_private.plan_limit), por orden de id y con cursor.
-- Cada elemento es el paquete de calendar_bundle más `recipients` (miembros con correo confirmado y sus preferencias).
create or replace function public.deadline_reminder_sources(p_after uuid default null, p_limit integer default 25) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
begin
  perform app_private.require_service_role();
  return coalesce((
    select jsonb_agg(s.bundle order by s.entity_id)
      from (
        select e.id as entity_id,
               app_private.calendar_bundle(e.id) || jsonb_build_object('recipients', (
                 select coalesce(jsonb_agg(jsonb_build_object('user_id', r.user_id, 'email', r.email, 'name', r.full_name, 'lang', r.lang, 'prefs', r.prefs)
                                           order by r.user_id), '[]'::jsonb)
                   from (
                     select p.user_id, u.email, pr.full_name, max(p.lang) as lang,
                            jsonb_agg(jsonb_build_object('topic', p.topic, 'days', p.days_before) order by p.topic) as prefs
                       from public.deadline_alert_prefs p
                       join auth.users u on u.id = p.user_id
                       left join public.profiles pr on pr.id = p.user_id
                      where p.entity_id = e.id
                        and p.topic in ('303', '349', 'oss', 'ioss', 'intrastat', '390', 'custom')
                        and u.email is not null and u.email_confirmed_at is not null
                      group by p.user_id, u.email, pr.full_name
                   ) r
               )) as bundle
          from public.entities e
         where (p_after is null or e.id > p_after)
           and exists (select 1 from public.deadline_alert_prefs p0
                        where p0.entity_id = e.id and p0.topic in ('303', '349', 'oss', 'ioss', 'intrastat', '390', 'custom'))
           and (not coalesce((select b.enforce_limits from public.billing_config b), false)
                or app_private.plan_rank(app_private.account_plan(e.billing_owner_id)) >= app_private.plan_rank('control'))
         order by e.id
         limit v_limit
      ) s
  ), '[]'::jsonb);
end $$;

revoke all on function app_private.calendar_bundle(uuid), app_private.calendar_feed_tokens_rotated(),
  public.calendar_feed_resolve(text), public.deadline_reminder_sources(uuid, integer) from public, anon, authenticated;
grant execute on function public.calendar_feed_resolve(text), public.deadline_reminder_sources(uuid, integer) to service_role;
