-- =====================================================================
-- European Commerce Compliance · backoffice /admin sobre Supabase (D-062, unidad U8)
--
-- Funciones que faltaban para el superadmin tras los cimientos (20261203220000_foundations.sql): listado de
-- suscripciones y backoffice de expedientes (lectura, respuesta, cambio de estado, asignación y marca de correo
-- enviado). Solo depende de tablas de los cimientos (staff, profiles, cases, case_messages, subscriptions,
-- admin_audit_log): se puede aplicar con o sin la migración de cobro (U7). No crea tablas.
--
-- Mismo modelo que las funciones admin_* de los cimientos:
--  * SECURITY DEFINER con search_path fijo, REVOKE propio y GRANT solo a service_role; además exigen el rol service_role
--    del JWT (app_private.require_service_role). El servidor las llama únicamente tras requireAdmin().
--  * Las que escriben reciben el id del administrador (p_admin), comprueban que es personal ACTIVO con rol admin y dejan
--    la fila de admin_audit_log en la MISMA transacción: o quedan el cambio y su rastro, o ninguno. La auditoría guarda
--    solo metadatos (estados, nº de caracteres), nunca el texto de un mensaje.
--  * Mínimo dato: del cliente solo correo, nombre y empresa; ni NIF-IVA ni importes.
--  * El envío de correo al cliente NO está implementado: la respuesta del admin queda con email_status 'pending'
--    («pendiente de enviar por correo»); el cliente ya la ve en su área privada (messages_select de los cimientos).
--
-- NO aplicada en ningún proyecto. Reversión: supabase/rollback/20261205120000_admin.down.sql.
-- =====================================================================

-- Factor TOTP vinculado a la fila de staff al conceder el rol (U8, endurecimiento de la guarda de /admin): la guarda exige que
-- el conjunto de factores TOTP verificados de la persona sea EXACTAMENTE este. Null = sin vincular: la guarda deniega.
-- Si el factor se elimina queda a null (on delete set null) y el acceso se deniega hasta volver a vincularlo con el
-- procedimiento de docs/PLATFORM-PORT.md. Lo lee la propia persona por la política staff_self; lo escribe solo service_role.
alter table public.staff add column if not exists totp_factor_id uuid references auth.mfa_factors (id) on delete set null;

-- Solo personal activo con rol admin puede escribir desde el backoffice (defensa en profundidad: además de requireAdmin()).
create or replace function app_private.assert_active_admin(p_admin uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_admin is null or not exists (select 1 from public.staff s where s.user_id = p_admin and s.role = 'admin' and s.active) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Suscripciones: filtro por estado y plan, paginación por clave (updated_at, user_id) sin OFFSET. Del identificador de
-- Stripe solo se indica si consta.
-- ---------------------------------------------------------------------
create or replace function public.admin_list_subscriptions(
  p_status text default null,
  p_plan text default null,
  p_after_updated timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 50
) returns table (
  user_id uuid, email text, plan text, status text, billing_interval text, current_period_end timestamptz,
  cancel_at_period_end boolean, pending_plan text, has_stripe boolean, updated_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 201);
begin
  perform app_private.require_service_role();
  if p_status is not null and p_status not in ('active', 'trialing', 'past_due', 'canceled', 'incomplete', 'unpaid') then
    raise exception 'estado no válido';
  end if;
  if p_plan is not null and p_plan not in ('free', 'control', 'empresa') then
    raise exception 'plan no válido';
  end if;
  return query
  select s.user_id, u.email::text, s.plan, s.status, s.billing_interval, s.current_period_end, s.cancel_at_period_end,
         s.pending_plan, s.stripe_customer_id is not null, s.updated_at
  from public.subscriptions s
  left join auth.users u on u.id = s.user_id
  where (p_status is null or s.status = p_status)
    and (p_plan is null or s.plan = p_plan)
    and (p_after_updated is null or (s.updated_at, s.user_id) < (p_after_updated, coalesce(p_after_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
  order by s.updated_at desc, s.user_id desc
  limit v_limit;
end $$;

-- ---------------------------------------------------------------------
-- Expedientes. Listado: paginación por clave (updated_at, id). El cuerpo de los mensajes solo está en la ficha.
-- «Espera respuesta»: el último mensaje es del cliente y el expediente sigue abierto.
-- ---------------------------------------------------------------------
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
            select m.author_id is not distinct from c.client_id
              from public.case_messages m where m.case_id = c.id order by m.created_at desc, m.id desc limit 1), false)),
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
         or c.client_id::text = v_search)
    and (p_after_updated is null or (c.updated_at, c.id) < (p_after_updated, coalesce(p_after_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
  order by c.updated_at desc, c.id desc
  limit v_limit;
end $$;

-- Ficha: el expediente, quién lo abrió, a quién está asignado y sus mensajes (hasta 500, del más antiguo al más reciente).
-- from_staff: el autor no es el cliente (autor null = personal con la cuenta ya borrada).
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
               'id', t.id, 'from_staff', t.author_id is distinct from c.client_id, 'author_id', t.author_id, 'body', t.body,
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

-- Respuesta del admin: un case_message del admin con correo pendiente y el nuevo estado (por defecto, «esperando al
-- cliente»). No se responde en un expediente cerrado o cancelado.
create or replace function public.admin_reply_case(p_case uuid, p_admin uuid, p_body text, p_status text default null, p_admin_email text default null) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_status text := coalesce(p_status, 'waiting_client');
  v_body text := btrim(coalesce(p_body, ''));
  v_current text;
  v_message uuid;
begin
  perform app_private.require_service_role();
  perform app_private.assert_active_admin(p_admin);
  if v_status not in ('in_progress', 'waiting_client', 'closed') then
    raise exception 'estado no válido';
  end if;
  if length(v_body) = 0 or length(v_body) > 10000 then
    raise exception 'mensaje no válido';
  end if;
  select c.status into v_current from public.cases c where c.id = p_case for update;
  if v_current is null then
    raise exception 'expediente no encontrado';
  end if;
  if v_current in ('closed', 'cancelled') then
    raise exception 'expediente cerrado';
  end if;
  insert into public.case_messages (case_id, author_id, body, email_status)
  values (p_case, p_admin, v_body, 'pending') returning id into v_message;
  update public.cases set status = v_status where id = p_case;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'case.reply', '/admin/expedientes/' || p_case::text || '/', p_case::text,
          jsonb_build_object('chars', length(v_body), 'from', v_current, 'to', v_status));
  return v_message;
end $$;

-- Cambio de estado sin mensaje (presupuestada, aceptada, en curso…). «requested» no es un destino: solo lo fija el alta
-- del cliente. Un expediente cerrado o cancelado es definitivo. Devuelve false si ya estaba en ese estado.
create or replace function public.admin_set_case_status(p_case uuid, p_admin uuid, p_admin_email text, p_status text) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_current text;
begin
  perform app_private.require_service_role();
  perform app_private.assert_active_admin(p_admin);
  if p_status is null or p_status not in ('quoted', 'accepted', 'in_progress', 'waiting_client', 'closed', 'cancelled') then
    raise exception 'estado no válido';
  end if;
  select c.status into v_current from public.cases c where c.id = p_case for update;
  if v_current is null then
    raise exception 'expediente no encontrado';
  end if;
  if v_current in ('closed', 'cancelled') then
    raise exception 'expediente cerrado';
  end if;
  if v_current = p_status then
    return false;
  end if;
  update public.cases set status = p_status where id = p_case;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'case.status', '/admin/expedientes/' || p_case::text || '/', p_case::text,
          jsonb_build_object('from', v_current, 'to', p_status));
  return true;
end $$;

-- Asignación (o desasignación, con null) de un expediente abierto a personal ACTIVO con rol professional o support (un
-- administrador no se asigna expedientes: no los trabaja por RLS). Es un acto sensible: la asignación abre al profesional la
-- ficha de empresa del cliente y los mensajes (RLS de los cimientos), así que deja rastro, con quién lo recibe y quién lo tenía.
create or replace function public.admin_assign_case(p_case uuid, p_admin uuid, p_admin_email text, p_assignee uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_current text;
  v_prev uuid;
  v_role text;
begin
  perform app_private.require_service_role();
  perform app_private.assert_active_admin(p_admin);
  if p_assignee is not null then
    select s.role into v_role from public.staff s where s.user_id = p_assignee and s.active;
    if v_role is null or v_role not in ('professional', 'support') then
      raise exception 'personal no válido';
    end if;
  end if;
  select c.status, c.assigned_to into v_current, v_prev from public.cases c where c.id = p_case for update;
  if v_current is null then
    raise exception 'expediente no encontrado';
  end if;
  if v_current in ('closed', 'cancelled') then
    raise exception 'expediente cerrado';
  end if;
  -- Misma persona (o sigue sin asignar): ni cambio ni fila de auditoría, como en admin_set_case_status.
  if v_prev is not distinct from p_assignee then
    return false;
  end if;
  update public.cases set assigned_to = p_assignee where id = p_case;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'case.assign', '/admin/expedientes/' || p_case::text || '/', p_case::text,
          jsonb_build_object('assigned', p_assignee is not null, 'role', v_role, 'assignee', p_assignee::text, 'previous', v_prev::text));
  return true;
end $$;

-- Personal para elegir a quién asignar: solo nombre visible y rol (ni correo ni titulación).
create or replace function public.admin_list_staff() returns table (user_id uuid, display_name text, role text, active boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform app_private.require_service_role();
  return query select s.user_id, s.display_name, s.role, s.active from public.staff s order by s.active desc, s.display_name, s.user_id;
end $$;

-- Marca una respuesta como enviada por correo (a mano, fuera de la aplicación: el envío automático no está implementado).
create or replace function public.admin_mark_message_emailed(p_message uuid, p_admin uuid, p_admin_email text) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_case uuid;
begin
  perform app_private.require_service_role();
  perform app_private.assert_active_admin(p_admin);
  update public.case_messages set email_status = 'sent', emailed_at = now()
   where id = p_message and email_status = 'pending' returning case_id into v_case;
  if v_case is null then
    return false;
  end if;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'case.email_marked', '/admin/expedientes/' || v_case::text || '/', p_message::text, '{}'::jsonb);
  return true;
end $$;

-- ---------------------------------------------------------------------
-- GRANTs: ninguna es ejecutable por PUBLIC, anon ni authenticated; solo service_role.
-- ---------------------------------------------------------------------
revoke all on function app_private.assert_active_admin(uuid) from public, anon, authenticated;
revoke all on function public.admin_list_subscriptions(text, text, timestamptz, uuid, integer) from public, anon, authenticated;
revoke all on function public.admin_list_cases(text, text, timestamptz, uuid, integer) from public, anon, authenticated;
revoke all on function public.admin_case_detail(uuid) from public, anon, authenticated;
revoke all on function public.admin_reply_case(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_set_case_status(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.admin_assign_case(uuid, uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.admin_list_staff() from public, anon, authenticated;
revoke all on function public.admin_mark_message_emailed(uuid, uuid, text) from public, anon, authenticated;

grant execute on function public.admin_list_subscriptions(text, text, timestamptz, uuid, integer),
  public.admin_list_cases(text, text, timestamptz, uuid, integer), public.admin_case_detail(uuid),
  public.admin_reply_case(uuid, uuid, text, text, text), public.admin_set_case_status(uuid, uuid, text, text),
  public.admin_assign_case(uuid, uuid, text, uuid), public.admin_list_staff(),
  public.admin_mark_message_emailed(uuid, uuid, text)
  to service_role;
