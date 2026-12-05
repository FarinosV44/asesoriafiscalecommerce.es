-- =====================================================================
-- Reversión de supabase/migrations/20261204100000_billing.sql (unidad U7)
--
-- SOLO para un proyecto sin datos reales: BORRA plan_config, user_plan_overrides, billing_config y la conciliación, y devuelve
-- app_private.plan_limit() al stub de 20261203230000_app_domain.sql (null = sin límite). usage_counters.metric queda como
-- la dejó esa migración. Con datos reales, la reversión se hace con migraciones correctoras hacia delante.
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL, después de una
-- copia de seguridad, y se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar.
-- Se revierte ANTES que la del dominio. Probada en PGlite: tests/unit/billing-migration.test.ts.
-- =====================================================================
begin;

-- El stub vuelve primero: así nada depende ya de account_limits().
create or replace function app_private.plan_limit(p_owner uuid, p_key text) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select null::bigint where p_owner is not null and p_key is not null
$$;

drop function if exists public.admin_list_plan_config();
drop function if exists public.admin_set_plan_config(uuid, text, text, jsonb);
drop function if exists public.admin_reset_plan_config(uuid, text, text);
drop function if exists public.admin_list_user_overrides(integer);
drop function if exists public.admin_set_user_override(uuid, text, text, text, jsonb, text, timestamptz);
drop function if exists public.admin_delete_user_override(uuid, text, uuid);
drop function if exists public.admin_get_billing_enforcement();
drop function if exists public.admin_set_billing_enforcement(uuid, text, boolean);
drop function if exists public.my_entitlements();
drop function if exists public.entity_entitlements(uuid);
drop function if exists app_private.account_limits(uuid);
drop function if exists app_private.account_plan(uuid);
drop function if exists app_private.account_entitlement(uuid);
drop function if exists app_private.require_admin_user(uuid);

drop table if exists public.billing_discrepancies, public.billing_reconciliation_runs, public.billing_config,
  public.user_plan_overrides, public.plan_config cascade;

drop function if exists app_private.valid_plan_limits(jsonb);
drop function if exists app_private.plan_default_limits(text);
drop function if exists app_private.plan_rank(text);
drop function if exists app_private.limit_of(jsonb, text);

alter table public.usage_counters drop constraint if exists usage_counters_metric_check;
alter table public.usage_counters add constraint usage_counters_metric_check check (metric in ('sales_imports'));

commit;
