-- =====================================================================
-- Reversión de supabase/migrations/20261206160000_admin_planes.sql
--
-- Restaura admin_set_user_override tal como la dejó 20261204100000_billing.sql (sin las comprobaciones de cuenta propia, de
-- personal y de correo confirmado), borra las dos funciones nuevas y el auxiliar de motivo, y quita las columnas añadidas (solo
-- guardan los motivos de resolución y descarte: si hay filas con motivo, se pierde ese texto; el estado de los desajustes y de los
-- eventos descartados se conserva). Idempotente. No está en supabase/migrations a propósito: el CLI nunca la ejecuta.
-- Probada en PGlite: tests/unit/admin-planes-migration.test.ts.
-- =====================================================================

drop function if exists public.admin_resolve_discrepancy(uuid, text, uuid, text, text);
drop function if exists public.admin_discard_event(uuid, text, text, text);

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

revoke all on function public.admin_set_user_override(uuid, text, text, text, jsonb, text, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_set_user_override(uuid, text, text, text, jsonb, text, timestamptz) to service_role;

drop function if exists app_private.clean_reason(text);

alter table public.billing_discrepancies drop column if exists resolved_by, drop column if exists resolution_note;
alter table public.stripe_webhook_events drop column if exists discard_note;
