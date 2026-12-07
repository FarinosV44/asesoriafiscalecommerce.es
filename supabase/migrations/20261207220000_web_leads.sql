-- =====================================================================
-- Solicitudes web (POST /api/leads/) en Supabase como almacén principal y duradero (D-087).
--
-- Hasta ahora cada solicitud era un JSON en LEADS_DIR (D-008). En Hostinger la carpeta de la app se rehace en cada despliegue y el
-- panel /admin/solicitudes/ no veía lo que se había perdido. Esta migración crea la tabla; el disco queda como copia de respaldo.
--
--  * `public.web_leads`: una fila por solicitud. `reference` es la clave (ECC-AAAAMMDD-XXXXXX, la misma que el nombre del fichero),
--    `payload` guarda el Lead ya validado por leadSchema (sin referencia, fecha, estado ni aviso, que tienen columna propia).
--  * RLS ACTIVADA y SIN políticas; todo revocado a PUBLIC, anon y authenticated. Solo service_role (el servidor) lee y escribe: son
--    datos personales de personas que aún no son clientes.
--  * `web_leads_purge()` (SECURITY DEFINER, search_path vacío, solo service_role): conservación de 12 meses de la política de privacidad.
--    Se borra lo recibido hace más de 12 meses, salvo lo ganado (pasa a relación profesional, con sus plazos legales) y salvo el aviso de
--    apertura de la plataforma (funnel «notify»), que se borra a los 12 meses aunque esté ganado. La llama el cron de mantenimiento.
--
-- Idempotente. Reversión: supabase/rollback/20261207220000_web_leads.down.sql.
-- Probada en PGlite: tests/unit/web-leads-migration.test.ts. SIN APLICAR en ningún proyecto (la aplica el propietario).
-- =====================================================================

create table if not exists public.web_leads (
  reference text primary key check (reference ~ '^ECC-\d{8}-[0-9A-F]{6}$'),
  received_at timestamptz not null,
  status text not null default 'nuevo' check (status in ('nuevo', 'contactado', 'presupuestado', 'ganado', 'perdido')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 65536),
  notification jsonb not null default '{"team": "pendiente", "client": "pendiente"}'::jsonb check (jsonb_typeof(notification) = 'object'),
  updated_at timestamptz not null default now()
);
create index if not exists web_leads_received_idx on public.web_leads (received_at desc, reference desc);

drop trigger if exists web_leads_updated on public.web_leads;
create trigger web_leads_updated before update on public.web_leads for each row execute function public.set_updated_at();

alter table public.web_leads enable row level security;
-- Sin políticas a propósito: ni anon ni authenticated. service_role se salta la RLS y necesita el privilegio de tabla.
revoke all on public.web_leads from public, anon, authenticated;
grant select, insert, update, delete on public.web_leads to service_role;

create or replace function public.web_leads_purge() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_n integer;
begin
  perform app_private.require_service_role();
  with d as (
    delete from public.web_leads l
     where l.received_at < pg_catalog.now() - interval '12 months'
       and (l.status <> 'ganado' or l.payload ->> 'funnel' = 'notify')
    returning 1
  )
  select pg_catalog.count(*)::integer into v_n from d;
  return v_n;
end $$;

revoke all on function public.web_leads_purge() from public, anon, authenticated;
grant execute on function public.web_leads_purge() to service_role;
