-- =====================================================================
-- Reversión de supabase/migrations/20261207200000_account_manager.sql (gestor de cuenta del plan Empresa, D-081)
--
-- Quita la tabla de gestores asignados (SE PIERDEN las asignaciones: copia de seguridad antes si importan), las tres funciones nuevas y
-- devuelve app_private.feature_min_plan a la lista de D3 (sin 'grupo': una función desconocida vuelve a ser un error). No toca `staff`
-- ni `entities`. No está en supabase/migrations a propósito: el CLI nunca la ejecuta; se lanza a mano en el editor SQL y se borra la
-- fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar. Idempotente.
-- Probada en PGlite: tests/unit/account-manager-migration.test.ts.
-- =====================================================================
begin;

drop function if exists public.admin_empresa_without_manager(uuid, integer);
drop function if exists public.entity_account_manager(uuid);
drop function if exists public.admin_set_account_manager(uuid, text, uuid, uuid);
drop table if exists public.entity_account_managers;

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

commit;
