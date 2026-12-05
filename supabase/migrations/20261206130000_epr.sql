-- =====================================================================
-- European Commerce Compliance · cantidades EPR por empresa (unidad EPR, docs/APP-DESIGN.md §2.8)
--
-- epr_quantities: lo que la empresa pone en el mercado de cada país, por flujo (envases, RAEE, pilas, textiles u otro),
-- categoría (material de envase, categoría de RAEE, tipo de pila…), periodo y cantidad (kilos o unidades). Son datos
-- DECLARADOS por la empresa para llevar el control; ECC no los verifica y no hay ninguna tarifa, importe ni cuota aquí.
--
-- Mismos principios que 20261203230000_app_domain.sql (D1), de la que depende (entities, entity_members, funciones de
-- app_private):
--  * RLS y política RESTRICTIVA mfa_required (mfa_ok y not_anonymous). Sin is_admin(): el administrador del despacho no
--    lee datos de clientes por RLS.
--  * Lectura: miembros de la empresa y profesional activo con aal2 y expediente abierto asignado.
--    Escritura: solo owner y admin de la empresa (my_entity_ids('admin')); member y viewer leen pero no escriben.
--  * Patrón de política `entity_id = any (array(select app_private.my_*()))` (InitPlan, sin coste por fila).
--  * GRANT por columna: entity_id y la autoría no se pueden cambiar desde el cliente.
--  * Integridad en la base de datos: un periodo anual no convive con trimestres o meses de la misma clave (evita contar
--    dos veces), las unidades son enteras y el envase va siempre en kilos. Tope duro de 5.000 filas por empresa.
--
-- NO aplicada en ningún proyecto. Reversión (solo sin datos reales): supabase/rollback/20261206130000_epr.down.sql.
-- =====================================================================

create table public.epr_quantities (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities (id) on delete cascade,
  country text not null check (country ~ '^[A-Z]{2}$'),
  stream text not null check (stream in ('packaging', 'weee', 'batteries', 'textiles', 'other')),
  -- Material de envase, categoría de RAEE, tipo de pila… Código en minúsculas. La lista de códigos válidos por país y
  -- flujo NO está verificada con las declaraciones oficiales: la base solo comprueba la forma (la fija el servidor).
  category text not null check (category ~ '^[a-z0-9][a-z0-9_-]{0,39}$'),
  year smallint not null check (year between 2021 and 2100),
  -- Y = año completo, Q1-Q4 = trimestre, M01-M12 = mes.
  period text not null check (period ~ '^(Y|Q[1-4]|M(0[1-9]|1[0-2]))$'),
  unit text not null check (unit in ('kg', 'units')),
  quantity numeric(14, 3) not null check (quantity >= 0 and quantity <= 1000000000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint epr_q_units_integer check (unit <> 'units' or quantity = trunc(quantity)),
  constraint epr_q_packaging_kg check (stream <> 'packaging' or unit = 'kg'),
  constraint epr_q_unique unique (entity_id, country, stream, category, year, period)
);
create trigger epr_quantities_updated before update on public.epr_quantities for each row execute function public.set_updated_at();
create trigger epr_quantities_author before insert on public.epr_quantities
  for each row execute function app_private.set_author('created_by');
create trigger epr_quantities_cap before insert on public.epr_quantities
  for each row execute function app_private.entity_row_cap('5000');

-- Meses (1-12) que cubre un periodo: Y 1-12, Qn tres meses, Mnn uno.
create or replace function app_private.epr_period_months(p_period text) returns int4range
language sql immutable set search_path = '' as $$
  select case
    when p_period = 'Y' then int4range(1, 13)
    when p_period ~ '^Q[1-4]$' then int4range((substr(p_period, 2)::int - 1) * 3 + 1, substr(p_period, 2)::int * 3 + 1)
    when p_period ~ '^M(0[1-9]|1[0-2])$' then int4range(substr(p_period, 2)::int, substr(p_period, 2)::int + 1)
  end
$$;

-- Dos filas de la misma empresa, país, flujo, categoría y año no pueden cubrir el mismo mes (un año y un trimestre, o
-- un trimestre y uno de sus meses, se sumarían dos veces). Dos decisiones de la auditoría:
--  * Disparador AFTER ROW (F3): corre cuando la fila ya pasó la RLS (incluida la restrictiva mfa_required), así que nadie que
--    no pueda escribir —otra empresa, member, viewer, profesional, aal1, sesión anónima— recibe este error ni averigua con él
--    si una empresa ajena tiene datos. Antes era BEFORE ROW y respondía primero.
--  * El MISMO periodo no cuenta como solape (F5): la clave duplicada la rechaza el índice único (23505, epr_q_unique) y el
--    reintento de la aplicación (saveEprQuantity) actualiza la fila ganadora. El disparador solo ve periodos distintos.
-- Bloqueo consultivo por clave, de transacción: dos altas simultáneas de periodos solapados no se saltan la comprobación (la
-- segunda espera a que la primera confirme y entonces ve su fila).
create or replace function app_private.epr_quantities_overlap() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(
    'epr:' || new.entity_id::text || ':' || new.country || ':' || new.stream || ':' || new.category || ':' || new.year::text, 7300));
  if exists (
    select 1 from public.epr_quantities q
     where q.entity_id = new.entity_id and q.country = new.country and q.stream = new.stream and q.category = new.category
       and q.year = new.year and q.id is distinct from new.id and q.period <> new.period
       and app_private.epr_period_months(q.period) && app_private.epr_period_months(new.period)
  ) then
    raise exception 'epr_period_overlap' using errcode = 'P0001',
      hint = 'Ya hay una cantidad que cubre ese periodo para la misma clave; bórrala o edítala';
  end if;
  return null;
end $$;
create trigger epr_quantities_overlap after insert or update of entity_id, country, stream, category, year, period on public.epr_quantities
  for each row execute function app_private.epr_quantities_overlap();

alter table public.epr_quantities enable row level security;

create policy epr_quantities_select on public.epr_quantities for select to authenticated
  using (entity_id = any (array(select app_private.my_accessible_entity_ids())));
create policy epr_quantities_insert on public.epr_quantities for insert to authenticated
  with check (entity_id = any (array(select app_private.my_entity_ids('admin'))));
create policy epr_quantities_update on public.epr_quantities for update to authenticated
  using (entity_id = any (array(select app_private.my_entity_ids('admin'))))
  with check (entity_id = any (array(select app_private.my_entity_ids('admin'))));
create policy epr_quantities_delete on public.epr_quantities for delete to authenticated
  using (entity_id = any (array(select app_private.my_entity_ids('admin'))));

create policy mfa_required on public.epr_quantities as restrictive for all to authenticated
  using ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))
  with check ((select app_private.mfa_ok()) and (select app_private.not_anonymous()));

revoke all on public.epr_quantities from public, anon, authenticated, service_role;
revoke all on function app_private.epr_period_months(text), app_private.epr_quantities_overlap() from public, anon, authenticated;

grant select, delete on public.epr_quantities to authenticated;
grant insert (entity_id, country, stream, category, year, period, unit, quantity) on public.epr_quantities to authenticated;
grant update (country, stream, category, year, period, unit, quantity) on public.epr_quantities to authenticated;
-- service_role: exportación y supresión de datos (U10) y tareas del servidor.
grant select, insert, update, delete on public.epr_quantities to service_role;
-- El check no usa funciones propias; el disparador es SECURITY DEFINER y llama a epr_period_months con su propietario.
