-- =====================================================================
-- European Commerce Compliance · ofertas personalizadas (unidad OFFERS, subunidad O1; docs/LAUNCH-PLAN.md §2.1, docs/OFFERS.md)
--
-- NO aplicada en ningún proyecto. EXIGE las migraciones de cimientos (staff, admin_audit_log, require_service_role), dominio
-- (entities, service_payments) y cobro (valid_plan_limits, user_plan_overrides, require_admin_user) aplicadas antes.
--
-- Qué hace:
--  1. public.offers: la oferta que el personal prepara y envía a una persona o empresa concreta. Referencia ECC-O-AAAA-NNNN,
--     estados draft → sent → viewed → accepted → paid, más expired y cancelled; partidas (items) y importe SIN IVA en céntimos;
--     pago único o recurrente (mes, trimestre, año); plan Empresa opcional con límites; plantilla de encargo y condiciones;
--     versión de términos y huella (content_sha256) congeladas al enviar.
--  2. Máquina de estados protegida por disparador (cualquier camino, también service_role y el propietario): solo las
--     transiciones permitidas; el contenido es inmutable en cuanto la oferta deja de ser borrador; reenviar rota el enlace.
--  3. El enlace (token de 32 bytes aleatorios en base64url) NO se guarda: solo su sha256 en hexadecimal (token_hash).
--  4. Acceso. El administrador NO lee ni escribe offers por RLS (mismo criterio que el resto de ECC): la tabla no tiene política
--     ni privilegio para anon, authenticated ni service_role. TODO pasa por funciones SECURITY DEFINER que solo ejecuta
--     service_role:
--       - admin_offer_*: exigen un administrador activo (app_private.require_admin_user) y dejan su fila en admin_audit_log en la
--         MISMA transacción (solo metadatos: nunca el correo del destinatario ni el texto de las condiciones).
--       - offer_*: las llama el servidor de la página pública /oferta/ con la clave de servicio. El destinatario nunca toca la
--         tabla: busca por sha256 del token y recibe solo los campos mínimos (offer_lookup).
--  5. offer_id en service_payments y user_plan_overrides (nulo; ON DELETE SET NULL), sin GRANT nuevo para clientes.
--
-- Mismos principios que 20261203220000_foundations.sql: RLS en todo, política restrictiva mfa_required, GRANT mínimo, SECURITY
-- DEFINER con search_path fijo y REVOKE propio. Reversión (solo sin datos): supabase/rollback/20261206110000_offers.down.sql.
-- =====================================================================

-- =====================================================================
-- 1. Validación de partidas y referencia
-- =====================================================================

-- Partidas: lista de 1 a 20 objetos {description, quantity, unit_amount_cents}, sin otras claves; enteros positivos.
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
    if (e ->> 'quantity') !~ '^[0-9]{1,3}$' or (e ->> 'unit_amount_cents') !~ '^[0-9]{1,9}$' then
      return false;
    end if;
    if (e ->> 'quantity')::integer not between 1 and 100 or (e ->> 'unit_amount_cents')::integer < 1 then
      return false;
    end if;
  end loop;
  return true;
end $$;

-- Total sin IVA de unas partidas ya validadas, en céntimos.
create or replace function app_private.offer_items_total(p jsonb) returns bigint
language sql immutable set search_path = '' as $$
  select coalesce(sum((e ->> 'quantity')::bigint * (e ->> 'unit_amount_cents')::bigint), 0)::bigint from jsonb_array_elements(p) e
$$;

-- Contador por año para la referencia ECC-O-AAAA-NNNN (la fila se bloquea al incrementar: sin duplicados en paralelo).
create table app_private.offer_counters (
  year integer primary key check (year between 2026 and 9999),
  last integer not null check (last >= 1)
);
alter table app_private.offer_counters enable row level security;
revoke all on app_private.offer_counters from public, anon, authenticated, service_role;

create or replace function app_private.next_offer_reference(p_at timestamptz) returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_year integer := extract(year from p_at at time zone 'UTC')::integer;
  v_n integer;
begin
  insert into app_private.offer_counters as c (year, last) values (v_year, 1)
  on conflict (year) do update set last = c.last + 1
  returning c.last into v_n;
  return 'ECC-O-' || v_year::text || '-' || lpad(v_n::text, 4, '0');
end $$;

-- =====================================================================
-- 2. Tabla
-- =====================================================================
create table public.offers (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check (reference ~ '^ECC-O-[0-9]{4}-[0-9]{4,}$'),
  status text not null default 'draft' check (status in ('draft', 'sent', 'viewed', 'accepted', 'paid', 'expired', 'cancelled')),

  -- A quién va. Aceptar exige el correo verificado igual a recipient_email, o ser propietario/administrador de entity_id.
  recipient_email text not null check (length(recipient_email) between 3 and 254 and recipient_email = lower(btrim(recipient_email)) and recipient_email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
  recipient_name text check (length(btrim(recipient_name)) between 1 and 120),
  -- Empresa vinculada: la fija el personal al crear o quien acepta al aceptar (debe ser propietario o administrador de ella).
  entity_id uuid references public.entities (id) on delete set null,

  -- Contenido (se congela al enviar).
  title text not null check (length(btrim(title)) between 1 and 200),
  items jsonb not null check (app_private.valid_offer_items(items)),
  amount_cents integer not null check (amount_cents between 1 and 100000000),    -- total sin IVA = suma de las partidas
  currency text not null default 'eur' check (currency = 'eur'),
  billing_interval text not null default 'one_off' check (billing_interval in ('one_off', 'month', 'quarter', 'year')),
  -- Plan Empresa opcional con límites (se aplicará como excepción de plan al aceptar el encargo; nunca antes, D-045).
  grants_plan text check (grants_plan = 'empresa'),
  plan_limits jsonb not null default '{}'::jsonb check (app_private.valid_plan_limits(plan_limits) and pg_column_size(plan_limits) <= 1024),
  engagement_template text check (engagement_template ~ '^[a-z0-9-]{1,60}$'),
  conditions text check (length(conditions) <= 8000),
  validity_days smallint not null default 30 check (validity_days between 1 and 90),
  -- Congelados al enviar (draft los tiene nulos).
  terms_version text check (terms_version ~ '^[A-Za-z0-9._-]{1,40}$'),
  content_sha256 text check (content_sha256 ~ '^[0-9a-f]{64}$'),

  -- Enlace: SOLO el sha256 (hex) del token. Reenviar lo sustituye (el enlace anterior deja de valer).
  token_hash text unique check (token_hash ~ '^[0-9a-f]{64}$'),
  send_count smallint not null default 0 check (send_count >= 0),
  sent_at timestamptz,                 -- primer envío
  last_sent_at timestamptz,            -- último envío (reenvío)
  expires_at timestamptz,              -- caducidad del ENLACE para aceptar (30 días por defecto, 90 como máximo)
  first_viewed_at timestamptz,

  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  paid_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by uuid,                   -- sin clave foránea: el rastro sobrevive a la baja del administrador
  cancel_reason text check (length(cancel_reason) <= 300),

  stripe_checkout_session_id text unique check (length(stripe_checkout_session_id) <= 255),
  stripe_subscription_id text unique check (length(stripe_subscription_id) <= 255),
  stripe_payment_intent_id text unique check (length(stripe_payment_intent_id) <= 255),

  created_by uuid not null,            -- personal; sin clave foránea (como admin_audit_log)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint offers_limits_need_plan check (grants_plan is not null or plan_limits = '{}'::jsonb),
  constraint offers_sent_fields check (
    status in ('draft', 'cancelled')
    or (token_hash is not null and sent_at is not null and last_sent_at is not null and expires_at is not null
        and terms_version is not null and content_sha256 is not null and send_count >= 1)),
  constraint offers_accepted_fields check (status not in ('accepted', 'paid') or accepted_at is not null),
  constraint offers_paid_fields check (status <> 'paid' or (paid_at is not null and stripe_checkout_session_id is not null)),
  constraint offers_cancelled_fields check (status <> 'cancelled' or cancelled_at is not null)
);
create index offers_status_idx on public.offers (status, created_at desc);
create index offers_created_idx on public.offers (created_at desc, id desc);
create index offers_email_idx on public.offers (recipient_email);
create index offers_entity_idx on public.offers (entity_id) where entity_id is not null;
create index offers_accepted_by_idx on public.offers (accepted_by) where accepted_by is not null;
create trigger offers_updated before update on public.offers for each row execute function public.set_updated_at();

-- Vínculos desde los cobros y las excepciones de plan que nacen de una oferta (nulos; sin GRANT nuevo para clientes).
alter table public.service_payments add column offer_id uuid references public.offers (id) on delete set null;
alter table public.user_plan_overrides add column offer_id uuid references public.offers (id) on delete set null;
create index service_payments_offer_idx on public.service_payments (offer_id) where offer_id is not null;
create index user_plan_overrides_offer_idx on public.user_plan_overrides (offer_id) where offer_id is not null;

-- =====================================================================
-- 3. Máquina de estados (cualquier camino de escritura)
-- =====================================================================
--   draft → sent | cancelled
--   sent → viewed | accepted | expired | cancelled      (sent → sent = reenvío: rota el enlace)
--   viewed → sent (reenvío) | accepted | expired | cancelled
--   accepted → paid | cancelled
--   paid, expired y cancelled son finales.
-- El contenido (destinatario, partidas, importe, periodicidad, plan, plantilla, condiciones, vigencia, términos y huella) no cambia
-- una vez la oferta deja de ser borrador. El enlace (token_hash, caducidad, envíos) solo cambia al enviar o reenviar, y reenviar
-- exige un hash nuevo. Aceptación, pago y cancelación solo se escriben en su propia transición.
create or replace function app_private.offers_guard() returns trigger
language plpgsql volatile set search_path = '' as $$
begin
  if new.amount_cents is distinct from app_private.offer_items_total(new.items) then
    raise exception 'offer_amount_mismatch' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'offer_transition_invalid' using errcode = 'P0001', hint = 'insert ' || new.status;
    end if;
    return new;
  end if;

  if (new.id, new.reference, new.created_by, new.created_at) is distinct from (old.id, old.reference, old.created_by, old.created_at) then
    raise exception 'offer_immutable' using errcode = 'P0001';
  end if;
  if new.status is distinct from old.status and not (
       (old.status = 'draft' and new.status in ('sent', 'cancelled'))
    or (old.status = 'sent' and new.status in ('viewed', 'accepted', 'expired', 'cancelled'))
    or (old.status = 'viewed' and new.status in ('sent', 'accepted', 'expired', 'cancelled'))
    or (old.status = 'accepted' and new.status in ('paid', 'cancelled'))) then
    raise exception 'offer_transition_invalid' using errcode = 'P0001', hint = old.status || ' -> ' || new.status;
  end if;

  if old.status <> 'draft' and
     (new.recipient_email, new.recipient_name, new.title, new.items, new.amount_cents, new.currency, new.billing_interval, new.grants_plan,
      new.plan_limits, new.engagement_template, new.conditions, new.validity_days, new.terms_version, new.content_sha256)
     is distinct from
     (old.recipient_email, old.recipient_name, old.title, old.items, old.amount_cents, old.currency, old.billing_interval, old.grants_plan,
      old.plan_limits, old.engagement_template, old.conditions, old.validity_days, old.terms_version, old.content_sha256) then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'content';
  end if;

  -- Envío y reenvío: el enlace solo cambia cuando la oferta queda en 'sent' desde draft, sent o viewed, y siempre rotando.
  if (new.token_hash, new.expires_at, new.sent_at, new.last_sent_at, new.send_count)
       is distinct from (old.token_hash, old.expires_at, old.sent_at, old.last_sent_at, old.send_count)
     and not (new.status = 'sent' and old.status in ('draft', 'sent', 'viewed') and new.send_count = old.send_count + 1) then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'link';
  end if;
  if (new.send_count is distinct from old.send_count or new.token_hash is distinct from old.token_hash)
     and (new.send_count <> old.send_count + 1 or new.token_hash is not distinct from old.token_hash) then
    raise exception 'offer_resend_must_rotate' using errcode = 'P0001';
  end if;

  -- Aceptación, pago y cancelación: solo al hacer la transición correspondiente (accepted_by puede quedar nulo por la baja de la cuenta).
  if (new.accepted_at is distinct from old.accepted_at or (new.accepted_by is distinct from old.accepted_by and new.accepted_by is not null))
     and not (new.status = 'accepted' and old.status in ('sent', 'viewed')) then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'acceptance';
  end if;
  if (new.paid_at is distinct from old.paid_at or new.stripe_subscription_id is distinct from old.stripe_subscription_id
      or new.stripe_payment_intent_id is distinct from old.stripe_payment_intent_id)
     and not (new.status = 'paid' and old.status = 'accepted') then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'payment';
  end if;
  if new.stripe_checkout_session_id is distinct from old.stripe_checkout_session_id and old.status <> 'accepted' then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'checkout';
  end if;
  if (new.cancelled_at is distinct from old.cancelled_at or new.cancelled_by is distinct from old.cancelled_by
      or new.cancel_reason is distinct from old.cancel_reason) and not (new.status = 'cancelled' and old.status <> 'cancelled') then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'cancellation';
  end if;
  return new;
end $$;
create trigger offers_guard before insert or update on public.offers for each row execute function app_private.offers_guard();

-- =====================================================================
-- 4. RLS: activada, sin políticas ni privilegios (todo por funciones de service_role)
-- =====================================================================
alter table public.offers enable row level security;
create policy mfa_required on public.offers as restrictive for all to authenticated
  using ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))
  with check ((select app_private.mfa_ok()) and (select app_private.not_anonymous()));
revoke all on public.offers from public, anon, authenticated, service_role;

-- =====================================================================
-- 5. Ayudas internas
-- =====================================================================
-- Campos que el destinatario ve (y nada más: ni token_hash, ni quién la creó, ni identificadores de Stripe). El estado es el
-- EFECTIVO: una oferta enviada cuyo enlace ya caducó sale expired aunque el barrido aún no la haya marcado.
create or replace function app_private.offer_public_json(o public.offers, p_now timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', o.id,
    'reference', o.reference,
    'status', case when o.status in ('sent', 'viewed') and o.expires_at <= p_now then 'expired' else o.status end,
    'recipient_email', o.recipient_email,
    'recipient_name', o.recipient_name,
    'title', o.title,
    'items', o.items,
    'amount_cents', o.amount_cents,
    'currency', o.currency,
    'billing_interval', o.billing_interval,
    'grants_plan', o.grants_plan,
    'plan_limits', o.plan_limits,
    'conditions', o.conditions,
    'terms_version', o.terms_version,
    'expires_at', o.expires_at,
    'sent_at', o.sent_at,
    'entity_id', o.entity_id,
    'accepted_at', o.accepted_at,
    'paid_at', o.paid_at)
$$;

-- Texto opcional de un objeto JSON: null si falta o es null; error si no es una cadena.
create or replace function app_private.offer_str(p jsonb, k text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v jsonb := p -> k;
begin
  if v is null or jsonb_typeof(v) = 'null' then
    return null;
  end if;
  if jsonb_typeof(v) <> 'string' then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = k;
  end if;
  return v #>> '{}';
end $$;

-- Aplica un objeto de campos (solo claves conocidas) sobre una fila base y devuelve la fila resultante, ya normalizada.
create or replace function app_private.offer_merge(p_base public.offers, p_data jsonb) returns public.offers
language plpgsql stable set search_path = public, pg_temp as $$
declare
  r public.offers := p_base;
  k text;
  v text;
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'offer_invalid_data' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_data) loop
    if k not in ('recipient_email', 'recipient_name', 'entity_id', 'title', 'items', 'billing_interval', 'grants_plan', 'plan_limits',
                 'engagement_template', 'conditions', 'validity_days') then
      raise exception 'offer_invalid_data' using errcode = '22023', hint = left(k, 40);
    end if;
  end loop;
  if p_data ? 'recipient_email' then r.recipient_email := lower(btrim(app_private.offer_str(p_data, 'recipient_email'))); end if;
  if p_data ? 'recipient_name' then r.recipient_name := nullif(btrim(app_private.offer_str(p_data, 'recipient_name')), ''); end if;
  if p_data ? 'title' then r.title := btrim(app_private.offer_str(p_data, 'title')); end if;
  if p_data ? 'billing_interval' then r.billing_interval := app_private.offer_str(p_data, 'billing_interval'); end if;
  if p_data ? 'grants_plan' then r.grants_plan := app_private.offer_str(p_data, 'grants_plan'); end if;
  if p_data ? 'engagement_template' then r.engagement_template := app_private.offer_str(p_data, 'engagement_template'); end if;
  if p_data ? 'conditions' then r.conditions := app_private.offer_str(p_data, 'conditions'); end if;
  if p_data ? 'entity_id' then
    v := app_private.offer_str(p_data, 'entity_id');
    if v is not null and v !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'offer_invalid_data' using errcode = '22023', hint = 'entity_id';
    end if;
    r.entity_id := v::uuid;
  end if;
  if p_data ? 'validity_days' then
    if jsonb_typeof(p_data -> 'validity_days') <> 'number' or (p_data ->> 'validity_days') !~ '^[0-9]{1,3}$' then
      raise exception 'offer_invalid_data' using errcode = '22023', hint = 'validity_days';
    end if;
    r.validity_days := (p_data ->> 'validity_days')::smallint;
  end if;
  if p_data ? 'plan_limits' then
    if jsonb_typeof(p_data -> 'plan_limits') <> 'object' then
      raise exception 'offer_invalid_data' using errcode = '22023', hint = 'plan_limits';
    end if;
    r.plan_limits := p_data -> 'plan_limits';
  end if;
  if p_data ? 'items' then
    if not app_private.valid_offer_items(p_data -> 'items') then
      raise exception 'offer_invalid_items' using errcode = '22023';
    end if;
    r.items := p_data -> 'items';
  end if;
  if r.items is not null then
    r.amount_cents := app_private.offer_items_total(r.items)::integer;
  end if;
  return r;
end $$;

-- =====================================================================
-- 6. Backoffice (solo service_role, tras requireAdmin() en el servidor; cada escritura deja su fila de auditoría)
-- =====================================================================
create or replace function public.admin_offer_create(p_admin uuid, p_admin_email text, p_data jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  base public.offers;
  r public.offers;
  v_id uuid;
  v_ref text;
begin
  perform app_private.require_admin_user(p_admin);
  base.status := 'draft';
  base.currency := 'eur';
  base.billing_interval := 'one_off';
  base.plan_limits := '{}'::jsonb;
  base.validity_days := 30;
  base.send_count := 0;
  r := app_private.offer_merge(base, p_data);
  if r.items is null then
    raise exception 'offer_invalid_items' using errcode = '22023';
  end if;
  v_ref := app_private.next_offer_reference(now());
  insert into public.offers (reference, recipient_email, recipient_name, entity_id, title, items, amount_cents, billing_interval, grants_plan,
                             plan_limits, engagement_template, conditions, validity_days, created_by)
  values (v_ref, r.recipient_email, r.recipient_name, r.entity_id, r.title, r.items, r.amount_cents, r.billing_interval, r.grants_plan,
          r.plan_limits, r.engagement_template, r.conditions, r.validity_days, p_admin)
  returning id into v_id;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'offer.create', '/admin/ofertas/', v_id::text,
          jsonb_build_object('reference', v_ref, 'amount_cents', r.amount_cents, 'billing_interval', r.billing_interval));
  return jsonb_build_object('id', v_id, 'reference', v_ref);
end $$;

create or replace function public.admin_offer_update(p_admin uuid, p_admin_email text, p_id uuid, p_data jsonb) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
  r public.offers;
begin
  perform app_private.require_admin_user(p_admin);
  select * into o from public.offers where id = p_id for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0002';
  end if;
  if o.status <> 'draft' then
    raise exception 'offer_not_editable' using errcode = 'P0001', hint = o.status;
  end if;
  r := app_private.offer_merge(o, p_data);
  update public.offers set recipient_email = r.recipient_email, recipient_name = r.recipient_name, entity_id = r.entity_id, title = r.title,
         items = r.items, amount_cents = r.amount_cents, billing_interval = r.billing_interval, grants_plan = r.grants_plan,
         plan_limits = r.plan_limits, engagement_template = r.engagement_template, conditions = r.conditions, validity_days = r.validity_days
   where id = p_id;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'offer.update', '/admin/ofertas/', p_id::text,
          jsonb_build_object('reference', o.reference, 'fields', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(p_data) k)));
end $$;

-- Envío o reenvío. El token lo genera el servidor (aleatorio, 32 bytes) y aquí solo llega su sha256. En el primer envío (draft) se
-- congelan la versión de términos y la huella del contenido; un reenvío rota el enlace y renueva la caducidad, sin tocar el contenido.
create or replace function public.admin_offer_send(p_admin uuid, p_admin_email text, p_id uuid, p_token_hash text, p_terms_version text, p_now timestamptz default null)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
  v_now timestamptz := coalesce(p_now, now());
  v_terms text;
  v_sha text;
  v_first boolean;
begin
  perform app_private.require_admin_user(p_admin);
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'token_hash';
  end if;
  select * into o from public.offers where id = p_id for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0002';
  end if;
  if o.status not in ('draft', 'sent', 'viewed') then
    raise exception 'offer_not_sendable' using errcode = 'P0001', hint = o.status;
  end if;
  v_first := o.status = 'draft';
  if v_first then
    if p_terms_version is null or p_terms_version !~ '^[A-Za-z0-9._-]{1,40}$' then
      raise exception 'offer_invalid_data' using errcode = '22023', hint = 'terms_version';
    end if;
    v_terms := p_terms_version;
    v_sha := encode(sha256(convert_to(jsonb_build_object(
      'reference', o.reference, 'recipient_email', o.recipient_email, 'title', o.title, 'items', o.items, 'amount_cents', o.amount_cents,
      'currency', o.currency, 'billing_interval', o.billing_interval, 'grants_plan', o.grants_plan, 'plan_limits', o.plan_limits,
      'engagement_template', o.engagement_template, 'conditions', o.conditions, 'validity_days', o.validity_days,
      'terms_version', v_terms)::text, 'UTF8')), 'hex');
  else
    v_terms := o.terms_version;
    v_sha := o.content_sha256;
  end if;
  update public.offers set status = 'sent', token_hash = p_token_hash, terms_version = v_terms, content_sha256 = v_sha,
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

-- Cancela una oferta que aún no está pagada. Idempotente: devuelve false si ya estaba cancelada.
create or replace function public.admin_offer_cancel(p_admin uuid, p_admin_email text, p_id uuid, p_reason text, p_now timestamptz default null) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
  v_now timestamptz := coalesce(p_now, now());
begin
  perform app_private.require_admin_user(p_admin);
  select * into o from public.offers where id = p_id for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0002';
  end if;
  if o.status = 'cancelled' then
    return false;
  end if;
  if o.status not in ('draft', 'sent', 'viewed', 'accepted') then
    raise exception 'offer_not_cancellable' using errcode = 'P0001', hint = o.status;
  end if;
  update public.offers set status = 'cancelled', cancelled_at = v_now, cancelled_by = p_admin, cancel_reason = nullif(left(btrim(p_reason), 300), '')
   where id = p_id;
  -- Solo metadatos: nunca el texto del motivo.
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'offer.cancel', '/admin/ofertas/', p_id::text,
          jsonb_build_object('reference', o.reference, 'from', o.status, 'reason_chars', coalesce(length(btrim(p_reason)), 0)));
  return true;
end $$;

-- Lista (paginación por clave, sin OFFSET). `status` es el almacenado; `effective_status` el que vería el destinatario.
create or replace function public.admin_offer_list(
  p_status text default null, p_search text default null, p_after_created timestamptz default null, p_after_id uuid default null,
  p_limit integer default 50, p_now timestamptz default null
) returns table (
  id uuid, reference text, status text, effective_status text, recipient_email text, title text, amount_cents integer, billing_interval text,
  grants_plan text, sent_at timestamptz, expires_at timestamptz, created_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_search text := nullif(lower(left(btrim(coalesce(p_search, '')), 100)), '');
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 201);
begin
  perform app_private.require_service_role();
  if p_status is not null and p_status not in ('draft', 'sent', 'viewed', 'accepted', 'paid', 'expired', 'cancelled') then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'status';
  end if;
  return query
  select o.id, o.reference, o.status,
         case when o.status in ('sent', 'viewed') and o.expires_at <= v_now then 'expired' else o.status end,
         o.recipient_email, o.title, o.amount_cents, o.billing_interval, o.grants_plan, o.sent_at, o.expires_at, o.created_at
    from public.offers o
   where (p_status is null or o.status = p_status)
     and (v_search is null or position(v_search in lower(o.recipient_email)) > 0 or position(v_search in lower(o.reference)) > 0
          or position(v_search in lower(o.title)) > 0)
     and (p_after_created is null or (o.created_at, o.id) < (p_after_created, coalesce(p_after_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
   order by o.created_at desc, o.id desc
   limit v_limit;
end $$;

-- Ficha completa para el administrador (sin token_hash: solo si hay enlace vigente). Contiene datos personales, así que la lectura
-- queda auditada.
create or replace function public.admin_offer_detail(p_admin uuid, p_admin_email text, p_id uuid, p_now timestamptz default null) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
  v_now timestamptz := coalesce(p_now, now());
  v jsonb;
begin
  perform app_private.require_admin_user(p_admin);
  select * into o from public.offers where id = p_id;
  if not found then
    return null;
  end if;
  v := app_private.offer_public_json(o, v_now) || jsonb_build_object(
    'stored_status', o.status, 'engagement_template', o.engagement_template, 'validity_days', o.validity_days,
    'content_sha256', o.content_sha256, 'send_count', o.send_count, 'last_sent_at', o.last_sent_at, 'first_viewed_at', o.first_viewed_at,
    'accepted_by', o.accepted_by, 'accepted_by_email', (select u.email from auth.users u where u.id = o.accepted_by),
    'cancelled_at', o.cancelled_at, 'cancelled_by', o.cancelled_by, 'has_link', o.token_hash is not null,
    'stripe_checkout_session_id', o.stripe_checkout_session_id, 'stripe_subscription_id', o.stripe_subscription_id,
    'stripe_payment_intent_id', o.stripe_payment_intent_id, 'created_by', o.created_by, 'created_at', o.created_at,
    'updated_at', o.updated_at);
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'offer.detail', '/admin/ofertas/', p_id::text, jsonb_build_object('reference', o.reference));
  return v;
end $$;

-- Barrido de caducidad (cron): sent y viewed con el enlace vencido pasan a expired. Una oferta ya aceptada no caduca por esta vía
-- (la vigencia es para aceptar); solo el personal la cancela. Deja una fila de auditoría del sistema (admin_id nulo = todo ceros).
create or replace function public.offers_expire_due(p_now timestamptz default null) returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_n integer;
begin
  perform app_private.require_service_role();
  update public.offers set status = 'expired' where status in ('sent', 'viewed') and expires_at <= v_now;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    insert into public.admin_audit_log (admin_id, action, path, meta)
    values ('00000000-0000-0000-0000-000000000000', 'offer.expire_sweep', '/api/cron/housekeeping/', jsonb_build_object('expired', v_n));
  end if;
  return v_n;
end $$;

-- =====================================================================
-- 7. Servidor de la página pública (solo service_role). El destinatario nunca toca la tabla.
-- =====================================================================
create or replace function app_private.require_token_hash(p text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p !~ '^[0-9a-f]{64}$' then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'token_hash';
  end if;
end $$;

-- Búsqueda por sha256 del token: campos mínimos y estado efectivo. null si no existe (misma respuesta para «no existe» que para
-- un hash mal formado: no se distingue). No escribe nada.
create or replace function public.offer_lookup(p_token_hash text, p_now timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
begin
  perform app_private.require_service_role();
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select * into o from public.offers where token_hash = p_token_hash and status <> 'draft';
  if not found then
    return null;
  end if;
  return app_private.offer_public_json(o, coalesce(p_now, now()));
end $$;

-- «Vista»: la marca el POST del navegador, no el GET (los escáneres de correo abren enlaces). Solo sent → viewed y una sola vez.
create or replace function public.offer_mark_viewed(p_token_hash text, p_now timestamptz default null) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
  v_now timestamptz := coalesce(p_now, now());
begin
  perform app_private.require_service_role();
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select * into o from public.offers where token_hash = p_token_hash and status <> 'draft' for update;
  if not found then
    return null;
  end if;
  if o.status = 'sent' and o.expires_at > v_now then
    update public.offers set status = 'viewed', first_viewed_at = coalesce(first_viewed_at, v_now) where id = o.id returning * into o;
  end if;
  return app_private.offer_public_json(o, v_now);
end $$;

-- Aceptación: un solo uso (bloqueo de fila), con enlace vigente, por una cuenta con el correo VERIFICADO igual al del destinatario o
-- propietaria/administradora de la empresa de la oferta. p_entity (opcional) es la empresa de quien acepta. Repetir con la misma
-- cuenta devuelve la oferta sin cambios; otra cuenta recibe offer_not_available. NO activa nada (D-045): el plan y el encargo los
-- decide el personal.
create or replace function public.offer_accept(p_token_hash text, p_user uuid, p_entity uuid default null, p_now timestamptz default null) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
  v_now timestamptz := coalesce(p_now, now());
  v_email text;
  v_confirmed timestamptz;
  v_entity uuid;
begin
  perform app_private.require_service_role();
  if p_user is null then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'user';
  end if;
  perform app_private.require_token_hash(p_token_hash);
  select * into o from public.offers where token_hash = p_token_hash and status <> 'draft' for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0002';
  end if;
  if o.status = 'accepted' and o.accepted_by = p_user then
    return app_private.offer_public_json(o, v_now);
  end if;
  if o.status not in ('sent', 'viewed') or o.expires_at <= v_now then
    raise exception 'offer_not_available' using errcode = 'P0001', hint = case when o.status in ('sent', 'viewed') then 'expired' else o.status end;
  end if;
  select lower(u.email), u.email_confirmed_at into v_email, v_confirmed
    from auth.users u join public.profiles p on p.id = u.id where u.id = p_user;
  if v_email is null or v_confirmed is null then
    raise exception 'offer_email_mismatch' using errcode = 'P0001', hint = 'unverified';
  end if;
  if p_entity is not null and not exists (
       select 1 from public.entity_members m where m.entity_id = p_entity and m.user_id = p_user and m.role in ('owner', 'admin')) then
    raise exception 'offer_entity_forbidden' using errcode = 'P0001';
  end if;
  if o.entity_id is not null and p_entity is not null and o.entity_id <> p_entity then
    raise exception 'offer_entity_forbidden' using errcode = 'P0001', hint = 'other entity';
  end if;
  v_entity := coalesce(o.entity_id, p_entity);
  if v_email <> o.recipient_email and not (
       o.entity_id is not null and exists (
         select 1 from public.entity_members m where m.entity_id = o.entity_id and m.user_id = p_user and m.role in ('owner', 'admin'))) then
    raise exception 'offer_email_mismatch' using errcode = 'P0001';
  end if;
  update public.offers set status = 'accepted', accepted_at = v_now, accepted_by = p_user, entity_id = v_entity,
         first_viewed_at = coalesce(first_viewed_at, v_now)
   where id = o.id returning * into o;
  return app_private.offer_public_json(o, v_now);
end $$;

-- Datos para abrir el Checkout: solo de una oferta ACEPTADA por este usuario (otro id, otro usuario o otro estado = null). El
-- importe sale de aquí, nunca del cliente.
create or replace function public.offer_checkout_data(p_id uuid, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
begin
  perform app_private.require_service_role();
  select * into o from public.offers where id = p_id and status = 'accepted' and accepted_by = p_user;
  if not found then
    return null;
  end if;
  return jsonb_build_object('id', o.id, 'reference', o.reference, 'status', o.status, 'title', o.title, 'items', o.items,
                            'amount_cents', o.amount_cents, 'currency', o.currency, 'billing_interval', o.billing_interval,
                            'terms_version', o.terms_version, 'entity_id', o.entity_id, 'grants_plan', o.grants_plan,
                            'stripe_checkout_session_id', o.stripe_checkout_session_id);
end $$;

-- Guarda la sesión de Checkout (comparar y cambiar): solo si la oferta sigue aceptada y apunta a la sesión que leímos.
create or replace function public.offer_set_checkout_session(p_id uuid, p_session_id text, p_previous text) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_n integer;
begin
  perform app_private.require_service_role();
  if p_session_id is null or p_session_id !~ '^cs_[A-Za-z0-9_]{1,250}$' then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'session';
  end if;
  update public.offers set stripe_checkout_session_id = p_session_id
   where id = p_id and status = 'accepted' and stripe_checkout_session_id is not distinct from p_previous;
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

-- Pago confirmado por el webhook firmado. accepted → paid, idempotente (devuelve 'already_paid' si ya constaba con la misma
-- sesión). La sesión debe ser la guardada. Una oferta cancelada o sin aceptar no se marca pagada: offer_not_payable (el webhook
-- decide la devolución). Pagar NO activa el encargo ni el plan (D-045).
create or replace function public.offer_mark_paid(p_id uuid, p_session_id text, p_subscription_id text default null, p_payment_intent_id text default null, p_now timestamptz default null)
returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
  v_now timestamptz := coalesce(p_now, now());
begin
  perform app_private.require_service_role();
  select * into o from public.offers where id = p_id for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0002';
  end if;
  if o.stripe_checkout_session_id is distinct from p_session_id then
    raise exception 'offer_session_mismatch' using errcode = 'P0001';
  end if;
  if o.status = 'paid' then
    return 'already_paid';
  end if;
  if o.status <> 'accepted' then
    raise exception 'offer_not_payable' using errcode = 'P0001', hint = o.status;
  end if;
  update public.offers set status = 'paid', paid_at = v_now, stripe_subscription_id = p_subscription_id, stripe_payment_intent_id = p_payment_intent_id
   where id = p_id;
  return 'paid';
end $$;

-- =====================================================================
-- 8. GRANT mínimo: solo service_role ejecuta las funciones públicas; las de app_private no se conceden a nadie
-- =====================================================================
revoke all on function app_private.valid_offer_items(jsonb), app_private.offer_items_total(jsonb), app_private.next_offer_reference(timestamptz),
  app_private.offers_guard(), app_private.offer_public_json(public.offers, timestamptz), app_private.offer_str(jsonb, text),
  app_private.offer_merge(public.offers, jsonb), app_private.require_token_hash(text) from public, anon, authenticated;

revoke all on function
  public.admin_offer_create(uuid, text, jsonb), public.admin_offer_update(uuid, text, uuid, jsonb),
  public.admin_offer_send(uuid, text, uuid, text, text, timestamptz), public.admin_offer_cancel(uuid, text, uuid, text, timestamptz),
  public.admin_offer_list(text, text, timestamptz, uuid, integer, timestamptz), public.admin_offer_detail(uuid, text, uuid, timestamptz),
  public.offers_expire_due(timestamptz), public.offer_lookup(text, timestamptz), public.offer_mark_viewed(text, timestamptz),
  public.offer_accept(text, uuid, uuid, timestamptz), public.offer_checkout_data(uuid, uuid),
  public.offer_set_checkout_session(uuid, text, text), public.offer_mark_paid(uuid, text, text, text, timestamptz)
  from public, anon, authenticated;

grant execute on function
  public.admin_offer_create(uuid, text, jsonb), public.admin_offer_update(uuid, text, uuid, jsonb),
  public.admin_offer_send(uuid, text, uuid, text, text, timestamptz), public.admin_offer_cancel(uuid, text, uuid, text, timestamptz),
  public.admin_offer_list(text, text, timestamptz, uuid, integer, timestamptz), public.admin_offer_detail(uuid, text, uuid, timestamptz),
  public.offers_expire_due(timestamptz), public.offer_lookup(text, timestamptz), public.offer_mark_viewed(text, timestamptz),
  public.offer_accept(text, uuid, uuid, timestamptz), public.offer_checkout_data(uuid, uuid),
  public.offer_set_checkout_session(uuid, text, text), public.offer_mark_paid(uuid, text, text, text, timestamptz)
  to service_role;
