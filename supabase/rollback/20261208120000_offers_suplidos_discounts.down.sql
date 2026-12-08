-- =====================================================================
-- Reversión de supabase/migrations/20261208120000_offers_suplidos_discounts.sql: restaura las funciones de partidas de
-- 20261206110000_offers.sql y admin_offer_send de 20261206167000_offers_o2.sql, y quita la restricción que liga el descuento a la
-- periodicidad. SE NIEGA A EJECUTARSE si alguna oferta ya usa partidas con tipo (suplidos o descuentos) o periodos: esas partidas
-- no valdrían con las funciones antiguas y habría que decidir qué hacer con ellas. Idempotente. No está en supabase/migrations a
-- propósito: el CLI nunca la ejecuta. Probada en PGlite: tests/unit/offers-suplidos-migration.test.ts.
-- =====================================================================

begin;

do $$
begin
  if exists (select 1 from public.offers o, jsonb_array_elements(o.items) e where e ? 'kind' or e ? 'periods') then
    raise exception 'rollback_blocked: hay ofertas con suplidos, descuentos o precio de entrada; resuélvelas antes de revertir';
  end if;
end $$;

alter table public.offers drop constraint if exists offers_items_fit_interval;
drop function if exists app_private.offer_items_fit_interval(jsonb, text);

create or replace function app_private.valid_offer_items(p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  e jsonb;
  k text;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) not between 1 and 20 then
    return false;
  end if;
  for e in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(e) <> 'object' then
      return false;
    end if;
    for k in select jsonb_object_keys(e) loop
      if k not in ('description', 'quantity', 'unit_amount_cents') then
        return false;
      end if;
    end loop;
    if jsonb_typeof(e -> 'description') <> 'string' or length(btrim(e ->> 'description')) not between 1 and 200 then
      return false;
    end if;
    if jsonb_typeof(e -> 'quantity') <> 'number' or jsonb_typeof(e -> 'unit_amount_cents') <> 'number' then
      return false;
    end if;
    if (e ->> 'quantity') !~ '^[0-9]{1,3}$' or (e ->> 'unit_amount_cents') !~ '^[0-9]{1,8}$' then
      return false;
    end if;
    if (e ->> 'quantity')::integer not between 1 and 100 or (e ->> 'unit_amount_cents')::integer < 1 then
      return false;
    end if;
  end loop;
  return true;
end $$;

create or replace function app_private.offer_items_total(p jsonb) returns bigint
language sql immutable set search_path = '' as $$
  select coalesce(sum((e ->> 'quantity')::bigint * (e ->> 'unit_amount_cents')::bigint), 0)::bigint from jsonb_array_elements(p) e
$$;

create or replace function app_private.offer_items_erased(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('description', '[erased]', 'quantity', t.e -> 'quantity', 'unit_amount_cents', t.e -> 'unit_amount_cents') order by t.ord), '[]'::jsonb)
    from jsonb_array_elements(p) with ordinality as t(e, ord)
$$;

create or replace function public.admin_offer_send(p_admin uuid, p_admin_email text, p_id uuid, p_token_hash text, p_terms_version text, p_expect_send_count integer default null,
  p_expect_updated_at timestamptz default null)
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
  -- Comprobación bajo el cerrojo de la fila (L1 de la auditoría de O2): quien envía dice cuántos envíos creía que llevaba la oferta. Si otra
  -- petición se adelantó (doble clic, otra pestaña, otro administrador), el recuento ya cambió y este envío no rota el enlace recién enviado.
  if p_expect_send_count is not null and o.send_count <> p_expect_send_count then
    raise exception 'offer_transition_invalid' using errcode = 'P0001', hint = 'send_count';
  end if;
  if o.status not in ('draft', 'sent', 'viewed') or (o.status in ('sent', 'viewed') and o.expires_at <= v_now) then
    raise exception 'offer_not_sendable' using errcode = 'P0001', hint = case when o.status in ('sent', 'viewed') then 'expired' else o.status end;
  end if;
  v_first := o.status = 'draft';
  -- N2 de la re-auditoría: el primer envío congela el contenido, así que quien lo envía dice qué versión del borrador revisó (el updated_at que
  -- pintó la pantalla). Si otro lo editó después, no se congela ni se envía lo que nadie ha visto: el administrador recarga y revisa. Solo
  -- en el primer envío: en un reenvío el contenido ya está congelado y updated_at cambia con cada visita del destinatario.
  if v_first and p_expect_updated_at is not null and o.updated_at <> p_expect_updated_at then
    raise exception 'offer_transition_invalid' using errcode = 'P0001', hint = 'updated_at';
  end if;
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
                            'content_sha256', v_sha, 'resend', not v_first, 'amount_cents', o.amount_cents, 'billing_interval', o.billing_interval);
end $$;

commit;
