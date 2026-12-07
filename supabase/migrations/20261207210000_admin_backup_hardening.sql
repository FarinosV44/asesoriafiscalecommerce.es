-- =====================================================================
-- Contraseña de emergencia del segundo factor de /admin (D-085): reserva de intentos con search_path vacío y registro en auditoría.
--
-- Los cimientos (20261203220000_foundations.sql) ya crean `public.admin_backup_attempts` (RLS activada, sin políticas, solo service_role)
-- y las funciones `admin_backup_reserve` / `admin_backup_clear` con `search_path = public, pg_temp`. Esta migración NO crea tablas nuevas:
--   1. vuelve a definir `admin_backup_reserve` y `admin_backup_clear` con `search_path = ''` (todo calificado), la regla de las
--      funciones SECURITY DEFINER de las migraciones posteriores; misma firma y mismo comportamiento (5 intentos / 15 min por persona,
--      el intento se reserva ANTES de comparar la contraseña y bajo un cerrojo por persona);
--   2. añade `admin_backup_record(p_user, p_outcome)`: deja en `admin_audit_log` el acierto, el fallo o el bloqueo (acciones
--      `admin.backup.ok|fail|locked`, ruta `/acceso/mfa/`, sin metadatos: nunca la contraseña) y, en el acierto, borra los intentos de esa
--      persona en la MISMA transacción. Comprueba en la base que `p_user` es personal admin activo (`app_private.assert_active_admin`):
--      una persona cualquiera no puede ensuciar el registro ni borrar los intentos de otra.
-- Todo solo para service_role: REVOKE de PUBLIC, anon y authenticated, GRANT EXECUTE a service_role y el rol del JWT se comprueba dentro
-- (`app_private.require_service_role`). Idempotente. Reversión: supabase/rollback/20261207210000_admin_backup_hardening.down.sql.
-- Probada en PGlite: tests/unit/admin-backup-migration.test.ts. SIN APLICAR en ningún proyecto (la aplica el propietario).
-- =====================================================================

-- true = intento reservado (se puede comparar); false = bloqueado (≥ 5 intentos en 15 min).
create or replace function public.admin_backup_reserve(p_user uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_n integer;
begin
  perform app_private.require_service_role();
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text, 0));
  delete from public.admin_backup_attempts where at < pg_catalog.now() - interval '1 day';
  select pg_catalog.count(*) into v_n from public.admin_backup_attempts where user_id = p_user and at > pg_catalog.now() - interval '15 minutes';
  if v_n >= 5 then
    return false;
  end if;
  insert into public.admin_backup_attempts (user_id) values (p_user);
  return true;
end $$;

create or replace function public.admin_backup_clear(p_user uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app_private.require_service_role();
  delete from public.admin_backup_attempts where user_id = p_user;
end $$;

-- Rastro de cada intento. En el acierto limpia los intentos de la persona en la misma transacción: si el registro falla, no se limpia
-- nada y el servidor no concede la cookie.
create or replace function public.admin_backup_record(p_user uuid, p_outcome text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_email text;
begin
  perform app_private.require_service_role();
  if p_outcome is null or p_outcome not in ('ok', 'fail', 'locked') then
    raise exception 'invalid outcome' using errcode = '22023';
  end if;
  perform app_private.assert_active_admin(p_user);
  select u.email::text into v_email from auth.users u where u.id = p_user;
  -- Una inserción por resultado, con la acción como literal: así el catálogo de auditoría del panel (AUDIT_ACTIONS) y su prueba las ven.
  if p_outcome = 'ok' then
    insert into public.admin_audit_log (admin_id, admin_email, action, path, meta)
    values (p_user, pg_catalog.left(v_email, 320), 'admin.backup.ok', '/acceso/mfa/', '{}'::pg_catalog.jsonb);
    delete from public.admin_backup_attempts where user_id = p_user;
  elsif p_outcome = 'fail' then
    insert into public.admin_audit_log (admin_id, admin_email, action, path, meta)
    values (p_user, pg_catalog.left(v_email, 320), 'admin.backup.fail', '/acceso/mfa/', '{}'::pg_catalog.jsonb);
  else
    -- Un bloqueo se repite en cada intento mientras dura (15 min): se anota una sola vez por ventana para que quien conozca la contraseña de la
    -- cuenta no pueda llenar el registro de solo anexado a base de intentos bloqueados. Quien acaba de bloquearse ya dejó su fila 'fail' por intento.
    if not exists (
      select 1 from public.admin_audit_log l
       where l.admin_id = p_user and l.action = 'admin.backup.locked' and l.at > pg_catalog.now() - interval '15 minutes'
    ) then
      insert into public.admin_audit_log (admin_id, admin_email, action, path, meta)
      values (p_user, pg_catalog.left(v_email, 320), 'admin.backup.locked', '/acceso/mfa/', '{}'::pg_catalog.jsonb);
    end if;
  end if;
end $$;

revoke all on function public.admin_backup_reserve(uuid) from public, anon, authenticated;
revoke all on function public.admin_backup_clear(uuid) from public, anon, authenticated;
revoke all on function public.admin_backup_record(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_backup_reserve(uuid) to service_role;
grant execute on function public.admin_backup_clear(uuid) to service_role;
grant execute on function public.admin_backup_record(uuid, text) to service_role;
