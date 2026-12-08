-- =====================================================================
-- OFFERS: catálogo, suplidos, descuento de paquete y precio reducido de entrada (D-089).
--   Las partidas (items) admiten un tipo opcional (`kind`):
--     fee      (por defecto, también si falta): honorario de ECC. Suma al importe de la oferta y lleva IVA al cobrar.
--     suplido  gasto de terceros (notaría, registro, certificado de la FNMT...): INFORMATIVO. No suma a `amount_cents`, no se cobra por
--              Stripe (se factura aparte, al coste, con justificante) y no lleva el IVA de ECC.
--     discount descuento sobre los honorarios (nunca sobre los suplidos). Importe positivo en `unit_amount_cents`, cantidad 1, a lo sumo
--              uno por oferta y siempre menor que los honorarios. Sin `periods`: descuento de paquete de una oferta de pago único
--              (resta de `amount_cents`). Con `periods` (1 a 12): precio reducido de entrada de una cuota mensual o trimestral; el
--              importe es lo que se resta de cada cuota durante esos periodos (no cambia `amount_cents`, que es la cuota normal).
--   `amount_cents` sigue siendo lo que se cobra por Stripe sin IVA: honorarios menos el descuento de paquete.
--   Todo vive dentro de `items`, así que la huella (content_sha256), la inmutabilidad tras enviar y el borrado de datos personales
--   (offer_items_erased) lo cubren sin cambiar el disparador: solo se sustituyen las funciones de partidas, se añade una restricción
--   que liga el descuento a la periodicidad y admin_offer_send devuelve también las partidas (para el correo).
-- NO aplicada en ningún proyecto. EXIGE 20261206110000_offers.sql y 20261206167000_offers_o2.sql.
-- Reversión: supabase/rollback/20261208120000_offers_suplidos_discounts.down.sql. Prueba: tests/unit/offers-suplidos-migration.test.ts.
-- =====================================================================

-- Partidas: 1 a 20 objetos {description, quantity, unit_amount_cents[, kind][, periods]}, sin otras claves.
create or replace function app_private.valid_offer_items(p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  e jsonb;
  k text;
  v_kind text;
  v_amount bigint;
  v_fees bigint := 0;
  v_disc bigint := 0;
  v_sup bigint := 0;
  v_fee_n integer := 0;
  v_disc_n integer := 0;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) not between 1 and 20 then
    return false;
  end if;
  for e in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(e) <> 'object' then
      return false;
    end if;
    for k in select jsonb_object_keys(e) loop
      if k not in ('description', 'quantity', 'unit_amount_cents', 'kind', 'periods') then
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
    v_kind := 'fee';
    if e ? 'kind' then
      if jsonb_typeof(e -> 'kind') <> 'string' or (e ->> 'kind') not in ('fee', 'suplido', 'discount') then
        return false;
      end if;
      v_kind := e ->> 'kind';
    end if;
    if e ? 'periods' then
      if v_kind <> 'discount' or jsonb_typeof(e -> 'periods') <> 'number' or (e ->> 'periods') !~ '^[0-9]{1,2}$'
         or (e ->> 'periods')::integer not between 1 and 12 then
        return false;
      end if;
    end if;
    v_amount := (e ->> 'quantity')::bigint * (e ->> 'unit_amount_cents')::bigint;
    if v_kind = 'fee' then
      v_fees := v_fees + v_amount;
      v_fee_n := v_fee_n + 1;
    elsif v_kind = 'suplido' then
      v_sup := v_sup + v_amount;
    else
      -- Un descuento es una sola línea de cantidad 1.
      if (e ->> 'quantity')::integer <> 1 then
        return false;
      end if;
      v_disc := v_disc + v_amount;
      v_disc_n := v_disc_n + 1;
    end if;
  end loop;
  -- Al menos un honorario; a lo sumo un descuento y siempre menor que los honorarios (nunca deja la oferta a cero ni en negativo); los
  -- honorarios BRUTOS (antes del descuento) y los suplidos no pueden pasar del tope de una oferta (100.000.000 céntimos).
  if v_fee_n < 1 or v_disc_n > 1 or v_disc >= v_fees or v_fees > 100000000 or v_sup > 100000000 then
    return false;
  end if;
  return true;
end $$;

-- Lo que se cobra por Stripe sin IVA: honorarios menos el descuento de paquete. Los suplidos y el precio reducido de entrada (con
-- `periods`) no entran: los primeros no se cobran en la oferta y el segundo reduce cada cuota, no el importe de la oferta.
create or replace function app_private.offer_items_total(p jsonb) returns bigint
language sql immutable set search_path = '' as $$
  select coalesce(sum(
    case coalesce(e ->> 'kind', 'fee')
      when 'fee' then (e ->> 'quantity')::bigint * (e ->> 'unit_amount_cents')::bigint
      when 'discount' then case when e ->> 'periods' is null then -((e ->> 'quantity')::bigint * (e ->> 'unit_amount_cents')::bigint) else 0 end
      else 0
    end), 0)::bigint
    from jsonb_array_elements(p) e
$$;

-- Partidas con el texto borrado (anonimización): se conservan tipo, periodos, cantidades e importes (el total debe seguir cuadrando).
create or replace function app_private.offer_items_erased(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('description', '[erased]', 'quantity', t.e -> 'quantity',
                                                               'unit_amount_cents', t.e -> 'unit_amount_cents', 'kind', t.e -> 'kind',
                                                               'periods', t.e -> 'periods')) order by t.ord), '[]'::jsonb)
    from jsonb_array_elements(p) with ordinality as t(e, ord)
$$;

-- El descuento sin periodos solo cabe en un pago único; el que lleva periodos, solo en una cuota mensual (hasta 12) o trimestral (hasta 4):
-- como mucho 12 meses de precio reducido.
create or replace function app_private.offer_items_fit_interval(p jsonb, p_interval text) returns boolean
language sql immutable set search_path = '' as $$
  select not exists (
    select 1 from jsonb_array_elements(p) e
     where e ->> 'kind' = 'discount'
       and not (case when e ->> 'periods' is null then p_interval = 'one_off'
                     else (p_interval = 'month' and (e ->> 'periods')::integer <= 12) or (p_interval = 'quarter' and (e ->> 'periods')::integer <= 4) end))
$$;

alter table public.offers add constraint offers_items_fit_interval check (app_private.offer_items_fit_interval(items, billing_interval));

revoke all on function app_private.offer_items_fit_interval(jsonb, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- admin_offer_send: igual que la de 20261206167000, devuelve además las partidas (el correo enseña los suplidos y el precio de entrada) y
-- rechaza en el primer envío el contenido con huecos «{{nombre}}» sin rellenar.
-- ---------------------------------------------------------------------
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
  -- D-089: una oferta con huecos «{{nombre}}» sin rellenar (los deja el selector de respuestas tipo en título, nombre, condiciones o partidas)
  -- no se envía: el destinatario vería el texto a medias. Solo en el primer envío (después el contenido ya está congelado).
  if v_first and (o.title ~ '\{\{[a-z_]+\}\}' or coalesce(o.recipient_name, '') ~ '\{\{[a-z_]+\}\}' or coalesce(o.conditions, '') ~ '\{\{[a-z_]+\}\}'
                  or exists (select 1 from jsonb_array_elements(o.items) e where (e ->> 'description') ~ '\{\{[a-z_]+\}\}')) then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'placeholders';
  end if;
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
                            'content_sha256', v_sha, 'resend', not v_first, 'amount_cents', o.amount_cents, 'billing_interval', o.billing_interval,
                            'items', o.items);
end $$;

revoke all on function public.admin_offer_send(uuid, text, uuid, text, text, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_offer_send(uuid, text, uuid, text, text, integer, timestamptz) to service_role;
