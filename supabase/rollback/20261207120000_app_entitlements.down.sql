-- =====================================================================
-- Reversión de supabase/migrations/20261207120000_app_entitlements.sql (D3)
--
-- Quita las guardas de las funciones de pago (disparadores *_plan y sus funciones), feature_min_plan y plan_allows, y
-- devuelve el tope por empresa a como lo dejaron 20261203230000_app_domain.sql, 20261206130000_epr.sql y
-- 20261206140000_products.sql: BEFORE INSERT FOR EACH ROW, con >= tope. OJO: eso vuelve a abrir el residual de D1 (quien no
-- es de la empresa averigua si está llena y toma su bloqueo consultivo). No borra datos. Una sola transacción.
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Probada en PGlite: tests/unit/entitlements-migration.test.ts.
-- =====================================================================
begin;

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
