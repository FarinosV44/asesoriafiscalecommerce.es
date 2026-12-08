-- =====================================================================
-- OFFERS O3 (docs/OFFERS.md): página pública, Checkout y webhook de las ofertas personalizadas.
--
-- Exige 20261206110000_offers.sql, 20261206166000_offers_mark_paid_strict.sql y 20261207160000_services.sql (email_log_kind_check con
-- case_opened). Sin aplicar en ningún proyecto: se prueba en PGlite (tests/unit/offers-o3-flow.test.ts).
--
--  1. email_log_kind_check admite 'offer_accepted' y 'offer_paid' (avisos internos al equipo, src/server/offers/notify.ts). Se añaden al
--     ARRAY de la definición vigente (mismo patrón que 20261207160000_services.sql), así no se pisa ningún tipo de otra unidad.
--  2. public.offer_record_service_payment(p_id, p_session_id, p_tax_cents): refleja en public.service_payments el cobro de una oferta de
--     PAGO ÚNICO, SOLO desde el webhook y ya pagado (F6 del contrato de O3). Todos los datos salen de la propia oferta (importe sin IVA,
--     referencia, empresa, quien aceptó, sesión y PaymentIntent que cobraron), nunca del llamante salvo el IVA que calculó Stripe Tax. Solo
--     si la oferta consta `paid` y la sesión es la que la cobró; si no, 'skipped' (no lanza: no hay nada que reflejar). Idempotente por
--     las claves únicas de service_payments (sesión y PaymentIntent): 'exists' si ya estaba. `acceptance` queda 'pending': la decisión
--     sobre el encargo sigue en la oferta (aceptar el encargo o rechazar y devolver, D-045) y la devolución llega por charge.refunded.
--     SECURITY DEFINER con search_path vacío, solo service_role.
--  3. app_private.offer_initiated_refunds y public.offer_record_initiated_refund: devoluciones que inicia el webhook (M1 de la revisión).
--  4. public.offer_note_unlinked_session: sesión creada y no enlazada, anotada como caducada antes de caducarla en Stripe (M2).
--  5. offer_mark_refunded y 6. offer_lookup_by_stripe sustituidas (misma firma; search_path vacío) para usar esas devoluciones.
--  Todo lo nuevo: SECURITY DEFINER, search_path vacío, solo service_role.
-- Reversión: supabase/rollback/20261208153000_offers_o3.down.sql.
-- =====================================================================

do $$
declare
  v_def text;
begin
  select pg_get_constraintdef(c.oid) into v_def
    from pg_constraint c where c.conrelid = 'public.email_log'::regclass and c.conname = 'email_log_kind_check';
  if v_def is null then
    raise exception 'email_log_kind_check no existe';
  end if;
  if position('offer_accepted' in v_def) = 0 then
    v_def := replace(v_def, 'ARRAY[', 'ARRAY[''offer_accepted''::text, ');
  end if;
  if position('offer_paid' in v_def) = 0 then
    v_def := replace(v_def, 'ARRAY[', 'ARRAY[''offer_paid''::text, ');
  end if;
  alter table public.email_log drop constraint email_log_kind_check;
  execute format('alter table public.email_log add constraint email_log_kind_check %s', v_def);
end $$;

create or replace function public.offer_record_service_payment(p_id uuid, p_session_id text, p_tax_cents integer) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  o public.offers;
  v_id uuid;
begin
  perform app_private.require_service_role();
  if p_id is null or p_session_id is null or p_session_id !~ '^cs_(test|live)_[A-Za-z0-9]{1,200}$'
     or (p_tax_cents is not null and p_tax_cents < 0) then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'service payment';
  end if;
  select * into o from public.offers where id = p_id;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0002';
  end if;
  -- Solo el cobro que pagó la oferta, de pago único y ya marcado: nada antes del pago (F6) ni de otra sesión (duplicados, canceladas).
  if o.status <> 'paid' or o.billing_interval <> 'one_off' or o.stripe_checkout_session_id is distinct from p_session_id
     or o.stripe_payment_intent_id is null or o.paid_at is null then
    return 'skipped';
  end if;
  insert into public.service_payments (entity_id, payer_id, item_id, price_ref, quantity, amount_cents, tax_cents, currency, status,
                                       stripe_checkout_session_id, stripe_payment_intent_id, paid_at, offer_id)
  values (o.entity_id, o.accepted_by, 'offer', o.reference, 1, o.amount_cents, p_tax_cents, 'eur', 'paid',
          o.stripe_checkout_session_id, o.stripe_payment_intent_id, o.paid_at, o.id)
  on conflict do nothing
  returning id into v_id;
  return case when v_id is null then 'exists' else 'created' end;
end $$;

revoke all on function public.offer_record_service_payment(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.offer_record_service_payment(uuid, text, integer) to service_role;

-- 3. Devoluciones que INICIA el webhook (revisión de seguridad de O3, M1): el cobro de una sesión cuyo importe no cuadra, un cobro
--    duplicado o el de una oferta ya cerrada se devuelve en Stripe y aquí queda su id, enlazado a la oferta, la sesión y el PaymentIntent.
--    Así el charge.refunded que llega después se resuelve desde la base (sin preguntar a Stripe) y offer_mark_refunded lo registra como
--    'recorded_other' aunque la oferta aún no tenga cobro propio (antes fallaba con offer_not_refundable para siempre).
create table if not exists app_private.offer_initiated_refunds (
  refund_id text primary key check (refund_id ~ '^re_[A-Za-z0-9]{1,200}$'),
  offer_id uuid not null references public.offers (id) on delete cascade,
  session_id text not null check (session_id ~ '^cs_(test|live)_[A-Za-z0-9]{1,200}$'),
  payment_intent_id text not null check (payment_intent_id ~ '^pi_[A-Za-z0-9]{1,200}$'),
  reason text not null check (reason in ('mismatch', 'duplicate', 'not_payable')),
  created_at timestamptz not null default now()
);
create index if not exists offer_initiated_refunds_offer_idx on app_private.offer_initiated_refunds (offer_id);
create index if not exists offer_initiated_refunds_pi_idx on app_private.offer_initiated_refunds (payment_intent_id);
alter table app_private.offer_initiated_refunds enable row level security;
revoke all on app_private.offer_initiated_refunds from public, anon, authenticated, service_role;

-- Anota una devolución iniciada por el webhook. La sesión tiene que ser del historial de ESA oferta. Idempotente: 'recorded' la primera
-- vez, 'exists' en un reintento; el mismo id de devolución con otra oferta, sesión o PaymentIntent se rechaza.
create or replace function public.offer_record_initiated_refund(p_id uuid, p_session_id text, p_payment_intent_id text, p_refund_id text, p_reason text)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_prev app_private.offer_initiated_refunds;
begin
  perform app_private.require_service_role();
  perform app_private.require_session_id(p_session_id);
  if p_id is null or p_refund_id is null or p_refund_id !~ '^re_[A-Za-z0-9]{1,200}$'
     or p_payment_intent_id is null or p_payment_intent_id !~ '^pi_[A-Za-z0-9]{1,200}$'
     or p_reason is null or p_reason not in ('mismatch', 'duplicate', 'not_payable') then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'refund';
  end if;
  if not exists (select 1 from app_private.offer_sessions s where s.session_id = p_session_id and s.offer_id = p_id) then
    raise exception 'offer_session_unknown' using errcode = 'P0002';
  end if;
  select * into v_prev from app_private.offer_initiated_refunds r where r.refund_id = p_refund_id;
  if found then
    if v_prev.offer_id <> p_id or v_prev.session_id <> p_session_id or v_prev.payment_intent_id <> p_payment_intent_id then
      raise exception 'offer_invalid_data' using errcode = '22023', hint = 'refund';
    end if;
    return 'exists';
  end if;
  insert into app_private.offer_initiated_refunds (refund_id, offer_id, session_id, payment_intent_id, reason)
  values (p_refund_id, p_id, p_session_id, p_payment_intent_id, p_reason);
  return 'recorded';
end $$;

revoke all on function public.offer_record_initiated_refund(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.offer_record_initiated_refund(uuid, text, text, text, text) to service_role;

-- 4. Sesión de Checkout que se creó pero NO quedó enlazada (perdió la carrera de offer_set_checkout_session, o el enlace falló): se anota
--    en el historial ya 'expired' ANTES de caducarla en Stripe (M2), para que su checkout.session.expired se resuelva desde la base. Si
--    ya constaba (misma oferta) no cambia nada; con otra oferta se rechaza. Devuelve el estado que queda.
create or replace function public.offer_note_unlinked_session(p_id uuid, p_session_id text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_owner uuid;
  v_state text;
begin
  perform app_private.require_service_role();
  perform app_private.require_session_id(p_session_id);
  if not exists (select 1 from public.offers o where o.id = p_id) then
    raise exception 'offer_not_found' using errcode = 'P0002';
  end if;
  insert into app_private.offer_sessions (session_id, offer_id, state) values (p_session_id, p_id, 'expired') on conflict (session_id) do nothing;
  select s.offer_id, s.state into v_owner, v_state from app_private.offer_sessions s where s.session_id = p_session_id;
  if v_owner <> p_id then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'session';
  end if;
  return v_state;
end $$;

revoke all on function public.offer_note_unlinked_session(uuid, text) from public, anon, authenticated;
grant execute on function public.offer_note_unlinked_session(uuid, text) to service_role;

-- 5. offer_mark_refunded (sustituye a la de 20261206110000_offers.sql, misma firma y mismos resultados): una devolución de un PaymentIntent
--    que NO es el cobro registrado de la oferta y que el webhook inició (offer_initiated_refunds) es 'recorded_other' aunque la oferta aún
--    no tenga cobro propio; se comprueba ANTES de offer_not_refundable (M1). Ahora con search_path vacío.
create or replace function public.offer_mark_refunded(p_id uuid, p_payment_intent_id text, p_refund_id text, p_full boolean) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  o public.offers;
  v_prev uuid;
  v_prev_pi text;
begin
  perform app_private.require_service_role();
  if p_refund_id is null or p_refund_id !~ '^re_[A-Za-z0-9]{1,200}$'
     or p_payment_intent_id is null or p_payment_intent_id !~ '^pi_[A-Za-z0-9]{1,200}$' or p_full is null then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'refund';
  end if;
  select * into o from public.offers where id = p_id for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0002';
  end if;
  select r.offer_id, r.payment_intent_id into v_prev, v_prev_pi from app_private.offer_refunds r where r.refund_id = p_refund_id;
  if found and (v_prev <> p_id or v_prev_pi <> p_payment_intent_id) then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'refund';
  end if;
  if o.stripe_payment_intent_id is distinct from p_payment_intent_id
     and exists (select 1 from app_private.offer_initiated_refunds i where i.offer_id = p_id and i.payment_intent_id = p_payment_intent_id) then
    insert into app_private.offer_refunds (refund_id, offer_id, payment_intent_id, full_refund)
    values (p_refund_id, p_id, p_payment_intent_id, p_full) on conflict (refund_id) do nothing;
    return 'recorded_other';
  end if;
  if o.stripe_payment_intent_id is null and o.status in ('accepted', 'paid', 'declined') then
    raise exception 'offer_not_refundable' using errcode = 'P0001', hint = 'payment not recorded';
  end if;
  insert into app_private.offer_refunds (refund_id, offer_id, payment_intent_id, full_refund)
  values (p_refund_id, p_id, p_payment_intent_id, p_full) on conflict (refund_id) do nothing;
  if o.stripe_payment_intent_id is distinct from p_payment_intent_id then
    return 'recorded_other';
  end if;
  if not p_full then
    return 'partial';
  end if;
  if o.status = 'refunded' then
    return 'already_refunded';
  end if;
  update public.offers set status = 'refunded', refunded_at = now(), stripe_refund_id = p_refund_id where id = p_id;
  return 'refunded';
end $$;

revoke all on function public.offer_mark_refunded(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.offer_mark_refunded(uuid, text, text, boolean) to service_role;

-- 6. offer_lookup_by_stripe (sustituye a la de 20261206110000_offers.sql, misma firma): un PaymentIntent también se resuelve por las
--    devoluciones iniciadas por el webhook (L1: el charge.refunded se resuelve desde la base antes de preguntar a Stripe). search_path vacío.
create or replace function public.offer_lookup_by_stripe(p_session_id text, p_subscription_id text, p_payment_intent_id text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform app_private.require_service_role();
  if p_session_id is not null then
    perform app_private.require_session_id(p_session_id);
  end if;
  if (p_subscription_id is not null and p_subscription_id !~ '^sub_[A-Za-z0-9]{1,200}$')
     or (p_payment_intent_id is not null and p_payment_intent_id !~ '^pi_[A-Za-z0-9]{1,200}$') then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'stripe id';
  end if;
  if p_session_id is not null then
    select s.offer_id into v_id from app_private.offer_sessions s where s.session_id = p_session_id;
    if v_id is not null then
      return v_id;
    end if;
  end if;
  if p_subscription_id is not null then
    select o.id into v_id from public.offers o where o.stripe_subscription_id = p_subscription_id;
    if v_id is not null then
      return v_id;
    end if;
  end if;
  if p_payment_intent_id is not null then
    select o.id into v_id from public.offers o where o.stripe_payment_intent_id = p_payment_intent_id;
    if v_id is null then
      select r.offer_id into v_id from app_private.offer_refunds r where r.payment_intent_id = p_payment_intent_id limit 1;
    end if;
    if v_id is null then
      select i.offer_id into v_id from app_private.offer_initiated_refunds i where i.payment_intent_id = p_payment_intent_id limit 1;
    end if;
  end if;
  return v_id;
end $$;

revoke all on function public.offer_lookup_by_stripe(text, text, text) from public, anon, authenticated;
grant execute on function public.offer_lookup_by_stripe(text, text, text) to service_role;
