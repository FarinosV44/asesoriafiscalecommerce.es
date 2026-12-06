-- =====================================================================
-- OFFERS O2 (auditoría final de O1, nota baja): offer_mark_paid exige, en la transición accepted -> paid, el PaymentIntent y la forma
-- de suscripción que corresponde a la periodicidad de la oferta:
--   · p_payment_intent_id obligatorio (sin él una devolución total no podría cerrar la oferta);
--   · p_subscription_id nulo si y solo si la oferta es de pago único.
-- Lo demás (already_paid, duplicate, not_payable, importe, moneda y pagador) queda igual. CREATE OR REPLACE conserva los privilegios.
-- Reversión: supabase/rollback/20261206170000_offers_mark_paid_strict.down.sql. Prueba: tests/unit/offers-mark-paid-strict.test.ts.
-- =====================================================================

create or replace function public.offer_mark_paid(
  p_id uuid, p_session_id text, p_subscription_id text, p_payment_intent_id text, p_amount_subtotal bigint, p_currency text, p_payer uuid,
  p_payment_status text
) returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
begin
  perform app_private.require_service_role();
  perform app_private.require_session_id(p_session_id);
  if p_payment_status is distinct from 'paid' then
    raise exception 'offer_payment_not_settled' using errcode = 'P0001';
  end if;
  if (p_subscription_id is not null and p_subscription_id !~ '^sub_[A-Za-z0-9]{1,200}$')
     or (p_payment_intent_id is not null and p_payment_intent_id !~ '^pi_[A-Za-z0-9]{1,200}$') then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'stripe id';
  end if;
  select * into o from public.offers where id = p_id for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from app_private.offer_sessions s where s.session_id = p_session_id and s.offer_id = p_id) then
    raise exception 'offer_session_unknown' using errcode = 'P0002';
  end if;
  if o.status in ('paid', 'declined', 'refunded') then
    update app_private.offer_sessions set state = 'completed' where session_id = p_session_id and state <> 'completed';
    return case when o.stripe_checkout_session_id = p_session_id then 'already_paid' else 'duplicate' end;
  end if;
  if o.status <> 'accepted' then
    update app_private.offer_sessions set state = 'completed' where session_id = p_session_id and state <> 'completed';
    return 'not_payable';
  end if;
  -- Forma del cobro (auditoría de O1, bajo): toda oferta pagada lleva el PaymentIntent que las devoluciones necesitan, y la suscripción
  -- va con las ofertas recurrentes y solo con ellas. Si no, es un dato del webhook que no cuadra con la oferta: no se marca pagada.
  if p_payment_intent_id is null or (p_subscription_id is null) is distinct from (o.billing_interval = 'one_off') then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'payment shape';
  end if;
  -- El pagador debe ser quien aceptó: con la cuenta borrada (accepted_by nulo) ya no hay pagador válido y el cobro se devuelve.
  if p_amount_subtotal is distinct from o.amount_cents::bigint or lower(coalesce(p_currency, '')) <> 'eur'
     or p_payer is null or o.accepted_by is null or p_payer <> o.accepted_by then
    raise exception 'offer_payment_mismatch' using errcode = 'P0001';
  end if;
  update app_private.offer_sessions set state = 'completed' where session_id = p_session_id and state <> 'completed';
  -- La sesión que cobró pasa a ser la de la oferta (sentencia aparte: el disparador no admite cambiarla junto al estado).
  if o.stripe_checkout_session_id is distinct from p_session_id then
    update public.offers set stripe_checkout_session_id = p_session_id where id = p_id;
  end if;
  update public.offers set status = 'paid', paid_at = now(), stripe_subscription_id = p_subscription_id, stripe_payment_intent_id = p_payment_intent_id
   where id = p_id;
  return 'paid';
end $$;
