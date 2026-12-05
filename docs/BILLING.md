# Cobro con Stripe (U7)

Cuenta Stripe propia de ECC (PRAETORIA SL; D-045, D-054). Nunca la de Asesoría Fiscal Digital: prefijo `ecc-`/`ecc_` en todo (metadata `ecc_plan`, lookup keys `ecc_control_monthly|yearly`). Apagado por defecto (`BILLING_ENABLED`).

## Puesta en marcha (siempre primero en modo de prueba)
1. En el Dashboard de Stripe de ECC: activar **Stripe Tax** (dirección de origen y registros de IVA; D-057). Sin ello Checkout falla y no se cobra nada.
2. `STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup.mjs`. Idempotente. Crea el producto Control con los Prices mensual y anual (19 € / 190 € sin IVA, `tax_behavior: exclusive`), la configuración del portal y el webhook `https://<dominio>/api/stripe/webhook/`, y escribe `.env.stripe.local` (no se sube a git; el secreto de firma no se imprime).
3. Copiar las variables de `.env.stripe.local` al entorno del servidor, más `BILLING_CRON_SECRET` (24 caracteres o más) y `BILLING_ENABLED=true`.
4. Programar `POST https://<dominio>/api/stripe/reconcile/` con `Authorization: Bearer <BILLING_CRON_SECRET>` (p. ej. cada hora).
5. Aplicar las migraciones `20261203230000_app_domain.sql` y `20261204100000_billing.sql` en el proyecto Supabase de ECC (no aplicadas en ningún proyecto a fecha de esta unidad).

## Reglas
- **Webhook**: URL con barra final (`trailingSlash: true`; sin ella Next responde 308 y Stripe no sigue redirecciones). La firma es la única autenticación; tope propio de 512 KB. Eventos: `checkout.session.completed|async_payment_succeeded|async_payment_failed|expired`, `customer.subscription.created|updated|deleted|paused|resumed`, `invoice.paid|payment_failed`, `charge.refunded`, `charge.dispute.created`, `radar.early_fraud_warning.created` (la prueba `billing-setup-script.test.ts` los compara con `events.ts`).
- **Clave en producción**: restringida (`rk_live_...`) con escritura solo en Checkout Sessions, Customers, Billing Portal Sessions y lectura de Prices, Subscriptions, Invoices, Charges y Events.
- **El importe mostrado manda**: la app se niega a abrir Checkout si el Price de Stripe no coincide con `CONTROL_PRICE` (`src/content/plans.ts`).
- **El plan solo cambia desde el webhook** (nunca desde la página de vuelta). Los eventos se reclaman en `stripe_webhook_events` (idempotencia); los fallidos los reprocesa la conciliación.
- **Servicios de precio cerrado (D-045)**: se cobran con Checkout desde `/app/servicios/` (D-057); pagar no sustituye la aceptación del encargo.
- **Cambiar un precio**: un Price no cambia nunca; se edita `CONTROL_PRICE` y el script a la vez, se vuelve a ejecutar (crea un Price nuevo, la lookup key pasa a él) y se archiva el antiguo a mano.
