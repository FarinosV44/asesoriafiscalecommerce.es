-- =====================================================================
-- European Commerce Compliance · cobro: planes, derechos y conciliación (unidad U7, docs/APP-DESIGN.md §3, D-063, D-065)
--
-- NO aplicada en ningún proyecto. EXIGE 20261203230000_app_domain.sql (dominio del área privada) aplicada antes: redefine
-- app_private.plan_limit(), que allí es un stub que devuelve null, y usa sus funciones de pertenencia
-- (app_private.can_access_entity, app_private.account_has_app_engagement) y la tabla engagements. Las funciones son plpgsql
-- (esos objetos se resuelven al ejecutar), pero la comprobación final del fichero las ejecuta: sin el dominio, falla.
--
-- Qué hace:
--  1. plan_config / user_plan_overrides / billing_config: límites de plan editables, excepciones por usuario e interruptor
--     de aplicación de límites (billing_config.enforce_limits, apagado por defecto: con el cobro cerrado todo está abierto).
--     El PRECIO no se guarda aquí: es src/content/plans.ts y Stripe cobra lo que dice su Price.
--  2. account_entitlement / account_plan / account_limits: plan efectivo del propietario de facturación = el mayor entre la
--     suscripción al corriente, la excepción vigente y Control por encargo activo con la app incluida (D-065). Límites =
--     valores por defecto <- plan_config <- excepción. Mismo cálculo que resolveEntitlements() de TypeScript (prueba de paridad).
--  3. app_private.plan_limit(owner, clave): REDEFINIDA. Sin enforce_limits devuelve null (sin límite); con él, el límite del
--     plan (null = sin límite). Clave desconocida = error (un disparador con una errata no debe dejar pasar todo).
--  4. my_entitlements() y entity_entitlements(entidad): lo que ve el cliente de su plan y límites (un miembro no puede leer la
--     fila subscriptions del propietario).
--  5. Conciliación con Stripe: billing_reconciliation_runs y billing_discrepancies (solo service_role).
--  6. usage_counters.metric: lista cerrada.
--  7. Funciones del backoffice (solo service_role, auditadas en la misma transacción) para planes, excepciones e interruptor.
--
-- Mismos principios que 20261203220000_foundations.sql: RLS en todo, política restrictiva mfa_required, GRANT mínimo,
-- SECURITY DEFINER con search_path fijo y REVOKE propio. Reversión (solo sin datos):
-- supabase/rollback/20261204100000_billing.down.sql.
-- =====================================================================

-- =====================================================================
-- 1. Límites admitidos y valores por defecto
-- =====================================================================

-- Las mismas claves que PlanLimits de src/content/plan-limits.ts (tests/unit/billing-migration.test.ts compara ambos).
create or replace function app_private.valid_plan_limits(p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  k text;
  v jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    return false;
  end if;
  for k, v in select * from jsonb_each(p) loop
    if k in ('entities', 'seats') then
      -- null = sin límite
      if jsonb_typeof(v) not in ('number', 'null') then
        return false;
      end if;
    elsif k in ('storageMb', 'importsPerMonth') then
      if jsonb_typeof(v) <> 'number' then
        return false;
      end if;
    elsif k = 'apiPrivate' then
      if jsonb_typeof(v) <> 'boolean' then
        return false;
      end if;
      continue;
    else
      return false;
    end if;
    if jsonb_typeof(v) = 'number'
       and ((v #>> '{}')::numeric < 0 or (v #>> '{}')::numeric > 10000000 or (v #>> '{}')::numeric <> trunc((v #>> '{}')::numeric)) then
      return false;
    end if;
  end loop;
  return true;
end $$;

-- Rango de cada plan (para «el mayor entre»). Un plan desconocido no existe: null.
create or replace function app_private.plan_rank(p_plan text) returns integer
language sql immutable set search_path = '' as $$
  select case p_plan when 'free' then 0 when 'control' then 1 when 'empresa' then 2 end
$$;

-- Límites por defecto de cada plan (docs/APP-DESIGN.md §3.1). DUPLICAN los de src/content/plan-limits.ts: la prueba de
-- paridad falla si se desalinean. null = sin límite (los topes duros de abuso de la migración del dominio siguen vigentes).
create or replace function app_private.plan_default_limits(p_plan text) returns jsonb
language sql immutable set search_path = '' as $$
  select case p_plan
    when 'free' then '{"entities":1,"seats":1,"storageMb":100,"importsPerMonth":0,"apiPrivate":false}'::jsonb
    when 'control' then '{"entities":2,"seats":3,"storageMb":2048,"importsPerMonth":20,"apiPrivate":false}'::jsonb
    when 'empresa' then '{"entities":null,"seats":null,"storageMb":10240,"importsPerMonth":200,"apiPrivate":true}'::jsonb
  end
$$;

create or replace function app_private.limit_of(p_limits jsonb, p_key text) returns bigint
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_limits -> p_key) = 'number' then (p_limits ->> p_key)::bigint end
$$;

-- =====================================================================
-- 2. Tablas
-- =====================================================================
create table public.plan_config (
  plan_id text primary key check (plan_id in ('free', 'control', 'empresa')),
  -- Parcial: pisa los valores por defecto de ese plan. Una fila ausente = valores por defecto.
  limits jsonb not null default '{}'::jsonb check (app_private.valid_plan_limits(limits) and pg_column_size(limits) <= 1024),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create trigger plan_config_updated before update on public.plan_config for each row execute function public.set_updated_at();

create table public.user_plan_overrides (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- Plan al que se da acceso sin suscripción (cortesía, prueba, acuerdo). No crea suscripción ni cobra nada.
  plan_override text check (plan_override in ('free', 'control', 'empresa')),
  limits jsonb not null default '{}'::jsonb check (app_private.valid_plan_limits(limits) and pg_column_size(limits) <= 1024),
  -- Nota interna: el titular NO la lee (sin GRANT de columna).
  note text check (length(note) <= 500),
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create trigger user_plan_overrides_updated before update on public.user_plan_overrides for each row execute function public.set_updated_at();

create table public.billing_config (
  id boolean primary key default true check (id),
  enforce_limits boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.billing_config default values;

create table public.billing_reconciliation_runs (
  id uuid primary key default gen_random_uuid(),
  trigger text not null check (trigger in ('cron', 'admin')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'ok', 'discrepancies', 'error')),
  checked integer not null default 0 check (checked >= 0),
  discrepancies integer not null default 0 check (discrepancies >= 0),
  repaired integer not null default 0 check (repaired >= 0),
  events_retried integer not null default 0 check (events_retried >= 0),
  events_failed integer not null default 0 check (events_failed >= 0),
  repair boolean not null default true,
  error text check (length(error) <= 500),
  admin_id uuid
);
-- Una sola conciliación en curso a la vez (la tarea programada y el botón del admin no se pisan).
create unique index billing_reconciliation_one_running on public.billing_reconciliation_runs ((true)) where status = 'running';
create index billing_reconciliation_runs_started_idx on public.billing_reconciliation_runs (started_at desc);

create table public.billing_discrepancies (
  id uuid primary key default gen_random_uuid(),
  -- null = lo anotó la sincronización del webhook (duplicate_live), no una ejecución de la conciliación.
  run_id uuid references public.billing_reconciliation_runs (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  stripe_customer_id text check (length(stripe_customer_id) <= 255),
  stripe_subscription_id text check (length(stripe_subscription_id) <= 255),
  kind text not null check (kind in ('state_mismatch', 'missing_local', 'orphan_local', 'duplicate_live', 'unlinked_customer')),
  -- Solo metadatos de facturación (campos que difieren y sus valores); nunca datos personales ni importes de clientes.
  detail jsonb not null default '{}'::jsonb check (pg_column_size(detail) <= 2048),
  status text not null default 'open' check (status in ('open', 'repaired', 'ignored')),
  detected_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index billing_discrepancies_open_idx on public.billing_discrepancies (detected_at desc) where status = 'open';
create index billing_discrepancies_run_idx on public.billing_discrepancies (run_id);
-- Un solo desajuste abierto por cliente y tipo: el webhook y la conciliación pueden anotar a la vez sin duplicar.
create unique index billing_discrepancies_open_unique on public.billing_discrepancies (stripe_customer_id, kind) where status = 'open';

-- Métricas de uso: lista cerrada (resuelve el TODO de U2). Por ahora una sola, la de la importación CSV mensual que cuenta
-- sales_import_commit por PROPIETARIO de facturación. Una métrica nueva exige migración, de forma deliberada.
alter table public.usage_counters drop constraint if exists usage_counters_metric_check;
alter table public.usage_counters add constraint usage_counters_metric_check check (metric in ('sales_imports'));

-- =====================================================================
-- 3. Plan efectivo y límites del propietario de facturación
-- =====================================================================

-- Plan efectivo y de dónde viene. Empate: manda lo que paga el cliente (suscripción), después la excepción, después el
-- encargo. past_due, unpaid, incomplete y canceled no dan acceso de pago.
create or replace function app_private.account_entitlement(p_owner uuid) returns table (plan text, source text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_sub text;
  v_ov text;
  v_best text;
  v_source text;
begin
  select s.plan into v_sub from public.subscriptions s where s.user_id = p_owner and s.status in ('active', 'trialing');
  v_best := coalesce(v_sub, 'free');
  v_source := case when v_best <> 'free' then 'subscription' else 'free' end;
  select o.plan_override into v_ov from public.user_plan_overrides o
   where o.user_id = p_owner and (o.expires_at is null or o.expires_at > now());
  if v_ov is not null and app_private.plan_rank(v_ov) > app_private.plan_rank(v_best) then
    v_best := v_ov;
    v_source := 'override';
  end if;
  -- Gestión (encargo activo con la app incluida y vigente hoy en Madrid) sube la cuenta entera a Control (D-065).
  if app_private.plan_rank('control') > app_private.plan_rank(v_best) and app_private.account_has_app_engagement(p_owner) then
    v_best := 'control';
    v_source := 'engagement';
  end if;
  return query select v_best, v_source;
end $$;

create or replace function app_private.account_plan(p_owner uuid) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return (select e.plan from app_private.account_entitlement(p_owner) e);
end $$;

-- Valores por defecto <- plan_config <- excepción vigente (esta se aplica con independencia de qué plan gane).
create or replace function app_private.account_limits(p_owner uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_plan text := app_private.account_plan(p_owner);
begin
  return app_private.plan_default_limits(v_plan)
    || coalesce((select c.limits from public.plan_config c where c.plan_id = v_plan), '{}'::jsonb)
    || coalesce((select o.limits from public.user_plan_overrides o
                  where o.user_id = p_owner and (o.expires_at is null or o.expires_at > now())), '{}'::jsonb);
end $$;

-- Límite numérico que consultan los disparadores del dominio (entities, seats, storageMb, importsPerMonth). Misma firma que
-- el stub de 20261203230000_app_domain.sql. null = sin límite: también con enforce_limits apagado.
create or replace function app_private.plan_limit(p_owner uuid, p_key text) returns bigint
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_key is null or p_key not in ('entities', 'seats', 'storageMb', 'importsPerMonth') then
    raise exception 'plan_limit_key_invalid' using errcode = '22023';
  end if;
  if p_owner is null or not coalesce((select b.enforce_limits from public.billing_config b), false) then
    return null;
  end if;
  return app_private.limit_of(app_private.account_limits(p_owner), p_key);
end $$;

-- =====================================================================
-- 4. Lo que ve el cliente
-- =====================================================================
create or replace function public.my_entitlements() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_plan text;
  v_source text;
begin
  if auth.uid() is null or not app_private.mfa_ok() or not app_private.not_anonymous() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  select e.plan, e.source into v_plan, v_source from app_private.account_entitlement(auth.uid()) e;
  return jsonb_build_object('plan', v_plan, 'source', v_source, 'limits', app_private.account_limits(auth.uid()),
                            'enforced', coalesce((select b.enforce_limits from public.billing_config b), false));
end $$;

-- Derechos de una entidad: los de su propietario de facturación (un miembro opera con el plan de la entidad, no con el
-- suyo). `scopes` = alcances de los encargos activos y vigentes hoy (Madrid), que habilitan las funciones de servicio.
create or replace function public.entity_entitlements(p_entity uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_owner uuid;
  v_plan text;
  v_source text;
  v_scopes text[];
begin
  if auth.uid() is null or not app_private.mfa_ok() or not app_private.not_anonymous() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if p_entity is null or not app_private.can_access_entity(p_entity) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  select n.billing_owner_id into v_owner from public.entities n where n.id = p_entity;
  select e.plan, e.source into v_plan, v_source from app_private.account_entitlement(v_owner) e;
  select coalesce(array_agg(distinct s order by s), '{}') into v_scopes
    from public.engagements g, unnest(g.scopes) s
   where g.entity_id = p_entity and g.status = 'active'
     and (g.starts_on is null or g.starts_on <= (now() at time zone 'Europe/Madrid')::date)
     and (g.ends_on is null or g.ends_on >= (now() at time zone 'Europe/Madrid')::date);
  return jsonb_build_object('plan', v_plan, 'source', v_source, 'limits', app_private.account_limits(v_owner),
                            'scopes', to_jsonb(v_scopes), 'enforced', coalesce((select b.enforce_limits from public.billing_config b), false));
end $$;

-- =====================================================================
-- 5. RLS y GRANT
-- =====================================================================
alter table public.plan_config enable row level security;
alter table public.user_plan_overrides enable row level security;
alter table public.billing_config enable row level security;
alter table public.billing_reconciliation_runs enable row level security;
alter table public.billing_discrepancies enable row level security;

-- plan_config, billing_config y la conciliación: sin políticas ni GRANT de cliente (solo service_role).
-- user_plan_overrides: el titular lee SU fila sin la nota ni quién la editó; escribe solo service_role.
create policy overrides_select on public.user_plan_overrides for select to authenticated using (user_id = auth.uid());

do $$
declare
  t text;
begin
  foreach t in array array['plan_config', 'user_plan_overrides', 'billing_config', 'billing_reconciliation_runs', 'billing_discrepancies']
  loop
    execute format('create policy mfa_required on public.%I as restrictive for all to authenticated'
                   ' using ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))'
                   ' with check ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))', t);
  end loop;
end $$;

revoke all on public.plan_config, public.user_plan_overrides, public.billing_config, public.billing_reconciliation_runs,
  public.billing_discrepancies from anon, authenticated, service_role;
grant select (user_id, plan_override, limits, expires_at) on public.user_plan_overrides to authenticated;
grant select on public.plan_config, public.user_plan_overrides, public.billing_config to service_role;
grant select, insert, update on public.billing_reconciliation_runs, public.billing_discrepancies to service_role;

revoke all on function app_private.valid_plan_limits(jsonb), app_private.plan_rank(text), app_private.plan_default_limits(text),
  app_private.limit_of(jsonb, text), app_private.account_entitlement(uuid), app_private.account_plan(uuid),
  app_private.account_limits(uuid), app_private.plan_limit(uuid, text), public.my_entitlements(), public.entity_entitlements(uuid)
  from public, anon, authenticated;
grant execute on function public.my_entitlements(), public.entity_entitlements(uuid) to authenticated;
-- Las funciones de app_private no se conceden a nadie: las llaman los disparadores del dominio y las funciones SECURITY DEFINER
-- de aquí (con los privilegios del propietario), y los check de las tablas no comprueban EXECUTE al escribir. El servidor
-- lee los derechos solo por my_entitlements() y entity_entitlements().

-- =====================================================================
-- 6. Backoffice (solo service_role, tras requireAdmin() en el servidor; cada escritura deja su fila de auditoría)
-- =====================================================================
create or replace function app_private.require_admin_user(p_admin uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform app_private.require_service_role();
  if not exists (select 1 from public.staff s where s.user_id = p_admin and s.role = 'admin' and s.active) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
end $$;

create or replace function public.admin_list_plan_config() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform app_private.require_service_role();
  return coalesce((select jsonb_agg(jsonb_build_object('plan_id', c.plan_id, 'limits', c.limits, 'updated_at', c.updated_at) order by c.plan_id)
                     from public.plan_config c), '[]'::jsonb);
end $$;

create or replace function public.admin_set_plan_config(p_admin uuid, p_admin_email text, p_plan text, p_limits jsonb) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform app_private.require_admin_user(p_admin);
  if p_plan is null or p_plan not in ('free', 'control', 'empresa') then
    raise exception 'plan no válido';
  end if;
  if not app_private.valid_plan_limits(coalesce(p_limits, '{}'::jsonb)) then
    raise exception 'límites no válidos';
  end if;
  insert into public.plan_config as c (plan_id, limits, updated_by) values (p_plan, coalesce(p_limits, '{}'::jsonb), p_admin)
  on conflict (plan_id) do update set limits = excluded.limits, updated_by = p_admin;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'plan.config_set', '/admin/planes/', p_plan, jsonb_build_object('limits', coalesce(p_limits, '{}'::jsonb)));
end $$;

create or replace function public.admin_reset_plan_config(p_admin uuid, p_admin_email text, p_plan text) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_rows integer;
begin
  perform app_private.require_admin_user(p_admin);
  delete from public.plan_config where plan_id = p_plan;
  get diagnostics v_rows = row_count;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'plan.config_reset', '/admin/planes/', left(p_plan, 80), jsonb_build_object('existed', v_rows = 1));
  return v_rows = 1;
end $$;

create or replace function public.admin_list_user_overrides(p_limit integer default 200) returns table (
  user_id uuid, email text, plan_override text, limits jsonb, note text, expires_at timestamptz, updated_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform app_private.require_service_role();
  return query
  select o.user_id, u.email::text, o.plan_override, o.limits, o.note, o.expires_at, o.updated_at
    from public.user_plan_overrides o left join auth.users u on u.id = o.user_id
   order by o.updated_at desc, o.user_id
   limit least(greatest(coalesce(p_limit, 200), 1), 500);
end $$;

create or replace function public.admin_set_user_override(
  p_admin uuid, p_admin_email text, p_user_email text, p_plan_override text, p_limits jsonb, p_note text, p_expires timestamptz
) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_user uuid;
begin
  perform app_private.require_admin_user(p_admin);
  if p_plan_override is not null and p_plan_override not in ('free', 'control', 'empresa') then
    raise exception 'plan no válido';
  end if;
  if not app_private.valid_plan_limits(coalesce(p_limits, '{}'::jsonb)) then
    raise exception 'límites no válidos';
  end if;
  select u.id into v_user from auth.users u join public.profiles p on p.id = u.id where lower(u.email) = lower(btrim(p_user_email));
  if v_user is null then
    raise exception 'usuario no encontrado';
  end if;
  insert into public.user_plan_overrides as o (user_id, plan_override, limits, note, expires_at, updated_by)
  values (v_user, p_plan_override, coalesce(p_limits, '{}'::jsonb), nullif(btrim(p_note), ''), p_expires, p_admin)
  on conflict (user_id) do update
    set plan_override = excluded.plan_override, limits = excluded.limits, note = excluded.note, expires_at = excluded.expires_at, updated_by = p_admin;
  -- Solo metadatos: nunca el texto de la nota.
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'plan.override_set', '/admin/planes/', v_user::text,
          jsonb_build_object('plan_override', p_plan_override, 'limits', coalesce(p_limits, '{}'::jsonb), 'expires', p_expires,
                             'note_chars', coalesce(length(btrim(p_note)), 0)));
  return v_user;
end $$;

create or replace function public.admin_delete_user_override(p_admin uuid, p_admin_email text, p_user uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_rows integer;
begin
  perform app_private.require_admin_user(p_admin);
  delete from public.user_plan_overrides where user_id = p_user;
  get diagnostics v_rows = row_count;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'plan.override_deleted', '/admin/planes/', p_user::text, jsonb_build_object('existed', v_rows = 1));
  return v_rows = 1;
end $$;

create or replace function public.admin_get_billing_enforcement() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform app_private.require_service_role();
  return (select b.enforce_limits from public.billing_config b);
end $$;

create or replace function public.admin_set_billing_enforcement(p_admin uuid, p_admin_email text, p_enabled boolean) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform app_private.require_admin_user(p_admin);
  if p_enabled is null then
    raise exception 'valor no válido';
  end if;
  update public.billing_config set enforce_limits = p_enabled, updated_by = p_admin where id;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'plan.enforcement_set', '/admin/planes/', null, jsonb_build_object('enabled', p_enabled));
end $$;

revoke all on function app_private.require_admin_user(uuid), public.admin_list_plan_config(),
  public.admin_set_plan_config(uuid, text, text, jsonb), public.admin_reset_plan_config(uuid, text, text),
  public.admin_list_user_overrides(integer), public.admin_set_user_override(uuid, text, text, text, jsonb, text, timestamptz),
  public.admin_delete_user_override(uuid, text, uuid), public.admin_get_billing_enforcement(),
  public.admin_set_billing_enforcement(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_list_plan_config(), public.admin_set_plan_config(uuid, text, text, jsonb),
  public.admin_reset_plan_config(uuid, text, text), public.admin_list_user_overrides(integer),
  public.admin_set_user_override(uuid, text, text, text, jsonb, text, timestamptz), public.admin_delete_user_override(uuid, text, uuid),
  public.admin_get_billing_enforcement(), public.admin_set_billing_enforcement(uuid, text, boolean) to service_role;

-- =====================================================================
-- 7. Comprobación final (auditoría de U7): plan_limit ya no es el stub que devuelve null.
-- Se enciende la aplicación de límites DENTRO de esta transacción, se comprueba con un propietario inexistente (plan Gratis) y
-- se vuelve a apagar. Si la función siguiera siendo el stub, o los valores por defecto se desalinearan, la migración falla.
-- =====================================================================
do $$
declare
  v_owner constant uuid := '00000000-0000-4000-8000-000000000007';
begin
  update public.billing_config set enforce_limits = true where id;
  if app_private.plan_limit(v_owner, 'entities') is distinct from 1
     or app_private.plan_limit(v_owner, 'seats') is distinct from 1
     or app_private.plan_limit(v_owner, 'storageMb') is distinct from 100
     or app_private.plan_limit(v_owner, 'importsPerMonth') is distinct from 0 then
    raise exception 'plan_limit no devuelve los límites del plan Gratis: sigue siendo el stub o los valores por defecto no coinciden';
  end if;
  update public.billing_config set enforce_limits = false where id;
  if app_private.plan_limit(v_owner, 'entities') is not null then
    raise exception 'plan_limit debe devolver null con enforce_limits apagado';
  end if;
end $$;
