-- =====================================================================
-- Reversión de supabase/migrations/20261208170000_vies_watch.sql (Vigilancia VIES, D-097)
--
-- Quita las funciones, el disparador y las dos tablas (BORRA los números vigilados y su historial: exporta antes lo que quieras
-- conservar), devuelve `feature_min_plan` a su lista anterior (sin 'vigilancia_vies') y retira 'vies_status' de `email_log.kind`
-- (borrando antes los avisos de ese tipo). No está en supabase/migrations a propósito: el CLI nunca la ejecuta; se lanza a mano en el
-- editor SQL y se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar. Idempotente.
-- =====================================================================
begin;

drop function if exists public.vies_watch_add(uuid, text, text, text);
drop function if exists public.vies_watch_remove(uuid, uuid);
drop function if exists public.vies_watch_due(uuid, integer);
drop function if exists public.vies_watch_record(uuid, text);
drop function if exists public.vies_watch_ack(uuid);
drop function if exists public.vies_watch_purge();
drop trigger if exists vies_watches_entity_gone on public.entities;
drop function if exists app_private.vies_watches_entity_gone();
drop function if exists app_private.vies_watch_context(uuid);
drop table if exists public.vies_watch_checks;
drop table if exists public.vies_watches;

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
    when 'grupo' then 'empresa'
  end
$$;

do $$
declare
  v_def text;
begin
  delete from public.email_log where kind = 'vies_status';
  select pg_get_constraintdef(c.oid) into v_def
    from pg_constraint c where c.conrelid = 'public.email_log'::regclass and c.conname = 'email_log_kind_check';
  if v_def is not null and position('vies_status' in v_def) > 0 then
    v_def := replace(v_def, '''vies_status''::text, ', '');
    alter table public.email_log drop constraint email_log_kind_check;
    execute format('alter table public.email_log add constraint email_log_kind_check %s', v_def);
  end if;
end $$;

commit;
