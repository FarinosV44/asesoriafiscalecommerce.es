-- =====================================================================
-- Unidad CRON: concesión (lease) de la ejecución del mantenimiento periódico
--
-- POST /api/cron/housekeeping/ ejecuta trabajos que no deben solaparse (dos llamadas a la vez, un reintento del
-- planificador, una llamada manual durante la ejecución diaria). Antes de ejecutar, la ruta reserva el nombre
-- 'housekeeping' con cron_lease_acquire (y su titular); si otra ejecución lo tiene, responde 409. La reserva caduca sola (TTL) por si la
-- ejecución muere sin liberarla.
--
--  * La reserva lleva un titular (uuid aleatorio que genera la ruta en cada ejecución). Solo libera quien la tiene: si una
--    ejecución lenta pierde la reserva por caducidad y otra la toma, la liberación de la primera no borra la de la segunda.
--
--  * Tabla en app_private (fuera de lo que expone PostgREST), con RLS activada y sin políticas ni privilegios para nadie:
--    solo la tocan las dos funciones, que son SECURITY DEFINER.
--  * Las funciones viven en public para poder llamarlas por PostgREST (rpc) con la clave de servicio; comprueban el rol del
--    JWT (app_private.require_service_role), fijan search_path vacío y solo las ejecuta service_role.
--  * Nada se concede a anon, authenticated ni PUBLIC.
--
-- NO aplicada en ningún proyecto. Depende de 20261203220000_foundations.sql (schema app_private y require_service_role).
-- Reversión: supabase/rollback/20261205130000_cron.down.sql
-- =====================================================================

create schema if not exists app_private;

create table if not exists app_private.cron_runs (
  name text primary key check (name ~ '^[a-z][a-z0-9_]{0,63}$'),
  holder uuid not null,
  locked_until timestamptz not null
);
alter table app_private.cron_runs enable row level security;
revoke all on app_private.cron_runs from public, anon, authenticated, service_role;

-- Reserva atómica: true si la toma (no existía o había caducado) y queda a nombre de p_holder; false si otra la tiene vigente.
create or replace function public.cron_lease_acquire(p_name text, p_ttl_seconds integer, p_holder uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_n integer;
begin
  perform app_private.require_service_role();
  if p_name is null or p_name !~ '^[a-z][a-z0-9_]{0,63}$' then
    raise exception 'cron_lease_acquire: nombre no válido' using errcode = '22023';
  end if;
  if p_ttl_seconds is null or p_ttl_seconds < 1 or p_ttl_seconds > 3600 then
    raise exception 'cron_lease_acquire: ttl fuera de rango' using errcode = '22023';
  end if;
  if p_holder is null then
    raise exception 'cron_lease_acquire: titular no válido' using errcode = '22023';
  end if;
  insert into app_private.cron_runs as r (name, holder, locked_until)
  values (p_name, p_holder, now() + make_interval(secs => p_ttl_seconds))
  on conflict (name) do update set holder = excluded.holder, locked_until = excluded.locked_until
   where r.locked_until < now();
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

-- Libera SOLO la reserva propia (nombre y titular). Un titular caducado y sustituido no borra la del nuevo.
create or replace function public.cron_lease_release(p_name text, p_holder uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_n integer;
begin
  perform app_private.require_service_role();
  if p_name is null or p_name !~ '^[a-z][a-z0-9_]{0,63}$' or p_holder is null then
    raise exception 'cron_lease_release: argumentos no válidos' using errcode = '22023';
  end if;
  delete from app_private.cron_runs where name = p_name and holder = p_holder;
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

revoke all on function public.cron_lease_acquire(text, integer, uuid), public.cron_lease_release(text, uuid) from public, anon, authenticated;
grant execute on function public.cron_lease_acquire(text, integer, uuid), public.cron_lease_release(text, uuid) to service_role;
