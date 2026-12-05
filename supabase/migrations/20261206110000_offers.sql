-- =====================================================================
-- European Commerce Compliance · ofertas personalizadas (unidad OFFERS, subunidad O1; docs/LAUNCH-PLAN.md §2.1, docs/OFFERS.md)
--
-- NO aplicada en ningún proyecto. EXIGE las migraciones de cimientos (staff, admin_audit_log, require_service_role), dominio
-- (entities, service_payments) y cobro (valid_plan_limits, user_plan_overrides, require_admin_user) aplicadas antes.
--
-- Qué hace:
--  1. public.offers: la oferta que el personal prepara y envía a una persona o empresa concreta. Referencia ECC-O-AAAA-NNNN,
--     estados draft → sent → viewed → accepted → paid (→ declined → refunded), más expired y cancelled; partidas (items) e importe
--     SIN IVA en céntimos; pago único o recurrente (mes, trimestre, año); plan Empresa opcional con límites; plantilla de encargo y
--     condiciones; versión de términos y huella (content_sha256) congeladas al enviar.
--  2. Máquina de estados protegida por disparador (cualquier camino, también el propietario): solo las transiciones permitidas; el
--     contenido es inmutable en cuanto la oferta deja de ser borrador; reenviar rota el enlace; entidad, primera visita, sesión de
--     Checkout, aceptación, pago, rechazo, devolución y cancelación solo cambian en su propia transición.
--  3. El enlace (token de 32 bytes aleatorios en base64url) NO se guarda: solo su sha256 en hexadecimal (token_hash).
--  4. Acceso. El administrador NO lee ni escribe offers por RLS (mismo criterio que el resto de ECC): la tabla no tiene política
--     ni privilegio para anon, authenticated ni service_role. TODO pasa por funciones SECURITY DEFINER que solo ejecuta
--     service_role:
--       - admin_offer_*: exigen un administrador activo (app_private.require_admin_user) y dejan su fila en admin_audit_log en la
--         MISMA transacción (solo metadatos: nunca el correo del destinatario ni el texto de condiciones o motivos). Hasta el
--         listado queda auditado.
--       - offer_*: las llama el servidor de la página pública /oferta/ y el webhook con la clave de servicio. El destinatario nunca
--         toca la tabla: busca por sha256 del token y recibe solo los campos mínimos (correo enmascarado; en estados finales,
--         solo referencia y estado).
--  5. Reloj: NINGUNA función acepta una hora del llamante; todo usa now() de la base (una llamada con una hora falsa no puede
--     aceptar una oferta caducada ni adelantar o atrasar plazos).
--  6. Sesiones de Checkout (app_private.offer_sessions): historial de TODAS las sesiones abiertas para una oferta y su estado, para
--     reconocer un pago de una sesión antigua, no sustituir una sesión ya completada y marcar un segundo pago para devolución.
--  7. Privacidad: anonimización auditada (offers_purge_due, admin_offer_anonymise) solo en estados finales; las pagadas, declinadas
--     y devueltas solo tras el plazo de conservación (app_private.offer_paid_retention_days: 2190 días = 6 años, PROVISIONAL a la
--     espera de la decisión del propietario y del letrado; las caducadas y canceladas, 90 días, también provisional).
--  8. offer_id en service_payments y user_plan_overrides (nulo; ON DELETE SET NULL), sin GRANT nuevo para clientes.
--  9. Correos: el correo del destinatario se normaliza y se compara con lower(x collate "C") (solo ASCII): U+212A (signo Kelvin) y
--     similares no se pliegan a «k».
--
-- Mismos principios que 20261203220000_foundations.sql: RLS en todo, política restrictiva mfa_required, GRANT mínimo, SECURITY
-- DEFINER con search_path fijo y REVOKE propio. Reversión (solo sin datos): supabase/rollback/20261206110000_offers.down.sql.
-- =====================================================================

-- =====================================================================
-- 1. Validación de partidas, plazos y referencia
-- =====================================================================

-- Partidas: lista de 1 a 20 objetos {description, quantity, unit_amount_cents}, sin otras claves; enteros positivos (importe
-- unitario hasta 99.999.999 céntimos; el total de la oferta, hasta 100.000.000, se comprueba aparte).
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

-- Total sin IVA de unas partidas ya validadas, en céntimos.
create or replace function app_private.offer_items_total(p jsonb) returns bigint
language sql immutable set search_path = '' as $$
  select coalesce(sum((e ->> 'quantity')::bigint * (e ->> 'unit_amount_cents')::bigint), 0)::bigint from jsonb_array_elements(p) e
$$;

-- Plazos de conservación: PROVISIONALES, a la espera de la decisión del propietario y del letrado (LAUNCH-PLAN §6). Un único sitio.
create or replace function app_private.offer_unpaid_retention_days() returns integer
language sql immutable set search_path = '' as $$ select 90 $$;
create or replace function app_private.offer_paid_retention_days() returns integer
language sql immutable set search_path = '' as $$ select 2190 $$;
-- Cancelación automática (también PROVISIONAL): una oferta aceptada sin pagar a los 14 días y un borrador sin enviar a los 90. Las canceladas
-- siguen después el plazo de las no pagadas (90 días) y se anonimizan.
create or replace function app_private.offer_accepted_unpaid_days() returns integer
language sql immutable set search_path = '' as $$ select 14 $$;
create or replace function app_private.offer_draft_stale_days() returns integer
language sql immutable set search_path = '' as $$ select 90 $$;

-- Partidas con el texto borrado (anonimización): se conservan cantidades e importes (el total debe seguir cuadrando).
create or replace function app_private.offer_items_erased(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('description', '[erased]', 'quantity', t.e -> 'quantity', 'unit_amount_cents', t.e -> 'unit_amount_cents') order by t.ord), '[]'::jsonb)
    from jsonb_array_elements(p) with ordinality as t(e, ord)
$$;

-- Correo normalizado: recortado y en minúsculas SOLO ASCII (collate "C"): el signo Kelvin (U+212A) o la I con punto (U+0130) no se
-- pliegan a letras ASCII, así que no pueden hacerse pasar por otra dirección.
create or replace function app_private.norm_email(p text) returns text
language sql immutable set search_path = '' as $$ select lower(btrim(p) collate "C") $$;

-- «a***@dominio»: lo único del correo que ve quien solo tiene el enlace.
create or replace function app_private.mask_email(p text) returns text
language sql immutable set search_path = '' as $$
  select left(split_part(p, '@', 1), 1) || '***@' || split_part(p, '@', 2)
$$;

-- Contador por año para la referencia ECC-O-AAAA-NNNN (la fila se bloquea al incrementar: sin duplicados en paralelo). La referencia
-- es correlativa y NO es un secreto: nada se busca ni se autoriza por ella (el acceso es el token de 256 bits).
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
  status text not null default 'draft' check (status in ('draft', 'sent', 'viewed', 'accepted', 'paid', 'declined', 'refunded', 'expired', 'cancelled')),

  -- A quién va. Aceptar exige el correo verificado igual a recipient_email, o ser propietario/administrador de entity_id.
  recipient_email text not null check (length(recipient_email) between 3 and 254 and recipient_email = app_private.norm_email(recipient_email) and recipient_email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
  recipient_name text check (length(btrim(recipient_name)) between 1 and 120),
  -- Empresa vinculada: la fija el personal en el borrador o quien acepta al aceptar (debe ser propietario o administrador de ella).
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
  content_salt text check (content_salt ~ '^[0-9a-f]{32}$'),   -- sal por oferta de la huella; se anula al anonimizar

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
  -- ECC rechaza el encargo tras el pago (D-045): se devuelve el importe íntegro (declined → refunded).
  declined_at timestamptz,
  declined_by uuid,
  decline_reason text check (length(decline_reason) <= 300),
  refunded_at timestamptz,
  stripe_refund_id text check (stripe_refund_id ~ '^re_[A-Za-z0-9]{1,200}$'),
  cancelled_at timestamptz,
  cancelled_by uuid,                   -- sin clave foránea: el rastro sobrevive a la baja del administrador
  cancel_reason text check (length(cancel_reason) <= 300),

  stripe_checkout_session_id text unique check (length(stripe_checkout_session_id) <= 255),
  stripe_subscription_id text unique check (length(stripe_subscription_id) <= 255),
  stripe_payment_intent_id text unique check (length(stripe_payment_intent_id) <= 255),

  anonymised_at timestamptz,           -- correo, nombre y textos libres borrados (offers_purge_due, admin_offer_anonymise)

  -- Baja de la suscripción de la oferta iniciada por el personal (admin_offer_mark_subscription_cancel), anotada ANTES de cancelar en Stripe:
  -- el webhook distingue así esa baja de una hecha por el cliente (docs/OFFERS.md, O3.9).
  sub_cancel_at timestamptz,
  sub_cancel_by uuid,                  -- personal; sin clave foránea (como created_by)

  created_by uuid not null,            -- personal; sin clave foránea (como admin_audit_log)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint offers_limits_need_plan check (grants_plan is not null or plan_limits = '{}'::jsonb),
  constraint offers_sent_fields check (
    status in ('draft', 'cancelled')
    or (token_hash is not null and sent_at is not null and last_sent_at is not null and expires_at is not null
        and terms_version is not null and content_sha256 is not null and send_count >= 1
        and (content_salt is not null or anonymised_at is not null))),
  constraint offers_accepted_fields check (status not in ('accepted', 'paid', 'declined', 'refunded') or accepted_at is not null),
  constraint offers_paid_fields check (status not in ('paid', 'declined', 'refunded') or (paid_at is not null and stripe_checkout_session_id is not null)),
  constraint offers_declined_fields check (status <> 'declined' or declined_at is not null),
  constraint offers_refunded_fields check (status <> 'refunded' or (refunded_at is not null and stripe_refund_id is not null)),
  constraint offers_cancelled_fields check (status <> 'cancelled' or cancelled_at is not null),
  constraint offers_sub_cancel_fields check ((sub_cancel_at is null) = (sub_cancel_by is null))
);
create index offers_status_idx on public.offers (status, created_at desc);
create index offers_created_idx on public.offers (created_at desc, id desc);
create index offers_email_idx on public.offers (recipient_email);
create index offers_entity_idx on public.offers (entity_id) where entity_id is not null;
create index offers_accepted_by_idx on public.offers (accepted_by) where accepted_by is not null;
create trigger offers_updated before update on public.offers for each row execute function public.set_updated_at();

-- Historial de sesiones de Checkout de cada oferta (todas las que se abrieron). Una sesión antigua puede pagarse después de que otra la
-- sustituyera; con este historial el webhook la reconoce, y una sesión completada impide abrir otra (la regla de reusableSession de U7).
create table app_private.offer_sessions (
  session_id text primary key check (session_id ~ '^cs_(test|live)_[A-Za-z0-9]{1,200}$'),
  offer_id uuid not null references public.offers (id) on delete cascade,
  state text not null default 'open' check (state in ('open', 'completed', 'expired', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index offer_sessions_offer_idx on app_private.offer_sessions (offer_id);
create trigger offer_sessions_updated before update on app_private.offer_sessions for each row execute function public.set_updated_at();
alter table app_private.offer_sessions enable row level security;
revoke all on app_private.offer_sessions from public, anon, authenticated, service_role;

-- Devoluciones de Stripe vistas por el webhook (todas: del cobro de la oferta y de cobros duplicados o no válidos). Solo la devolución
-- TOTAL del PaymentIntent registrado de la oferta cierra la oferta; las demás quedan aquí sin cambiar su estado.
create table app_private.offer_refunds (
  refund_id text primary key check (refund_id ~ '^re_[A-Za-z0-9]{1,200}$'),
  offer_id uuid not null references public.offers (id) on delete cascade,
  payment_intent_id text not null check (payment_intent_id ~ '^pi_[A-Za-z0-9]{1,200}$'),
  full_refund boolean not null,
  created_at timestamptz not null default now()
);
create index offer_refunds_offer_idx on app_private.offer_refunds (offer_id);
create index offer_refunds_pi_idx on app_private.offer_refunds (payment_intent_id);
alter table app_private.offer_refunds enable row level security;
revoke all on app_private.offer_refunds from public, anon, authenticated, service_role;

-- Vínculos desde los cobros y las excepciones de plan que nacen de una oferta (nulos; sin GRANT nuevo para clientes).
alter table public.service_payments add column offer_id uuid references public.offers (id) on delete set null;
alter table public.user_plan_overrides add column offer_id uuid references public.offers (id) on delete set null;
create index service_payments_offer_idx on public.service_payments (offer_id) where offer_id is not null;
create index user_plan_overrides_offer_idx on public.user_plan_overrides (offer_id) where offer_id is not null;

-- ¿Se puede anonimizar? Estados finales sin dinero (expired, cancelled): siempre. Con dinero (paid, declined, refunded): solo pasado
-- el plazo de conservación. Nunca dos veces.
create or replace function app_private.offer_erasable(o public.offers) returns boolean
language sql stable set search_path = '' as $$
  select o.anonymised_at is null and (
    o.status in ('expired', 'cancelled')
    or (o.status in ('paid', 'declined', 'refunded')
        and coalesce(o.refunded_at, o.paid_at) <= now() - make_interval(days => app_private.offer_paid_retention_days())))
$$;

-- =====================================================================
-- 3. Máquina de estados (cualquier camino de escritura)
-- =====================================================================
--   draft → sent | cancelled
--   sent → viewed | accepted | expired | cancelled      (sent → sent = reenvío: rota el enlace)
--   viewed → sent (reenvío) | accepted | expired | cancelled
--   accepted → paid | cancelled
--   paid → declined | refunded
--   declined → refunded
--   refunded, expired y cancelled son finales.
-- El contenido (destinatario, partidas, importe, periodicidad, plan, plantilla, condiciones, vigencia, términos y huella) no cambia
-- una vez la oferta deja de ser borrador (salvo la anonimización de correo, nombre y condiciones, solo en estados finales). El enlace
-- (token_hash, caducidad, envíos) solo cambia al enviar o reenviar, y TODA entrada en «sent» rota el hash y suma un envío. La
-- entidad solo se fija al aceptar; la primera visita no se reescribe; la sesión de Checkout solo cambia con la oferta aceptada y
-- nunca en la misma sentencia que un cambio de estado; aceptación, pago, rechazo, devolución y cancelación, solo en su transición.
create or replace function app_private.offers_guard() returns trigger
language plpgsql volatile set search_path = '' as $$
declare
  v_erase boolean := false;
  v_to_sent boolean;
  v_moved boolean;
begin
  if new.amount_cents is distinct from app_private.offer_items_total(new.items) then
    raise exception 'offer_amount_mismatch' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' then
    -- Una oferta nace como borrador LIMPIO: ningún campo de enlace, aceptación, pago, rechazo, devolución, cancelación, Stripe ni borrado.
    if new.status <> 'draft' or new.send_count <> 0 or num_nonnulls(
         new.token_hash, new.sent_at, new.last_sent_at, new.expires_at, new.first_viewed_at, new.terms_version, new.content_sha256, new.content_salt,
         new.accepted_at, new.accepted_by, new.paid_at, new.declined_at, new.declined_by, new.decline_reason, new.refunded_at, new.stripe_refund_id,
         new.cancelled_at, new.cancelled_by, new.cancel_reason, new.stripe_checkout_session_id, new.stripe_subscription_id,
         new.stripe_payment_intent_id, new.anonymised_at, new.sub_cancel_at, new.sub_cancel_by) > 0 then
      raise exception 'offer_transition_invalid' using errcode = 'P0001', hint = 'insert ' || new.status;
    end if;
    return new;
  end if;

  if (new.id, new.reference, new.created_by, new.created_at) is distinct from (old.id, old.reference, old.created_by, old.created_at) then
    raise exception 'offer_immutable' using errcode = 'P0001';
  end if;
  v_moved := new.status is distinct from old.status;
  if v_moved and not (
       (old.status = 'draft' and new.status in ('sent', 'cancelled'))
    or (old.status = 'sent' and new.status in ('viewed', 'accepted', 'expired', 'cancelled'))
    or (old.status = 'viewed' and new.status in ('sent', 'accepted', 'expired', 'cancelled'))
    or (old.status = 'accepted' and new.status in ('paid', 'cancelled'))
    or (old.status = 'paid' and new.status in ('declined', 'refunded'))
    or (old.status = 'declined' and new.status = 'refunded')) then
    raise exception 'offer_transition_invalid' using errcode = 'P0001', hint = old.status || ' -> ' || new.status;
  end if;
  -- Solo caduca una oferta cuyo enlace ya venció.
  if v_moved and new.status = 'expired' and (old.expires_at is null or old.expires_at > now()) then
    raise exception 'offer_transition_invalid' using errcode = 'P0001', hint = old.status || ' -> expired before expiry';
  end if;

  -- Anonimización: solo en estados finales (o con dinero tras el plazo), con la forma exacta del borrado (correo-marcador; nombre,
  -- condiciones, motivos, cuenta y sal nulos; título y texto de las partidas sustituidos) y sin otro cambio de estado.
  if new.anonymised_at is distinct from old.anonymised_at then
    if old.anonymised_at is not null or new.anonymised_at is null or v_moved or not app_private.offer_erasable(old)
       or new.recipient_name is not null or new.conditions is not null or new.accepted_by is not null
       or new.cancel_reason is not null or new.decline_reason is not null or new.content_salt is not null
       or new.title is distinct from '[erased]' or new.items is distinct from app_private.offer_items_erased(old.items)
       or new.recipient_email is distinct from 'erased+' || old.id::text || '@invalid.invalid' then
      raise exception 'offer_immutable' using errcode = 'P0001', hint = 'anonymisation';
    end if;
    v_erase := true;
  end if;

  if old.status <> 'draft' and
     (new.amount_cents, new.currency, new.billing_interval, new.grants_plan, new.plan_limits,
      new.engagement_template, new.validity_days, new.terms_version, new.content_sha256)
     is distinct from
     (old.amount_cents, old.currency, old.billing_interval, old.grants_plan, old.plan_limits,
      old.engagement_template, old.validity_days, old.terms_version, old.content_sha256) then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'content';
  end if;
  if old.status <> 'draft' and not v_erase and
     (new.title, new.items, new.content_salt, new.recipient_email, new.recipient_name, new.conditions)
     is distinct from (old.title, old.items, old.content_salt, old.recipient_email, old.recipient_name, old.conditions) then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'content';
  end if;

  -- Envío y reenvío: el enlace solo cambia cuando la oferta queda en 'sent' desde draft, sent o viewed, y siempre rotando; la nueva
  -- caducidad cae entre ahora y la vigencia de la oferta.
  v_to_sent := new.status = 'sent' and old.status in ('draft', 'sent', 'viewed');
  if (new.token_hash, new.expires_at, new.sent_at, new.last_sent_at, new.send_count)
       is distinct from (old.token_hash, old.expires_at, old.sent_at, old.last_sent_at, old.send_count)
     and not (v_to_sent and new.send_count = old.send_count + 1) then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'link';
  end if;
  if v_to_sent and new.send_count = old.send_count + 1
     and (new.expires_at is null or new.expires_at <= now() or new.expires_at > now() + make_interval(days => new.validity_days) + interval '1 minute') then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'expiry';
  end if;
  if (new.send_count is distinct from old.send_count or new.token_hash is distinct from old.token_hash
      or (new.status = 'sent' and old.status <> 'sent'))
     and (new.send_count <> old.send_count + 1 or new.token_hash is not distinct from old.token_hash) then
    raise exception 'offer_resend_must_rotate' using errcode = 'P0001';
  end if;

  -- Empresa: solo se fija al aceptar (o se anula si se borra la empresa). La primera visita no se reescribe.
  if new.entity_id is distinct from old.entity_id and new.entity_id is not null
     and not (new.status = 'accepted' and old.status in ('sent', 'viewed')) then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'entity';
  end if;
  if new.first_viewed_at is distinct from old.first_viewed_at and old.first_viewed_at is not null then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'first_viewed_at';
  end if;
  if new.first_viewed_at is distinct from old.first_viewed_at and old.status not in ('sent', 'viewed') then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'first_viewed_at';
  end if;

  -- Aceptación, pago, rechazo, devolución y cancelación: solo al hacer la transición correspondiente (accepted_by puede quedar nulo
  -- por la baja de la cuenta o por la anonimización; los motivos, por la anonimización). El PaymentIntent de una oferta recurrente
  -- (la primera factura) puede enlazarse después, una sola vez (nulo → valor), sin cambiar nada más.
  if (new.accepted_at is distinct from old.accepted_at or (new.accepted_by is distinct from old.accepted_by and new.accepted_by is not null))
     and not (new.status = 'accepted' and old.status in ('sent', 'viewed')) then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'acceptance';
  end if;
  if (new.paid_at is distinct from old.paid_at or new.stripe_subscription_id is distinct from old.stripe_subscription_id
      or new.stripe_payment_intent_id is distinct from old.stripe_payment_intent_id)
     and not (new.status = 'paid' and old.status = 'accepted')
     and not (new.status = old.status and old.status in ('paid', 'declined') and old.stripe_payment_intent_id is null
              and new.stripe_payment_intent_id is not null and new.paid_at is not distinct from old.paid_at
              and new.stripe_subscription_id is not distinct from old.stripe_subscription_id) then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'payment';
  end if;
  if ((new.declined_at, new.declined_by) is distinct from (old.declined_at, old.declined_by)
      or (new.decline_reason is distinct from old.decline_reason and not (v_erase and new.decline_reason is null)))
     and not (new.status = 'declined' and old.status = 'paid') then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'decline';
  end if;
  if (new.refunded_at is distinct from old.refunded_at or new.stripe_refund_id is distinct from old.stripe_refund_id)
     and not (new.status = 'refunded' and old.status in ('paid', 'declined')) then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'refund';
  end if;
  if ((new.cancelled_at, new.cancelled_by) is distinct from (old.cancelled_at, old.cancelled_by)
      or (new.cancel_reason is distinct from old.cancel_reason and not (v_erase and new.cancel_reason is null)))
     and not (new.status = 'cancelled' and old.status <> 'cancelled') then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'cancellation';
  end if;

  -- Marca de baja de la suscripción por el personal: una sola vez (nulo → valor, los dos campos), con la oferta ya con dinero y
  -- suscripción, y sin otro cambio de estado.
  if (new.sub_cancel_at, new.sub_cancel_by) is distinct from (old.sub_cancel_at, old.sub_cancel_by)
     and not (old.sub_cancel_at is null and old.sub_cancel_by is null and new.sub_cancel_at is not null and new.sub_cancel_by is not null
              and not v_moved and old.status in ('paid', 'declined', 'refunded') and old.stripe_subscription_id is not null) then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'sub_cancel';
  end if;

  -- Sesión de Checkout: solo con la oferta aceptada (la fija el servidor) y nunca junto a un cambio de estado.
  if new.stripe_checkout_session_id is distinct from old.stripe_checkout_session_id and (old.status <> 'accepted' or v_moved) then
    raise exception 'offer_immutable' using errcode = 'P0001', hint = 'checkout';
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
-- Lo que ve quien tiene el enlace: estado EFECTIVO (una oferta con el enlace vencido sale expired aunque el barrido aún no la marcara);
-- en estados finales o con dinero (paid, declined, refunded, expired, cancelled) SOLO referencia y estado; en el resto, el contenido
-- con el correo enmascarado y sin la empresa vinculada (el correo completo, para precargar el alta, lo da offer_recipient_email al
-- servidor).
create or replace function app_private.offer_public_json(o public.offers) returns jsonb
language sql stable set search_path = '' as $$
  select case
    when (case when o.status in ('sent', 'viewed') and o.expires_at <= now() then 'expired' else o.status end)
         in ('paid', 'declined', 'refunded', 'expired', 'cancelled')
      then jsonb_build_object('reference', o.reference,
                              'status', case when o.status in ('sent', 'viewed') and o.expires_at <= now() then 'expired' else o.status end)
    else jsonb_build_object(
      'id', o.id,
      'reference', o.reference,
      'status', o.status,
      'recipient_email_masked', app_private.mask_email(o.recipient_email),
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
      'sent_at', o.sent_at)
  end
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
  if p_data ? 'recipient_email' then r.recipient_email := app_private.norm_email(app_private.offer_str(p_data, 'recipient_email')); end if;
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
    if app_private.offer_items_total(r.items) > 100000000 then
      raise exception 'offer_invalid_items' using errcode = '22023', hint = 'total';
    end if;
    r.amount_cents := app_private.offer_items_total(r.items)::integer;
  end if;
  return r;
end $$;

create or replace function app_private.require_token_hash(p text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p !~ '^[0-9a-f]{64}$' then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'token_hash';
  end if;
end $$;

create or replace function app_private.require_session_id(p text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p !~ '^cs_(test|live)_[A-Za-z0-9]{1,200}$' then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'session';
  end if;
end $$;

-- Anonimiza una oferta (el disparador decide si procede). Devuelve true si la anonimizó.
create or replace function app_private.offers_erase(p_id uuid) returns boolean
language plpgsql volatile set search_path = public, pg_temp as $$
declare
  v_n integer;
begin
  update public.offers set recipient_email = 'erased+' || id::text || '@invalid.invalid', recipient_name = null, conditions = null,
         accepted_by = null, cancel_reason = null, decline_reason = null, content_salt = null, title = '[erased]',
         items = app_private.offer_items_erased(items), anonymised_at = now()
   where id = p_id and anonymised_at is null;
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

-- =====================================================================
-- 6. Backoffice (solo service_role, tras requireAdmin() en el servidor; cada acción deja su fila de auditoría)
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
-- congelan la versión de términos y la huella del contenido; un reenvío (solo mientras el enlace no ha vencido) rota el enlace y
-- renueva la caducidad, sin tocar el contenido. Una oferta con el enlace vencido, aunque el barrido aún no la haya marcado, no se
-- reenvía: se crea otra.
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

-- Cancela una oferta que aún no está pagada. Idempotente. Devuelve {changed, open_session_ids, has_settling_payment}:
--  - open_session_ids: TODAS las sesiones de Checkout aún abiertas, para que quien cancela las caduque en Stripe (si aun así se
--    pagara, offer_mark_paid devuelve 'not_payable' y el webhook devuelve el importe).
--  - has_settling_payment: alguna sesión consta COMPLETADA (pago que se está liquidando, p. ej. SEPA o transferencia). Cancelar sigue
--    siendo posible, pero el personal debe saber que le llegará dinero que habrá que devolver (O2 lo avisa antes de confirmar).
create or replace function public.admin_offer_cancel(p_admin uuid, p_admin_email text, p_id uuid, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
  v_open text[];
  v_settling boolean;
begin
  perform app_private.require_admin_user(p_admin);
  select * into o from public.offers where id = p_id for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0002';
  end if;
  select coalesce(array_agg(s.session_id order by s.created_at, s.session_id) filter (where s.state = 'open'), '{}'::text[]),
         coalesce(bool_or(s.state = 'completed'), false)
    into v_open, v_settling
    from app_private.offer_sessions s where s.offer_id = p_id;
  if o.status = 'cancelled' then
    return jsonb_build_object('changed', false, 'open_session_ids', to_jsonb(v_open), 'has_settling_payment', v_settling);
  end if;
  if o.status not in ('draft', 'sent', 'viewed', 'accepted') then
    raise exception 'offer_not_cancellable' using errcode = 'P0001', hint = o.status;
  end if;
  update public.offers set status = 'cancelled', cancelled_at = now(), cancelled_by = p_admin, cancel_reason = nullif(left(btrim(p_reason), 300), '')
   where id = p_id;
  -- Solo metadatos: nunca el texto del motivo.
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'offer.cancel', '/admin/ofertas/', p_id::text,
          jsonb_build_object('reference', o.reference, 'from', o.status, 'reason_chars', coalesce(length(btrim(p_reason)), 0),
                             'open_sessions', coalesce(array_length(v_open, 1), 0), 'settling_payment', v_settling));
  return jsonb_build_object('changed', true, 'open_session_ids', to_jsonb(v_open), 'has_settling_payment', v_settling);
end $$;

-- ECC rechaza el encargo tras el pago (D-045): paid → declined; después, el webhook de la devolución la pasa a refunded. Idempotente.
create or replace function public.admin_offer_decline(p_admin uuid, p_admin_email text, p_id uuid, p_reason text) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
begin
  perform app_private.require_admin_user(p_admin);
  select * into o from public.offers where id = p_id for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0002';
  end if;
  if o.status in ('declined', 'refunded') then
    return false;
  end if;
  if o.status <> 'paid' then
    raise exception 'offer_not_declinable' using errcode = 'P0001', hint = o.status;
  end if;
  update public.offers set status = 'declined', declined_at = now(), declined_by = p_admin, decline_reason = nullif(left(btrim(p_reason), 300), '')
   where id = p_id;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'offer.decline', '/admin/ofertas/', p_id::text,
          jsonb_build_object('reference', o.reference, 'reason_chars', coalesce(length(btrim(p_reason)), 0)));
  return true;
end $$;

-- Lista (paginación por clave, sin OFFSET). Exige un administrador y queda auditada (solo metadatos de los filtros; el texto de la
-- búsqueda no se guarda, solo su longitud). `status` es el almacenado; `effective_status` el que vería el destinatario.
create or replace function public.admin_offer_list(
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

-- Ficha completa para el administrador (sin token_hash: solo si hay enlace). Contiene datos personales, así que la lectura queda
-- auditada.
create or replace function public.admin_offer_detail(p_admin uuid, p_admin_email text, p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
  v jsonb;
begin
  perform app_private.require_admin_user(p_admin);
  select * into o from public.offers where id = p_id;
  if not found then
    return null;
  end if;
  v := jsonb_build_object(
    'id', o.id, 'reference', o.reference, 'status', case when o.status in ('sent', 'viewed') and o.expires_at <= now() then 'expired' else o.status end,
    'stored_status', o.status, 'recipient_email', o.recipient_email, 'recipient_name', o.recipient_name, 'entity_id', o.entity_id,
    'title', o.title, 'items', o.items, 'amount_cents', o.amount_cents, 'currency', o.currency, 'billing_interval', o.billing_interval,
    'grants_plan', o.grants_plan, 'plan_limits', o.plan_limits, 'engagement_template', o.engagement_template, 'conditions', o.conditions,
    'validity_days', o.validity_days, 'terms_version', o.terms_version, 'content_sha256', o.content_sha256,
    'send_count', o.send_count, 'sent_at', o.sent_at, 'last_sent_at', o.last_sent_at, 'expires_at', o.expires_at, 'first_viewed_at', o.first_viewed_at,
    'accepted_at', o.accepted_at, 'accepted_by', o.accepted_by, 'accepted_by_email', (select u.email from auth.users u where u.id = o.accepted_by),
    'paid_at', o.paid_at, 'declined_at', o.declined_at, 'refunded_at', o.refunded_at, 'cancelled_at', o.cancelled_at, 'cancelled_by', o.cancelled_by,
    'has_link', o.token_hash is not null, 'anonymised_at', o.anonymised_at,
    'stripe_checkout_session_id', o.stripe_checkout_session_id, 'stripe_subscription_id', o.stripe_subscription_id,
    'stripe_payment_intent_id', o.stripe_payment_intent_id, 'stripe_refund_id', o.stripe_refund_id,
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('session_id', s.session_id, 'state', s.state) order by s.created_at), '[]'::jsonb)
                   from app_private.offer_sessions s where s.offer_id = o.id),
    'refunds', (select coalesce(jsonb_agg(jsonb_build_object('refund_id', r.refund_id, 'payment_intent_id', r.payment_intent_id, 'full', r.full_refund) order by r.created_at, r.refund_id), '[]'::jsonb)
                  from app_private.offer_refunds r where r.offer_id = o.id),
    'sub_cancel_at', o.sub_cancel_at, 'sub_cancel_by', o.sub_cancel_by,
    'created_by', o.created_by, 'created_at', o.created_at, 'updated_at', o.updated_at);
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'offer.detail', '/admin/ofertas/', p_id::text, jsonb_build_object('reference', o.reference));
  return v;
end $$;

-- Anonimización a petición (derecho de supresión) de UNA oferta: correo, nombre, condiciones y motivos. Solo estados finales; con
-- dinero (paid, declined, refunded), solo pasado el plazo de conservación (offer_not_erasable). Idempotente: false si ya estaba.
create or replace function public.admin_offer_anonymise(p_admin uuid, p_admin_email text, p_id uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
  v_done boolean;
begin
  perform app_private.require_admin_user(p_admin);
  select * into o from public.offers where id = p_id for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0002';
  end if;
  if o.anonymised_at is not null then
    return false;
  end if;
  if not app_private.offer_erasable(o) then
    raise exception 'offer_not_erasable' using errcode = 'P0001', hint = o.status;
  end if;
  v_done := app_private.offers_erase(p_id);
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'offer.anonymise', '/admin/ofertas/', p_id::text, jsonb_build_object('reference', o.reference, 'from', o.status));
  return v_done;
end $$;

-- Barrido (cron): sent y viewed con el enlace vencido pasan a expired. Además se cancelan solas las ofertas ACEPTADAS sin pagar tras
-- offer_accepted_unpaid_days (14, provisional; salvo si alguna sesión consta completada: pago en curso) y los borradores sin tocar tras
-- offer_draft_stale_days (90, provisional, desde updated_at), para que no
-- guarden datos personales para siempre (las canceladas siguen el plazo de purga). Las sesiones de Checkout abiertas de una oferta
-- cancelada caducan solas en Stripe (como mucho 24 h) y, si se pagara una, offer_mark_paid devuelve 'not_payable'. Devuelve cuántas
-- ofertas cambió y deja una fila de auditoría del sistema (admin_id nulo = todo ceros) con los tres números.
create or replace function public.offers_expire_due() returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_exp integer;
  v_unpaid integer;
  v_drafts integer;
begin
  perform app_private.require_service_role();
  update public.offers set status = 'expired' where status in ('sent', 'viewed') and expires_at <= now();
  get diagnostics v_exp = row_count;
  update public.offers set status = 'cancelled', cancelled_at = now(), cancelled_by = '00000000-0000-0000-0000-000000000000', cancel_reason = 'auto_unpaid'
   where status = 'accepted' and accepted_at <= now() - make_interval(days => app_private.offer_accepted_unpaid_days())
     -- Un pago en curso (sesión completada: método asíncrono aún sin liquidar) no se cancela: se espera a async_payment_succeeded o
     -- a async_payment_failed (que pasa la sesión a 'failed' y libera la oferta para el siguiente barrido).
     and not exists (select 1 from app_private.offer_sessions s where s.offer_id = offers.id and s.state = 'completed');
  get diagnostics v_unpaid = row_count;
  update public.offers set status = 'cancelled', cancelled_at = now(), cancelled_by = '00000000-0000-0000-0000-000000000000', cancel_reason = 'auto_stale_draft'
   where status = 'draft' and updated_at <= now() - make_interval(days => app_private.offer_draft_stale_days());
  get diagnostics v_drafts = row_count;
  if v_exp + v_unpaid + v_drafts > 0 then
    insert into public.admin_audit_log (admin_id, action, path, meta)
    values ('00000000-0000-0000-0000-000000000000', 'offer.expire_sweep', '/api/cron/housekeeping/',
            jsonb_build_object('expired', v_exp, 'auto_cancelled_unpaid', v_unpaid, 'auto_cancelled_drafts', v_drafts));
  end if;
  return v_exp + v_unpaid + v_drafts;
end $$;

-- Purga (cron, tras el barrido): anonimiza las caducadas y canceladas pasados offer_unpaid_retention_days (90, provisional) y las
-- pagadas, declinadas y devueltas pasados offer_paid_retention_days (2190, provisional). Devuelve cuántas. Audita al sistema.
create or replace function public.offers_purge_due() returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_n integer := 0;
begin
  perform app_private.require_service_role();
  perform public.offers_expire_due();
  for v_id in
    select o.id from public.offers o
     where o.anonymised_at is null
       and ((o.status in ('expired', 'cancelled')
             and coalesce(o.cancelled_at, o.expires_at, o.created_at) <= now() - make_interval(days => app_private.offer_unpaid_retention_days()))
         or (o.status in ('paid', 'declined', 'refunded')
             and coalesce(o.refunded_at, o.paid_at) <= now() - make_interval(days => app_private.offer_paid_retention_days())))
     order by o.created_at
     limit 500
     for update skip locked
  loop
    if app_private.offers_erase(v_id) then
      v_n := v_n + 1;
    end if;
  end loop;
  if v_n > 0 then
    insert into public.admin_audit_log (admin_id, action, path, meta)
    values ('00000000-0000-0000-0000-000000000000', 'offer.purge', '/api/cron/housekeeping/', jsonb_build_object('anonymised', v_n));
  end if;
  return v_n;
end $$;

-- =====================================================================
-- 7. Servidor de la página pública y del webhook (solo service_role). El destinatario nunca toca la tabla.
-- =====================================================================

-- Búsqueda por sha256 del token: campos mínimos y estado efectivo. null si no existe (misma respuesta para «no existe» que para un hash
-- mal formado: no se distingue). No escribe nada.
create or replace function public.offer_lookup(p_token_hash text) returns jsonb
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
  return app_private.offer_public_json(o);
end $$;

-- Correo completo del destinatario, SOLO para que el servidor precargue el alta o el acceso (oferta enviada o vista, con el enlace vigente).
create or replace function public.offer_recipient_email(p_token_hash text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_email text;
begin
  perform app_private.require_service_role();
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select o.recipient_email into v_email from public.offers o
   where o.token_hash = p_token_hash and o.anonymised_at is null
     and o.status in ('sent', 'viewed') and o.expires_at > now();
  return v_email;
end $$;

-- «Vista»: la marca el POST del navegador, no el GET (los escáneres de correo abren enlaces). Solo sent → viewed y una sola vez.
create or replace function public.offer_mark_viewed(p_token_hash text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
begin
  perform app_private.require_service_role();
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select * into o from public.offers where token_hash = p_token_hash and status <> 'draft' for update;
  if not found then
    return null;
  end if;
  if o.status = 'sent' and o.expires_at > now() then
    update public.offers set status = 'viewed', first_viewed_at = coalesce(first_viewed_at, now()) where id = o.id returning * into o;
  end if;
  return app_private.offer_public_json(o);
end $$;

-- Aceptación: un solo uso (bloqueo de fila), con enlace vigente, por una cuenta con el correo VERIFICADO igual al del destinatario (sin
-- plegar Unicode) o propietaria/administradora de la empresa de la oferta. p_entity (opcional) es la empresa de quien acepta. Repetir
-- con la misma cuenta devuelve la oferta sin cambios; otra cuenta recibe offer_not_available. NO activa nada (D-045). El segundo
-- factor (aal2) lo exige la capa de servidor antes de llamar: la base no ve el JWT del usuario (docs/OFFERS.md).
create or replace function public.offer_accept(p_token_hash text, p_user uuid, p_entity uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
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
    return app_private.offer_public_json(o);
  end if;
  if o.status not in ('sent', 'viewed') or o.expires_at <= now() then
    raise exception 'offer_not_available' using errcode = 'P0001', hint = case when o.status in ('sent', 'viewed') then 'expired' else o.status end;
  end if;
  select app_private.norm_email(u.email), u.email_confirmed_at into v_email, v_confirmed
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
  update public.offers set status = 'accepted', accepted_at = now(), accepted_by = p_user, entity_id = v_entity,
         first_viewed_at = coalesce(first_viewed_at, now())
   where id = o.id returning * into o;
  return app_private.offer_public_json(o);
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
                            'stripe_checkout_session_id', o.stripe_checkout_session_id,
                            'has_completed_session', exists (select 1 from app_private.offer_sessions s where s.offer_id = o.id and s.state = 'completed'));
end $$;

-- Guarda la sesión de Checkout (comparar y cambiar) y la apunta en el historial. Solo quien aceptó la oferta (p_user), solo con la
-- oferta aceptada y NUNCA si alguna sesión de la oferta consta como completada (un pago ya hecho o pendiente impide abrir otra:
-- offer_session_completed). false = otra petición se adelantó (la sesión guardada no es la que leímos).
create or replace function public.offer_set_checkout_session(p_id uuid, p_user uuid, p_session_id text, p_previous text) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
  v_owner uuid;
begin
  perform app_private.require_service_role();
  perform app_private.require_session_id(p_session_id);
  if p_previous is not null then
    perform app_private.require_session_id(p_previous);
  end if;
  if p_user is null then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'user';
  end if;
  select * into o from public.offers where id = p_id for update;
  if not found or o.accepted_by is distinct from p_user then
    raise exception 'offer_not_found' using errcode = 'P0002';
  end if;
  if o.status <> 'accepted' then
    raise exception 'offer_not_payable' using errcode = 'P0001', hint = o.status;
  end if;
  if exists (select 1 from app_private.offer_sessions s where s.offer_id = o.id and s.state = 'completed') then
    raise exception 'offer_session_completed' using errcode = 'P0001';
  end if;
  if o.stripe_checkout_session_id is distinct from p_previous then
    return false;
  end if;
  insert into app_private.offer_sessions (session_id, offer_id) values (p_session_id, o.id) on conflict (session_id) do nothing;
  select s.offer_id into v_owner from app_private.offer_sessions s where s.session_id = p_session_id;
  if v_owner <> o.id then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'session';
  end if;
  update public.offers set stripe_checkout_session_id = p_session_id where id = o.id;
  return true;
end $$;

-- Estado de una sesión del historial según Stripe (webhook): completed (pagada o pendiente de un método asíncrono), expired o failed
-- (async_payment_failed: la sesión completada no llegó a cobrarse). Open → cualquiera; expired → completed (carrera); completed →
-- failed (salvo que esa sesión sea la que ya cobró la oferta); lo demás se ignora. 'failed' y 'expired' no impiden abrir otra sesión;
-- 'completed' sí. Devuelve el estado resultante. Sesión que no es de esta oferta: offer_session_unknown.
create or replace function public.offer_record_session(p_id uuid, p_session_id text, p_state text) returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_state text;
  v_next text;
  o public.offers;
begin
  perform app_private.require_service_role();
  perform app_private.require_session_id(p_session_id);
  if p_state is null or p_state not in ('completed', 'expired', 'failed') then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'state';
  end if;
  select s.state into v_state from app_private.offer_sessions s where s.session_id = p_session_id and s.offer_id = p_id for update;
  if not found then
    raise exception 'offer_session_unknown' using errcode = 'P0002';
  end if;
  v_next := v_state;
  if p_state = 'completed' and v_state in ('open', 'expired') then
    v_next := 'completed';
  elsif p_state = 'expired' and v_state = 'open' then
    v_next := 'expired';
  elsif p_state = 'failed' and v_state in ('open', 'completed') then
    select * into o from public.offers where id = p_id;
    if not (v_state = 'completed' and o.stripe_checkout_session_id = p_session_id and o.status in ('paid', 'declined', 'refunded')) then
      v_next := 'failed';
    end if;
  end if;
  if v_next <> v_state then
    update app_private.offer_sessions set state = v_next where session_id = p_session_id;
  end if;
  return v_next;
end $$;

-- Pago confirmado por el webhook firmado con los datos de la sesión de Stripe: payment_status (solo 'paid' se acepta; una sesión
-- completada con un método asíncrono aún sin cobrar llega 'unpaid' y NO se marca: se espera a async_payment_succeeded), subtotal sin
-- IVA, moneda y la cuenta que paga (client_reference_id). La sesión debe ser una de las abiertas para esta oferta (aunque ya no sea la
-- guardada: se reconoce su pago).
--   'paid'          accepted → paid (el importe, la moneda y el pagador coinciden; si no, offer_payment_mismatch y el webhook devuelve)
--   'already_paid'  la oferta ya constaba pagada con esta misma sesión (reintento del evento)
--   'duplicate'     la oferta ya estaba pagada (o declinada o devuelta) con OTRA sesión: segundo cobro, a devolver
--   'not_payable'   la oferta no está aceptada (cancelada, caducada…): cobro a devolver
-- Siempre deja la sesión como completada. Pagar NO activa el encargo ni el plan (D-045).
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

-- Enlaza el PaymentIntent de la PRIMERA factura de una oferta recurrente (el Checkout en modo suscripción no tiene PaymentIntent propio:
-- el webhook de esa factura, resuelta por la suscripción, lo aporta). Una sola vez y solo con la suscripción de la oferta. false si ya
-- había uno.
create or replace function public.offer_bind_payment_intent(p_id uuid, p_subscription_id text, p_payment_intent_id text) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
begin
  perform app_private.require_service_role();
  if p_subscription_id is null or p_subscription_id !~ '^sub_[A-Za-z0-9]{1,200}$'
     or p_payment_intent_id is null or p_payment_intent_id !~ '^pi_[A-Za-z0-9]{1,200}$' then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'stripe id';
  end if;
  select * into o from public.offers where id = p_id for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0002';
  end if;
  if o.stripe_subscription_id is distinct from p_subscription_id or o.status not in ('paid', 'declined') then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'subscription';
  end if;
  if o.stripe_payment_intent_id is not null then
    return false;
  end if;
  update public.offers set stripe_payment_intent_id = p_payment_intent_id where id = p_id;
  return true;
end $$;

-- Devolución confirmada por Stripe (webhook, charge.refunded), con el PaymentIntent del cargo devuelto, el id de la devolución y si el
-- cargo quedó devuelto por completo. Solo la devolución TOTAL del PaymentIntent REGISTRADO de la oferta la pasa a refunded
-- (paid | declined → refunded). Toda devolución queda en app_private.offer_refunds. Resultados:
--   'refunded'          cierra la oferta
--   'already_refunded'  reintento (la oferta ya estaba devuelta por ese cobro)
--   'partial'           devolución parcial del cobro de la oferta: registrada, sin cambiar de estado (la revisa una persona)
--   'recorded_other'    devolución de OTRO cobro (duplicado, oferta cancelada…): registrada, sin cambiar de estado
-- Si el cobro de la oferta aún no consta (aceptada, o pagada sin PaymentIntent enlazado) falla con offer_not_refundable para que
-- Stripe reintente cuando el pago ya esté marcado (como markServicePaymentRefunded de U7).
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

-- Oferta a la que pertenece un id de Stripe: sesión de Checkout (del historial, también una sustituida), suscripción o PaymentIntent
-- (el de la oferta o el de una devolución registrada). Para los eventos que no llevan metadata (facturas, cargos, suscripciones).
-- Devuelve el id de la oferta o null. Se comprueba el formato de cada id; todos nulos = null.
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

-- Anota que ECC va a cancelar la suscripción de una oferta (pagada, declinada o devuelta). Se llama ANTES de cancelar en Stripe: el
-- webhook customer.subscription.deleted consulta offer_subscription_cancel_marked para distinguir esa baja de una del cliente. Una
-- sola vez e idempotente. Devuelve {changed, subscription_id} (la suscripción que hay que cancelar en Stripe). Audita offer.sub_cancel.
create or replace function public.admin_offer_mark_subscription_cancel(p_admin uuid, p_admin_email text, p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  o public.offers;
begin
  perform app_private.require_admin_user(p_admin);
  select * into o from public.offers where id = p_id for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0002';
  end if;
  if o.stripe_subscription_id is null or o.status not in ('paid', 'declined', 'refunded') then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'no subscription';
  end if;
  if o.sub_cancel_at is not null then
    return jsonb_build_object('changed', false, 'subscription_id', o.stripe_subscription_id);
  end if;
  update public.offers set sub_cancel_at = now(), sub_cancel_by = p_admin where id = p_id;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'offer.sub_cancel', '/admin/ofertas/', p_id::text, jsonb_build_object('reference', o.reference, 'status', o.status));
  return jsonb_build_object('changed', true, 'subscription_id', o.stripe_subscription_id);
end $$;

-- ¿Marcó el personal la baja de esta suscripción? (webhook customer.subscription.deleted o updated con cancelación). false si la
-- suscripción no es de ninguna oferta o no consta marca.
create or replace function public.offer_subscription_cancel_marked(p_subscription_id text) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform app_private.require_service_role();
  if p_subscription_id is null then
    return false;
  end if;
  if p_subscription_id !~ '^sub_[A-Za-z0-9]{1,200}$' then
    raise exception 'offer_invalid_data' using errcode = '22023', hint = 'stripe id';
  end if;
  return exists (select 1 from public.offers o where o.stripe_subscription_id = p_subscription_id and o.sub_cancel_at is not null);
end $$;

-- =====================================================================
-- 8. GRANT mínimo: solo service_role ejecuta las funciones públicas; las de app_private no se conceden a nadie
-- =====================================================================
revoke all on function app_private.valid_offer_items(jsonb), app_private.offer_items_total(jsonb), app_private.next_offer_reference(timestamptz),
  app_private.offers_guard(), app_private.offer_public_json(public.offers), app_private.offer_str(jsonb, text),
  app_private.offer_merge(public.offers, jsonb), app_private.require_token_hash(text), app_private.require_session_id(text),
  app_private.offer_unpaid_retention_days(), app_private.offer_paid_retention_days(), app_private.offer_accepted_unpaid_days(),
  app_private.offer_draft_stale_days(), app_private.offer_items_erased(jsonb), app_private.norm_email(text),
  app_private.mask_email(text), app_private.offer_erasable(public.offers), app_private.offers_erase(uuid) from public, anon, authenticated;

revoke all on function
  public.admin_offer_create(uuid, text, jsonb), public.admin_offer_update(uuid, text, uuid, jsonb),
  public.admin_offer_send(uuid, text, uuid, text, text), public.admin_offer_cancel(uuid, text, uuid, text),
  public.admin_offer_decline(uuid, text, uuid, text), public.admin_offer_list(uuid, text, text, text, timestamptz, uuid, integer),
  public.admin_offer_detail(uuid, text, uuid), public.admin_offer_anonymise(uuid, text, uuid),
  public.offers_expire_due(), public.offers_purge_due(), public.offer_lookup(text), public.offer_recipient_email(text),
  public.offer_mark_viewed(text), public.offer_accept(text, uuid, uuid), public.offer_checkout_data(uuid, uuid),
  public.offer_set_checkout_session(uuid, uuid, text, text), public.offer_record_session(uuid, text, text),
  public.offer_mark_paid(uuid, text, text, text, bigint, text, uuid, text), public.offer_mark_refunded(uuid, text, text, boolean),
  public.offer_bind_payment_intent(uuid, text, text), public.offer_lookup_by_stripe(text, text, text),
  public.admin_offer_mark_subscription_cancel(uuid, text, uuid), public.offer_subscription_cancel_marked(text)
  from public, anon, authenticated;

grant execute on function
  public.admin_offer_create(uuid, text, jsonb), public.admin_offer_update(uuid, text, uuid, jsonb),
  public.admin_offer_send(uuid, text, uuid, text, text), public.admin_offer_cancel(uuid, text, uuid, text),
  public.admin_offer_decline(uuid, text, uuid, text), public.admin_offer_list(uuid, text, text, text, timestamptz, uuid, integer),
  public.admin_offer_detail(uuid, text, uuid), public.admin_offer_anonymise(uuid, text, uuid),
  public.offers_expire_due(), public.offers_purge_due(), public.offer_lookup(text), public.offer_recipient_email(text),
  public.offer_mark_viewed(text), public.offer_accept(text, uuid, uuid), public.offer_checkout_data(uuid, uuid),
  public.offer_set_checkout_session(uuid, uuid, text, text), public.offer_record_session(uuid, text, text),
  public.offer_mark_paid(uuid, text, text, text, bigint, text, uuid, text), public.offer_mark_refunded(uuid, text, text, boolean),
  public.offer_bind_payment_intent(uuid, text, text), public.offer_lookup_by_stripe(text, text, text),
  public.admin_offer_mark_subscription_cancel(uuid, text, uuid), public.offer_subscription_cancel_marked(text)
  to service_role;
