# Ofertas personalizadas (unidad OFFERS)

Una oferta es una propuesta cerrada que el superadmin prepara y envía a una persona o empresa concreta: partidas con importe, pago único o cuota recurrente, plan Empresa opcional, condiciones y plantilla de encargo. El destinatario la ve con el enlace; para aceptarla y pagarla necesita cuenta (docs/LAUNCH-PLAN.md §2.1 y §6).

Estado: **O1 hecha y endurecida tras la auditoría de seguridad y privacidad** (esquema, máquina de estados, `src/server/offers/*`, `src/lib/security/link-token.ts`). Faltan O2 (pantallas de `/admin/ofertas/` y correo) y O3 (página pública, Checkout y webhook). Nada de esto está aplicado en ningún proyecto ni llama a Stripe.

## Reglas que no se discuten
- Ver la oferta: basta el enlace. Aceptar y pagar: cuenta (correo prerrellenado, Google, alta de la empresa en el mismo paso).
- Pagar no inicia el encargo (D-045): lo activa el personal al aceptar el encargo; si ECC lo rechaza, devuelve el importe íntegro (`declined` → `refunded`). Por eso `offer_mark_paid` no toca el plan ni el encargo.
- Las cuotas recurrentes de Gestión contratadas por oferta solo se cancelan a través de ECC (el portal de Stripe se configura sin `subscription_cancel`: LAUNCH-PLAN, decisión de diseño del 05/12/2026): el aviso va en el botón de pago y el cierre del encargo cierra la cuota (O3).
- Importes en céntimos enteros, sin IVA, en euros. El IVA lo calcula Stripe Tax (D-065). Tope: 99.999.999 céntimos por partida y 100.000.000 en total (`OFFER_MAX_UNIT_CENTS`, `OFFER_MAX_AMOUNT_CENTS`).
- El reloj es el de la base: ninguna función SQL acepta una hora del llamante (no se puede aceptar una oferta vencida ni alargar un plazo con una hora falsa). Las pruebas envejecen filas con el propietario y `session_replication_role = replica`.

## Migración `supabase/migrations/20261206110000_offers.sql` (reversión: `supabase/rollback/20261206110000_offers.down.sql`)
Exige foundations, app_domain y billing. Pruebas: `tests/unit/offers-migration.test.ts` (PGlite, más de 140 casos, con la matriz completa de transiciones entre los nueve estados).

`public.offers`:
| Grupo | Columnas |
|---|---|
| Identidad | `id`, `reference` (`ECC-O-AAAA-NNNN`, contador por año con bloqueo de fila), `status` |
| Destinatario | `recipient_email` (recortado y en minúsculas ASCII), `recipient_name`, `entity_id` (empresa vinculada) |
| Contenido (se congela al enviar) | `title`, `items` (1 a 20 partidas `{description, quantity, unit_amount_cents}`), `amount_cents` (= suma de las partidas, lo comprueba el disparador), `currency` (`eur`), `billing_interval` (`one_off`, `month`, `quarter`, `year`), `grants_plan` (`empresa` o nulo) y `plan_limits`, `engagement_template`, `conditions`, `validity_days` (1 a 90, 30 por defecto) |
| Congelado al enviar | `terms_version`, `content_sha256` (sha256 del contenido canónico) |
| Enlace | `token_hash` (sha256 hex, único; NUNCA el token), `send_count`, `sent_at`, `last_sent_at`, `expires_at`, `first_viewed_at` |
| Aceptación y pago | `accepted_at`, `accepted_by`, `paid_at`, `stripe_checkout_session_id`, `stripe_subscription_id`, `stripe_payment_intent_id` |
| Rechazo y devolución (D-045) | `declined_at`, `declined_by`, `decline_reason`, `refunded_at`, `stripe_refund_id` |
| Cancelación | `cancelled_at`, `cancelled_by`, `cancel_reason` |
| Privacidad | `anonymised_at` |
| Traza | `created_by` (personal, sin clave foránea), `created_at`, `updated_at` |

`app_private.offer_sessions`: historial de TODAS las sesiones de Checkout abiertas para una oferta (`session_id`, `offer_id`, `state` = `open`, `completed` o `expired`). Sin acceso para nadie salvo las funciones.

Además `service_payments.offer_id` y `user_plan_overrides.offer_id` (nulos, `ON DELETE SET NULL`, sin GRANT para clientes). Para O3: el cobro de una oferta de pago único crea una fila de `service_payments` con ese `offer_id`; la excepción de plan Empresa la crea el personal al aceptar el encargo, con el mismo `offer_id`.

### Máquina de estados (disparador `app_private.offers_guard`, vale para cualquier camino de escritura)
```
draft ──send──> sent ──POST vista──> viewed
  │              │  ^                  │
  │              │  └──── reenvío ─────┤        (el reenvío rota el enlace y vuelve a «sent»)
  │              ├──accept──> accepted <┘ ──webhook──> paid ──decline──> declined
  └─cancel─> cancelled <─ cancel (también desde sent, viewed y accepted)      │
                  sent|viewed ──caduca──> expired        paid ──devolución──> refunded <──┘
```
`refunded`, `expired` y `cancelled` son finales. Reglas del disparador:
- Tras salir de `draft` el contenido (incluido destinatario, nombre y condiciones) es inmutable; solo la anonimización puede vaciar correo, nombre y condiciones, con la forma exacta del borrado y solo en estados finales.
- El enlace (`token_hash`, `expires_at`, `sent_at`, `last_sent_at`, `send_count`) solo cambia al enviar o reenviar, y TODA entrada en `sent` rota el hash y suma un envío (también `viewed` → `sent`).
- La empresa (`entity_id`) solo se fija al aceptar (o se anula si se borra la empresa). `first_viewed_at` no se reescribe ni se fija tras aceptar o pagar.
- Aceptación, pago, rechazo, devolución y cancelación solo se escriben en su propia transición.
- La sesión de Checkout solo cambia con la oferta `accepted` y nunca en la misma sentencia que un cambio de estado (por eso `offer_mark_paid` la fija antes, en otra sentencia).
- Una oferta aceptada no caduca por el barrido (la vigencia es para aceptar): solo la cancela el personal. Una oferta con el enlace vencido, aunque el barrido aún no la haya marcado, no se reenvía: se crea otra.

### Acceso (RLS y privilegios)
- RLS activada con la política restrictiva `mfa_required` y SIN políticas permisivas ni GRANT para `anon`, `authenticated` ni `service_role`. El administrador tampoco lee por RLS (mismo criterio que el resto de ECC): todo pasa por funciones `SECURITY DEFINER` con `search_path` fijo que solo ejecuta `service_role` y que además comprueban el rol del JWT.
- `admin_offer_*`: exigen un administrador activo (`app_private.require_admin_user(p_admin)`) y escriben `admin_audit_log` en la misma transacción (solo metadatos: referencia, estados, importe, longitud del texto; nunca el correo del destinatario ni el texto de condiciones, motivos o búsquedas). Acciones: `offer.create`, `offer.update`, `offer.send`, `offer.resend`, `offer.cancel`, `offer.decline`, `offer.list` (también el listado), `offer.detail` (la ficha), `offer.anonymise`, y del sistema (`admin_id` todo ceros) `offer.expire_sweep` y `offer.purge`.
- `offer_*`: las llama el servidor de la página pública y el webhook. El destinatario nunca toca la tabla.

### Funciones SQL
| Función | Quién | Qué hace |
|---|---|---|
| `admin_offer_create(p_admin, p_admin_email, p_data jsonb)` | admin | Borrador; devuelve `{id, reference}` |
| `admin_offer_update(p_admin, p_admin_email, p_id, p_data)` | admin | Solo borradores; solo los campos enviados |
| `admin_offer_send(p_admin, p_admin_email, p_id, p_token_hash, p_terms_version)` | admin | Primer envío: congela términos y huella; reenvío (solo con el enlace vigente): rota el enlace y renueva la caducidad |
| `admin_offer_cancel(p_admin, p_admin_email, p_id, p_reason)` | admin | Idempotente. Devuelve `{changed, open_session_id}`: la sesión de Checkout aún abierta, para caducarla en Stripe (L5). No cancela pagadas |
| `admin_offer_decline(p_admin, p_admin_email, p_id, p_reason)` | admin | `paid` → `declined` (D-045); idempotente. La devolución la hace quien llama en Stripe |
| `admin_offer_list(p_admin, p_admin_email, p_status, p_search, p_after_created, p_after_id, p_limit)` | admin | Paginación por clave; `status` almacenado y `effective_status`; audita `offer.list` |
| `admin_offer_detail(p_admin, p_admin_email, p_id)` | admin | Ficha completa sin `token_hash` (`has_link`), con las sesiones; audita la lectura |
| `admin_offer_anonymise(p_admin, p_admin_email, p_id)` | admin | Derecho de supresión de una oferta (ver «Privacidad») |
| `offers_expire_due()` | cron | `sent`/`viewed` con enlace vencido a `expired`; devuelve cuántas |
| `offers_purge_due()` | cron | Barrido y anonimización por plazo de conservación (ver «Privacidad»); devuelve cuántas |
| `offer_lookup(p_token_hash)` | servidor público | Campos mínimos y estado efectivo; `null` si no existe, es borrador o el hash no vale. No escribe |
| `offer_recipient_email(p_token_hash)` | servidor público | Correo completo SOLO para precargar el alta o el acceso en el servidor (oferta enviada vigente o aceptada) |
| `offer_mark_viewed(p_token_hash)` | servidor público | `sent` → `viewed` una sola vez |
| `offer_accept(p_token_hash, p_user, p_entity)` | servidor público | Un solo uso (bloqueo de fila). Exige correo verificado igual al del destinatario (minúsculas ASCII, sin plegar Unicode), o ser propietario/administrador de la empresa de la oferta |
| `offer_checkout_data(p_id, p_user)` | servidor | Datos del Checkout, solo de una oferta `accepted` por ese usuario; incluye `has_completed_session` |
| `offer_set_checkout_session(p_id, p_user, p_session_id, p_previous)` | servidor | Comparar y cambiar la sesión guardada y apuntarla en el historial. Solo quien aceptó; `offer_session_completed` si alguna sesión consta completada |
| `offer_record_session(p_id, p_session_id, p_state)` | webhook | Marca una sesión del historial `completed` o `expired` (una completada no vuelve atrás) |
| `offer_mark_paid(p_id, p_session_id, p_subscription_id, p_payment_intent_id, p_amount_subtotal, p_currency, p_payer)` | webhook | Devuelve `paid`, `already_paid`, `duplicate` o `not_payable` (ver contrato de O3) |
| `offer_mark_refunded(p_id, p_refund_id)` | webhook | `paid`/`declined` → `refunded`; idempotente (`already_refunded`, `refunded_other`) |

Errores de la base (mensaje estable): `offer_invalid_data`, `offer_invalid_items`, `offer_amount_mismatch`, `offer_not_found`, `offer_not_available`, `offer_not_editable`, `offer_not_sendable`, `offer_not_cancellable`, `offer_not_declinable`, `offer_not_refundable`, `offer_not_erasable`, `offer_not_payable`, `offer_session_mismatch`, `offer_session_unknown`, `offer_session_completed`, `offer_payment_mismatch`, `offer_email_mismatch`, `offer_entity_forbidden`, `offer_transition_invalid`, `offer_immutable`, `offer_resend_must_rotate`, `permission denied`. La capa de servidor los traduce uno a uno a `OfferError.code`.

## Lo que ve quien tiene el enlace (`offer_lookup`)
- Oferta viva (`sent`, `viewed`, `accepted`): referencia, estado, correo ENMASCARADO (`a***@dominio`), nombre, título, partidas, importe, periodicidad, plan y límites, condiciones, versión de términos y fechas de envío y caducidad. Sin `entity_id`, sin `token_hash`, sin huella, sin creador ni ids de Stripe.
- Estado final o con dinero (`paid`, `declined`, `refunded`, `expired`, `cancelled`), también si el enlace venció sin barrer: SOLO `{reference, status}`. Así un enlace antiguo reenviado o filtrado no enseña ni el correo ni el contenido de lo ya cerrado.
- Para precargar el alta con el correo del destinatario, el servidor llama a `offerRecipientEmail` y lo mete en el formulario de esa página; el correo completo no viaja en ninguna otra respuesta.

## Enlace y token (`src/lib/security/link-token.ts`, reutilizable por TEAM)
32 bytes aleatorios del sistema en base64url sin relleno (43 caracteres). En la base solo el sha256 en hexadecimal. `generateLinkToken()`, `hashLinkToken()`, `isWellFormedLinkToken()`, `linkTokenHashesEqual()` y `verifyLinkToken()` (comparación en tiempo constante). El token en claro solo existe en la respuesta de `sendOffer` (para el correo) y en la URL del destinatario; no se guarda, no se registra y no viaja en `?next=` (O3: la ruta lo cambia por la cookie `ecc_offer`, httpOnly, 2 h, y sigue con `next=/oferta/continuar/`).

La URL del enlace sale siempre de `site.url` (en staging, `NEXT_PUBLIC_SITE_URL`): `offerUrl(token)` y `buildOfferCheckout` ya no admiten un origen elegido por el llamante (L8).

## Privacidad: anonimización y purga
`recipient_email`, `recipient_name`, `conditions` y los motivos de cancelación o rechazo son datos personales.
- Anonimizar (`admin_offer_anonymise` a petición, `offers_purge_due` por plazo): correo = `erased+<id>@invalid.invalid`, nombre, condiciones, motivos y `accepted_by` nulos, `anonymised_at` = ahora. Se conservan referencia, estado, importes, fechas e ids de Stripe (obligaciones contables y fiscales). El disparador solo admite esa forma exacta del borrado y solo en estados finales.
- Cuándo: `expired` y `cancelled`, siempre (a petición) y de oficio pasados **90 días**. `paid`, `declined` y `refunded`, solo pasados **2190 días (6 años)** desde la devolución o el pago. Una oferta viva, aceptada o con dinero reciente da `offer_not_erasable`.
- **Los plazos son PROVISIONALES**, a la espera de la decisión del propietario y del letrado (LAUNCH-PLAN §6, plazos de conservación abiertos). Viven en un solo sitio: las funciones `app_private.offer_unpaid_retention_days()` y `app_private.offer_paid_retention_days()`; cambiarlos es sustituir esas dos funciones en una migración nueva.
- `offers_purge_due` la llama el cron tras el barrido de caducidad (O2 la añade al registro de trabajos), procesa hasta 500 filas por pasada y audita al sistema (`offer.purge`, solo el número).

## Capa de servidor (`src/server/offers/`)
- `schema.ts`: validación en la frontera con zod (mismos límites que la base: correo en minúsculas ASCII —el signo Kelvin no se pliega—, topes de importe), los estados y los tipos `PublicOffer` (`PublicOfferOpen` o `PublicOfferFinal`, `isOpenOffer`).
- `service.ts`: `createOfferDraft`, `updateOfferDraft`, `sendOffer` (devuelve `{token, url, ...}`; `termsVersion` la pone el llamante), `cancelOffer` (devuelve `{changed, openSessionId}`), `declineOffer`, `listOffers(actor, filtros)`, `getOfferDetail`, `anonymiseOffer`, `expireDueOffers`, `purgeDueOffers`, `lookupOfferByToken`, `offerRecipientEmail`, `markOfferViewed`, `acceptOffer`, `loadOfferForCheckout`, `linkOfferCheckoutSession(offerId, userId, session, previous)`, `recordOfferSession`, `markOfferPaid`, `markOfferRefunded`, `offerPath`, `offerUrl`. Dependencias inyectadas (`db` con `rpc`, `newToken`); no hay reloj inyectable porque la base no acepta hora.
- `errors.ts`: `OfferError` con códigos específicos (`invalid`, `not_found`, `not_available`, `not_editable`, `not_sendable`, `not_cancellable`, `not_declinable`, `not_refundable`, `not_erasable`, `not_payable`, `session_mismatch`, `session_unknown`, `session_completed`, `payment_mismatch`, `email_mismatch`, `entity_forbidden`, `immutable`, `transition_invalid`, `forbidden`, `unavailable`). Lo que se registra no lleva valores.
- `checkout-params.ts`: `buildOfferCheckout(input)` es una función pura que devuelve `{params, idempotencyKey}` para `stripe.checkout.sessions.create` (O3 la llamará con `createOpenSession` de `billing/checkout.ts`). Pago único: modo `payment`, una línea por partida con `price_data` (`tax_behavior: exclusive`), factura. Recurrente: modo `subscription`, `price_data.recurring` (trimestre = 3 meses) y sin `ecc_plan`. `automatic_tax`, `tax_id_collection`, dirección obligatoria y `metadata.ecc_offer_id` en sesión, PaymentIntent, factura y suscripción. Clave: `ecc-offer-<id>-<sesión previa o first>-<ventana de 30 min>-<idioma>` (el esquema de `createServiceCheckout`); una sesión previa de más de 80 caracteres entra con su sha256 para no pasar de los 255 que admite Stripe. Rechaza importes por encima de los topes.

## Lo que O2 y O3 deben hacer (contrato)
O2 (admin y correo)
1. Cada acción de `/admin/ofertas/` pasa por `requireAdmin()` y llama a `src/server/offers/service.ts` con `{id, email}` del administrador (también el listado). No hay otra forma de escribir ni de leer.
2. El correo de envío (inglés y español, con `Idempotency-Key`) lleva `SentOffer.url`; el token no se guarda ni se registra. Reenviar genera otro (`sendOffer` otra vez).
3. `termsVersion`: pasar `TERMS_VERSION` cuando la unidad de términos esté integrada (en O1 es un parámetro validado: `^[A-Za-z0-9._-]{1,40}$`).
4. **Cancelar (L5)**: `cancelOffer` devuelve `openSessionId`. Si no es nulo, `/admin/ofertas/` llama a `stripe.checkout.sessions.expire(openSessionId)` y después a `recordOfferSession(offerId, id, "expired")`. Si la sesión ya estaba pagada, el webhook lo resuelve (`not_payable`, ver O3.7).
5. **Rechazar (D-045)**: `declineOffer` y, en el mismo flujo, devolver el importe íntegro en Stripe (`refunds.create` con clave de idempotencia `ecc-offer-refund-<id>`). Cuando llega `charge.refunded` el webhook llama a `markOfferRefunded`. Para suscripciones, cancelar también la suscripción de la oferta (la baja de estas cuotas solo la hace ECC).
6. Anonimización a petición: `anonymiseOffer`; si da `not_erasable`, mostrar el motivo (estado vivo o plazo de conservación).
7. Añadir `expireDueOffers` y `purgeDueOffers` al registro de trabajos de `src/server/cron/registry.ts` (fichero compartido: lo hace el integrador; la purga va después del barrido).
8. Enlazar `/admin/ofertas/` en la navegación del admin y registrar la función en `feature-registry.ts` (ficheros compartidos).

O3 (página pública, Checkout y webhook)
1. `GET /oferta/[token]/`: `lookupOfferByToken` (no escribe; `noindex`, `no-store`, CSP con nonce, `Referrer-Policy: no-referrer`). En estados finales solo hay referencia y estado: mostrar una pantalla neutra. La marca de «vista» es un POST del navegador (`markOfferViewed`).
2. **Segundo factor (L6)**: antes de aceptar y de pagar, si la cuenta tiene un factor registrado (o el plan lo exige), la página exige `aal2` en la sesión del servidor. La base no ve el JWT del usuario en `service_role`, así que no puede comprobarlo: es obligación de la capa de servidor llamar a `getAuthenticatorAssuranceLevel` y redirigir a `/acceso/verificar/` si falta. Tiene que tener prueba propia en O3.
3. Aceptar: con sesión; el `userId` sale de la sesión del servidor, nunca del cliente. `acceptOffer` ya garantiza un solo uso, correo verificado o empresa, y caducidad. Mapear `email_mismatch`, `not_available` y `entity_forbidden` a pantallas claras.
4. **Pagar y `reusableSession` (M4, obligatorio)**: `loadOfferForCheckout(offerId, userId)` → `ensureCustomer` → decidir si se reutiliza la sesión guardada → `buildOfferCheckout` → `createOpenSession` → `linkOfferCheckoutSession(offerId, userId, nueva, anterior)`. La decisión sigue la misma regla que `reusableSession` de `billing/checkout.ts` (U7) con una exigencia más:
   - Si `has_completed_session` es verdadero, NO se abre otra sesión: se muestra «pago en curso o ya realizado» (un pago completado, sea inmediato o asíncrono pendiente, bloquea uno nuevo). La base lo impone con `offer_session_completed`.
   - Si la sesión guardada sigue abierta en Stripe (`status = open`, no caducada), se reutiliza su URL; si Stripe dice `complete`, se registra con `recordOfferSession(..., "completed")` y se muestra «pago en curso».
   - Si hay que abrir otra, se pasa como `previous` la guardada: «comparar y cambiar». `false` = otra petición se adelantó: volver a leer. Las sesiones sustituidas quedan en el historial; una sesión antigua que cobre después se reconoce (ver 7).
   - Para pago único, crear antes la fila de `service_payments` con `offer_id`.
5. El `p_user` de `linkOfferCheckoutSession` es siempre el de la sesión del servidor: solo quien aceptó la oferta puede abrir su Checkout.
6. Webhook: enrutar por `metadata.ecc_offer_id` ANTES del flujo del plan Control (LAUNCH-PLAN, decisión de diseño del 05/12/2026), tanto en `checkout.session.*` como en `customer.subscription.*`, `invoice.*` y `charge.*`. Una suscripción de oferta (sin `ecc_plan`) NO debe sobrescribir la suscripción Control del mismo usuario: se reconoce por `ecc_offer_id` y no pasa por `syncSubscription`. Prueba propia.
7. **Flujo de pago del webhook** (`checkout.session.completed`, y `async_payment_succeeded` si procede):
   1. `recordOfferSession(offerId, session.id, "completed")` (también con `async_payment_failed` → `expired`; `checkout.session.expired` → `expired`).
   2. `markOfferPaid(offerId, {sessionId, amountSubtotalCents: session.amount_subtotal, currency: session.currency, payerId: session.client_reference_id, subscriptionId, paymentIntentId})`.
   3. `paid`: nada más (no se activa el plan ni el encargo). `already_paid`: reintento del evento, sin efecto.
   4. `duplicate` (segundo cobro de una oferta ya pagada, incluida una sesión antigua) o `not_payable` (oferta cancelada o no aceptada): **devolver el cobro** (`refunds.create` con clave `ecc-offer-refund-<session id>`), cancelar la suscripción si la hay y avisar al personal. Nunca marcar pagada por segunda vez.
   5. `payment_mismatch` (importe, moneda o pagador no coinciden): devolver igual y alertar; el error se registra sin valores.
   6. `offer_session_unknown`: la sesión dice ser de una oferta pero no consta en el historial: no marcar nada, alertar y devolver tras revisión.
8. Devoluciones: `charge.refunded` de un cobro de oferta → `markOfferRefunded(offerId, refund.id)`.

## Pendiente fuera de O1 (no hecho a propósito)
- Pantallas, correo, página pública, Checkout real y webhook (O2 y O3).
- Decisión del propietario y del letrado sobre los plazos de conservación (hoy provisionales: 90 días y 6 años). Cualquier cambio es una migración que sustituye las dos funciones de plazo.
- La referencia `ECC-O-AAAA-NNNN` es correlativa y no es un secreto: nada se busca ni se autoriza por ella (el acceso es el token de 256 bits). Se acepta así; si se quisiera una referencia no adivinable habría que añadir un sufijo aleatorio.
- La migración está sin aplicar y sin probar contra un Supabase real (solo PGlite).
