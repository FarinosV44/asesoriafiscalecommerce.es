-- Reversión de 20261207195000_sales_import_sources.sql (IMPORT-UI): vuelve a admitir solo el CSV genérico.
-- Las importaciones de Amazon y Shopify se borran junto con las ventas que trajeron (oss_sales.import_id es ON DELETE CASCADE).
delete from public.sales_imports where source in ('amazon_vtr', 'shopify_orders');

alter table public.oss_sales drop constraint if exists oss_sales_source_check;
alter table public.oss_sales add constraint oss_sales_source_check check (source in ('manual', 'csv_generic'));

-- Cuerpo de 20261207120000_app_entitlements.sql (solo csv_generic). Mismo propietario y GRANT: create or replace.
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
  -- D3 (ronda de 3caad48): la función de pago, antes que el cupo y que cualquier otra comprobación del contenido. Una cuenta
  -- Gratis recibe plan_limit:csv_generico (no plan_limit:importsPerMonth) y no gasta cupo. plan_allows nunca devuelve null.
  select e.billing_owner_id into v_owner from public.entities e where e.id = p_entity;
  if not app_private.plan_allows(v_owner, case when p_source = 'csv_generic' then 'csv_generico' else 'csv_marketplaces' end) then
    raise exception 'plan_limit:%', case when p_source = 'csv_generic' then 'csv_generico' else 'csv_marketplaces' end using errcode = 'P0001';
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
