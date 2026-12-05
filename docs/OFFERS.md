# Ofertas personalizadas (unidad OFFERS)

Una oferta es una propuesta cerrada que el superadmin prepara y envía a una persona o empresa concreta: partidas con importe, pago único o cuota recurrente, plan Empresa opcional, condiciones y plantilla de encargo. El destinatario la ve con el enlace; para aceptarla y pagarla necesita cuenta (docs/LAUNCH-PLAN.md §2.1 y §6).

Estado: **O1 hecha** (esquema, máquina de estados, `src/server/offers/*`, `src/lib/security/link-token.ts`). Faltan O2 (pantallas de `/admin/ofertas/` y correo) y O3 (página pública, Checkout y webhook). Nada de esto está aplicado en ningún proyecto ni llama a Stripe.

## Reglas que no se discuten
- Ver la oferta: basta el enlace. Aceptar y pagar: cuenta (correo prerrellenado, Google, alta de la empresa en el mismo paso).
- Pagar no inicia el encargo (D-045): lo activa el personal al aceptar el encargo; si ECC lo rechaza, devuelve el importe íntegro. Por eso `offer_mark_paid` no toca el plan ni el encargo.
- Las cuotas recurrentes de Gestión contratadas por oferta solo se cancelan a través de ECC (el portal de Stripe no permite cancelarlas): el aviso va en el botón de pago y el cierre del encargo cierra la cuota (O3).
- Importes en céntimos enteros, sin IVA, en euros. El IVA lo calcula Stripe Tax (D-065).

## Migración `supabase/migrations/20261206110000_offers.sql` (reversión: `supabase/rollback/20261206110000_offers.down.sql`)
Exige foundations, app_domain y billing. Pruebas: `tests/unit/offers-migration.test.ts` (PGlite, 90 casos).

`public.offers`:
| Grupo | Columnas |
|---|---|
| Identidad | `id`, `reference` (`ECC-O-AAAA-NNNN`, contador por año con bloqueo de fila), `status` |
| Destinatario | `recipient_email` (minúsculas), `recipient_name`, `entity_id` (empresa vinculada) |
| Contenido (se congela al enviar) | `title`, `items` (1 a 20 partidas `{description, quantity, unit_amount_cents}`), `amount_cents` (= suma de las partidas, lo comprueba el disparador), `currency` (`eur`), `billing_interval` (`one_off`, `month`, `quarter`, `year`), `grants_plan` (`empresa` o nulo) y `plan_limits`, `engagement_template`, `conditions`, `validity_days` (1 a 90, 30 por defecto) |
| Congelado al enviar | `terms_version`, `content_sha256` (sha256 del contenido canónico) |
| Enlace | `token_hash` (sha256 hex, único; NUNCA el token), `send_count`, `sent_at`, `last_sent_at`, `expires_at`, `first_viewed_at` |
| Aceptación y pago | `accepted_at`, `accepted_by`, `paid_at`, `stripe_checkout_session_id`, `stripe_subscription_id`, `stripe_payment_intent_id` |
| Cancelación | `cancelled_at`, `cancelled_by`, `cancel_reason` |
| Traza | `created_by` (personal, sin clave foránea), `created_at`, `updated_at` |

Además `service_payments.offer_id` y `user_plan_overrides.offer_id` (nulos, `ON DELETE SET NULL`, sin GRANT para clientes). Para O3: el cobro de una oferta de pago único crea una fila de `service_payments` con ese `offer_id`; la excepción de plan Empresa la crea el personal al aceptar el encargo, con el mismo `offer_id`.

### Máquina de estados (disparador `app_private.offers_guard`, vale para cualquier camino de escritura)
```
draft ──send──> sent ──POST vista──> viewed
  │              │  ^                  │
  │              │  └──── reenvío ─────┤        (el reenvío rota el enlace y vuelve a «sent»)
  │              ├──accept──> accepted <┘ ──webhook──> paid
  └─cancel─> cancelled <─ cancel (también desde sent, viewed y accepted)
                  sent|viewed ──caduca──> expired
```
`paid`, `expired` y `cancelled` son finales. Tras salir de `draft` el contenido es inmutable; el enlace solo cambia al enviar o reenviar y siempre rotando (`send_count + 1` y hash nuevo); aceptación, pago y cancelación solo se escriben en su propia transición. Una oferta aceptada no caduca por el barrido (la vigencia es para aceptar): solo la cancela el personal. Una oferta caducada no se reenvía: se crea otra.

### Acceso (RLS y privilegios)
- RLS activada con la política restrictiva `mfa_required` y SIN políticas permisivas ni GRANT para `anon`, `authenticated` ni `service_role`. El administrador tampoco lee por RLS (mismo criterio que el resto de ECC): todo pasa por funciones `SECURITY DEFINER` con `search_path` fijo que solo ejecuta `service_role` y que además comprueban el rol del JWT.
- `admin_offer_*`: exigen un administrador activo (`app_private.require_admin_user(p_admin)`) y escriben `admin_audit_log` en la misma transacción (solo metadatos: referencia, estados, importe; nunca el correo del destinatario ni el texto de condiciones o motivo). Acciones: `offer.create`, `offer.update`, `offer.send`, `offer.resend`, `offer.cancel`, `offer.detail` (la lectura de la ficha también se audita) y `offer.expire_sweep` (sistema, `admin_id` todo ceros).
- `offer_*`: las llama el servidor de la página pública. El destinatario nunca toca la tabla.

### Funciones SQL
| Función | Quién | Qué hace |
|---|---|---|
| `admin_offer_create(p_admin, p_admin_email, p_data jsonb)` | admin | Borrador; devuelve `{id, reference}` |
| `admin_offer_update(p_admin, p_admin_email, p_id, p_data)` | admin | Solo borradores; solo los campos enviados |
| `admin_offer_send(p_admin, p_admin_email, p_id, p_token_hash, p_terms_version, p_now)` | admin | Primer envío: congela términos y huella; reenvío: rota el enlace y renueva la caducidad |
| `admin_offer_cancel(p_admin, p_admin_email, p_id, p_reason, p_now)` | admin | Idempotente (`false` si ya estaba cancelada); no cancela pagadas |
| `admin_offer_list(p_status, p_search, p_after_created, p_after_id, p_limit, p_now)` | servidor | Paginación por clave; `status` almacenado y `effective_status` |
| `admin_offer_detail(p_admin, p_admin_email, p_id, p_now)` | admin | Ficha completa sin `token_hash` (`has_link`); audita la lectura |
| `offers_expire_due(p_now)` | cron | `sent`/`viewed` con enlace vencido a `expired`; devuelve cuántas |
| `offer_lookup(p_token_hash, p_now)` | servidor público | Campos mínimos y estado efectivo; `null` si no existe, es borrador o el hash no vale. No escribe |
| `offer_mark_viewed(p_token_hash, p_now)` | servidor público | `sent` → `viewed` una sola vez |
| `offer_accept(p_token_hash, p_user, p_entity, p_now)` | servidor público | Un solo uso (bloqueo de fila). Exige correo verificado igual al del destinatario, o ser propietario/administrador de la empresa de la oferta |
| `offer_checkout_data(p_id, p_user)` | servidor | Datos del Checkout, solo de una oferta `accepted` por ese usuario |
| `offer_set_checkout_session(p_id, p_session_id, p_previous)` | servidor | Comparar y cambiar la sesión guardada |
| `offer_mark_paid(p_id, p_session_id, p_subscription_id, p_payment_intent_id, p_now)` | webhook | `accepted` → `paid`, idempotente (`already_paid`); la sesión debe ser la guardada |

Errores de la base (mensaje estable): `offer_invalid_data`, `offer_invalid_items`, `offer_amount_mismatch`, `offer_not_found`, `offer_not_available`, `offer_not_editable`, `offer_not_sendable`, `offer_not_cancellable`, `offer_not_payable`, `offer_session_mismatch`, `offer_email_mismatch`, `offer_entity_forbidden`, `offer_transition_invalid`, `offer_immutable`, `offer_resend_must_rotate`, `permission denied`.

## Enlace y token (`src/lib/security/link-token.ts`, reutilizable por TEAM)
32 bytes aleatorios del sistema en base64url sin relleno (43 caracteres). En la base solo el sha256 en hexadecimal. `generateLinkToken()`, `hashLinkToken()`, `isWellFormedLinkToken()`, `linkTokenHashesEqual()` y `verifyLinkToken()` (comparación en tiempo constante). El token en claro solo existe en la respuesta de `sendOffer` (para el correo) y en la URL del destinatario; no se guarda, no se registra y no viaja en `?next=` (O3: la ruta lo cambia por la cookie `ecc_offer`, httpOnly, 2 h, y sigue con `next=/oferta/continuar/`).

## Capa de servidor (`src/server/offers/`)
- `schema.ts`: validación en la frontera con zod (mismos límites que la base) y el tipo `PublicOffer`.
- `service.ts`: `createOfferDraft`, `updateOfferDraft`, `sendOffer` (devuelve `{token, url, ...}`; `termsVersion` la pone el llamante), `cancelOffer`, `listOffers`, `getOfferDetail`, `expireDueOffers`, `lookupOfferByToken`, `markOfferViewed`, `acceptOffer`, `loadOfferForCheckout`, `linkOfferCheckoutSession`, `markOfferPaid`, `offerPath`, `offerUrl`. Todo con dependencias inyectadas (`db` con `rpc`, `now`, `newToken`); sin `now`, manda el reloj de la base.
- `errors.ts`: `OfferError` con códigos (`invalid`, `not_found`, `not_available`, `not_editable`, `not_sendable`, `not_cancellable`, `not_payable`, `session_mismatch`, `email_mismatch`, `entity_forbidden`, `forbidden`, `unavailable`). Lo que se registra no lleva valores.
- `checkout-params.ts`: `buildOfferCheckout(input)` es una función pura que devuelve `{params, idempotencyKey}` para `stripe.checkout.sessions.create` (O3 la llamará con `createOpenSession` de `billing/checkout.ts`). Pago único: modo `payment`, una línea por partida con `price_data` (`tax_behavior: exclusive`), factura. Recurrente: modo `subscription`, `price_data.recurring` (trimestre = 3 meses) y sin `ecc_plan`. `automatic_tax`, `tax_id_collection`, dirección obligatoria y `metadata.ecc_offer_id` en sesión, PaymentIntent, factura y suscripción. Clave: `ecc-offer-<id>-<sesión previa o first>-<ventana de 30 min>-<idioma>` (el esquema de `createServiceCheckout`).

## Lo que O2 y O3 deben hacer (contrato)
O2 (admin y correo)
1. Cada acción de `/admin/ofertas/` pasa por `requireAdmin()` y llama a `src/server/offers/service.ts` con `{id, email}` del administrador. No hay otra forma de escribir.
2. El correo de envío (inglés y español, con `Idempotency-Key`) lleva `SentOffer.url`; el token no se guarda ni se registra. Reenviar genera otro (`sendOffer` otra vez).
3. `termsVersion`: pasar `TERMS_VERSION` cuando la unidad de términos esté integrada (en O1 es un parámetro validado: `^[A-Za-z0-9._-]{1,40}$`).
4. Añadir `expireDueOffers` al registro de trabajos de `src/server/cron/registry.ts` (fichero compartido: lo hace el integrador).
5. Enlazar `/admin/ofertas/` en la navegación del admin y registrar la función en `feature-registry.ts` (ficheros compartidos).

O3 (página pública, Checkout y webhook)
1. `GET /oferta/[token]/`: `lookupOfferByToken` (no escribe; `noindex`, `no-store`, CSP con nonce, `Referrer-Policy: no-referrer`). La marca de «vista» es un POST del navegador (`markOfferViewed`).
2. Aceptar: con sesión; el `userId` sale de la sesión del servidor, nunca del cliente. `acceptOffer` ya garantiza un solo uso, correo verificado o empresa, y caducidad. Mapear `email_mismatch`, `not_available` y `entity_forbidden` a pantallas claras.
3. Pagar: `loadOfferForCheckout(offerId, userId)` → `ensureCustomer` → `buildOfferCheckout` → `createOpenSession` → `linkOfferCheckoutSession` (con la misma lógica de «comparar y cambiar» que `createServiceCheckout`). Para pago único crear antes la fila de `service_payments` con `offer_id`.
4. Webhook: enrutar por `metadata.ecc_offer_id` ANTES del flujo del plan Control, y llamar a `markOfferPaid` con la sesión, la suscripción y el PaymentIntent. Pagar no activa nada.
5. Riesgo conocido para O3: `subscriptions` tiene una fila por usuario y el webhook de U7 sincroniza cualquier `customer.subscription.*`. Una suscripción de oferta (sin `ecc_plan`) NO debe sobrescribir la suscripción Control del mismo usuario: el webhook tiene que reconocerla por `ecc_offer_id` y no pasarla por `syncSubscription`. Debe tener prueba propia.

## Pendiente fuera de O1 (no hecho a propósito)
- Pantallas, correo, página pública, Checkout real y webhook (O2 y O3).
- Revisión de seguridad y de privacidad de la unidad OFFERS completa (LAUNCH-PLAN §4) y retención de ofertas (plazos abiertos: LAUNCH-PLAN §6). `recipient_email` y `recipient_name` son datos personales: entrarán en la purga cuando el propietario fije los plazos.
- La migración está sin aplicar y sin probar contra un Supabase real (solo PGlite).
