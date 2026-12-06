-- =====================================================================
-- European Commerce Compliance · calendario del área privada (unidad D6, docs/APP-DESIGN.md §1.2, §4.5, §2.11)
--
-- Lo que añade al dominio de D1 (que ya trae deadline_marks, custom_deadlines y deadline_alert_prefs):
--  1. (Sin cambios) `email_log.kind` ya admite 'deadline_reminder' desde D1 y TEAM lo conserva: los recordatorios usan el
--     mismo registro de envíos y su clave de idempotencia única por titular. Esta migración NO toca esa restricción (otra
--     unidad la amplía, p. ej. entity_invite, y redefinirla aquí la pisaría).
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
--  5. Datos que el calendario puede leer siempre: CHECK en `custom_deadlines` (título de una línea, sin controles, invisibles ni
--     marcas de dirección, sin espacios en los extremos, y `due_on` entre 2000-01-01 y 2100-12-31) y en las fechas de
--     `country_registrations`. Son los mismos criterios que el lector de src/server/calendar/items.ts: lo que la base acepta, el
--     calendario lo lee. (Antes un miembro podía escribir por la Data API una fila que el lector rechazaba y dejar sin calendario,
--     sin .ics y sin recordatorios a toda la empresa; el lector ahora también omite fila a fila y avisa.)
--     Datos previos: ninguna base tiene filas de D1 todavía (migración sin aplicar en ningún proyecto): se añaden VALIDADAS, así
--     que si hubiera filas que no cumplen la migración falla en voz alta en lugar de dejar la restricción a medias.
--     Registros: D5 (registrations_hardening) no añade rangos de fechas; si lo hiciera después, esta restricción es compatible.
--  6. `calendar_bundle` añade a cada plazo propio quién lo creó (`created_by` y `author`, el nombre) para decir «añadido por…» en
--     la pantalla y los correos; `deadline_reminder_sources` añade por destinatario las claves de aviso YA reservadas en
--     email_log (`claimed`, últimos 90 días) para que la tarea no gaste una llamada por cada plazo ya avisado.
--
-- Mismos principios que D1: RLS, política RESTRICTIVA mfa_required, GRANT por columna, sin is_admin(). NO aplicada en
-- ningún proyecto. Depende de 20261203220000_foundations.sql, 20261203230000_app_domain.sql, 20261204100000_billing.sql y 20261206170000_terms.sql.
-- Va después de 20261207120000_app_entitlements.sql (D3; renumerada de 20261207100000 al integrar): no
-- depende de D3 ni D3 de esta. D3 dejó a service_role UPDATE por columnas (todas menos entity_id) en deadline_alert_prefs y una
-- columna nueva no lo recibe sola: esta migración lo concede para `lang` (mismo resultado en los dos órdenes de aplicación).
-- Reversión (solo sin datos reales): supabase/rollback/20261207130000_calendar.down.sql
-- =====================================================================

-- 2. Idioma del recordatorio
alter table public.deadline_alert_prefs add column lang text not null default 'en' check (lang in ('en', 'es'));
grant insert (lang) on public.deadline_alert_prefs to authenticated;
-- Regla de D3 (20261207120000, punto 4): service_role actualiza todas las columnas salvo entity_id.
grant update (lang) on public.deadline_alert_prefs to service_role;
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

-- Aceptación vigente de las condiciones también en la base de datos (LEGAL-2, 20261206170000_terms.sql): la tabla nueva en la que el
-- cliente escribe lleva las tres políticas RESTRICTIVAS, como las demás (tests/unit/terms-rls.test.ts lo exige leyendo el catálogo).
-- Sin esta migración después de terms no habría quien las crease: el bucle de terms solo recorre las tablas que ya existían.
create policy terms_required_insert on public.calendar_feed_tokens as restrictive for insert to authenticated
  with check ((select app_private.terms_ok()));
create policy terms_required_update on public.calendar_feed_tokens as restrictive for update to authenticated
  using ((select app_private.terms_ok())) with check ((select app_private.terms_ok()));
create policy terms_required_delete on public.calendar_feed_tokens as restrictive for delete to authenticated
  using ((select app_private.terms_ok()));

-- 3 bis. Lo que se guarda lo lee el calendario (ver cabecera, punto 5).
-- Título: de 1 a 120 caracteres, de una línea (sin controles C0, DEL, U+0085, separadores de línea o párrafo, invisibles ni marcas de
-- dirección; ZWNJ y ZWJ se admiten) y sin espacios en blanco al principio ni al final (los que recorta JavaScript, no solo el espacio).
-- Los rangos van como escapes (\uXXXX), no como caracteres literales.
alter table public.custom_deadlines add constraint custom_deadlines_title_plain check (
  title !~ '[\x01-\x1F\x7F\u0085\u2028\u2029\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFF8\U0001BCA0-\U0001BCA3\U0001D173-\U0001D17A\U000E0000-\U000E0FFF]'
  and title !~ '^[\x09-\x0D \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]|[\x09-\x0D \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]$'
);
alter table public.custom_deadlines add constraint custom_deadlines_due_range check (due_on between date '2000-01-01' and date '2100-12-31');
alter table public.country_registrations add constraint reg_date_range check (
  (requested_on is null or requested_on between date '2000-01-01' and date '2100-12-31')
  and (granted_on is null or granted_on between date '2000-01-01' and date '2100-12-31')
  and (valid_until is null or valid_until between date '2000-01-01' and date '2100-12-31')
);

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
    'custom', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'due_on', c.due_on, 'country', c.country, 'done_at', c.done_at,
                                                         'created_by', c.created_by, 'author', pa.full_name))
                          from public.custom_deadlines c left join public.profiles pa on pa.id = c.created_by
                         where c.entity_id = p_entity), '[]'::jsonb)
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
                 select coalesce(jsonb_agg(jsonb_build_object('user_id', r.user_id, 'email', r.email, 'name', r.full_name, 'lang', r.lang, 'prefs', r.prefs,
                                                    'claimed', coalesce((select jsonb_agg(l.dedupe_key) from (
                                                       select x.dedupe_key from public.email_log x
                                                        where x.user_id = r.user_id and x.kind = 'deadline_reminder'
                                                          -- Lo que email_log_claim NO volvería a reservar: se excluye lo que reintentaría (fallido o colgado más de
                                                          -- 15 minutos, con intentos libres). El 3 es EMAIL_LOG_MAX_ATTEMPTS (src/server/email/deliver.ts); lo ata una prueba.
                                                          and not (x.attempts < 3 and (x.status = 'failed' or (x.status = 'pending' and x.updated_at < now() - interval '15 minutes')))
                                                          and x.created_at > now() - interval '90 days' and x.dedupe_key like 'dl:' || e.id::text || ':%'
                                                        order by x.created_at desc limit 500) l), '[]'::jsonb))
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
