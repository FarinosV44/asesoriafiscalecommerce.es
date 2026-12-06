-- =====================================================================
-- European Commerce Compliance · derechos por plan en la base de datos (unidad D3, docs/APP-DESIGN.md §2.7, §3, D-063, D-068)
--
-- NO aplicada en ningún proyecto. EXIGE, aplicadas antes: 20261203230000_app_domain.sql (D1: entities, topes por empresa,
-- deadline_alert_prefs, sales_imports), 20261204100000_billing.sql (U7: billing_config, plan_rank, account_plan y el
-- plan_limit real), 20261206130000_epr.sql y 20261206140000_products.sql. Las funciones son plpgsql (los objetos se resuelven
-- al ejecutar), pero la comprobación final del fichero las usa: sin esas migraciones, falla.
--
-- app_private.plan_limit(owner, clave) sigue siendo la de U7 (lee billing_config.enforce_limits y account_limits:
-- suscripción al corriente, excepción vigente, encargo activo con la app y plan_config), con un solo cambio: un plan que la
-- base no conoce (sin plan_rank o sin plan_default_limits) falla CERRADO (0), no abierto (null). Esta migración añade:
--
--  1. Funciones de pago en SQL. app_private.feature_min_plan(función) es el espejo de FEATURE_MIN_PLAN
--     (src/content/plan-limits.ts) y app_private.plan_allows(propietario, función) el de planAllows(plan, función, enforced):
--     con enforce_limits apagado, true (todo abierto, solo topes duros); encendido, el plan efectivo del propietario de
--     facturación (account_plan) tiene que llegar al plan mínimo. Nunca devuelve null: un plan desconocido es false.
--     Función desconocida = error (una errata no deja pasar todo). tests/unit/entitlements-migration.test.ts compara ambos
--     lados en todas las claves y comprueba que todo plan de los CHECK tiene rango y límites.
--
--  2. Guardas de las funciones de pago que dan de alta filas propias (las demás no escriben nada propio y las controla el
--     servidor con featureAccess): epr_quantities → epr, products → productos, deadline_alert_prefs → avisos_correo y
--     sales_imports → csv_generico o csv_marketplaces según el origen. Fallan con 'plan_limit:<función>' (P0001), como los
--     límites numéricos. Miran ALTAS: al bajar de plan los datos se conservan, se editan y se borran (§3.4); en EPR y
--     productos, además, no se reidentifican filas antiguas (punto 5, D-073). Una fila tampoco se puede MOVER a
--     otra empresa: nadie tiene UPDATE de entity_id en estas tablas, ni service_role (punto 4), así que ni los topes ni las
--     guardas se saltan con un UPDATE. Valen para cualquiera que escriba, también service_role: el derecho es de la cuenta.
--
--  3. Residual de D1 (auditoría de la unidad): app_private.entity_row_cap era un disparador BEFORE INSERT FOR EACH ROW y en
--     PostgreSQL los BEFORE ROW corren ANTES de la comprobación WITH CHECK de la RLS. Quien no podía escribir en una empresa
--     ajena recibía 'hard_limit:<tabla>' si estaba llena (sabía que tenía ≥ N filas) y tomaba su bloqueo consultivo. Ahora
--     el tope y las guardas de plan son AFTER INSERT FOR EACH STATEMENT con tabla de transición: corren cuando todas las
--     filas ya pasaron la RLS (si una falla, la sentencia se aborta y el disparador nunca llega a ejecutarse), cuentan las
--     filas nuevas incluidas (> tope en lugar de ≥) y bloquean cada empresa en orden. Las dos funciones se niegan a
--     funcionar como BEFORE o FOR EACH ROW (after_statement_only), para que una migración futura no reabra la fuga.
--     Concurrencia: el bloqueo se toma tras insertar; el recuento, plpgsql VOLATILE en READ COMMITTED, ve con una
--     instantánea nueva lo que la otra transacción confirmó al soltarlo (no verificado con dos conexiones: PGlite tiene una).
--     El recuento es uno por empresa y sentencia, no uno por fila. Un INSERT masivo por encima del tope ya no inserta todas
--     sus filas antes de fallar: lo corta el contador rápido del punto 5.
--
--  4. Auditoría de seguridad de D3 (7d204f6):
--     * Sin UPDATE de entity_id para service_role en las tablas con tope o guarda y en documents (topes de almacenamiento):
--       un UPDATE movía filas a una empresa llena o de otro plan. Se conserva el UPDATE del resto de columnas.
--     * Otros disparadores BEFORE ROW que respondían antes de la RLS: same_entity_refs (custom_deadlines, oss_sales,
--       documents, service_payments: de quién es un registro, encargo o expediente), cases_domain_guard (si alguien es
--       miembro de una empresa) y country_registrations_guard (capacidad global) pasan a AFTER ROW, sin cambiar su
--       cuerpo; case_messages_client_limit sigue BEFORE pero sale antes, sin contar ni bloquear, si el autor no es quien
--       escribe (la RLS de case_messages exige author_id = auth.uid()): ya nadie averigua cuántos mensajes escribió otro
--       ni toma su bloqueo consultivo 7002. Pasar country_registrations_guard a AFTER también deja el orden de bloqueo
--       igual que admin_registrations_hand_back (primero el registro, después el encargo FOR SHARE).
--
--  5. Ronda de arreglos de 3caad48 (auditoría de seguridad y revisión de código; reglas en D-073):
--     * Coste de una inserción masiva (punto 3): un contador BEFORE INSERT (entity_row_cap_fast) que no lee ninguna tabla
--       ni toma bloqueos falla en la fila tope+1 de una sentencia con 'hard_limit:<tabla>', exista o no la empresa. Cuenta en
--       UNA variable local de la transacción por tabla (set_config con is_local), de nombre fijo 'ecc_cap.<tabla>_rows', con
--       el valor '<txid>.<n>|<mapa jsonb empresa → filas>': un disparador BEFORE INSERT FOR EACH STATEMENT de la misma función
--       abre en cada sentencia una marca nueva con el mapa vacío. Se eligió la marca de sentencia y no statement_timestamp():
--       todas las sentencias que ejecuta una función comparten statement_timestamp() (y dos sentencias del cliente podrían
--       coincidir en el mismo microsegundo). txid_current() va en la marca para no fiarse nunca de un valor que no sea de
--       esta transacción (uno fijado a nivel de sesión no cuenta). Así dos sentencias de la misma transacción nunca suman en
--       el mismo contador. Re-revisión de 183ae0c (H1): antes había una variable por tabla y empresa
--       ('ecc_cap.<tabla>_<entity_id>'); como el contador corre antes de la RLS, un ajeno que mandara ids nuevos dejaba un
--       nombre de variable más en la sesión por petición rechazada (unos 440 B, memoria que solo crecía). Con el nombre fijo,
--       la sesión guarda como mucho una variable por tabla con tope. SECURITY INVOKER: no lee nada ni necesita privilegios.
--       El AFTER STATEMENT de entity_row_cap sigue siendo la comprobación válida (cuenta las filas reales bajo bloqueo); el
--       contador solo adelanta el error. Límites conocidos: una sentencia con más de tope filas para una empresa que
--       terminaría por debajo (ON CONFLICT DO NOTHING con muchas repetidas) falla igualmente; el mapa se reescribe en cada
--       fila, así que una sentencia del servidor con filas de muchas empresas cuesta del orden de filas × empresas (las
--       pantallas y las importaciones escriben en una sola empresa por sentencia). Las guardas de plan no llevan contador:
--       tendrían que leer el plan del propietario antes de la RLS (un oráculo), y su coste ya queda acotado por el tope
--       (como mucho tope+1 filas por empresa y sentencia).
--       statement_timeout = 8s para authenticated, solo si el rol no tiene ya uno (Supabase lo trae así; no se pisa).
--     * Al bajar de plan (punto 2, D-073, pendiente del propietario): plan_identity_guard, AFTER UPDATE FOR EACH STATEMENT con
--       tablas de transición en epr_quantities y products (también corre en INSERT … ON CONFLICT DO UPDATE). Sin el plan,
--       'plan_limit:<función>' si una fila queda con una identidad que no tenía ninguna fila de la sentencia antes (EPR: país,
--       flujo, categoría, año, periodo y unidad; productos: nombre, SKU y categoría). Cantidades, demás campos y borrar, libre.
--     * service_role sin UPDATE de entities.id ni de entities.billing_owner_id (no mueve una empresa a otra cuenta) ni de
--       documents.size_bytes, sha256, storage_path y verified_at (documents_limits solo mira altas; D8 no los actualiza).
--     * Referencias a un registro (custom_deadlines y documents): clave foránea compuesta (registration_id, entity_id), como
--       products: un registro de otra empresa y uno inexistente dan el mismo 23503 (la clave foránea corre antes que
--       same_entity_refs). En TypeScript, cross_entity_reference también se clasifica como { invalid, reference }.
--     * Las guardas de plan buscan la empresa con LEFT JOIN: sin empresa, plan_allows(null) = false (falla cerrado).
--     * sales_import_commit comprueba la función de pago al principio: una cuenta Gratis recibe 'plan_limit:csv_generico'
--       (antes 'plan_limit:importsPerMonth', porque Gratis tiene 0 importaciones) y no gasta cupo.
--
-- Mismos principios que 20261203220000_foundations.sql: SECURITY DEFINER con search_path fijo y REVOKE propio; nada se
-- concede a ningún cliente. Reversión (solo sin datos reales): supabase/rollback/20261207120000_app_entitlements.down.sql.
-- =====================================================================

-- =====================================================================
-- 1. Funciones de pago
-- =====================================================================

-- Plan mínimo de cada función. DUPLICA FEATURE_MIN_PLAN de src/content/plan-limits.ts (prueba de paridad). null = no existe.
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

-- ¿Incluye el plan efectivo del propietario de facturación esta función? Con enforce_limits apagado, sí (como planAllows con
-- enforced = false). Sin propietario y con los límites encendidos, no (falla cerrado; una entidad siempre tiene propietario).
create or replace function app_private.plan_allows(p_owner uuid, p_feature text) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_min text := app_private.feature_min_plan(p_feature);
begin
  if v_min is null then
    raise exception 'plan_feature_invalid' using errcode = '22023';
  end if;
  if not coalesce((select b.enforce_limits from public.billing_config b), false) then
    return true;
  end if;
  if p_owner is null then
    return false;
  end if;
  -- Un plan sin rango (desconocido para esta función) da null en la comparación: cerrado.
  return coalesce(app_private.plan_rank(app_private.account_plan(p_owner)) >= app_private.plan_rank(v_min), false);
end $$;

-- plan_limit de U7 con una sola diferencia: un plan efectivo sin plan_rank o sin plan_default_limits (un plan añadido a un
-- CHECK sin actualizar esas funciones) devuelve 0 (cerrado). Antes account_limits daba null y el límite quedaba abierto.
create or replace function app_private.plan_limit(p_owner uuid, p_key text) returns bigint
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_plan text;
begin
  if p_key is null or p_key not in ('entities', 'seats', 'storageMb', 'importsPerMonth') then
    raise exception 'plan_limit_key_invalid' using errcode = '22023';
  end if;
  if p_owner is null or not coalesce((select b.enforce_limits from public.billing_config b), false) then
    return null;
  end if;
  v_plan := app_private.account_plan(p_owner);
  if app_private.plan_rank(v_plan) is null or app_private.plan_default_limits(v_plan) is null then
    return 0;
  end if;
  return app_private.limit_of(app_private.account_limits(p_owner), p_key);
end $$;

-- Guarda de una función de pago (TG_ARGV[0]) en las altas de una tabla con entity_id. AFTER INSERT FOR EACH STATEMENT con
-- la tabla de transición new_rows: corre cuando las filas ya pasaron la RLS, una vez por sentencia.
create or replace function app_private.plan_feature_guard() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_feature text := tg_argv[0];
  v_owner uuid;
begin
  if tg_when <> 'AFTER' or tg_level <> 'STATEMENT' or tg_op <> 'INSERT' then
    raise exception 'after_statement_only' using errcode = '39P01', hint = 'plan_feature_guard: AFTER INSERT FOR EACH STATEMENT';
  end if;
  if app_private.feature_min_plan(v_feature) is null then
    raise exception 'plan_feature_invalid' using errcode = '22023';
  end if;
  if not coalesce((select b.enforce_limits from public.billing_config b), false) then
    return null;
  end if;
  -- LEFT JOIN: una fila cuya empresa no aparece da propietario null y plan_allows(null) = false (falla cerrado).
  for v_owner in
    select distinct e.billing_owner_id from new_rows n left join public.entities e on e.id = n.entity_id
  loop
    if not coalesce(app_private.plan_allows(v_owner, v_feature), false) then
      raise exception 'plan_limit:%', v_feature using errcode = 'P0001';
    end if;
  end loop;
  return null;
end $$;

-- Importaciones: la función depende del origen (CSV genérico o informes de Amazon y Shopify).
create or replace function app_private.sales_imports_plan_guard() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_owner uuid;
  v_feature text;
begin
  if tg_when <> 'AFTER' or tg_level <> 'STATEMENT' or tg_op <> 'INSERT' then
    raise exception 'after_statement_only' using errcode = '39P01', hint = 'sales_imports_plan_guard: AFTER INSERT FOR EACH STATEMENT';
  end if;
  if not coalesce((select b.enforce_limits from public.billing_config b), false) then
    return null;
  end if;
  for v_owner, v_feature in
    select distinct e.billing_owner_id, case when n.source = 'csv_generic' then 'csv_generico' else 'csv_marketplaces' end
      from new_rows n left join public.entities e on e.id = n.entity_id
  loop
    if not coalesce(app_private.plan_allows(v_owner, v_feature), false) then
      raise exception 'plan_limit:%', v_feature using errcode = 'P0001';
    end if;
  end loop;
  return null;
end $$;

-- Reidentificar filas antiguas tras bajar de plan (D-073, pendiente del propietario): TG_ARGV[0] = función de pago y el resto,
-- las columnas que identifican la fila. AFTER UPDATE FOR EACH STATEMENT con old_rows y new_rows (corre tras la RLS, también
-- en INSERT … ON CONFLICT DO UPDATE). Una fila nueva de la sentencia cuya identidad (empresa y esas columnas) no tenía
-- ninguna fila antigua de la misma sentencia exige el plan; cambiar el resto de columnas, no. Se compara por identidad y no
-- por id: así da igual que alguien cambie el id, e intercambiar dos identidades existentes no crea ninguna nueva.
create or replace function app_private.plan_identity_guard() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_feature text := tg_argv[0];
  v_cols text[] := tg_argv[1:];
  v_owner uuid;
begin
  if tg_when <> 'AFTER' or tg_level <> 'STATEMENT' or tg_op <> 'UPDATE' then
    raise exception 'after_statement_only' using errcode = '39P01', hint = 'plan_identity_guard: AFTER UPDATE FOR EACH STATEMENT';
  end if;
  if app_private.feature_min_plan(v_feature) is null then
    raise exception 'plan_feature_invalid' using errcode = '22023';
  end if;
  -- Una columna con errata no se compararía nunca (null = null) y dejaría pasar todo: error.
  if coalesce(cardinality(v_cols), 0) = 0 or exists (
       select 1 from unnest(v_cols) c
        where not exists (select 1 from pg_catalog.pg_attribute a where a.attrelid = tg_relid and a.attname = c and a.attnum > 0 and not a.attisdropped)) then
    raise exception 'plan_identity_columns_invalid' using errcode = '22023';
  end if;
  if not coalesce((select b.enforce_limits from public.billing_config b), false) then
    return null;
  end if;
  for v_owner in
    with o as (
      select r.entity_id, (select jsonb_agg(x.j -> col.name order by col.ord) from unnest(v_cols) with ordinality col(name, ord)) as k
        from old_rows r cross join lateral (select to_jsonb(r) as j) x
    ), n as (
      select r.entity_id, (select jsonb_agg(x.j -> col.name order by col.ord) from unnest(v_cols) with ordinality col(name, ord)) as k
        from new_rows r cross join lateral (select to_jsonb(r) as j) x
    )
    select distinct e.billing_owner_id
      from n left join public.entities e on e.id = n.entity_id
     where not exists (select 1 from o where o.entity_id = n.entity_id and o.k = n.k)
  loop
    if not coalesce(app_private.plan_allows(v_owner, v_feature), false) then
      raise exception 'plan_limit:%', v_feature using errcode = 'P0001';
    end if;
  end loop;
  return null;
end $$;

create trigger epr_quantities_plan_identity after update on public.epr_quantities
  referencing old table as old_rows new table as new_rows for each statement
  execute function app_private.plan_identity_guard('epr', 'country', 'stream', 'category', 'year', 'period', 'unit');
create trigger products_plan_identity after update on public.products
  referencing old table as old_rows new table as new_rows for each statement
  execute function app_private.plan_identity_guard('productos', 'name', 'sku', 'category');

create trigger epr_quantities_plan after insert on public.epr_quantities
  referencing new table as new_rows for each statement execute function app_private.plan_feature_guard('epr');
create trigger products_plan after insert on public.products
  referencing new table as new_rows for each statement execute function app_private.plan_feature_guard('productos');
create trigger deadline_alert_prefs_plan after insert on public.deadline_alert_prefs
  referencing new table as new_rows for each statement execute function app_private.plan_feature_guard('avisos_correo');
create trigger sales_imports_plan after insert on public.sales_imports
  referencing new table as new_rows for each statement execute function app_private.sales_imports_plan_guard();

-- =====================================================================
-- 2. Tope duro de filas por empresa (TG_ARGV[0]) después de la RLS
-- =====================================================================
create or replace function app_private.entity_row_cap() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_cap bigint := tg_argv[0]::bigint;
  v_entity uuid;
  v_n bigint;
begin
  if tg_when <> 'AFTER' or tg_level <> 'STATEMENT' or tg_op <> 'INSERT' then
    raise exception 'after_statement_only' using errcode = '39P01', hint = 'entity_row_cap: AFTER INSERT FOR EACH STATEMENT';
  end if;
  -- En orden de id: dos sentencias que tocan las mismas empresas toman los bloqueos en el mismo orden.
  for v_entity in select distinct n.entity_id from new_rows n order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended(tg_table_name || ':' || v_entity::text, 7100));
    execute format('select count(*) from public.%I where entity_id = $1', tg_table_name) into v_n using v_entity;
    if v_n > v_cap then
      raise exception 'hard_limit:%', tg_table_name using errcode = 'P0001', hint = 'Como mucho ' || tg_argv[0] || ' por empresa';
    end if;
  end loop;
  return null;
end $$;

drop trigger if exists country_registrations_cap on public.country_registrations;
create trigger country_registrations_cap after insert on public.country_registrations
  referencing new table as new_rows for each statement execute function app_private.entity_row_cap('200');
drop trigger if exists deadline_marks_cap on public.deadline_marks;
create trigger deadline_marks_cap after insert on public.deadline_marks
  referencing new table as new_rows for each statement execute function app_private.entity_row_cap('2000');
drop trigger if exists custom_deadlines_cap on public.custom_deadlines;
create trigger custom_deadlines_cap after insert on public.custom_deadlines
  referencing new table as new_rows for each statement execute function app_private.entity_row_cap('200');
drop trigger if exists sales_imports_cap on public.sales_imports;
create trigger sales_imports_cap after insert on public.sales_imports
  referencing new table as new_rows for each statement execute function app_private.entity_row_cap('1000');
drop trigger if exists oss_sales_cap on public.oss_sales;
create trigger oss_sales_cap after insert on public.oss_sales
  referencing new table as new_rows for each statement execute function app_private.entity_row_cap('5000');
drop trigger if exists epr_quantities_cap on public.epr_quantities;
create trigger epr_quantities_cap after insert on public.epr_quantities
  referencing new table as new_rows for each statement execute function app_private.entity_row_cap('5000');
drop trigger if exists products_cap on public.products;
create trigger products_cap after insert on public.products
  referencing new table as new_rows for each statement execute function app_private.entity_row_cap('2000');

-- Contador rápido (punto 5 de la cabecera): corta en la fila tope+1 una sentencia que de todos modos fallaría. No lee ninguna
-- tabla ni toma bloqueos (puede correr antes de la RLS sin decir nada de la empresa: la misma respuesta exista o no) y no
-- sustituye al recuento AFTER STATEMENT. Una sola variable local de la transacción por tabla, de nombre fijo
-- (ecc_cap.<tabla>_rows; el nombre nunca depende de lo que manda el cliente: cada nombre nuevo de variable se queda en la
-- sesión aunque la fila se rechace), con el valor '<txid>.<n>|<mapa jsonb empresa → filas>'. FOR EACH STATEMENT abre una
-- marca nueva (n + 1 si la marca es de esta transacción, 1 si no) con el mapa vacío; FOR EACH ROW suma 1 a la empresa en el
-- mapa de la marca vigente. txid_current() en la marca: un valor que no sea de esta transacción (por ejemplo, uno fijado a
-- nivel de sesión) no cuenta nunca. Mismo error y misma pista que entity_row_cap. SECURITY INVOKER: solo usa variables y
-- funciones de pg_catalog que puede usar cualquier rol (authenticated y service_role, probados).
create or replace function app_private.entity_row_cap_fast() returns trigger
language plpgsql volatile security invoker set search_path = pg_catalog, pg_temp as $$
declare
  v_key text := 'ecc_cap.' || tg_table_name || '_rows';
  v_txid text := txid_current()::text;
  v_val text := current_setting(v_key, true);
  v_mark text;
  v_map jsonb;
  v_ent text;
  v_n bigint;
begin
  if tg_when <> 'BEFORE' or tg_op <> 'INSERT' then
    raise exception 'before_only' using errcode = '39P01', hint = 'entity_row_cap_fast: BEFORE INSERT';
  end if;
  -- Solo vale una marca de esta transacción con el formato propio; cualquier otro valor es como no tener ninguno.
  if v_val is null or v_val !~ ('^' || v_txid || '\.[0-9]{1,18}\|\{') then
    v_mark := v_txid || '.0';
    v_map := '{}'::jsonb;
  else
    v_mark := split_part(v_val, '|', 1);
    v_map := substr(v_val, length(v_mark) + 2)::jsonb;
  end if;
  if tg_level = 'STATEMENT' then
    perform set_config(v_key, v_txid || '.' || (split_part(v_mark, '.', 2)::bigint + 1)::text || '|{}', true);
    return null;
  end if;
  v_ent := coalesce(new.entity_id::text, 'null');
  v_n := coalesce((v_map ->> v_ent)::bigint, 0) + 1;
  if v_n > tg_argv[0]::bigint then
    raise exception 'hard_limit:%', tg_table_name using errcode = 'P0001', hint = 'Como mucho ' || tg_argv[0] || ' por empresa';
  end if;
  perform set_config(v_key, v_mark || '|' || (v_map || jsonb_build_object(v_ent, v_n))::text, true);
  return new;
end $$;

do $$
declare
  r record;
begin
  for r in select * from (values ('country_registrations', '200'), ('deadline_marks', '2000'), ('custom_deadlines', '200'),
                                 ('sales_imports', '1000'), ('oss_sales', '5000'), ('epr_quantities', '5000'), ('products', '2000')) v(tbl, cap)
  loop
    execute format('drop trigger if exists %I on public.%I', r.tbl || '_cap_stmt', r.tbl);
    execute format('create trigger %I before insert on public.%I for each statement execute function app_private.entity_row_cap_fast()',
                   r.tbl || '_cap_stmt', r.tbl);
    execute format('drop trigger if exists %I on public.%I', r.tbl || '_cap_rows', r.tbl);
    execute format('create trigger %I before insert on public.%I for each row execute function app_private.entity_row_cap_fast(%L)',
                   r.tbl || '_cap_rows', r.tbl, r.cap);
  end loop;
end $$;

-- Tiempo máximo de una sentencia de los clientes (defensa general contra peticiones caras). Supabase ya lo trae a 8 s; si el
-- rol tiene un valor propio, se respeta. PostgREST lo aplica en las conexiones nuevas (no verificado en Supabase real).
do $$
begin
  if not exists (select 1 from pg_catalog.pg_db_role_setting s join pg_catalog.pg_roles r on r.oid = s.setrole
                  where r.rolname = 'authenticated' and exists (select 1 from unnest(s.setconfig) c where c like 'statement_timeout=%')) then
    alter role authenticated set statement_timeout = '8s';
  end if;
end $$;

-- =====================================================================
-- 3. Privilegios: nada para ningún cliente (las usan los disparadores con los privilegios del propietario)
-- =====================================================================
revoke all on function app_private.feature_min_plan(text), app_private.plan_allows(uuid, text), app_private.plan_feature_guard(),
  app_private.sales_imports_plan_guard(), app_private.plan_identity_guard(), app_private.entity_row_cap_fast()
  from public, anon, authenticated, service_role;
-- entity_row_cap, plan_limit y case_messages_client_limit conservan sus privilegios (create or replace no los cambia).

-- =====================================================================
-- 4. Auditoría de D3: nadie mueve filas entre empresas (sin UPDATE de entity_id para service_role)
-- =====================================================================
-- authenticated ya no tenía UPDATE de entity_id en ninguna. service_role lo tenía por el GRANT de tabla del dominio, de EPR
-- y de productos: se cambia por un GRANT por columnas sin entity_id. sales_imports no tiene UPDATE para service_role.
-- Ronda de 3caad48: lo mismo con entities (sin id ni billing_owner_id: no se mueve una empresa a otra cuenta, que se saltaría
-- el límite de empresas de las dos) y documents (sin size_bytes, sha256, storage_path ni verified_at: el almacenamiento se
-- cuenta al dar de alta en documents_limits y D8 no reescribe esos hechos comprobados). Ningún código del servidor los
-- actualiza (comprobado con grep en feat/plataforma y en la rama d8); las funciones SECURITY DEFINER no dependen de esto.
-- OJO: una columna que una migración posterior añada a estas tablas no tendrá UPDATE para service_role hasta concederlo.
do $$
declare
  t text;
  v_cols text;
  v_skip text[];
begin
  foreach t in array array['country_registrations', 'deadline_marks', 'custom_deadlines', 'oss_sales', 'epr_quantities',
                           'products', 'deadline_alert_prefs', 'documents', 'entities']
  loop
    v_skip := case t
                when 'entities' then array['id', 'billing_owner_id']
                when 'documents' then array['entity_id', 'size_bytes', 'sha256', 'storage_path', 'verified_at']
                else array['entity_id']
              end;
    execute format('revoke update on public.%I from service_role', t);
    select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position) into v_cols
      from information_schema.columns c where c.table_schema = 'public' and c.table_name = t and c.column_name <> all (v_skip);
    execute format('grant update (%s) on public.%I to service_role', v_cols, t);
  end loop;
end $$;

-- =====================================================================
-- 5. Auditoría de D3: disparadores anteriores que respondían antes de la RLS
-- =====================================================================
-- Mismos cuerpos; solo cambia el momento (AFTER ROW: la fila ya pasó la RLS y los GRANT).
drop trigger if exists cases_domain_guard on public.cases;
create trigger cases_domain_guard after insert or update of entity_id, engagement_id, client_id on public.cases
  for each row execute function app_private.cases_domain_guard();
drop trigger if exists country_registrations_guard on public.country_registrations;
create trigger country_registrations_guard after insert or update on public.country_registrations
  for each row execute function app_private.country_registrations_guard();
drop trigger if exists custom_deadlines_refs on public.custom_deadlines;
create trigger custom_deadlines_refs after insert or update of registration_id, entity_id on public.custom_deadlines
  for each row execute function app_private.same_entity_refs('registration_id', 'country_registrations');
drop trigger if exists oss_sales_refs on public.oss_sales;
create trigger oss_sales_refs after insert or update of import_id, entity_id on public.oss_sales
  for each row execute function app_private.same_entity_refs('import_id', 'sales_imports');
drop trigger if exists documents_refs on public.documents;
create trigger documents_refs after insert or update of registration_id, engagement_id, case_id, entity_id on public.documents
  for each row execute function app_private.same_entity_refs('registration_id', 'country_registrations', 'engagement_id', 'engagements', 'case_id', 'cases');
drop trigger if exists service_payments_refs on public.service_payments;
create trigger service_payments_refs after insert or update of case_id, engagement_id, entity_id on public.service_payments
  for each row execute function app_private.same_entity_refs('engagement_id', 'engagements', 'case_id', 'cases');

-- Límite de mensajes del cliente (cimientos): igual, pero sale ANTES de bloquear y contar si el autor no es quien escribe.
-- La RLS de case_messages (messages_insert) exige author_id = auth.uid(), así que esa fila se rechaza igualmente.
create or replace function app_private.case_messages_client_limit() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_hour integer;
  v_day integer;
begin
  if auth.uid() is null or new.author_id is distinct from auth.uid()
     or exists (select 1 from public.staff s where s.user_id = new.author_id) then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.author_id::text, 7002));
  select count(*) filter (where created_at > clock_timestamp() - make_interval(hours => 1)), count(*)
    into v_hour, v_day
    from public.case_messages
   where author_id = new.author_id
     and created_at > clock_timestamp() - make_interval(hours => 24);
  if v_hour >= 20 or v_day >= 100 then
    raise exception 'message_rate_limit' using errcode = 'P0001', hint = 'Como mucho 20 mensajes por hora y 100 al día';
  end if;
  return new;
end $$;

-- =====================================================================
-- 5 bis. Ronda de 3caad48: referencias a un registro y función de pago de la importación
-- =====================================================================
-- Un registro de otra empresa y uno que no existe dan el mismo error (23503) a quien sí escribe en su empresa: clave foránea
-- compuesta (registration_id, entity_id) como products_rp_registration_fk. La clave foránea (disparador RI_ConstraintTrigger_*)
-- corre antes que same_entity_refs (*_refs), que se queda como red. Borrar el registro solo vacía registration_id.
alter table public.country_registrations add constraint country_registrations_id_entity_key unique (id, entity_id);
alter table public.custom_deadlines drop constraint custom_deadlines_registration_id_fkey,
  add constraint custom_deadlines_registration_fk foreign key (registration_id, entity_id)
    references public.country_registrations (id, entity_id) on delete set null (registration_id);
alter table public.documents drop constraint documents_registration_id_fkey,
  add constraint documents_registration_fk foreign key (registration_id, entity_id)
    references public.country_registrations (id, entity_id) on delete set null (registration_id);

-- sales_import_commit de 20261203230000_app_domain.sql con un solo cambio: comprueba plan_allows al principio (tras la
-- pertenencia de p_user), para que una cuenta Gratis reciba plan_limit:csv_generico y no plan_limit:importsPerMonth. La guarda
-- sales_imports_plan sigue como red. create or replace conserva el propietario y los GRANT (solo service_role).
-- Importación atómica (solo servidor, §5.1): una importación en curso por entidad; misma huella = 'duplicate'; cupo
-- mensual por PROPIETARIO (usage_counters 'sales_imports', mes de Madrid; borrar una importación no devuelve cupo; el
-- límite lo da app_private.plan_limit). Sustituye los agregados de la misma fuente en los meses cubiertos y marca como
-- 'superseded' las importaciones anteriores cuyos meses quedan todos cubiertos. p_rows: [{year, month,
-- destination_country, net_amount_cents}] ya agregados por el servidor (se vuelven a sumar por clave). Fase 1: solo
-- csv_generic.
create or replace function public.sales_import_commit(
  p_entity uuid,
  p_user uuid,
  p_source text,
  p_parser_version text,
  p_file_sha256 text,
  p_file_bytes integer,
  p_periods text[],
  p_rows_read integer,
  p_rows_used integer,
  p_skipped jsonb,
  p_rows jsonb
) returns table (import_id uuid, outcome text)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_owner uuid;
  v_id uuid;
  v_period text := to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM');
  v_limit bigint;
  v_used bigint;
begin
  perform app_private.require_service_role();
  if p_source is distinct from 'csv_generic' then
    raise exception 'sales_import_source_not_supported' using errcode = '22023';
  end if;
  if p_user is null or not exists (
       select 1 from public.entity_members m where m.entity_id = p_entity and m.user_id = p_user and m.role in ('owner', 'admin', 'member')) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  -- D3 (ronda de 3caad48): la función de pago, antes que el cupo y que cualquier otra comprobación del contenido. Una cuenta
  -- Gratis recibe plan_limit:csv_generico (no plan_limit:importsPerMonth) y no gasta cupo. plan_allows nunca devuelve null.
  select e.billing_owner_id into v_owner from public.entities e where e.id = p_entity;
  if not app_private.plan_allows(v_owner, case when p_source = 'csv_generic' then 'csv_generico' else 'csv_marketplaces' end) then
    raise exception 'plan_limit:%', case when p_source = 'csv_generic' then 'csv_generico' else 'csv_marketplaces' end using errcode = 'P0001';
  end if;
  if p_periods is null or cardinality(p_periods) not between 1 and 36
     or cardinality(p_periods) <> (select count(distinct x) from unnest(p_periods) x)
     or exists (select 1 from unnest(p_periods) x where x is null or x !~ '^20[2-9][0-9]-(0[1-9]|1[0-2])$') then
    raise exception 'sales_import_invalid_periods' using errcode = '22023';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'sales_import_invalid_rows' using errcode = '22023';
  end if;
  if exists (
       select 1 from jsonb_to_recordset(p_rows) r(year integer, month integer, destination_country text, net_amount_cents bigint)
        where r.year is null or r.month is null
           or not (to_char(r.year, 'FM0000') || '-' || lpad(r.month::text, 2, '0') = any (p_periods))) then
    raise exception 'sales_import_row_outside_periods' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('sales_import:' || p_entity::text, 7110));
  select s.id into v_id from public.sales_imports s where s.entity_id = p_entity and s.file_sha256 = p_file_sha256;
  if found then
    return query select v_id, 'duplicate'::text;
    return;
  end if;

  select e.billing_owner_id into v_owner from public.entities e where e.id = p_entity;
  perform pg_advisory_xact_lock(hashtextextended('usage:' || v_owner::text, 7111));
  v_limit := app_private.plan_limit(v_owner, 'importsPerMonth');
  select coalesce((select u.value from public.usage_counters u where u.user_id = v_owner and u.period = v_period and u.metric = 'sales_imports'), 0)
    into v_used;
  if v_limit is not null and v_used >= v_limit then
    raise exception 'plan_limit:importsPerMonth' using errcode = 'P0001';
  end if;
  insert into public.usage_counters (user_id, period, metric, value) values (v_owner, v_period, 'sales_imports', 1)
  on conflict (user_id, period, metric) do update set value = public.usage_counters.value + 1;

  delete from public.oss_sales o
   where o.entity_id = p_entity and o.source = p_source and o.month is not null
     and (to_char(o.year, 'FM0000') || '-' || lpad(o.month::text, 2, '0')) = any (p_periods);

  insert into public.sales_imports (entity_id, source, parser_version, file_sha256, file_bytes, periods, rows_read, rows_used, skipped, created_by)
  values (p_entity, p_source, p_parser_version, p_file_sha256, p_file_bytes, p_periods, p_rows_read, p_rows_used, coalesce(p_skipped, '{}'::jsonb), p_user)
  returning id into v_id;

  update public.sales_imports s set status = 'superseded'
   where s.entity_id = p_entity and s.source = p_source and s.id <> v_id and s.status = 'completed' and s.periods <@ p_periods;

  insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents, source, import_id, created_by)
  select p_entity, r.year::smallint, r.month::smallint, r.destination_country, sum(r.net_amount_cents), p_source, v_id, p_user
    from jsonb_to_recordset(p_rows) r(year integer, month integer, destination_country text, net_amount_cents bigint)
   group by r.year, r.month, r.destination_country;

  return query select v_id, 'created'::text;
end $$;


-- =====================================================================
-- 6. Comprobación final: ningún tope ni guarda de plan corre antes de la RLS, y plan_allows responde
-- =====================================================================
do $$
declare
  v_bad text;
begin
  select string_agg(tg.tgrelid::regclass::text || '.' || tg.tgname, ', ') into v_bad
    from pg_trigger tg join pg_proc p on p.oid = tg.tgfoid join pg_namespace n on n.oid = p.pronamespace
   where not tg.tgisinternal and n.nspname = 'app_private'
     and p.proname in ('entity_row_cap', 'plan_feature_guard', 'sales_imports_plan_guard')
     and (tg.tgtype & 1 <> 0 or tg.tgtype & 2 <> 0);
  if v_bad is not null then
    raise exception 'Disparadores de topes o de plan que corren antes de la RLS: %', v_bad;
  end if;
  select string_agg(tg.tgrelid::regclass::text || '.' || tg.tgname, ', ') into v_bad
    from pg_trigger tg join pg_proc p on p.oid = tg.tgfoid join pg_namespace n on n.oid = p.pronamespace
   where not tg.tgisinternal and n.nspname = 'app_private'
     and p.proname in ('same_entity_refs', 'cases_domain_guard', 'country_registrations_guard') and tg.tgtype & 2 <> 0;
  if v_bad is not null then
    raise exception 'Guardas de referencias que corren antes de la RLS: %', v_bad;
  end if;
  if exists (select 1 from information_schema.column_privileges c
              where c.table_schema = 'public' and c.grantee = 'service_role' and c.column_name = 'entity_id' and c.privilege_type = 'UPDATE'
                and c.table_name in ('country_registrations', 'deadline_marks', 'custom_deadlines', 'sales_imports', 'oss_sales',
                                     'epr_quantities', 'products', 'deadline_alert_prefs', 'documents')) then
    raise exception 'service_role conserva UPDATE de entity_id en una tabla con tope o guarda';
  end if;
  if (select count(*) from pg_trigger tg join pg_proc p on p.oid = tg.tgfoid
       where not tg.tgisinternal and p.proname = 'entity_row_cap') <> 7 then
    raise exception 'entity_row_cap: se esperaban 7 tablas con tope por empresa';
  end if;
  if app_private.plan_allows(null, 'epr') is distinct from (not coalesce((select b.enforce_limits from public.billing_config b), false)) then
    raise exception 'plan_allows no responde como se espera';
  end if;
  -- Ronda de 3caad48.
  -- Contador rápido: en cada tabla con tope, un BEFORE INSERT FOR EACH ROW con el MISMO tope que el AFTER STATEMENT y un
  -- BEFORE INSERT FOR EACH STATEMENT (la marca de sentencia; sin ella dos sentencias de una transacción compartirían contador).
  select string_agg(a.tgrelid::regclass::text, ', ') into v_bad
    from pg_trigger a join pg_proc pa on pa.oid = a.tgfoid
   where not a.tgisinternal and pa.proname = 'entity_row_cap'
     and (not exists (select 1 from pg_trigger b join pg_proc pb on pb.oid = b.tgfoid
                       where b.tgrelid = a.tgrelid and not b.tgisinternal and pb.proname = 'entity_row_cap_fast'
                         and b.tgtype & 1 <> 0 and b.tgtype & 2 <> 0 and b.tgtype & 4 <> 0 and b.tgargs = a.tgargs)
          or not exists (select 1 from pg_trigger b join pg_proc pb on pb.oid = b.tgfoid
                          where b.tgrelid = a.tgrelid and not b.tgisinternal and pb.proname = 'entity_row_cap_fast'
                            and b.tgtype & 1 = 0 and b.tgtype & 2 <> 0 and b.tgtype & 4 <> 0));
  if v_bad is not null then
    raise exception 'Tablas con tope sin contador rápido o con otro tope: %', v_bad;
  end if;
  -- Reidentificar filas tras bajar de plan: guarda AFTER UPDATE FOR EACH STATEMENT en EPR y productos.
  if (select count(*) from pg_trigger tg join pg_proc p on p.oid = tg.tgfoid
       where not tg.tgisinternal and p.proname = 'plan_identity_guard' and tg.tgtype & 1 = 0 and tg.tgtype & 2 = 0 and tg.tgtype & 16 <> 0
         and tg.tgrelid in ('public.epr_quantities'::regclass, 'public.products'::regclass)) <> 2 then
    raise exception 'plan_identity_guard: se esperaba en epr_quantities y products, AFTER UPDATE FOR EACH STATEMENT';
  end if;
  -- service_role no mueve empresas entre cuentas ni reescribe los hechos comprobados de un documento.
  if has_column_privilege('service_role', 'public.entities', 'id', 'UPDATE')
     or has_column_privilege('service_role', 'public.entities', 'billing_owner_id', 'UPDATE')
     or has_column_privilege('service_role', 'public.documents', 'size_bytes', 'UPDATE')
     or has_column_privilege('service_role', 'public.documents', 'sha256', 'UPDATE')
     or has_column_privilege('service_role', 'public.documents', 'storage_path', 'UPDATE')
     or has_column_privilege('service_role', 'public.documents', 'verified_at', 'UPDATE') then
    raise exception 'service_role conserva UPDATE de entities.id, entities.billing_owner_id o de los hechos comprobados de documents';
  end if;
  -- Referencias a un registro: clave foránea compuesta con entity_id (sin oráculo de existencia).
  if (select count(*) from pg_constraint c
       where c.contype = 'f' and c.confrelid = 'public.country_registrations'::regclass
         and c.conrelid in ('public.custom_deadlines'::regclass, 'public.documents'::regclass)
         and cardinality(c.conkey) = 2) <> 2
     or exists (select 1 from pg_constraint c
                 where c.contype = 'f' and c.confrelid = 'public.country_registrations'::regclass
                   and c.conrelid in ('public.custom_deadlines'::regclass, 'public.documents'::regclass) and cardinality(c.conkey) = 1) then
    raise exception 'custom_deadlines y documents: la referencia al registro debe ser (registration_id, entity_id)';
  end if;
  if position('plan_allows' in (select p.prosrc from pg_proc p where p.oid = 'public.sales_import_commit(uuid, uuid, text, text, text, integer, text[], integer, integer, jsonb, jsonb)'::regprocedure)) = 0 then
    raise exception 'sales_import_commit no comprueba la función de pago';
  end if;
end $$;
