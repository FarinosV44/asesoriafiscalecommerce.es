-- =====================================================================
-- Reversión de supabase/migrations/20261207120000_app_entitlements.sql (D3)
--
-- Quita las guardas de las funciones de pago (disparadores *_plan y sus funciones), feature_min_plan y plan_allows, y
-- devuelve el tope por empresa a como lo dejaron 20261203230000_app_domain.sql, 20261206130000_epr.sql y
-- 20261206140000_products.sql: BEFORE INSERT FOR EACH ROW, con >= tope. OJO: eso vuelve a abrir el residual de D1 (quien no
-- es de la empresa averigua si está llena y toma su bloqueo consultivo). También deshace la ronda de 3caad48: contador rápido,
-- guarda de identidad tras bajar de plan, claves foráneas compuestas de registration_id, plan al principio de
-- sales_import_commit y los GRANT por columnas de entities y documents para service_role (vuelve el UPDATE de tabla: el
-- servidor podría otra vez mover una empresa a otra cuenta o cambiar el tamaño de un documento). No borra datos. Una sola
-- transacción.
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Probada en PGlite: tests/unit/entitlements-migration.test.ts.
-- =====================================================================
begin;

-- Ronda de 3caad48: deshace el contador rápido, la guarda de identidad, las claves foráneas compuestas y la comprobación de
-- plan al principio de sales_import_commit (vuelve la de app_domain tal cual). El statement_timeout de authenticated NO se
-- toca: es el valor por defecto de Supabase y la migración solo lo pone si faltaba.
drop trigger if exists epr_quantities_plan_identity on public.epr_quantities;
drop trigger if exists products_plan_identity on public.products;
drop function if exists app_private.plan_identity_guard();

do $$
declare
  t text;
begin
  foreach t in array array['country_registrations', 'deadline_marks', 'custom_deadlines', 'sales_imports', 'oss_sales',
                           'epr_quantities', 'products']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_cap_stmt', t);
    execute format('drop trigger if exists %I on public.%I', t || '_cap_rows', t);
  end loop;
end $$;
drop function if exists app_private.entity_row_cap_fast();

alter table public.custom_deadlines drop constraint custom_deadlines_registration_fk,
  add constraint custom_deadlines_registration_id_fkey foreign key (registration_id) references public.country_registrations (id) on delete set null;
alter table public.documents drop constraint documents_registration_fk,
  add constraint documents_registration_id_fkey foreign key (registration_id) references public.country_registrations (id) on delete set null;
alter table public.country_registrations drop constraint country_registrations_id_entity_key;

-- Importación atómica (solo servidor, §5.1): una importación en curso por entidad; misma huella = 'duplicate'; cupo
-- mensual por PROPIETARIO (usage_counters 'sales_imports', mes de Madrid; borrar una importación no devuelve cupo; el
-- límite lo da app_private.plan_limit). Sustituye los agregados de la misma fuente en los meses cubiertos y marca como
-- 'superseded' las importaciones anteriores cuyos meses quedan todos cubiertos. p_rows: [{year, month,
-- destination_country, net_amount_cents}] ya agregados por el servidor (se vuelven a sumar por clave). Fase 1: solo
-- csv_generic.
create or replace function public.sales_import_commit(
  p_entity uuid,
  p_user uuid,
  p_source text,
  p_parser_version text,
  p_file_sha256 text,
  p_file_bytes integer,
  p_periods text[],
  p_rows_read integer,
  p_rows_used integer,
  p_skipped jsonb,
  p_rows jsonb
) returns table (import_id uuid, outcome text)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_owner uuid;
  v_id uuid;
  v_period text := to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM');
  v_limit bigint;
  v_used bigint;
begin
  perform app_private.require_service_role();
  if p_source is distinct from 'csv_generic' then
    raise exception 'sales_import_source_not_supported' using errcode = '22023';
  end if;
  if p_user is null or not exists (
       select 1 from public.entity_members m where m.entity_id = p_entity and m.user_id = p_user and m.role in ('owner', 'admin', 'member')) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if p_periods is null or cardinality(p_periods) not between 1 and 36
     or cardinality(p_periods) <> (select count(distinct x) from unnest(p_periods) x)
     or exists (select 1 from unnest(p_periods) x where x is null or x !~ '^20[2-9][0-9]-(0[1-9]|1[0-2])$') then
    raise exception 'sales_import_invalid_periods' using errcode = '22023';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'sales_import_invalid_rows' using errcode = '22023';
  end if;
  if exists (
       select 1 from jsonb_to_recordset(p_rows) r(year integer, month integer, destination_country text, net_amount_cents bigint)
        where r.year is null or r.month is null
           or not (to_char(r.year, 'FM0000') || '-' || lpad(r.month::text, 2, '0') = any (p_periods))) then
    raise exception 'sales_import_row_outside_periods' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('sales_import:' || p_entity::text, 7110));
  select s.id into v_id from public.sales_imports s where s.entity_id = p_entity and s.file_sha256 = p_file_sha256;
  if found then
    return query select v_id, 'duplicate'::text;
    return;
  end if;

  select e.billing_owner_id into v_owner from public.entities e where e.id = p_entity;
  perform pg_advisory_xact_lock(hashtextextended('usage:' || v_owner::text, 7111));
  v_limit := app_private.plan_limit(v_owner, 'importsPerMonth');
  select coalesce((select u.value from public.usage_counters u where u.user_id = v_owner and u.period = v_period and u.metric = 'sales_imports'), 0)
    into v_used;
  if v_limit is not null and v_used >= v_limit then
    raise exception 'plan_limit:importsPerMonth' using errcode = 'P0001';
  end if;
  insert into public.usage_counters (user_id, period, metric, value) values (v_owner, v_period, 'sales_imports', 1)
  on conflict (user_id, period, metric) do update set value = public.usage_counters.value + 1;

  delete from public.oss_sales o
   where o.entity_id = p_entity and o.source = p_source and o.month is not null
     and (to_char(o.year, 'FM0000') || '-' || lpad(o.month::text, 2, '0')) = any (p_periods);

  insert into public.sales_imports (entity_id, source, parser_version, file_sha256, file_bytes, periods, rows_read, rows_used, skipped, created_by)
  values (p_entity, p_source, p_parser_version, p_file_sha256, p_file_bytes, p_periods, p_rows_read, p_rows_used, coalesce(p_skipped, '{}'::jsonb), p_user)
  returning id into v_id;

  update public.sales_imports s set status = 'superseded'
   where s.entity_id = p_entity and s.source = p_source and s.id <> v_id and s.status = 'completed' and s.periods <@ p_periods;

  insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents, source, import_id, created_by)
  select p_entity, r.year::smallint, r.month::smallint, r.destination_country, sum(r.net_amount_cents), p_source, v_id, p_user
    from jsonb_to_recordset(p_rows) r(year integer, month integer, destination_country text, net_amount_cents bigint)
   group by r.year, r.month, r.destination_country;

  return query select v_id, 'created'::text;
end $$;


-- Auditoría de D3: deshace el punto 5 (disparadores anteriores, otra vez BEFORE ROW, y el límite de mensajes original) y el
-- punto 4 (UPDATE de tabla para service_role, que vuelve a poder cambiar entity_id). Vuelve a abrir esos oráculos.
drop trigger if exists cases_domain_guard on public.cases;
create trigger cases_domain_guard before insert or update of entity_id, engagement_id, client_id on public.cases
  for each row execute function app_private.cases_domain_guard();
drop trigger if exists country_registrations_guard on public.country_registrations;
create trigger country_registrations_guard before insert or update on public.country_registrations
  for each row execute function app_private.country_registrations_guard();
drop trigger if exists custom_deadlines_refs on public.custom_deadlines;
create trigger custom_deadlines_refs before insert or update of registration_id, entity_id on public.custom_deadlines
  for each row execute function app_private.same_entity_refs('registration_id', 'country_registrations');
drop trigger if exists oss_sales_refs on public.oss_sales;
create trigger oss_sales_refs before insert or update of import_id, entity_id on public.oss_sales
  for each row execute function app_private.same_entity_refs('import_id', 'sales_imports');
drop trigger if exists documents_refs on public.documents;
create trigger documents_refs before insert or update of registration_id, engagement_id, case_id, entity_id on public.documents
  for each row execute function app_private.same_entity_refs('registration_id', 'country_registrations', 'engagement_id', 'engagements', 'case_id', 'cases');
drop trigger if exists service_payments_refs on public.service_payments;
create trigger service_payments_refs before insert or update of case_id, engagement_id, entity_id on public.service_payments
  for each row execute function app_private.same_entity_refs('engagement_id', 'engagements', 'case_id', 'cases');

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

do $$
declare
  t text;
begin
  foreach t in array array['country_registrations', 'deadline_marks', 'custom_deadlines', 'oss_sales', 'epr_quantities',
                           'products', 'deadline_alert_prefs', 'documents', 'entities']
  loop
    execute format('revoke update on public.%I from service_role', t);
    execute format('grant update on public.%I to service_role', t);
  end loop;
end $$;

-- plan_limit tal como la dejó 20261204100000_billing.sql (un plan desconocido vuelve a dar null: abierto).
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

drop trigger if exists epr_quantities_plan on public.epr_quantities;
drop trigger if exists products_plan on public.products;
drop trigger if exists deadline_alert_prefs_plan on public.deadline_alert_prefs;
drop trigger if exists sales_imports_plan on public.sales_imports;
drop function if exists app_private.plan_feature_guard();
drop function if exists app_private.sales_imports_plan_guard();
drop function if exists app_private.plan_allows(uuid, text);
drop function if exists app_private.feature_min_plan(text);

drop trigger if exists country_registrations_cap on public.country_registrations;
drop trigger if exists deadline_marks_cap on public.deadline_marks;
drop trigger if exists custom_deadlines_cap on public.custom_deadlines;
drop trigger if exists sales_imports_cap on public.sales_imports;
drop trigger if exists oss_sales_cap on public.oss_sales;
drop trigger if exists epr_quantities_cap on public.epr_quantities;
drop trigger if exists products_cap on public.products;

-- Tope duro genérico de filas por entidad (TG_ARGV[0]), bajo bloqueo consultivo por tabla y entidad.
create or replace function app_private.entity_row_cap() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_n bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(tg_table_name || ':' || new.entity_id::text, 7100));
  execute format('select count(*) from public.%I where entity_id = $1', tg_table_name) into v_n using new.entity_id;
  if v_n >= tg_argv[0]::bigint then
    raise exception 'hard_limit:%', tg_table_name using errcode = 'P0001', hint = 'Como mucho ' || tg_argv[0] || ' por empresa';
  end if;
  return new;
end $$;

create trigger country_registrations_cap before insert on public.country_registrations
  for each row execute function app_private.entity_row_cap('200');
create trigger deadline_marks_cap before insert on public.deadline_marks
  for each row execute function app_private.entity_row_cap('2000');
create trigger custom_deadlines_cap before insert on public.custom_deadlines
  for each row execute function app_private.entity_row_cap('200');
create trigger sales_imports_cap before insert on public.sales_imports
  for each row execute function app_private.entity_row_cap('1000');
create trigger oss_sales_cap before insert on public.oss_sales
  for each row execute function app_private.entity_row_cap('5000');
create trigger epr_quantities_cap before insert on public.epr_quantities
  for each row execute function app_private.entity_row_cap('5000');
create trigger products_cap before insert on public.products
  for each row execute function app_private.entity_row_cap('2000');

commit;
