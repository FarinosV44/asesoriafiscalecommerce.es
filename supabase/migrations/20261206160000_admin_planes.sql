-- =====================================================================
-- /admin/planes/ (U8b), cambios de la auditoría de seguridad. Después de 20261206150000_text_caps.sql.
--
--  1. admin_set_user_override (de 20261204100000_billing.sql, misma firma): no se concede una cortesía a la propia cuenta de quien
--     la concede, a ninguna cuenta de personal (activa o no) ni a una cuenta cuyo correo no está confirmado. Una cortesía vale un plan
--     de pago sin suscripción: autoconcederse Empresa, o dárselo a una cuenta que nadie ha verificado, era un abuso posible.
--  2. admin_resolve_discrepancy: cierra un desajuste de facturación abierto (resuelto a mano o ignorado) con motivo obligatorio.
--  3. admin_discard_event: descarta un evento de Stripe fallido o atascado que nadie puede arreglar, con motivo obligatorio. Queda
--     como tratado (status 'processed', last_error 'discarded_by_admin'): ni el reproceso ni el cron lo vuelven a tocar, y si Stripe
--     lo entrega otra vez claim_stripe_event lo da por tratado.
--  Las dos últimas, solo service_role, con app_private.require_admin_user y la fila de admin_audit_log en la MISMA transacción;
--  la auditoría guarda la LONGITUD del motivo, nunca su texto (el texto va en la fila, tabla sin acceso de clientes).
--
-- NO aplicada en ningún proyecto. Reversión: supabase/rollback/20261206160000_admin_planes.down.sql.
-- =====================================================================

alter table public.billing_discrepancies
  add column if not exists resolved_by uuid,
  add column if not exists resolution_note text check (resolution_note is null or char_length(resolution_note) between 1 and 500);
alter table public.stripe_webhook_events
  add column if not exists discard_note text check (discard_note is null or char_length(discard_note) between 1 and 500);

-- Motivo limpio: sin espacios en los extremos ni caracteres invisibles (ancho cero, marcas de dirección, guion blando).
-- Un motivo hecho solo de ellos queda vacío y se rechaza.
create or replace function app_private.clean_reason(p_text text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(coalesce(p_text, ''), '[­​-‏‪-‮⁠-⁤⁦-⁩﻿]', '', 'g'), E' \t\r\n')
$$;
revoke all on function app_private.clean_reason(text) from public, anon, authenticated;

create or replace function public.admin_set_user_override(
  p_admin uuid, p_admin_email text, p_user_email text, p_plan_override text, p_limits jsonb, p_note text, p_expires timestamptz
) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_user uuid;
begin
  perform app_private.require_admin_user(p_admin);
  if p_plan_override is not null and p_plan_override not in ('free', 'control', 'empresa') then
    raise exception 'plan no válido';
  end if;
  if not app_private.valid_plan_limits(coalesce(p_limits, '{}'::jsonb)) then
    raise exception 'límites no válidos';
  end if;
  select u.id into v_user from auth.users u join public.profiles p on p.id = u.id where lower(u.email) = lower(btrim(p_user_email));
  if v_user is null then
    raise exception 'usuario no encontrado';
  end if;
  if v_user = p_admin then
    raise exception 'no se puede conceder una cortesía a tu propia cuenta';
  end if;
  if exists (select 1 from public.staff s where s.user_id = v_user) then
    raise exception 'no se puede conceder una cortesía a una cuenta de personal';
  end if;
  if not exists (select 1 from auth.users u where u.id = v_user and u.email_confirmed_at is not null) then
    raise exception 'la cuenta no ha confirmado su correo';
  end if;
  insert into public.user_plan_overrides as o (user_id, plan_override, limits, note, expires_at, updated_by)
  values (v_user, p_plan_override, coalesce(p_limits, '{}'::jsonb), nullif(btrim(p_note), ''), p_expires, p_admin)
  on conflict (user_id) do update
    set plan_override = excluded.plan_override, limits = excluded.limits, note = excluded.note, expires_at = excluded.expires_at, updated_by = p_admin;
  -- Solo metadatos: nunca el texto de la nota.
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'plan.override_set', '/admin/planes/', v_user::text,
          jsonb_build_object('plan_override', p_plan_override, 'limits', coalesce(p_limits, '{}'::jsonb), 'expires', p_expires,
                             'note_chars', coalesce(length(btrim(p_note)), 0)));
  return v_user;
end $$;

create or replace function public.admin_resolve_discrepancy(p_admin uuid, p_admin_email text, p_id uuid, p_status text, p_reason text) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_reason text;
  v_kind text;
begin
  perform app_private.require_admin_user(p_admin);
  if p_status is null or p_status not in ('repaired', 'ignored') then
    raise exception 'estado no válido';
  end if;
  v_reason := app_private.clean_reason(p_reason);
  if v_reason = '' or char_length(v_reason) > 500 then
    raise exception 'motivo no válido';
  end if;
  update public.billing_discrepancies
     set status = p_status, resolved_at = now(), resolved_by = p_admin, resolution_note = v_reason
   where id = p_id and status = 'open'
  returning kind into v_kind;
  -- Ya resuelto, o no existe: nada cambia y no se audita.
  if not found then
    return false;
  end if;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'discrepancy.resolve', '/admin/planes/', p_id::text,
          jsonb_build_object('status', p_status, 'kind', v_kind, 'reason_chars', char_length(v_reason)));
  return true;
end $$;

create or replace function public.admin_discard_event(p_admin uuid, p_admin_email text, p_event_id text, p_reason text) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_reason text;
  v_type text;
begin
  perform app_private.require_admin_user(p_admin);
  v_reason := app_private.clean_reason(p_reason);
  if v_reason = '' or char_length(v_reason) > 500 then
    raise exception 'motivo no válido';
  end if;
  -- Solo lo fallido o atascado (más de 15 minutos: como el reclamo de claim_stripe_event): un evento que se está procesando
  -- ahora, o que acaba de llegar, no se descarta.
  update public.stripe_webhook_events
     set status = 'processed', processed_at = now(), last_error = 'discarded_by_admin', discard_note = v_reason
   where event_id = p_event_id
     and (status = 'failed' or (status in ('received', 'processing') and updated_at < now() - interval '15 minutes'))
  returning type into v_type;
  if not found then
    return false;
  end if;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'billing.event_discard', '/admin/planes/', left(p_event_id, 80),
          jsonb_build_object('type', v_type, 'reason_chars', char_length(v_reason)));
  return true;
end $$;

revoke all on function public.admin_set_user_override(uuid, text, text, text, jsonb, text, timestamptz),
  public.admin_resolve_discrepancy(uuid, text, uuid, text, text), public.admin_discard_event(uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_set_user_override(uuid, text, text, text, jsonb, text, timestamptz),
  public.admin_resolve_discrepancy(uuid, text, uuid, text, text), public.admin_discard_event(uuid, text, text, text) to service_role;
