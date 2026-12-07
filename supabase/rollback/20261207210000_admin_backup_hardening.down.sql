-- =====================================================================
-- Reversión de supabase/migrations/20261207210000_admin_backup_hardening.sql (contraseña de emergencia, D-085)
--
-- Quita `admin_backup_record` y devuelve `admin_backup_reserve` y `admin_backup_clear` a la definición de los cimientos
-- (20261203220000_foundations.sql: `search_path = public, pg_temp`). No toca la tabla `admin_backup_attempts` ni el registro de auditoría
-- (de solo anexado: las filas `admin.backup.*` ya escritas se quedan). No está en supabase/migrations a propósito: el CLI nunca la
-- ejecuta; se lanza a mano en el editor SQL y se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver
-- a aplicar. Idempotente. Probada en PGlite: tests/unit/admin-backup-migration.test.ts.
-- =====================================================================
begin;

drop function if exists public.admin_backup_record(uuid, text);

create or replace function public.admin_backup_reserve(p_user uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_n integer;
begin
  perform app_private.require_service_role();
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  delete from public.admin_backup_attempts where at < now() - interval '1 day';
  select count(*) into v_n from public.admin_backup_attempts where user_id = p_user and at > now() - interval '15 minutes';
  if v_n >= 5 then
    return false;
  end if;
  insert into public.admin_backup_attempts (user_id) values (p_user);
  return true;
end $$;

create or replace function public.admin_backup_clear(p_user uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform app_private.require_service_role();
  delete from public.admin_backup_attempts where user_id = p_user;
end $$;

revoke all on function public.admin_backup_reserve(uuid) from public, anon, authenticated;
revoke all on function public.admin_backup_clear(uuid) from public, anon, authenticated;
grant execute on function public.admin_backup_reserve(uuid) to service_role;
grant execute on function public.admin_backup_clear(uuid) to service_role;

commit;
