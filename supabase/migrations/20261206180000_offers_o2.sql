-- =====================================================================
-- OFFERS O2 (superadmin: /admin/ofertas/ y correo): lo que las pantallas necesitan de la base.
--   1. email_log.kind admite 'offer_sent' (el correo con el enlace de la oferta; el titular del registro es quien la envía).
--   2. admin_offer_list devuelve además settling_overdue: pago en curso desde hace más de 7 días (aviso del listado, nota c de la
--      auditoría final de O1). Cambia el tipo devuelto, así que se borra y se vuelve a crear con los mismos privilegios.
-- NO aplicada en ningún proyecto. EXIGE 20261206110000_offers.sql y 20261206120000_team.sql.
-- Reversión: supabase/rollback/20261206180000_offers_o2.down.sql. Prueba: tests/unit/offers-o2-migration.test.ts.
-- =====================================================================

alter table public.email_log drop constraint email_log_kind_check;
alter table public.email_log add constraint email_log_kind_check check (kind in (
  'welcome', 'login_alert', 'password_changed', 'mfa_enabled', 'mfa_disabled', 'auth_signup', 'auth_recovery',
  'deadline_reminder', 'document_expiry', 'service_payment_received', 'service_payment_refunded',
  'entity_invite',
  'offer_sent'
));

drop function if exists public.admin_offer_list(uuid, text, text, text, timestamptz, uuid, integer);
create function public.admin_offer_list(
  p_admin uuid, p_admin_email text, p_status text default null, p_search text default null, p_after_created timestamptz default null,
  p_after_id uuid default null, p_limit integer default 50
) returns table (
  id uuid, reference text, status text, effective_status text, recipient_email text, title text, amount_cents integer, billing_interval text,
  grants_plan text, sent_at timestamptz, expires_at timestamptz, created_at timestamptz, settling_overdue boolean
)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_search text := nullif(app_private.norm_email(left(coalesce(p_search, ''), 100)), '');
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 201);
begin
  perform app_private.require_admin_user(p_admin);
  if p_status is not null and p_status not in ('draft', 'sent', 'viewed', 'accepted', 'paid', 'declined', 'refunded', 'expired', 'cancelled') then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'status';
  end if;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, meta)
  values (p_admin, left(p_admin_email, 320), 'offer.list', '/admin/ofertas/',
          jsonb_build_object('status', p_status, 'search_chars', coalesce(length(v_search), 0), 'paged', p_after_created is not null, 'limit', v_limit));
  return query
  select o.id, o.reference, o.status,
         case when o.status in ('sent', 'viewed') and o.expires_at <= now() then 'expired' else o.status end,
         o.recipient_email, o.title, o.amount_cents, o.billing_interval, o.grants_plan, o.sent_at, o.expires_at, o.created_at,
         -- Pago en curso desde hace más de 7 días: aceptada, sin pagar, con una sesión de Checkout completada (método asíncrono sin liquidar)
         -- hace más de 7 días. Es solo un aviso para el personal; no cambia nada (el barrido de caducidad la sigue respetando).
         (o.status = 'accepted' and exists (select 1 from app_private.offer_sessions s
                                              where s.offer_id = o.id and s.state = 'completed' and s.updated_at <= now() - interval '7 days'))
    from public.offers o
   where (p_status is null or o.status = p_status)
     and (v_search is null or position(v_search in lower(o.recipient_email collate "C")) > 0 or position(v_search in lower(o.reference)) > 0
          or position(v_search in lower(o.title)) > 0)
     and (p_after_created is null or (o.created_at, o.id) < (p_after_created, coalesce(p_after_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
   order by o.created_at desc, o.id desc
   limit v_limit;
end $$;

revoke all on function public.admin_offer_list(uuid, text, text, text, timestamptz, uuid, integer) from public, anon, authenticated;
grant execute on function public.admin_offer_list(uuid, text, text, text, timestamptz, uuid, integer) to service_role;
