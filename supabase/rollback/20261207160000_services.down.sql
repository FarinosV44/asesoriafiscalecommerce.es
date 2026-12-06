-- Reversión de 20261207160000_services.sql, en orden inverso.
-- SE NIEGA A CORRER (I4 de la re-auditoría de D9) si ya hay avisos del sistema en algún hilo (author_kind = 'system') o
-- expedientes traspasados (opened_by <> client_id): sin author_kind los avisos pasarían por mensajes del equipo y sin opened_by se
-- perdería quién abrió cada expediente traspasado (que NO vuelve a su autor). Antes de revertir hay que decidir qué hacer con ellos
-- (devolver cada expediente a quien lo abrió si sigue en la empresa, o borrar los avisos) y dejarlo registrado.
begin;

do $$
declare
  v_notices integer := 0;
  v_moved integer := 0;
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'case_messages' and column_name = 'author_kind') then
    execute 'select count(*) from public.case_messages where author_kind = ''system''' into v_notices;
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'cases' and column_name = 'opened_by') then
    execute 'select count(*) from public.cases where opened_by <> client_id' into v_moved;
  end if;
  if v_notices > 0 or v_moved > 0 then
    raise exception 'Reversión de D9 detenida: % aviso(s) del sistema en los hilos y % expediente(s) traspasado(s) al owner', v_notices, v_moved
      using hint = 'Decide antes qué hacer con ellos (cabecera de este archivo); revertir así los confundiría con mensajes del equipo y perdería quién abrió cada expediente';
  end if;
end $$;

-- 6. Lista del panel y límite diario: las versiones de 20261205120000_admin.sql y 20261203220000_foundations.sql.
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
   where client_id = new.client_id
     and created_at > clock_timestamp() - make_interval(hours => 24);
  if v_count >= 3 then
    raise exception 'case_daily_limit' using errcode = 'P0001', hint = 'Como mucho 3 expedientes al día por cliente';
  end if;
  return new;
end $$;
drop trigger if exists cases_opened_by_fixed on public.cases;
drop trigger if exists cases_opened_by on public.cases;
drop function if exists app_private.cases_opened_by();
drop index if exists public.cases_opened_by_idx;
alter table public.cases drop column if exists opened_by;

-- 5. Traspaso al owner y autor de los mensajes. La guarda del principio garantiza que no hay expedientes traspasados ni avisos sin
--    autor. La ficha del panel vuelve a la de 20261205120000_admin.sql.
drop trigger if exists entity_members_cases_to_owner on public.entity_members;
drop function if exists app_private.entity_member_cases_to_owner();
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
drop trigger if exists case_messages_author_kind_fixed on public.case_messages;
drop trigger if exists case_messages_author_kind on public.case_messages;
drop function if exists app_private.case_messages_author_kind();
alter table public.case_messages drop column if exists author_kind;

-- 4. Catálogo, país y tope de texto.
drop trigger if exists case_messages_client_length on public.case_messages;
drop function if exists app_private.case_messages_client_length();
-- Límite de mensajes: la versión de 20261207120000_app_entitlements.sql (D3).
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
drop function if exists app_private.case_message_author_kind(uuid, uuid);
drop trigger if exists cases_client_catalog on public.cases;
drop function if exists app_private.cases_client_catalog();
drop function if exists app_private.client_service_catalog();
drop function if exists app_private.is_eu27(text);

-- 3. Políticas: las de 20261203230000_app_domain.sql (cases_select, cases_insert_client) y 20261203220000_foundations.sql
--    (messages_select, messages_insert). OJO: al revertir vuelve el hallazgo 1 de la auditoría de D9 (un miembro quitado o degradado
--    sigue leyendo y escribiendo en sus expedientes).
drop policy if exists cases_select on public.cases;
create policy cases_select on public.cases for select to authenticated
  using (client_id = auth.uid()
      or (assigned_to = auth.uid() and app_private.is_assigned_staff(id))
      or entity_id = any (array(select app_private.my_entity_ids('admin'))));
drop policy if exists cases_insert_client on public.cases;
create policy cases_insert_client on public.cases for insert to authenticated
  with check (client_id = auth.uid() and status = 'requested' and assigned_to is null and engagement_id is null
              and (entity_id is null or entity_id = any (array(select app_private.my_entity_ids('member')))));
drop policy if exists messages_select on public.case_messages;
create policy messages_select on public.case_messages for select to authenticated
  using (app_private.is_assigned_staff(case_id)
      or exists (select 1 from public.cases c where c.id = case_id and c.client_id = auth.uid()));
drop policy if exists messages_insert on public.case_messages;
create policy messages_insert on public.case_messages for insert to authenticated
  with check (author_id = auth.uid() and (
    app_private.is_assigned_staff(case_id)
    or exists (select 1 from public.cases c where c.id = case_id and c.client_id = auth.uid() and c.status not in ('closed', 'cancelled'))));

-- 1 y 2.
-- vuelve a los checks de la cimentación (sin recorte ni caracteres) y quita `case_opened`
-- del check de `email_log.kind`. Antes hay que borrar o cambiar las filas de email_log con kind = 'case_opened'.
alter table public.cases drop constraint cases_title_check;
alter table public.cases add constraint cases_title_check check (length(title) between 1 and 200);
alter table public.case_messages drop constraint case_messages_body_check;
alter table public.case_messages add constraint case_messages_body_check check (length(body) between 1 and 10000);

delete from public.email_log where kind = 'case_opened';
do $$
declare
  v_def text;
begin
  select pg_get_constraintdef(c.oid) into v_def
    from pg_constraint c where c.conrelid = 'public.email_log'::regclass and c.conname = 'email_log_kind_check';
  if v_def is not null and position('case_opened' in v_def) > 0 then
    v_def := replace(v_def, '''case_opened''::text, ', '');
    alter table public.email_log drop constraint email_log_kind_check;
    execute format('alter table public.email_log add constraint email_log_kind_check %s', v_def);
  end if;
end $$;

commit;
