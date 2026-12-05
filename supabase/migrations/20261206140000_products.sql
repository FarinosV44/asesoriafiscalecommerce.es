-- =====================================================================
-- European Commerce Compliance · fichas de producto para la lista de comprobación GPSR (unidad GPSR, APP-DESIGN §2.8)
--
-- products: un producto de la empresa con los datos que ella declara sobre la información que el Reglamento (UE) 2023/988
-- (GPSR) pide (fabricante identificado, información de seguridad, trazabilidad, documentación técnica, operador
-- establecido en la UE, información en la oferta en línea). Cada dato es un booleano de TRES valores: true («consta»),
-- false («falta») y null («sin responder»).
--
-- LÍMITE LEGAL (APP-DESIGN §6, LEGAL-MATRIX 7-8): la base no tiene ninguna columna que diga que un producto es conforme,
-- seguro o está certificado, y la lista de comprobación nunca lo afirma. La ficha recoge lo que el cliente indica; ECC no
-- lo verifica. Tampoco hay columna de «revisado por ECC»: eso exigiría un encargo y una función auditada, que no existen.
--
-- Mismos principios que 20261203230000_app_domain.sql (D1), de la que depende (entities, country_registrations,
-- funciones de app_private): RLS y mfa_required restrictiva; lectura para miembros y profesional asignado; escritura solo
-- owner y admin; GRANT por columna; tope duro de 2.000 productos por empresa; el registro de persona responsable que se
-- enlaza es de la misma empresa y de tipo gpsr_rp (clave foránea compuesta; para poder referenciarla esta migración añade a
-- country_registrations la restricción única (id, entity_id, kind), que no cambia nada para D1 porque id ya es único).
--
-- NO aplicada en ningún proyecto. Reversión (solo sin datos reales): supabase/rollback/20261206140000_products.down.sql.
-- =====================================================================

-- Destino de la clave foránea compuesta de products. Se borra en la reversión de esta migración.
alter table public.country_registrations add constraint country_registrations_id_entity_kind_key unique (id, entity_id, kind);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities (id) on delete cascade,
  -- Tope sobre el texto SIN recortar y texto ya recortado (como sku): length(btrim(x)) dejaba guardar megabytes de espacios.
  name text not null check (length(name) between 1 and 160 and name = btrim(name) and name !~ '[\x01-\x1F\x7F]'),
  sku text check (length(sku) between 1 and 64 and sku = btrim(sku) and sku !~ '[\x01-\x1F\x7F]'),
  -- Códigos de productTypes (src/rules/engine.ts) menos «digital»: el GPSR es de productos físicos de consumo.
  category text not null check (category in ('general', 'electronics', 'batteries', 'textiles', 'toys', 'cosmetics', 'food')),
  -- Códigos ISO de dos letras, sin repetidos ni nulos. Sin función propia: el cliente no ejecuta funciones de app_private
  -- fuera de la lista cerrada de los cimientos (foundations-migration.test.ts), así que el check es una expresión.
  countries_sold text[] not null default '{}' check (cardinality(countries_sold) <= 40 and array_position(countries_sold, null) is null
    and coalesce(array_to_string(countries_sold, ','), '') ~ '^([A-Z]{2}(,[A-Z]{2})*)?$'
    and coalesce(array_to_string(countries_sold, ','), '') !~ '(^|,)([A-Z]{2}),(.*,)?\2(,|$)'),
  own_brand boolean,
  -- ¿El fabricante está establecido en la UE? (si lo está, él es el operador económico de la UE).
  manufacturer_in_eu boolean,
  has_eu_responsible_person boolean,
  -- Registro de persona responsable (kind = 'gpsr_rp') de la propia empresa, si lo hay. Clave foránea COMPUESTA (registro,
  -- empresa, tipo fijo): garantiza a la vez que el registro es de la misma empresa y de tipo gpsr_rp, y que no cambia de tipo
  -- ni de empresa mientras un producto lo use. La comprueba la clave foránea (después de la RLS), así que quien no puede
  -- escribir recibe el error de la RLS y no averigua nada de registros ajenos (sin disparador que sirva de oráculo).
  responsible_person_registration_id uuid,
  rp_kind text not null default 'gpsr_rp' constraint products_rp_kind_check check (rp_kind = 'gpsr_rp'),
  manufacturer_identified boolean,
  safety_information boolean,
  traceability boolean,
  technical_documentation boolean,
  listing_information boolean,
  notes text check (length(notes) <= 1000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_rp_registration_needs_yes check (responsible_person_registration_id is null or has_eu_responsible_person is true),
  constraint products_sku_unique unique (entity_id, sku),
  constraint products_rp_registration_fk foreign key (responsible_person_registration_id, entity_id, rp_kind)
    references public.country_registrations (id, entity_id, kind) on delete set null (responsible_person_registration_id)
);
create index products_entity_idx on public.products (entity_id, name);
create index products_rp_registration_idx on public.products (responsible_person_registration_id) where responsible_person_registration_id is not null;
create trigger products_updated before update on public.products for each row execute function public.set_updated_at();
create trigger products_author before insert on public.products
  for each row execute function app_private.set_author('created_by');
create trigger products_cap before insert on public.products
  for each row execute function app_private.entity_row_cap('2000');

alter table public.products enable row level security;

create policy products_select on public.products for select to authenticated
  using (entity_id = any (array(select app_private.my_accessible_entity_ids())));
create policy products_insert on public.products for insert to authenticated
  with check (entity_id = any (array(select app_private.my_entity_ids('admin'))));
create policy products_update on public.products for update to authenticated
  using (entity_id = any (array(select app_private.my_entity_ids('admin'))))
  with check (entity_id = any (array(select app_private.my_entity_ids('admin'))));
create policy products_delete on public.products for delete to authenticated
  using (entity_id = any (array(select app_private.my_entity_ids('admin'))));

create policy mfa_required on public.products as restrictive for all to authenticated
  using ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))
  with check ((select app_private.mfa_ok()) and (select app_private.not_anonymous()));

revoke all on public.products from public, anon, authenticated, service_role;

grant select, delete on public.products to authenticated;
grant insert (entity_id, name, sku, category, countries_sold, own_brand, manufacturer_in_eu, has_eu_responsible_person,
  responsible_person_registration_id, manufacturer_identified, safety_information, traceability, technical_documentation,
  listing_information, notes) on public.products to authenticated;
grant update (name, sku, category, countries_sold, own_brand, manufacturer_in_eu, has_eu_responsible_person,
  responsible_person_registration_id, manufacturer_identified, safety_information, traceability, technical_documentation,
  listing_information, notes) on public.products to authenticated;
-- service_role: exportación y supresión de datos (U10) y tareas del servidor.
grant select, insert, update, delete on public.products to service_role;
