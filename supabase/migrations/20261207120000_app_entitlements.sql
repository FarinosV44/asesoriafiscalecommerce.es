-- =====================================================================
-- European Commerce Compliance · derechos por plan en la base de datos (unidad D3, docs/APP-DESIGN.md §2.7, §3, D-063, D-068)
--
-- NO aplicada en ningún proyecto. EXIGE, aplicadas antes: 20261203230000_app_domain.sql (D1: entities, topes por empresa,
-- deadline_alert_prefs, sales_imports), 20261204100000_billing.sql (U7: billing_config, plan_rank, account_plan y el
-- plan_limit real), 20261206130000_epr.sql y 20261206140000_products.sql. Las funciones son plpgsql (los objetos se resuelven
-- al ejecutar), pero la comprobación final del fichero las usa: sin esas migraciones, falla.
--
-- app_private.plan_limit(owner, clave) NO cambia: U7 ya la redefinió (lee billing_config.enforce_limits y account_limits:
-- suscripción al corriente, excepción vigente, encargo activo con la app y plan_config). Esta migración añade lo que faltaba:
--
--  1. Funciones de pago en SQL. app_private.feature_min_plan(función) es el espejo de FEATURE_MIN_PLAN
--     (src/content/plan-limits.ts) y app_private.plan_allows(propietario, función) el de planAllows(plan, función, enforced):
--     con enforce_limits apagado, true (todo abierto, solo topes duros); encendido, el plan efectivo del propietario de
--     facturación (account_plan) tiene que llegar al plan mínimo. Función desconocida = error (una errata no deja pasar todo).
--     tests/unit/entitlements-migration.test.ts compara ambos lados en todas las claves.
--
--  2. Guardas de las funciones de pago que dan de alta filas propias (las demás no escriben nada propio y las controla el
--     servidor con featureAccess): epr_quantities → epr, products → productos, deadline_alert_prefs → avisos_correo y
--     sales_imports → csv_generico o csv_marketplaces según el origen. Fallan con 'plan_limit:<función>' (P0001), como los
--     límites numéricos. Solo bloquean ALTAS: al bajar de plan los datos se conservan, se editan y se borran (§3.4). Valen
--     para cualquiera que escriba, también service_role: el derecho es de la cuenta, no de quién escribe.
--
--  3. Residual de D1 (auditoría de la unidad): app_private.entity_row_cap era un disparador BEFORE INSERT FOR EACH ROW y en
--     PostgreSQL los BEFORE ROW corren ANTES de la comprobación WITH CHECK de la RLS. Quien no podía escribir en una empresa
--     ajena recibía 'hard_limit:<tabla>' si estaba llena (sabía que tenía ≥ N filas) y tomaba su bloqueo consultivo. Ahora
--     el tope y las guardas de plan son AFTER INSERT FOR EACH STATEMENT con tabla de transición: corren cuando todas las
--     filas ya pasaron la RLS (si una falla, la sentencia se aborta y el disparador nunca llega a ejecutarse), cuentan las
--     filas nuevas incluidas (> tope en lugar de ≥) y bloquean cada empresa en orden. Las dos funciones se niegan a
--     funcionar como BEFORE o FOR EACH ROW (after_statement_only), para que una migración futura no reabra la fuga.
--     Concurrencia: el bloqueo se toma tras insertar; el recuento, plpgsql VOLATILE en READ COMMITTED, ve con una
--     instantánea nueva lo que la otra transacción confirmó al soltarlo (no verificado con dos conexiones: PGlite tiene una).
--
-- Mismos principios que 20261203220000_foundations.sql: SECURITY DEFINER con search_path fijo y REVOKE propio; nada se
-- concede a ningún cliente. Reversión (solo sin datos reales): supabase/rollback/20261207120000_app_entitlements.down.sql.
-- =====================================================================

-- =====================================================================
-- 1. Funciones de pago
-- =====================================================================

-- Plan mínimo de cada función. DUPLICA FEATURE_MIN_PLAN de src/content/plan-limits.ts (prueba de paridad). null = no existe.
create or replace function app_private.feature_min_plan(p_feature text) returns text
language sql immutable set search_path = '' as $$
  select case p_feature
    when 'diagnostico' then 'free'
    when 'registros' then 'free'
    when 'calendario' then 'free'
    when 'oss_manual' then 'free'
    when 'documentos' then 'free'
    when 'ficha_exportable' then 'control'
    when 'csv_generico' then 'control'
    when 'avisos_correo' then 'control'
    when 'csv_marketplaces' then 'control'
    when 'estimacion_iva' then 'control'
    when 'epr' then 'control'
    when 'productos' then 'control'
    when 'api_privada' then 'empresa'
  end
$$;

-- ¿Incluye el plan efectivo del propietario de facturación esta función? Con enforce_limits apagado, sí (como planAllows con
-- enforced = false). Sin propietario y con los límites encendidos, no (falla cerrado; una entidad siempre tiene propietario).
create or replace function app_private.plan_allows(p_owner uuid, p_feature text) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_min text := app_private.feature_min_plan(p_feature);
begin
  if v_min is null then
    raise exception 'plan_feature_invalid' using errcode = '22023';
  end if;
  if not coalesce((select b.enforce_limits from public.billing_config b), false) then
    return true;
  end if;
  if p_owner is null then
    return false;
  end if;
  return app_private.plan_rank(app_private.account_plan(p_owner)) >= app_private.plan_rank(v_min);
end $$;

-- Guarda de una función de pago (TG_ARGV[0]) en las altas de una tabla con entity_id. AFTER INSERT FOR EACH STATEMENT con
-- la tabla de transición new_rows: corre cuando las filas ya pasaron la RLS, una vez por sentencia.
create or replace function app_private.plan_feature_guard() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_feature text := tg_argv[0];
  v_owner uuid;
begin
  if tg_when <> 'AFTER' or tg_level <> 'STATEMENT' or tg_op <> 'INSERT' then
    raise exception 'after_statement_only' using errcode = '39P01', hint = 'plan_feature_guard: AFTER INSERT FOR EACH STATEMENT';
  end if;
  if app_private.feature_min_plan(v_feature) is null then
    raise exception 'plan_feature_invalid' using errcode = '22023';
  end if;
  if not coalesce((select b.enforce_limits from public.billing_config b), false) then
    return null;
  end if;
  for v_owner in
    select distinct e.billing_owner_id from new_rows n join public.entities e on e.id = n.entity_id
  loop
    if not app_private.plan_allows(v_owner, v_feature) then
      raise exception 'plan_limit:%', v_feature using errcode = 'P0001';
    end if;
  end loop;
  return null;
end $$;

-- Importaciones: la función depende del origen (CSV genérico o informes de Amazon y Shopify).
create or replace function app_private.sales_imports_plan_guard() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_owner uuid;
  v_feature text;
begin
  if tg_when <> 'AFTER' or tg_level <> 'STATEMENT' or tg_op <> 'INSERT' then
    raise exception 'after_statement_only' using errcode = '39P01', hint = 'sales_imports_plan_guard: AFTER INSERT FOR EACH STATEMENT';
  end if;
  if not coalesce((select b.enforce_limits from public.billing_config b), false) then
    return null;
  end if;
  for v_owner, v_feature in
    select distinct e.billing_owner_id, case when n.source = 'csv_generic' then 'csv_generico' else 'csv_marketplaces' end
      from new_rows n join public.entities e on e.id = n.entity_id
  loop
    if not app_private.plan_allows(v_owner, v_feature) then
      raise exception 'plan_limit:%', v_feature using errcode = 'P0001';
    end if;
  end loop;
  return null;
end $$;

create trigger epr_quantities_plan after insert on public.epr_quantities
  referencing new table as new_rows for each statement execute function app_private.plan_feature_guard('epr');
create trigger products_plan after insert on public.products
  referencing new table as new_rows for each statement execute function app_private.plan_feature_guard('productos');
create trigger deadline_alert_prefs_plan after insert on public.deadline_alert_prefs
  referencing new table as new_rows for each statement execute function app_private.plan_feature_guard('avisos_correo');
create trigger sales_imports_plan after insert on public.sales_imports
  referencing new table as new_rows for each statement execute function app_private.sales_imports_plan_guard();

-- =====================================================================
-- 2. Tope duro de filas por empresa (TG_ARGV[0]) después de la RLS
-- =====================================================================
create or replace function app_private.entity_row_cap() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_cap bigint := tg_argv[0]::bigint;
  v_entity uuid;
  v_n bigint;
begin
  if tg_when <> 'AFTER' or tg_level <> 'STATEMENT' or tg_op <> 'INSERT' then
    raise exception 'after_statement_only' using errcode = '39P01', hint = 'entity_row_cap: AFTER INSERT FOR EACH STATEMENT';
  end if;
  -- En orden de id: dos sentencias que tocan las mismas empresas toman los bloqueos en el mismo orden.
  for v_entity in select distinct n.entity_id from new_rows n order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended(tg_table_name || ':' || v_entity::text, 7100));
    execute format('select count(*) from public.%I where entity_id = $1', tg_table_name) into v_n using v_entity;
    if v_n > v_cap then
      raise exception 'hard_limit:%', tg_table_name using errcode = 'P0001', hint = 'Como mucho ' || tg_argv[0] || ' por empresa';
    end if;
  end loop;
  return null;
end $$;

drop trigger if exists country_registrations_cap on public.country_registrations;
create trigger country_registrations_cap after insert on public.country_registrations
  referencing new table as new_rows for each statement execute function app_private.entity_row_cap('200');
drop trigger if exists deadline_marks_cap on public.deadline_marks;
create trigger deadline_marks_cap after insert on public.deadline_marks
  referencing new table as new_rows for each statement execute function app_private.entity_row_cap('2000');
drop trigger if exists custom_deadlines_cap on public.custom_deadlines;
create trigger custom_deadlines_cap after insert on public.custom_deadlines
  referencing new table as new_rows for each statement execute function app_private.entity_row_cap('200');
drop trigger if exists sales_imports_cap on public.sales_imports;
create trigger sales_imports_cap after insert on public.sales_imports
  referencing new table as new_rows for each statement execute function app_private.entity_row_cap('1000');
drop trigger if exists oss_sales_cap on public.oss_sales;
create trigger oss_sales_cap after insert on public.oss_sales
  referencing new table as new_rows for each statement execute function app_private.entity_row_cap('5000');
drop trigger if exists epr_quantities_cap on public.epr_quantities;
create trigger epr_quantities_cap after insert on public.epr_quantities
  referencing new table as new_rows for each statement execute function app_private.entity_row_cap('5000');
drop trigger if exists products_cap on public.products;
create trigger products_cap after insert on public.products
  referencing new table as new_rows for each statement execute function app_private.entity_row_cap('2000');

-- =====================================================================
-- 3. Privilegios: nada para ningún cliente (las usan los disparadores con los privilegios del propietario)
-- =====================================================================
revoke all on function app_private.feature_min_plan(text), app_private.plan_allows(uuid, text), app_private.plan_feature_guard(),
  app_private.sales_imports_plan_guard() from public, anon, authenticated, service_role;
-- entity_row_cap conserva los privilegios que le dio el dominio (create or replace no los cambia).

-- =====================================================================
-- 4. Comprobación final: ningún tope ni guarda de plan corre antes de la RLS, y plan_allows responde
-- =====================================================================
do $$
declare
  v_bad text;
begin
  select string_agg(tg.tgrelid::regclass::text || '.' || tg.tgname, ', ') into v_bad
    from pg_trigger tg join pg_proc p on p.oid = tg.tgfoid join pg_namespace n on n.oid = p.pronamespace
   where not tg.tgisinternal and n.nspname = 'app_private'
     and p.proname in ('entity_row_cap', 'plan_feature_guard', 'sales_imports_plan_guard')
     and (tg.tgtype & 1 <> 0 or tg.tgtype & 2 <> 0);
  if v_bad is not null then
    raise exception 'Disparadores de topes o de plan que corren antes de la RLS: %', v_bad;
  end if;
  if (select count(*) from pg_trigger tg join pg_proc p on p.oid = tg.tgfoid
       where not tg.tgisinternal and p.proname = 'entity_row_cap') <> 7 then
    raise exception 'entity_row_cap: se esperaban 7 tablas con tope por empresa';
  end if;
  if app_private.plan_allows(null, 'epr') is distinct from (not coalesce((select b.enforce_limits from public.billing_config b), false)) then
    raise exception 'plan_allows no responde como se espera';
  end if;
end $$;
