-- =====================================================================
-- Reversión de supabase/migrations/20261206167000_offers_o2.sql: borra los registros offer_sent (sin ellos la restricción más
-- estrecha no se cumpliría) y la devuelve a la lista de 20261206120000_team.sql; restaura admin_offer_list tal como la dejó
-- 20261206110000_offers.sql (sin settling_overdue). Idempotente. No está en supabase/migrations a propósito: el CLI nunca la ejecuta.
-- =====================================================================

begin;

delete from public.email_log where kind = 'offer_sent';
alter table public.email_log drop constraint if exists email_log_kind_check;
alter table public.email_log add constraint email_log_kind_check check (kind in (
  'welcome', 'login_alert', 'password_changed', 'mfa_enabled', 'mfa_disabled', 'auth_signup', 'auth_recovery',
  'deadline_reminder', 'document_expiry', 'service_payment_received', 'service_payment_refunded',
  'entity_invite'
));

drop function if exists public.admin_offer_list(uuid, text, text, text, timestamptz, uuid, integer);
create function public.admin_offer_list(
  p_admin uuid, p_admin_email text, p_status text default null, p_search text default null, p_after_created timestamptz default null,
  p_after_id uuid default null, p_limit integer default 50
) returns table (
  id uuid, reference text, status text, effective_status text, recipient_email text, title text, amount_cents integer, billing_interval text,
  grants_plan text, sent_at timestamptz, expires_at timestamptz, created_at timestamptz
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
         o.recipient_email, o.title, o.amount_cents, o.billing_interval, o.grants_plan, o.sent_at, o.expires_at, o.created_at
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


-- admin_offer_audit_stripe se borra (sus filas de admin_audit_log se conservan: son historia) y admin_offer_send vuelve a su forma de 20261206110000_offers.sql.
drop function if exists public.admin_offer_audit_stripe(uuid, text, uuid, text, text, integer);
drop function if exists public.admin_offer_send(uuid, text, uuid, text, text, integer, timestamptz);
create or replace function public.admin_offer_send(p_admin uuid, p_admin_email text, p_id uuid, p_token_hash text, p_terms_version text)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
  v_now timestamptz := now();
  v_terms text;
  v_sha text;
  v_salt text;
  v_first boolean;
begin
  perform app_private.require_admin_user(p_admin);
  perform app_private.require_token_hash(p_token_hash);
  select * into o from public.offers where id = p_id for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0002';
  end if;
  if o.status not in ('draft', 'sent', 'viewed') or (o.status in ('sent', 'viewed') and o.expires_at <= v_now) then
    raise exception 'offer_not_sendable' using errcode = 'P0001', hint = case when o.status in ('sent', 'viewed') then 'expired' else o.status end;
  end if;
  v_first := o.status = 'draft';
  if v_first then
    if p_terms_version is null or p_terms_version !~ '^[A-Za-z0-9._-]{1,40}$' then
      raise exception 'offer_invalid_data' using errcode = '22023', hint = 'terms_version';
    end if;
    v_terms := p_terms_version;
    v_salt := replace(gen_random_uuid()::text, '-', '');
    v_sha := encode(sha256(convert_to(jsonb_build_object(
      'reference', o.reference, 'recipient_email', o.recipient_email, 'title', o.title, 'items', o.items, 'amount_cents', o.amount_cents,
      'currency', o.currency, 'billing_interval', o.billing_interval, 'grants_plan', o.grants_plan, 'plan_limits', o.plan_limits,
      'engagement_template', o.engagement_template, 'conditions', o.conditions, 'validity_days', o.validity_days,
      'terms_version', v_terms)::text || v_salt, 'UTF8')), 'hex');
  else
    v_terms := o.terms_version;
    v_sha := o.content_sha256;
    v_salt := o.content_salt;
  end if;
  update public.offers set status = 'sent', token_hash = p_token_hash, terms_version = v_terms, content_sha256 = v_sha, content_salt = v_salt,
         send_count = o.send_count + 1, sent_at = coalesce(o.sent_at, v_now), last_sent_at = v_now,
         expires_at = v_now + make_interval(days => o.validity_days)
   where id = p_id;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), case when v_first then 'offer.send' else 'offer.resend' end, '/admin/ofertas/', p_id::text,
          jsonb_build_object('reference', o.reference, 'from', o.status, 'terms_version', v_terms, 'send_count', o.send_count + 1));
  return jsonb_build_object('id', o.id, 'reference', o.reference, 'recipient_email', o.recipient_email, 'recipient_name', o.recipient_name,
                            'title', o.title, 'expires_at', v_now + make_interval(days => o.validity_days), 'terms_version', v_terms,
                            'content_sha256', v_sha, 'resend', not v_first);
end $$;

revoke all on function public.admin_offer_send(uuid, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.admin_offer_send(uuid, text, uuid, text, text) to service_role;

commit;
