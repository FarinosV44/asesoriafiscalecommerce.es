# Ofertas personalizadas (unidad OFFERS)

Una oferta es una propuesta cerrada que el superadmin prepara y envía a una persona o empresa concreta: partidas con importe, pago único o cuota recurrente, plan Empresa opcional, condiciones y plantilla de encargo. El destinatario la ve con el enlace; para aceptarla y pagarla necesita cuenta (docs/LAUNCH-PLAN.md §2.1 y §6).

Estado: **O1 hecha y endurecida tras dos rondas de auditoría de seguridad y privacidad** (esquema, máquina de estados, `src/server/offers/*`, `src/lib/security/link-token.ts`). Faltan O2 (pantallas de `/admin/ofertas/` y correo) y O3 (página pública, Checkout y webhook). Nada de esto está aplicado en ningún proyecto ni llama a Stripe.

## Reglas que no se discuten
- Ver la oferta: basta el enlace. Aceptar y pagar: cuenta (correo prerrellenado, Google, alta de la empresa en el mismo paso).
- Pagar no inicia el encargo (D-045): lo activa el personal al aceptar el encargo; si ECC lo rechaza, devuelve el importe íntegro (`declined` → `refunded`). Por eso `offer_mark_paid` no toca el plan ni el encargo.
- Las cuotas recurrentes de Gestión contratadas por oferta solo se cancelan a través de ECC (el portal de Stripe se configura sin `subscription_cancel`: LAUNCH-PLAN, decisión de diseño del 05/12/2026): el aviso va en el botón de pago y el cierre del encargo cierra la cuota (O3).
- Importes en céntimos enteros, sin IVA, en euros. El IVA lo calcula Stripe Tax (D-065). Tope: 99.999.999 céntimos por partida y 100.000.000 en total (`OFFER_MAX_UNIT_CENTS`, `OFFER_MAX_AMOUNT_CENTS`).
- Un cobro solo se da por bueno con `payment_status = paid` (F2), y solo la devolución TOTAL del PaymentIntent registrado de la oferta la cierra como devuelta (F1). Cualquier otro cobro o devolución (duplicados, ofertas canceladas) se registra y se devuelve sin cambiar el estado de la oferta.
- El reloj es el de la base: ninguna función SQL acepta una hora del llamante (no se puede aceptar una oferta vencida ni alargar un plazo con una hora falsa). Las pruebas envejecen filas con el propietario y `session_replication_role = replica`.

## Migración `supabase/migrations/20261206110000_offers.sql` (reversión: `supabase/rollback/20261206110000_offers.down.sql`)
Exige foundations, app_domain y billing. Pruebas: `tests/unit/offers-migration.test.ts` (PGlite, más de 140 casos, con la matriz completa de transiciones entre los nueve estados) y `tests/unit/offers-hardening.test.ts` (segunda ronda de auditoría).

`public.offers`:
| Grupo | Columnas |
|---|---|
| Identidad | `id`, `reference` (`ECC-O-AAAA-NNNN`, contador por año con bloqueo de fila), `status` |
| Destinatario | `recipient_email` (recortado y en minúsculas ASCII), `recipient_name`, `entity_id` (empresa vinculada) |
| Contenido (se congela al enviar) | `title`, `items` (1 a 20 partidas `{description, quantity, unit_amount_cents}`), `amount_cents` (= suma de las partidas, lo comprueba el disparador), `currency` (`eur`), `billing_interval` (`one_off`, `month`, `quarter`, `year`), `grants_plan` (`empresa` o nulo) y `plan_limits`, `engagement_template`, `conditions`, `validity_days` (1 a 90, 30 por defecto) |
| Congelado al enviar | `terms_version`, `content_sha256` (sha256 del contenido canónico MÁS una sal aleatoria por oferta) y `content_salt` (la sal; se anula al anonimizar, así la huella que sobrevive no permite comprobar un correo o un texto adivinados, F7) |
| Enlace | `token_hash` (sha256 hex, único; NUNCA el token), `send_count`, `sent_at`, `last_sent_at`, `expires_at`, `first_viewed_at` |
| Aceptación y pago | `accepted_at`, `accepted_by`, `paid_at`, `stripe_checkout_session_id`, `stripe_subscription_id`, `stripe_payment_intent_id` |
| Rechazo y devolución (D-045) | `declined_at`, `declined_by`, `decline_reason`, `refunded_at`, `stripe_refund_id` |
| Cancelación | `cancelled_at`, `cancelled_by`, `cancel_reason` |
| Privacidad | `anonymised_at` |
| Traza | `created_by` (personal, sin clave foránea), `created_at`, `updated_at` |

`app_private.offer_sessions`: historial de TODAS las sesiones de Checkout abiertas para una oferta (`session_id`, `offer_id`, `state` = `open`, `completed`, `expired` o `failed`). `failed` (`async_payment_failed`) y `expired` no impiden abrir otra sesión; `completed` sí. `app_private.offer_refunds`: toda devolución vista por el webhook (`refund_id`, `offer_id`, `payment_intent_id`, `full_refund`). Sin acceso para nadie salvo las funciones.

Además `service_payments.offer_id` y `user_plan_overrides.offer_id` (nulos, `ON DELETE SET NULL`, sin GRANT para clientes). Para O3: el cobro de una oferta de pago único puede crear una fila de `service_payments` con ese `offer_id` solo desde el webhook y ya pagada (F6); la excepción de plan Empresa la crea el personal al aceptar el encargo, con el mismo `offer_id`.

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
- Tras salir de `draft` el contenido (incluido destinatario, nombre y condiciones) es inmutable; solo la anonimización puede vaciar correo, nombre y condiciones y sustituir título y texto de las partidas, con la forma exacta del borrado y solo en estados finales.
- El enlace (`token_hash`, `expires_at`, `sent_at`, `last_sent_at`, `send_count`) solo cambia al enviar o reenviar, y TODA entrada en `sent` rota el hash y suma un envío (también `viewed` → `sent`).
- La empresa (`entity_id`) solo se fija al aceptar (o se anula si se borra la empresa). `first_viewed_at` no se reescribe ni se fija tras aceptar o pagar.
- Aceptación, pago, rechazo, devolución y cancelación solo se escriben en su propia transición.
- La sesión de Checkout solo cambia con la oferta `accepted` y nunca en la misma sentencia que un cambio de estado (por eso `offer_mark_paid` la fija antes, en otra sentencia).
- Una oferta aceptada no caduca por la vigencia del enlace (la vigencia es para aceptar); si sigue sin pagar a los 14 días, el barrido la cancela sola (ver «Cancelación automática», F8). Una oferta con el enlace vencido, aunque el barrido aún no la haya marcado, no se reenvía: se crea otra.
- Una oferta nace como borrador LIMPIO: el INSERT rechaza cualquier campo de enlace, aceptación, pago, rechazo, devolución, cancelación, Stripe o borrado (N1). Solo pasa a `expired` una oferta cuyo enlace ya venció, y un envío o reenvío solo puede fijar una caducidad entre ahora y la vigencia de la oferta (N2). El PaymentIntent de una oferta recurrente puede enlazarse después, una sola vez (nulo → valor), sin cambiar nada más.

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
| `admin_offer_cancel(p_admin, p_admin_email, p_id, p_reason)` | admin | Idempotente. Devuelve `{changed, open_session_ids}`: TODAS las sesiones de Checkout aún abiertas, para caducarlas en Stripe (L5, N4). No cancela pagadas |
| `admin_offer_decline(p_admin, p_admin_email, p_id, p_reason)` | admin | `paid` → `declined` (D-045); idempotente. La devolución la hace quien llama en Stripe |
| `admin_offer_list(p_admin, p_admin_email, p_status, p_search, p_after_created, p_after_id, p_limit)` | admin | Paginación por clave; `status` almacenado y `effective_status`; audita `offer.list` |
| `admin_offer_detail(p_admin, p_admin_email, p_id)` | admin | Ficha completa sin `token_hash` (`has_link`), con las sesiones; audita la lectura |
| `admin_offer_anonymise(p_admin, p_admin_email, p_id)` | admin | Derecho de supresión de una oferta (ver «Privacidad») |
| `offers_expire_due()` | cron | `sent`/`viewed` con enlace vencido a `expired`; cancela las aceptadas sin pagar a los 14 días y los borradores de más de 90 (F8). Devuelve cuántas ofertas cambió y audita los tres números |
| `offers_purge_due()` | cron | Barrido y anonimización por plazo de conservación (ver «Privacidad»); devuelve cuántas |
| `offer_lookup(p_token_hash)` | servidor público | Campos mínimos y estado efectivo; `null` si no existe, es borrador o el hash no vale. No escribe |
| `offer_recipient_email(p_token_hash)` | servidor público | Correo completo SOLO para precargar el alta o el acceso en el servidor (oferta enviada o vista con el enlace vigente; no aceptada ni en estado final) |
| `offer_mark_viewed(p_token_hash)` | servidor público | `sent` → `viewed` una sola vez |
| `offer_accept(p_token_hash, p_user, p_entity)` | servidor público | Un solo uso (bloqueo de fila). Exige correo verificado igual al del destinatario (minúsculas ASCII, sin plegar Unicode), o ser propietario/administrador de la empresa de la oferta |
| `offer_checkout_data(p_id, p_user)` | servidor | Datos del Checkout, solo de una oferta `accepted` por ese usuario; incluye `has_completed_session` |
| `offer_set_checkout_session(p_id, p_user, p_session_id, p_previous)` | servidor | Comparar y cambiar la sesión guardada y apuntarla en el historial. Solo quien aceptó; `offer_session_completed` si alguna sesión consta completada |
| `offer_record_session(p_id, p_session_id, p_state)` | webhook | Marca una sesión del historial `completed`, `expired` o `failed`: open → cualquiera; expired → completed (carrera); completed → failed salvo la sesión que ya cobró la oferta; lo demás se ignora. Devuelve el estado resultante |
| `offer_mark_paid(p_id, p_session_id, p_subscription_id, p_payment_intent_id, p_amount_subtotal, p_currency, p_payer, p_payment_status)` | webhook | Solo con `p_payment_status = 'paid'` (`offer_payment_not_settled` si no). Devuelve `paid`, `already_paid`, `duplicate` o `not_payable`; el pagador debe ser quien aceptó (con la cuenta borrada, `offer_payment_mismatch`) |
| `offer_mark_refunded(p_id, p_payment_intent_id, p_refund_id, p_full)` | webhook | Registra toda devolución. Solo la TOTAL del PaymentIntent registrado de la oferta la pasa a `refunded` (`refunded`, `already_refunded`); parcial → `partial`; otro cobro → `recorded_other`; si el pago de la oferta aún no consta, `offer_not_refundable` (el evento falla y Stripe reintenta) |
| `offer_bind_payment_intent(p_id, p_subscription_id, p_payment_intent_id)` | webhook | Enlaza una sola vez el PaymentIntent de la primera factura de una oferta recurrente (solo con la suscripción de la oferta) |
| `offer_lookup_by_stripe(p_session_id, p_subscription_id, p_payment_intent_id)` | webhook | Id de la oferta a la que pertenece una sesión (también sustituida), una suscripción o un PaymentIntent (de la oferta o de una devolución registrada); null si ninguno |

Errores de la base (mensaje estable): `offer_invalid_data`, `offer_invalid_items`, `offer_amount_mismatch`, `offer_not_found`, `offer_not_available`, `offer_not_editable`, `offer_not_sendable`, `offer_not_cancellable`, `offer_not_declinable`, `offer_not_refundable`, `offer_not_erasable`, `offer_not_payable`, `offer_payment_not_settled`, `offer_session_mismatch`, `offer_session_unknown`, `offer_session_completed`, `offer_payment_mismatch`, `offer_email_mismatch`, `offer_entity_forbidden`, `offer_transition_invalid`, `offer_immutable`, `offer_resend_must_rotate`, `permission denied`. La capa de servidor los traduce uno a uno a `OfferError.code`.

## Lo que ve quien tiene el enlace (`offer_lookup`)
- Oferta viva (`sent`, `viewed`, `accepted`): `id`, referencia, estado, correo ENMASCARADO (`a***@dominio`), nombre, título, partidas, importe, periodicidad, plan y límites, condiciones, versión de términos y fechas de envío y caducidad. Sin `entity_id`, sin `token_hash`, sin huella, sin creador ni ids de Stripe.
- Estado final o con dinero (`paid`, `declined`, `refunded`, `expired`, `cancelled`), también si el enlace venció sin barrer: SOLO `{reference, status}`. Así un enlace antiguo reenviado o filtrado no enseña ni el correo ni el contenido de lo ya cerrado.
- Para precargar el alta con el correo del destinatario, el servidor llama a `offerRecipientEmail` y lo mete en el formulario de esa página; el correo completo no viaja en ninguna otra respuesta.

## Enlace y token (`src/lib/security/link-token.ts`, reutilizable por TEAM)
32 bytes aleatorios del sistema en base64url sin relleno (43 caracteres). En la base solo el sha256 en hexadecimal. `generateLinkToken()`, `hashLinkToken()`, `isWellFormedLinkToken()`, `linkTokenHashesEqual()` y `verifyLinkToken()` (comparación en tiempo constante). El token en claro solo existe en la respuesta de `sendOffer` (para el correo) y en la URL del destinatario; no se guarda, no se registra y no viaja en `?next=` (O3: la ruta lo cambia por la cookie `ecc_offer`, httpOnly, 2 h, y sigue con `next=/oferta/continuar/`).

La URL del enlace sale siempre de `site.url` (en staging, `NEXT_PUBLIC_SITE_URL`): `offerUrl(token)` y `buildOfferCheckout` ya no admiten un origen elegido por el llamante (L8).

## Privacidad: anonimización y purga
`recipient_email`, `recipient_name`, `conditions` y los motivos de cancelación o rechazo son datos personales.
- Anonimizar (`admin_offer_anonymise` a petición, `offers_purge_due` por plazo): correo = `erased+<id>@invalid.invalid`, nombre, condiciones, motivos, `accepted_by` y la sal de la huella nulos, título = `[erased]` y texto de cada partida = `[erased]` (N5), `anonymised_at` = ahora. Se conservan referencia, estado, cantidades e importes, fechas e ids de Stripe (obligaciones contables y fiscales). El disparador solo admite esa forma exacta del borrado y solo en estados finales.
- Cuándo: `expired` y `cancelled`, siempre (a petición) y de oficio pasados **90 días**. `paid`, `declined` y `refunded`, solo pasados **2190 días (6 años)** desde la devolución o el pago. Una oferta viva, aceptada o con dinero reciente da `offer_not_erasable`.
- **Los plazos son PROVISIONALES**, a la espera de la decisión del propietario y del letrado (LAUNCH-PLAN §6, plazos de conservación abiertos). Viven en un solo sitio: las funciones `app_private.offer_unpaid_retention_days()` (90), `app_private.offer_paid_retention_days()` (2190), `app_private.offer_accepted_unpaid_days()` (14) y `app_private.offer_draft_stale_days()` (90); cambiarlos es sustituir esas funciones en una migración nueva.
- `offers_purge_due` la llama el cron tras el barrido de caducidad (O2 la añade al registro de trabajos), procesa hasta 500 filas por pasada y audita al sistema (`offer.purge`, solo el número).

### Cancelación automática (F8)
Para que una oferta abandonada no guarde datos personales para siempre, `offers_expire_due` (cron) cancela sola una oferta **aceptada sin pagar** a los 14 días (`cancel_reason = auto_unpaid`) y un **borrador** sin enviar a los 90 (`auto_stale_draft`), con `cancelled_by` = id de sistema (todo ceros). Después siguen el plazo de las canceladas y `offers_purge_due` las anonimiza. Las sesiones de Checkout abiertas de una oferta así cancelada caducan solas en Stripe (como mucho 24 h); si una se pagara, `offer_mark_paid` devuelve `not_payable` y el webhook devuelve el cobro. Plazos provisionales, como los de conservación.

## Capa de servidor (`src/server/offers/`)
- `schema.ts`: validación en la frontera con zod (mismos límites que la base: correo en minúsculas ASCII —el signo Kelvin no se pliega—, topes de importe), los estados y los tipos `PublicOffer` (`PublicOfferOpen` o `PublicOfferFinal`, `isOpenOffer`).
- `service.ts`: `createOfferDraft`, `updateOfferDraft`, `sendOffer` (devuelve `{token, url, ...}`; `termsVersion` la pone el llamante), `cancelOffer` (devuelve `{changed, openSessionIds}`), `declineOffer`, `listOffers(actor, filtros)`, `getOfferDetail`, `anonymiseOffer`, `expireDueOffers`, `purgeDueOffers`, `lookupOfferByToken`, `offerRecipientEmail`, `markOfferViewed`, `acceptOffer`, `loadOfferForCheckout`, `linkOfferCheckoutSession(offerId, userId, session, previous)`, `recordOfferSession` (`completed`, `expired` o `failed`), `markOfferPaid` (con `paymentStatus`), `markOfferRefunded(offerId, {paymentIntentId, refundId, full})`, `bindOfferPaymentIntent`, `lookupOfferByStripe`, `offerPath`, `offerUrl`. Dependencias inyectadas (`db` con `rpc`, `newToken`); no hay reloj inyectable porque la base no acepta hora.
- `errors.ts`: `OfferError` con códigos específicos (`invalid`, `not_found`, `not_available`, `not_editable`, `not_sendable`, `not_cancellable`, `not_declinable`, `not_refundable`, `not_erasable`, `not_payable`, `session_mismatch`, `session_unknown`, `session_completed`, `payment_not_settled`, `payment_mismatch`, `email_mismatch`, `entity_forbidden`, `immutable`, `transition_invalid`, `forbidden`, `unavailable`). Lo que se registra no lleva valores.
- `checkout-params.ts`: `buildOfferCheckout(input)` es una función pura que devuelve `{params, idempotencyKey}` para `stripe.checkout.sessions.create` (O3 la llamará con `createOpenSession` de `billing/checkout.ts`). Pago único: modo `payment`, una línea por partida con `price_data` (`tax_behavior: exclusive`), factura. Recurrente: modo `subscription`, `price_data.recurring` (trimestre = 3 meses) y sin `ecc_plan`. `automatic_tax`, `tax_id_collection`, dirección obligatoria y `metadata.ecc_offer_id` en sesión, PaymentIntent, factura y suscripción. Clave: `ecc-offer-<id>-<sesión previa o first>-<ventana de 30 min>-<idioma>` (el esquema de `createServiceCheckout`); una sesión previa de más de 80 caracteres entra con su sha256 para no pasar de los 255 que admite Stripe. Rechaza importes por encima de los topes.

## Lo que O2 y O3 deben hacer (contrato)
O2 (admin y correo)
1. Cada acción de `/admin/ofertas/` pasa por `requireAdmin()` y llama a `src/server/offers/service.ts` con `{id, email}` del administrador (también el listado). No hay otra forma de escribir ni de leer.
2. El correo de envío (inglés y español, con `Idempotency-Key`) lleva `SentOffer.url`; el token no se guarda ni se registra. Reenviar genera otro (`sendOffer` otra vez).
3. `termsVersion`: pasar `TERMS_VERSION` cuando la unidad de términos esté integrada (en O1 es un parámetro validado: `^[A-Za-z0-9._-]{1,40}$`).
4. **Cancelar (L5, N4)**: `cancelOffer` devuelve `openSessionIds` (todas las sesiones abiertas). `/admin/ofertas/` llama a `stripe.checkout.sessions.expire(id)` por cada una y después a `recordOfferSession(offerId, id, "expired")`. Si la sesión ya estaba pagada, el webhook lo resuelve (`not_payable`, ver O3.7).
5. **Rechazar (D-045)**: `declineOffer` y, en el mismo flujo, devolver el importe íntegro en Stripe (`refunds.create` sobre el PaymentIntent de la oferta, con clave de idempotencia `ecc-offer-refund-<id>`). Cuando llega `charge.refunded` el webhook llama a `markOfferRefunded` (O3.8). Para suscripciones, cancelar también la suscripción de la oferta (la baja de estas cuotas solo la hace ECC).
6. Anonimización a petición: `anonymiseOffer`; si da `not_erasable`, mostrar el motivo (estado vivo o plazo de conservación).
7. Añadir `expireDueOffers` y `purgeDueOffers` al registro de trabajos de `src/server/cron/registry.ts` (fichero compartido: lo hace el integrador; la purga va después del barrido).
8. Enlazar `/admin/ofertas/` en la navegación del admin y registrar la función en `feature-registry.ts` (ficheros compartidos).

O3 (página pública, Checkout y webhook)
1. `GET /oferta/[token]/`: `lookupOfferByToken` (no escribe; `noindex`, `no-store`, CSP con nonce, `Referrer-Policy: no-referrer`). En estados finales solo hay referencia y estado: mostrar una pantalla neutra. La marca de «vista» es un POST del navegador (`markOfferViewed`).
2. **Segundo factor (L6)**: antes de aceptar y de pagar, si la cuenta tiene un factor registrado (o el plan lo exige), la página exige `aal2` en la sesión del servidor. La base no ve el JWT del usuario en `service_role`, así que no puede comprobarlo: es obligación de la capa de servidor llamar a `getAuthenticatorAssuranceLevel` y redirigir a `/acceso/verificar/` si falta. Tiene que tener prueba propia en O3.
3. Aceptar: con sesión; el `userId` sale de la sesión del servidor, nunca del cliente. `acceptOffer` ya garantiza un solo uso, correo verificado o empresa, y caducidad. Mapear `email_mismatch`, `not_available` y `entity_forbidden` a pantallas claras.
4. **Pagar y `reusableSession` (M4, obligatorio)**: `loadOfferForCheckout(offerId, userId)` → `ensureCustomer` → decidir si se reutiliza la sesión guardada → `buildOfferCheckout` → `createOpenSession` → `linkOfferCheckoutSession(offerId, userId, nueva, anterior)`. La decisión sigue la regla de `reusableSession` de `src/server/billing/service-checkout.ts:59` (U7) con una exigencia más:
   - Si `has_completed_session` es verdadero, NO se abre otra sesión: se muestra «pago en curso o ya realizado» (un pago completado, sea inmediato o asíncrono pendiente, bloquea uno nuevo). La base lo impone con `offer_session_completed`. Una sesión `failed` (el cobro asíncrono falló) o `expired` no bloquea.
   - Si la sesión guardada sigue abierta en Stripe (`status = open`, no caducada), se reutiliza su URL; si Stripe dice `complete`, se registra con `recordOfferSession(..., "completed")` y se muestra «pago en curso».
   - Si hay que abrir otra, se pasa como `previous` la guardada: «comparar y cambiar». Si `linkOfferCheckoutSession` devuelve `false` (otra petición se adelantó), la sesión recién creada ha perdido: **caducarla en Stripe** (`checkout.sessions.expire`), registrarla `expired` y volver a leer. Las sesiones sustituidas quedan en el historial; una sesión antigua que cobre después se reconoce (ver 7).
   - **No se crea ninguna fila `service_payments` antes del cobro (F6).** `service_payments.offer_id` solo se usa, si se quiere reflejar el cobro en esa tabla, creando la fila DESDE EL WEBHOOK ya pagada y solo después de que `markOfferPaid` devuelva `paid`. Además `createServiceCheckout` rechaza (`ServicePaymentError("offer")`) cualquier fila con `offer_id`, para que una fila de oferta nunca se pague por el flujo de servicios.
5. El `p_user` de `linkOfferCheckoutSession` es siempre el de la sesión del servidor: solo quien aceptó la oferta puede abrir su Checkout.
6. **Enrutado de cada evento a su oferta (F5).** Se enruta ANTES del flujo del plan Control (LAUNCH-PLAN, decisión de diseño del 05/12/2026); una suscripción de oferta (sin `ecc_plan`) NO pasa por `syncSubscription` ni sobrescribe la suscripción Control del mismo usuario. Prueba propia. La metadata `ecc_offer_id` es solo una pista: el id se confirma siempre con la base (`lookupOfferByStripe`) antes de actuar.
   | Evento | Cómo se resuelve la oferta |
   |---|---|
   | `checkout.session.completed`, `.async_payment_succeeded`, `.async_payment_failed`, `.expired` | `session.metadata.ecc_offer_id`, confirmado con `lookupOfferByStripe({sessionId})` (la sesión debe constar en el historial, también una sustituida) |
   | `customer.subscription.created`, `.updated`, `.deleted` | `subscription.metadata.ecc_offer_id` (de `subscription_data.metadata`) o `lookupOfferByStripe({subscriptionId})` |
   | `invoice.*` de una suscripción | `invoice.parent.subscription_details.metadata.ecc_offer_id` (o `subscription_details.metadata` en versiones antiguas de la API) o `lookupOfferByStripe({subscriptionId})`; el PaymentIntent de la primera factura se enlaza con `bindOfferPaymentIntent` |
   | `charge.*` (`charge.refunded`) | `charge.payment_intent` → `lookupOfferByStripe({paymentIntentId})` (cobro único: `payment_intent_data.metadata`); si el cargo es de una factura, por su suscripción; sin ninguna marca, no es un cobro de oferta y se ignora |
   Un evento que dice ser de una oferta sin que la base lo confirme se registra (sin datos personales) y se ignora; no se actúa sobre metadata sin confirmar.
7. **Flujo de pago del webhook.** Marcar pagada **solo** con `checkout.session.completed` cuando `session.payment_status === "paid"`, o con `checkout.session.async_payment_succeeded` (F2). Un `completed` con `payment_status = unpaid` (SEPA, transferencia) solo registra la sesión; nunca llama a `markOfferPaid` (la base lo rechaza con `payment_not_settled`).
   1. `recordOfferSession(offerId, session.id, "completed")` en `checkout.session.completed` (pagada o no); `"failed"` en `async_payment_failed` (no bloquea pedir otra sesión, F4); `"expired"` en `checkout.session.expired`.
   2. Si procede marcar pagada: `markOfferPaid(offerId, {sessionId, paymentStatus: session.payment_status, amountSubtotalCents: session.amount_subtotal, currency: session.currency, payerId: session.client_reference_id, subscriptionId, paymentIntentId})`.
   3. `paid`: nada más (no se activa el plan ni el encargo). `already_paid`: reintento del evento, sin efecto.
   4. `duplicate` (segundo cobro de una oferta ya pagada, incluida una sesión antigua) o `not_payable` (oferta cancelada o no aceptada): **devolver el cobro** (`refunds.create` sobre el PaymentIntent de ESA sesión, clave `ecc-offer-refund-<session id>`), cancelar la suscripción de ESA sesión si la hay (`session.subscription`, **nunca** `offers.stripe_subscription_id`, que es la de la oferta legítima) y avisar al personal. Nunca marcar pagada por segunda vez.
   5. `payment_mismatch` (importe, moneda o pagador no coinciden, o la cuenta del pagador ya no existe): devolver igual y alertar; el error se registra sin valores.
   6. `offer_session_unknown`: la sesión dice ser de una oferta pero no consta en el historial: no marcar nada, alertar y devolver tras revisión.
8. **Devoluciones (F1).** `charge.refunded` de un cobro de oferta → `markOfferRefunded(offerId, {paymentIntentId: charge.payment_intent, refundId: <la devolución más reciente del cargo>, full: charge.refunded})`. Resultados: `refunded` (cierra la oferta), `already_refunded`, `partial` (alertar al personal: la revisa una persona), `recorded_other` (devolución del cobro duplicado o de una oferta cancelada: solo queda registrada, no cambia el estado). Si lanza `not_refundable` el evento falla a propósito y Stripe lo reentrega cuando el pago ya conste (mismo criterio que `markServicePaymentRefunded`, `src/server/billing/service-payments.ts:137-160`). Para una oferta recurrente, el PaymentIntent de la primera factura debe estar enlazado antes (`bindOfferPaymentIntent`).
9. **Dependencia de PLANUI (F3).** O3 depende de que la unidad PLANUI deje el portal de Stripe sin `subscription_cancel` y con el texto de condiciones que explique que las cuotas de oferta solo se cancelan a través de ECC. Mientras no esté, O3 no puede abrirse. Regla adicional del webhook: un `customer.subscription.deleted` (o `updated` con `cancel_at_period_end`/`cancel_at`) de una suscripción de oferta que **no inició ECC** (no hay una baja registrada por el personal) se registra y avisa al personal; no cambia el estado de la oferta.

## Pendiente fuera de O1 (no hecho a propósito)
- Pantallas, correo, página pública, Checkout real y webhook (O2 y O3).
- Decisión del propietario y del letrado sobre los plazos de conservación (hoy provisionales: 90 días y 6 años, más los 14 días de la aceptada sin pagar y los 90 del borrador). Cualquier cambio es una migración que sustituye las funciones de plazo.
- La referencia `ECC-O-AAAA-NNNN` es correlativa y no es un secreto: nada se busca ni se autoriza por ella (el acceso es el token de 256 bits). Se acepta así; si se quisiera una referencia no adivinable habría que añadir un sufijo aleatorio.
- La migración está sin aplicar y sin probar contra un Supabase real (solo PGlite).
