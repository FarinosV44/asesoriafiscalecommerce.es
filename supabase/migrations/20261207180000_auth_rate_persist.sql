-- =====================================================================
-- European Commerce Compliance · límite persistente por dirección de los correos de acceso (R1 de docs/LAUNCH-PLAN.md §7, D-077)
--
-- Los límites en memoria de src/server/auth/email-access.ts (por IP, por dirección, diario) se vacían con un reinicio del proceso o con
-- una avalancha de claves nuevas. El tope diario por dirección protege algo que no se puede deshacer: `generateLink` ROTA el token de
-- una cuenta existente (el enlace que la persona ya tenía deja de valer), así que repetir una recuperación sobre la cuenta de otra
-- persona se la deja sin enlace. Por eso, antes de rotar el token o de mandar el correo, el servidor consulta aquí cuántos correos de
-- acceso lleva ya HOY esa dirección.
--
-- Qué añade (solo una función; ninguna tabla ni columna, ningún dato personal nuevo):
--   public.auth_access_sends_today(p_email, p_kind) -> integer
--     Cuántas reservas de `email_log` (pending, sent o failed: las que llegaron a rotar un token; no las 'suppressed') de ese tipo
--     ('auth_signup' o 'auth_recovery') tienen en las últimas 24 h las cuentas cuyo correo es esa dirección. La dirección se busca en
--     auth.users (que GoTrue guarda en minúsculas) y solo para resolver el titular: email_log sigue sin guardar nunca el destinatario.
--     Una dirección sin cuenta, vacía o absurdamente larga da 0 sin error (no revela si hay cuenta). Un tipo que no es de acceso se
--     rechaza: no es un contador general del registro.
--
-- Seguridad: SECURITY DEFINER con search_path vacío (todo con esquema), exige el rol service_role en el JWT
-- (app_private.require_service_role) y NO se concede a anon, authenticated ni PUBLIC: solo el servidor, con la clave de servicio.
-- Es una consulta (STABLE): no escribe nada.
--
-- Depende de 20261203220000_foundations.sql (email_log y require_service_role). Va después de 20261207170000 (D8, pendiente). NO aplicada
-- en ningún proyecto. Reversión: supabase/rollback/20261207180000_auth_rate_persist.down.sql
-- =====================================================================

create or replace function public.auth_access_sends_today(p_email text, p_kind text) returns integer
language plpgsql stable security definer set search_path = '' as $$
declare
  v_n integer;
begin
  perform app_private.require_service_role();
  if p_kind is null or p_kind not in ('auth_signup', 'auth_recovery') then
    raise exception 'auth_access_sends_today: tipo no admitido' using errcode = '22023';
  end if;
  if p_email is null or char_length(p_email) > 320 or btrim(p_email) = '' then
    return 0;
  end if;
  select count(*)::integer into v_n
    from public.email_log l
   where l.user_id in (select u.id from auth.users u where u.email = lower(btrim(p_email)) and u.is_sso_user = false)
     and l.kind = p_kind
     and l.status in ('pending', 'sent', 'failed')
     and l.created_at > now() - interval '24 hours';
  return v_n;
end $$;

revoke all on function public.auth_access_sends_today(text, text) from public, anon, authenticated;
grant execute on function public.auth_access_sends_today(text, text) to service_role;
