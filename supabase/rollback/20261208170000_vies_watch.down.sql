-- =====================================================================
-- Reversión de supabase/migrations/20261208170000_vies_watch.sql (Vigilancia VIES, D-097)
--
-- Quita las funciones y las dos tablas (BORRA los números vigilados y su historial: exporta antes lo que quieras conservar), quita SOLO la
-- entrada 'vigilancia_vies' de `app_private.feature_min_plan` (se reescribe a partir de la definición vigente, de modo que no pierde lo que
-- hayan añadido migraciones posteriores) y retira 'vies_status' de `email_log.kind` (borrando antes los avisos de ese tipo). No está en
-- supabase/migrations a propósito: el CLI nunca la ejecuta; se lanza a mano en el editor SQL y se borra la fila de la migración de
-- supabase_migrations.schema_migrations si se va a volver a aplicar. Idempotente.
-- =====================================================================
begin;

drop function if exists public.vies_watch_add(uuid, text, text, text);
drop function if exists public.vies_watch_remove(uuid, uuid);
drop function if exists public.vies_watch_due(uuid, integer);
drop function if exists public.vies_watch_record(uuid, text);
drop function if exists public.vies_watch_ack(uuid);
drop function if exists public.vies_watch_purge();
drop function if exists app_private.vies_watch_context(uuid);
drop table if exists public.vies_watch_checks;
drop table if exists public.vies_watches;
drop function if exists app_private.vies_vat_format_ok(text, text);

-- Solo la línea de 'vigilancia_vies': el resto de la función se queda como está ahora.
do $$
declare
  v_src text;
begin
  select p.prosrc into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app_private' and p.proname = 'feature_min_plan' and p.pronargs = 1;
  if v_src is not null and position('vigilancia_vies' in v_src) > 0 then
    v_src := regexp_replace(v_src, E'\\n[ \\t]*when ''vigilancia_vies'' then ''[a-z]+''', '', 'g');
    execute format('create or replace function app_private.feature_min_plan(p_feature text) returns text language sql immutable set search_path = '''' as %L', v_src);
  end if;
end $$;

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
