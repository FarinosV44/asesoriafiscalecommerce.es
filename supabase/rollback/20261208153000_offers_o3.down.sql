-- =====================================================================
-- Reversión de supabase/migrations/20261208153000_offers_o3.sql (OFFERS O3).
--
-- Quita public.offer_record_service_payment, public.offer_record_initiated_refund, public.offer_note_unlinked_session y la tabla
-- app_private.offer_initiated_refunds; devuelve offer_mark_refunded y offer_lookup_by_stripe a su definición de 20261206110000_offers.sql
-- (copiada tal cual); y quita de email_log_kind_check solo sus dos tipos (offer_accepted y offer_paid), sin tocar los de otras unidades.
-- Se niega si email_log tiene filas de esos dos tipos (rollback_blocked): habría que borrarlas o conservarlas antes, a mano. Las filas de
-- service_payments creadas por el webhook se quedan (son cobros reales); las devoluciones
-- iniciadas por el webhook se pierden con su tabla (siguen en Stripe y en app_private.offer_refunds las que ya llegaron).
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta; se lanza a mano en el editor SQL y se borra la fila de la migración
-- de supabase_migrations.schema_migrations si se va a volver a aplicar. Idempotente. Probada en PGlite: tests/unit/offers-o3-flow.test.ts.
-- =====================================================================
begin;

do $$
declare
  v_def text;
begin
  if exists (select 1 from public.email_log where kind in ('offer_accepted', 'offer_paid')) then
    raise exception 'rollback_blocked: email_log tiene filas de offer_accepted u offer_paid; borra o conserva esas filas antes (a mano)';
  end if;
  -- Quita SOLO sus dos tipos del check vigente (mismo patrón que 20261207160000_services.down.sql): los tipos de otras unidades que se
  -- hayan añadido después (por ejemplo registration_phase) se conservan. Idempotente.
  select pg_get_constraintdef(c.oid) into v_def
    from pg_constraint c where c.conrelid = 'public.email_log'::regclass and c.conname = 'email_log_kind_check';
  if v_def is not null and (position('offer_accepted' in v_def) > 0 or position('offer_paid' in v_def) > 0) then
    v_def := replace(v_def, '''offer_accepted''::text, ', '');
    v_def := replace(v_def, '''offer_paid''::text, ', '');
    alter table public.email_log drop constraint email_log_kind_check;
    execute format('alter table public.email_log add constraint email_log_kind_check %s', v_def);
  end if;
end $$;

drop function if exists public.offer_record_service_payment(uuid, text, integer);
drop function if exists public.offer_record_initiated_refund(uuid, text, text, text, text);
drop function if exists public.offer_note_unlinked_session(uuid, text);

-- Definiciones de 20261206110000_offers.sql, tal cual (antes de borrar la tabla que la nueva consulta).
create or replace function public.offer_mark_refunded(p_id uuid, p_payment_intent_id text, p_refund_id text, p_full boolean) returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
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
  -- Un id de devolución es de un solo cargo: si ya consta con otra oferta u otro PaymentIntent, el evento no cuadra y se rechaza.
  select r.offer_id, r.payment_intent_id into v_prev, v_prev_pi from app_private.offer_refunds r where r.refund_id = p_refund_id;
  if found and (v_prev <> p_id or v_prev_pi <> p_payment_intent_id) then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'refund';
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

create or replace function public.offer_lookup_by_stripe(p_session_id text, p_subscription_id text, p_payment_intent_id text) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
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
  end if;
  return v_id;
end $$;

revoke all on function public.offer_mark_refunded(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.offer_mark_refunded(uuid, text, text, boolean) to service_role;
revoke all on function public.offer_lookup_by_stripe(text, text, text) from public, anon, authenticated;
grant execute on function public.offer_lookup_by_stripe(text, text, text) to service_role;

drop table if exists app_private.offer_initiated_refunds;

commit;
