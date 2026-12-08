-- =====================================================================
-- OFFERS O3 (docs/OFFERS.md): página pública, Checkout y webhook de las ofertas personalizadas.
--
-- Exige 20261206110000_offers.sql, 20261206166000_offers_mark_paid_strict.sql y 20261207160000_services.sql (email_log_kind_check con
-- case_opened). Sin aplicar en ningún proyecto: se prueba en PGlite (tests/unit/offers-o3-migration.test.ts).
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
