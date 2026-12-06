-- =====================================================================
-- European Commerce Compliance · D9 (servicios y expedientes en /app/servicios/): texto de expedientes y aviso al equipo
-- =====================================================================
-- 1. `cases.title` y `case_messages.body` con el mismo criterio que aplica la aplicación (src/lib/app/case-text.ts, APP-DESIGN
--    §2.12.1): el tope limita el texto SIN recortar y el texto ya viene recortado (`x = btrim(x)`), sin caracteres de control ni de
--    dirección de texto (bidi). Vale para cualquier camino que escriba esas tablas, también `admin_reply_case` (que ya recorta). El
--    título es de una sola línea; el mensaje admite saltos de línea, tabulaciones y retornos. Datos previos: se recortan y se
--    sustituyen los caracteres prohibidos por un espacio antes de añadir los checks.
-- 2. `email_log.kind` admite `case_opened` (aviso al equipo de una solicitud nueva). Se AÑADE al check vigente leyendo su definición,
--    en lugar de reescribir la lista: otras unidades amplían ese mismo check en sus migraciones y no hay que pisarlas.
-- 3. Auditoría de seguridad de D9, hallazgo 1: la rama del AUTOR en `cases_select`, `messages_select` y `messages_insert` exige
--    pertenencia VIGENTE a la empresa del expediente (cualquier rol para leer, `member` o superior para escribir). Antes bastaba
--    `client_id = auth.uid()`: quien era quitado o degradado a visor seguía leyendo y escribiendo en sus expedientes por la Data API.
--    El resto de cada política no cambia (personal asignado; owner y admin leen los expedientes de la empresa, no sus mensajes). Los
--    expedientes antiguos SIN empresa (`entity_id is null`, de los cimientos) siguen siendo de su autor.
--    Hallazgo 2: `cases_insert_client` exige empresa (`entity_id is not null`): ningún camino de la aplicación abre ya un expediente
--    sin empresa (D9 usa `open_client_case(p_entity, …)`).
-- 4. Hallazgo 3: lo que abre un cliente (RPC o Data API directa) se valida contra el ESPEJO del catálogo
--    (`app_private.client_service_catalog()`, paridad con src/content/service-catalog.ts en tests/unit/services-catalog-sql.test.ts):
--    servicio conocido, título del catálogo (el que manda el cliente se ignora) y elegibilidad por el país de la empresa (`ES` solo
--    España; `EU` España u otro Estado de la UE, `app_private.is_eu27()`, espejo de src/rules/countries.ts). Y lo que ESCRIBE un
--    cliente en `case_messages` tiene un tope de 4.000 caracteres (src/lib/app/case-text.ts, CASE_BODY_MAX); el personal, 10.000.
-- 5. Decisión del propietario (06/12/2026): cuando alguien sale de una empresa, sus expedientes ABIERTOS de esa empresa pasan al
--    owner, con un aviso sin autor en el hilo; `case_messages.author_kind` (client, staff, system) distingue quién escribió cada
--    mensaje y la ficha del panel (`admin_case_detail`) lo usa para `from_staff`. La migración de TEAM no se toca.
-- 6. Re-auditoría de D9 (D-075): `author_kind` = `staff` solo para personal ASIGNADO al expediente (con sesión) o personal ACTIVO
--    (servidor, sin sesión), nunca por figurar en `staff`, y el mismo criterio decide quién tiene, con sesión, el tope de 4.000 (B1);
--    `author_kind` no cambia tras el alta (I3); `cases.opened_by` guarda quién abrió el expediente, no cambia, y el límite diario
--    cuenta por él para que el traspaso no gaste el cupo del owner (B2); `admin_list_cases.awaiting_reply` mira el último mensaje
--    que no es aviso y su `author_kind` (B3). Redefine con `create or replace` `cases_client_daily_limit` (cimientos) y
--    `admin_list_cases` (20261205120000_admin.sql), ya aplicadas.
-- 7. Ronda final de D9 (F1): `case_messages_client_limit` (20 por hora y 100 al día, versión de D3, 20261207120000_app_entitlements.sql,
--    aplicada) exime con el MISMO criterio que author_kind, no por figurar en `staff`. La búsqueda por id de `admin_list_cases`
--    encuentra también por quien abrió el expediente (`opened_by`).
-- NO aplicada en ningún proyecto. Reversión: supabase/rollback/20261207160000_services.down.sql.

update public.cases
   set title = coalesce(nullif(btrim(regexp_replace(title, '[\u0001-\u001f\u007f-\u009f\u200e\u200f\u061c\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]', ' ', 'g')), ''), 'Solicitud')
 where title <> btrim(title) or title ~ '[\u0001-\u001f\u007f-\u009f\u200e\u200f\u061c\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]';
update public.case_messages
   set body = coalesce(nullif(btrim(regexp_replace(body, '[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u061c\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]', ' ', 'g')), ''), '(sin texto)')
 where body <> btrim(body) or body ~ '[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u061c\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]';

alter table public.cases drop constraint cases_title_check;
alter table public.cases add constraint cases_title_check
  check (length(title) between 1 and 200 and title = btrim(title)
         and title !~ '[\u0001-\u001f\u007f-\u009f\u200e\u200f\u061c\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]');

alter table public.case_messages drop constraint case_messages_body_check;
alter table public.case_messages add constraint case_messages_body_check
  check (length(body) between 1 and 10000 and body = btrim(body)
         and body !~ '[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u061c\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]');

do $$
declare
  v_def text;
begin
  select pg_get_constraintdef(c.oid) into v_def
    from pg_constraint c where c.conrelid = 'public.email_log'::regclass and c.conname = 'email_log_kind_check';
  if v_def is null then
    raise exception 'email_log_kind_check no existe';
  end if;
  if position('case_opened' in v_def) = 0 then
    v_def := replace(v_def, 'ARRAY[', 'ARRAY[''case_opened''::text, ');
    alter table public.email_log drop constraint email_log_kind_check;
    execute format('alter table public.email_log add constraint email_log_kind_check %s', v_def);
  end if;
end $$;

-- =====================================================================
-- 3. Pertenencia vigente en la rama del autor (auditoría D9, hallazgos 1 y 2)
-- =====================================================================
drop policy cases_select on public.cases;
create policy cases_select on public.cases for select to authenticated
  using ((client_id = auth.uid() and (entity_id is null or entity_id = any (array(select app_private.my_entity_ids('viewer')))))
      or (assigned_to = auth.uid() and app_private.is_assigned_staff(id))
      or entity_id = any (array(select app_private.my_entity_ids('admin'))));

drop policy messages_select on public.case_messages;
create policy messages_select on public.case_messages for select to authenticated
  using (app_private.is_assigned_staff(case_id)
      or exists (select 1 from public.cases c where c.id = case_id and c.client_id = auth.uid()
                 and (c.entity_id is null or c.entity_id = any (array(select app_private.my_entity_ids('viewer'))))));

drop policy messages_insert on public.case_messages;
create policy messages_insert on public.case_messages for insert to authenticated
  with check (author_id = auth.uid() and (
    app_private.is_assigned_staff(case_id)
    or exists (select 1 from public.cases c where c.id = case_id and c.client_id = auth.uid() and c.status not in ('closed', 'cancelled')
               and (c.entity_id is null or c.entity_id = any (array(select app_private.my_entity_ids('member')))))));

drop policy cases_insert_client on public.cases;
create policy cases_insert_client on public.cases for insert to authenticated
  with check (client_id = auth.uid() and status = 'requested' and assigned_to is null and engagement_id is null
              and entity_id is not null and entity_id = any (array(select app_private.my_entity_ids('member'))));

-- =====================================================================
-- 4. Catálogo, título y país de lo que abre un cliente; tope de lo que escribe (auditoría D9, hallazgo 3)
-- =====================================================================
-- Espejo de SERVICE_CATALOG (id y título en español) más la consulta general; `established_in` repite `eligibility.establishedIn`.
create or replace function app_private.client_service_catalog() returns table (id text, title text, established_in text)
language sql immutable set search_path = pg_temp as $$
  select v.id, v.title, v.established_in from (values
    ('vat-registration', 'NIF y alta en IVA en otro país de la UE', null),
    ('vat-returns', 'Declaraciones periódicas de IVA en ese país', null),
    ('fiscal-representation', 'Representación fiscal en España: NIF y alta', null),
    ('oss-registration', 'Alta en la ventanilla única OSS', null),
    ('oss-returns', 'Declaración OSS trimestral (modelo 369)', null),
    ('ioss-registration', 'Alta en IOSS', 'EU'),
    ('roi-registration', 'Alta en el ROI (operador intracomunitario)', null),
    ('ec-sales-list', 'Modelo 349', null),
    ('intrastat-returns', 'Declaración Intrastat mensual', null),
    ('eori-registration', 'Alta en el EORI', null),
    ('epr-packaging-registration', 'Registro de productor de envases', null),
    ('epr-packaging-returns', 'Declaraciones de envases', null),
    ('epr-authorised-rep', 'Representante autorizado EPR de envases: alta y registro', null),
    ('weee-registration', 'Inscripción en el Registro de aparatos eléctricos (RII-AEE)', 'ES'),
    ('batteries-registration', 'Inscripción como productor de pilas y baterías', 'ES'),
    ('textiles-registration', 'Análisis y registro como productor textil', null),
    ('gpsr-responsible-person', 'Seguridad de productos (GPSR): persona responsable en la UE', null),
    ('labelling-review', 'Revisión de etiquetado y marcado CE por línea de producto', null),
    ('legal-consultation', 'Consulta jurídica con abogado (videollamada)', null),
    ('legal-texts', 'Textos legales de tienda online', null),
    ('contract-review', 'Revisión de un contrato con proveedor, agencia o marketplace', null),
    ('vat-refund-360', 'Solicitud de devolución de IVA extranjero (modelo 360)', null),
    ('general', 'Consulta general', null)
  ) as v (id, title, established_in)
$$;

-- Los 27 Estados de la UE (src/rules/countries.ts, EU27; Grecia es GR como en reg_oss_eu_only).
create or replace function app_private.is_eu27(p_country text) returns boolean
language sql immutable set search_path = pg_temp as $$
  select coalesce(p_country = any (array['AT','BE','BG','CY','CZ','DE','DK','EE','ES','FI','FR','GR','HR','HU','IE','IT','LT','LU',
                                         'LV','MT','NL','PL','PT','RO','SE','SI','SK']), false)
$$;

-- Vale para cualquier alta del propio cliente (open_client_case es SECURITY INVOKER y la Data API directa pasa por aquí igual). Las
-- altas del servidor o del personal (sin auth.uid() o para otro cliente) no se tocan. Corre antes que el límite diario (orden
-- alfabético de los disparadores BEFORE): un servicio rechazado no gasta cupo. El país solo se mira si quien abre es miembro con
-- escritura de la empresa (si no, la RLS lo rechaza después y aquí no se revela nada de una empresa ajena).
create or replace function app_private.cases_client_catalog() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_title text;
  v_where text;
  v_country text;
begin
  if auth.uid() is null or new.client_id is distinct from auth.uid() then
    return new;
  end if;
  select c.title, c.established_in into v_title, v_where from app_private.client_service_catalog() c where c.id = new.service_id;
  if v_title is null then
    raise exception 'case_service_unknown' using errcode = '22023';
  end if;
  new.title := v_title;
  if v_where is not null and new.entity_id is not null then
    select e.country_of_establishment into v_country
      from public.entities e
     where e.id = new.entity_id and e.id = any (array(select app_private.my_entity_ids('member')));
    if v_country is not null and not (v_country = 'ES' or (v_where = 'EU' and app_private.is_eu27(v_country))) then
      raise exception 'case_service_ineligible' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger cases_client_catalog before insert on public.cases
  for each row execute function app_private.cases_client_catalog();


-- =====================================================================
-- 5. Quién escribió cada mensaje y quién abrió cada expediente (traspaso al owner; re-auditoría D9, B1, B2, I3)
-- =====================================================================
-- Quién escribió cada mensaje, fijado al insertarlo: `staff` (equipo de ECC), `client` (cliente) o `system` (aviso sin autor, como el
-- traspaso). Hace falta porque un expediente traspasado tiene mensajes de un cliente que ya no es `client_id`: sin esta columna la
-- pantalla del cliente y la ficha del panel los tomarían por mensajes del equipo. No la fija quien inserta (no está en el GRANT de
-- columnas del cliente y el disparador la sobrescribe siempre) ni cambia después (I3). Filas previas (antes de esta migración no
-- había traspasos): el criterio que usaba la ficha del panel, autor distinto del cliente del expediente o sin autor (personal con la
-- cuenta borrada) = `staff`, y también lo que salió con aviso por correo al cliente (`email_status` distinto de `not_applicable`:
-- solo lo escribe admin_reply_case, aunque el autor sea a la vez el cliente del expediente); el resto, `client`.
alter table public.case_messages add column author_kind text not null default 'client'
  check (author_kind in ('client', 'staff', 'system'));
update public.case_messages m
   set author_kind = 'staff'
  from public.cases c
 where c.id = m.case_id and (m.author_id is distinct from c.client_id or m.email_status <> 'not_applicable');

-- Criterio ÚNICO de quién es equipo (B1): figurar en `staff` no basta (un antiguo empleado con la fila desactivada, o personal que
-- además trabaja en una empresa cliente, escribe en SU expediente como cliente).
--   * Con sesión (auth.uid() no nulo): `staff` solo si escribe con su propio id y es personal asignado a ESE expediente abierto, con
--     MFA y activo (app_private.is_assigned_staff, la misma rama que le deja escribir en messages_insert).
--   * Sin sesión (service_role: admin_reply_case, el servidor): `staff` solo si el autor es personal ACTIVO.
--   * Sin autor: `system` (aviso). El resto: `client`.
create or replace function app_private.case_message_author_kind(p_case uuid, p_author uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when p_author is null then 'system'
    when auth.uid() is not null then
      case when p_author = auth.uid() and app_private.is_assigned_staff(p_case) then 'staff' else 'client' end
    when exists (select 1 from public.staff s where s.user_id = p_author and s.active) then 'staff'
    else 'client'
  end
$$;

-- Al insertar, el criterio de arriba; al actualizar (I3), se conserva el del alta (ni service_role, que tiene UPDATE, lo cambia).
create or replace function app_private.case_messages_author_kind() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' then
    new.author_kind := old.author_kind;
  else
    new.author_kind := app_private.case_message_author_kind(new.case_id, new.author_id);
  end if;
  return new;
end $$;
create trigger case_messages_author_kind before insert on public.case_messages
  for each row execute function app_private.case_messages_author_kind();
create trigger case_messages_author_kind_fixed before update on public.case_messages
  for each row when (new.author_kind is distinct from old.author_kind) execute function app_private.case_messages_author_kind();

-- Tope de 4.000 caracteres de lo que escribe un cliente (src/lib/app/case-text.ts, CASE_BODY_MAX). Disparador PROPIO, aparte del
-- límite por hora (case_messages_client_limit, que se redefine justo debajo con el mismo criterio). Con sesión, quien escribe es cliente con
-- el MISMO criterio que author_kind (B1): solo el personal asignado al expediente llega a 10.000 (el check); figurar en `staff` ya
-- no exime. No toca a quien escribe con otro author_id (la RLS ya lo rechaza y aquí no se revela nada) ni al servidor sin sesión
-- (service_role, como antes de esta ronda: admin_reply_case escribe como personal activo hasta 10.000).
create or replace function app_private.case_messages_client_length() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or new.author_id is distinct from auth.uid()
     or app_private.case_message_author_kind(new.case_id, new.author_id) <> 'client' then
    return new;
  end if;
  if length(new.body) > 4000 then
    raise exception 'case_message_too_long' using errcode = '23514', hint = 'Como mucho 4.000 caracteres';
  end if;
  return new;
end $$;
create trigger case_messages_client_length before insert on public.case_messages
  for each row execute function app_private.case_messages_client_length();

-- Límite de mensajes del cliente: la versión de 20261207120000_app_entitlements.sql (D3) con UN solo cambio, el criterio de B1
-- (app_private.case_message_author_kind) en lugar de «figura en staff»: con sesión, solo el personal ASIGNADO al expediente (con MFA y
-- activo) queda fuera del límite; un antiguo empleado (staff inactivo) o personal que escribe como cliente en su propio expediente cuenta
-- como cliente. Igual que en D3: sin sesión (servidor) no cuenta, y quien escribe con otro author_id sale antes de contar o bloquear.
create or replace function app_private.case_messages_client_limit() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_hour integer;
  v_day integer;
begin
  if auth.uid() is null or new.author_id is distinct from auth.uid()
     or app_private.case_message_author_kind(new.case_id, new.author_id) <> 'client' then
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

-- Quién ABRIÓ el expediente (B2): se fija al insertar con el client_id de ese momento y no cambia (ni con el traspaso al owner ni
-- por service_role). El límite diario de altas cuenta por él: los expedientes que recibe el owner no le gastan el cupo y quien sale
-- sigue contando los que abrió. Sin clave foránea a propósito: la cuenta de quien abrió y salió se puede borrar (sus expedientes
-- traspasados ya son del owner); el procedimiento de supresión (U10) decidirá si se anonimiza. Los clientes no tienen GRANT de
-- INSERT ni de UPDATE sobre la columna. Filas previas: opened_by = client_id (antes no había traspasos); el disparador de
-- updated_at se desactiva durante el relleno para no reordenar el panel.
alter table public.cases add column opened_by uuid;
alter table public.cases disable trigger cases_updated;
update public.cases set opened_by = client_id where opened_by is null;
alter table public.cases enable trigger cases_updated;
alter table public.cases alter column opened_by set not null;
create index cases_opened_by_idx on public.cases (opened_by, created_at desc);

create or replace function app_private.cases_opened_by() returns trigger
language plpgsql volatile set search_path = pg_temp as $$
begin
  if tg_op = 'INSERT' then
    new.opened_by := new.client_id;
  else
    new.opened_by := old.opened_by;
  end if;
  return new;
end $$;
create trigger cases_opened_by before insert on public.cases
  for each row execute function app_private.cases_opened_by();
create trigger cases_opened_by_fixed before update on public.cases
  for each row when (new.opened_by is distinct from old.opened_by) execute function app_private.cases_opened_by();

-- Límite diario de altas del propio cliente (20261203220000_foundations.sql), contado por quien ABRIÓ (opened_by) en lugar de por
-- client_id. Mismo bloqueo, mismo tope y mismo error. Al insertar, opened_by = client_id (cases_opened_by).
create or replace function app_private.cases_client_daily_limit() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_count integer;
begin
  if auth.uid() is null or new.client_id is distinct from auth.uid() then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.client_id::text, 7001));
  select count(*) into v_count
    from public.cases
   where opened_by = new.client_id
     and created_at > clock_timestamp() - make_interval(hours => 24);
  if v_count >= 3 then
    raise exception 'case_daily_limit' using errcode = 'P0001', hint = 'Como mucho 3 expedientes al día por cliente';
  end if;
  return new;
end $$;

-- =====================================================================
-- 6. Quien sale de la empresa: sus expedientes abiertos pasan al owner (decisión del propietario, 06/12/2026, D-075)
-- =====================================================================
-- Traspaso al owner, en la MISMA transacción que borra la fila de entity_members (team_remove_member, team_leave o cualquier otro
-- borrado de la fila): los expedientes de esa empresa abiertos (no cerrados ni cancelados) cuyo cliente era quien sale pasan a
-- `client_id = owner`, y cada uno recibe un aviso sin autor en su hilo (sin nombres ni correos: solo qué pasó). El owner ve así el
-- hilo entero (messages_select) y puede seguir escribiendo. NO se traspasa:
--   * si quien sale es el propio owner, o la empresa no tiene owner (se quedan como están; quien sale ya no los ve: hallazgo 1);
--   * si la fila desaparece porque se borra la empresa o la cuenta (cascada): la empresa con expedientes no se puede borrar
--     (restrict) y el borrado de la cuenta sigue su propio camino;
--   * si alguien pasa a visor: sigue leyendo y no escribe (hallazgo 1).
-- Los expedientes cerrados o cancelados no cambian (siguen a nombre de quien los abrió, que ya no los ve).
create or replace function app_private.entity_member_cases_to_owner() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_owner uuid;
begin
  if old.role = 'owner'
     or not exists (select 1 from public.entities e where e.id = old.entity_id)
     or not exists (select 1 from public.profiles p where p.id = old.user_id) then
    return null;
  end if;
  select m.user_id into v_owner from public.entity_members m where m.entity_id = old.entity_id and m.role = 'owner';
  if v_owner is null or v_owner = old.user_id then
    return null;
  end if;
  with moved as (
    update public.cases c
       set client_id = v_owner
     where c.entity_id = old.entity_id and c.client_id = old.user_id and c.status not in ('closed', 'cancelled')
    returning c.id
  )
  insert into public.case_messages (case_id, author_id, body)
  select moved.id, null,
         'Este expediente ha pasado al propietario de la empresa porque quien lo abrió ya no forma parte de ella.'
    from moved;
  return null;
end $$;
create trigger entity_members_cases_to_owner after delete on public.entity_members
  for each row execute function app_private.entity_member_cases_to_owner();

-- Ficha del panel (20261205120000_admin.sql): `from_staff` sale de author_kind (antes, «el autor no es el cliente», que tras un
-- traspaso marcaba como del equipo los mensajes del cliente anterior). Añade `author_kind` para distinguir el aviso del sistema.
create or replace function public.admin_case_detail(p_case uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
begin
  perform app_private.require_service_role();
  select jsonb_build_object(
    'id', c.id,
    'title', c.title,
    'status', c.status,
    'service_id', c.service_id,
    'client_id', c.client_id,
    'client_email', u.email,
    'client_name', p.full_name,
    'company_name', p.company_name,
    'assigned_to', c.assigned_to,
    'assigned_name', st.display_name,
    'created_at', c.created_at,
    'updated_at', c.updated_at,
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'from_staff', t.author_kind = 'staff', 'author_kind', t.author_kind, 'author_id', t.author_id, 'body', t.body,
               'created_at', t.created_at, 'email_status', t.email_status, 'emailed_at', t.emailed_at)
             order by t.created_at, t.id)
      from (select m.* from public.case_messages m where m.case_id = c.id order by m.created_at desc, m.id desc limit 500) t), '[]'::jsonb)
  ) into v
  from public.cases c
  left join public.profiles p on p.id = c.client_id
  left join auth.users u on u.id = c.client_id
  left join public.staff st on st.user_id = c.assigned_to
  where c.id = p_case;
  return v;
end $$;

-- Lista del panel (20261205120000_admin.sql): `awaiting_reply` (B3) mira el último mensaje que NO es un aviso del sistema y que sea
-- de un cliente (`author_kind`), en lugar de compararlo con el `client_id` actual: tras un traspaso, el último mensaje del cliente
-- anterior sigue esperando respuesta. El resto, igual.
create or replace function public.admin_list_cases(
  p_status text default null,
  p_search text default null,
  p_after_updated timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 50
) returns table (
  id uuid, title text, status text, service_id text, client_id uuid, client_email text, client_name text, company_name text,
  assigned_to uuid, assigned_name text, created_at timestamptz, updated_at timestamptz, messages bigint,
  awaiting_reply boolean, email_pending boolean
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_search text := nullif(lower(left(btrim(coalesce(p_search, '')), 100)), '');
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 201);
begin
  perform app_private.require_service_role();
  if p_status is not null and p_status not in ('requested', 'quoted', 'accepted', 'in_progress', 'waiting_client', 'closed', 'cancelled') then
    raise exception 'estado no válido';
  end if;
  return query
  select c.id, c.title, c.status, c.service_id, c.client_id, u.email::text, p.full_name, p.company_name,
         c.assigned_to, st.display_name, c.created_at, c.updated_at,
         (select count(*) from public.case_messages m where m.case_id = c.id),
         (c.status not in ('closed', 'cancelled') and coalesce((
            select m.author_kind = 'client'
              from public.case_messages m where m.case_id = c.id and m.author_kind <> 'system'
             order by m.created_at desc, m.id desc limit 1), false)),
         exists (select 1 from public.case_messages m where m.case_id = c.id and m.email_status = 'pending')
  from public.cases c
  left join public.profiles p on p.id = c.client_id
  left join auth.users u on u.id = c.client_id
  left join public.staff st on st.user_id = c.assigned_to
  where (p_status is null or c.status = p_status)
    and (v_search is null
         or position(v_search in lower(c.title)) > 0
         or position(v_search in lower(coalesce(u.email, ''))) > 0
         or position(v_search in lower(coalesce(p.company_name, ''))) > 0
         or c.id::text = v_search
         or c.client_id::text = v_search
         or c.opened_by::text = v_search)
    and (p_after_updated is null or (c.updated_at, c.id) < (p_after_updated, coalesce(p_after_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
  order by c.updated_at desc, c.id desc
  limit v_limit;
end $$;

revoke all on function app_private.client_service_catalog(), app_private.is_eu27(text), app_private.cases_client_catalog(),
  app_private.case_messages_client_length(), app_private.case_messages_author_kind(), app_private.entity_member_cases_to_owner(),
  app_private.case_message_author_kind(uuid, uuid), app_private.cases_opened_by()
  from public, anon, authenticated;
