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
                           'products', 'deadline_alert_prefs', 'documents']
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
