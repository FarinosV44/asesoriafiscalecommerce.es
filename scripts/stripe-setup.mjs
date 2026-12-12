#!/usr/bin/env node
/**
 * Crea (o reutiliza) en la cuenta Stripe de ECC (PRAETORIA SL, D-045, D-062) lo que necesita el cobro. Idempotente: se puede repetir.
 *   STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup.mjs
 * NUNCA con la clave de Asesoría Fiscal Digital. Empieza siempre por el modo de prueba; con claves live, solo con orden expresa.
 *
 * - Un producto (Control) con los precios mensual y anual en EUR (importes = CONTROL_PRICE de src/content/plans.ts, 29 € y 290 € por D-070: cámbialos
 *   aquí a la vez; la app se niega a cobrar si el Price de Stripe no coincide con lo mostrado). `tax_behavior: exclusive`: el
 *   importe es sin IVA y lo suma Stripe Tax al cobrar (D-065). Requiere activar Stripe Tax en el Dashboard (origen y registros).
 *   No hay tipo de IVA fijo (a diferencia de AFD).
 * - TODOS los Prices llevan `metadata.ecc_plan`: la app identifica el plan por ella, no por la lookup_key.
 * - Configuración del portal del cliente (método de pago, facturas, NIF-IVA y datos; SIN baja, sin cambio de plan y sin pausa de cobro).
 *   La baja de Control se hace dentro de la app (motivo, alternativas y cancel_at_period_end por la API de Stripe, PLANUI): así el
 *   portal no puede dar de baja una cuota de oferta, que solo da de baja ECC (docs/LAUNCH-PLAN.md, docs/BILLING.md). Su id va en
 *   STRIPE_PORTAL_CONFIGURATION: con el cobro abierto la app no abre el portal sin él. Volver a ejecutar el script actualiza la
 *   configuración que ya exista (también quita la baja de una configuración anterior).
 * - Endpoint de webhook (con barra final: con trailingSlash Next responde 308 sin ella y Stripe no sigue redirecciones)
 *   con solo los eventos que procesa src/server/billing/events.ts.
 *
 * El secreto de firma del webhook solo lo da Stripe al crearlo: se escribe en .env.stripe.local (ignorado por git) y NO se imprime.
 */
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import Stripe from "stripe";

const key = process.env.STRIPE_SECRET_KEY;
if (!key) {
  console.error("Falta STRIPE_SECRET_KEY");
  process.exit(1);
}
const SITE = (process.env.SITE_URL ?? "https://asesoriafiscalecommerce.es").replace(/\/+$/, "");
const s = new Stripe(key);
const live = key.startsWith("sk_live_") || key.startsWith("rk_live_");
console.log(`Modo: ${live ? "PRODUCCIÓN" : "prueba"} · sitio ${SITE}`);

const APP = "european-commerce-compliance";
const PLAN = {
  id: "control",
  name: "European Commerce Compliance · Control",
  // Lo ve el cliente en Checkout, el portal y la factura: inglés primero (D-066) y EXACTAMENTE las funciones de la tarjeta de Control
  // (src/content/plans.ts; tests/unit/billing-setup-script.test.ts lo comprueba), ni una más.
  desc: "Compliance platform for ecommerce sellers: everything in Free, Amazon and Shopify import, VAT estimate by country, EPR and GPSR tracking, exportable reports, VIES monitoring of VAT numbers and up to 3 users.",
  monthly: 2900,
  yearly: 29000,
};

/** Completa la metadata de un Price existente al que le falte alguna clave. */
async function withMetadata(price, meta) {
  const missing = Object.entries(meta).some(([k, v]) => price.metadata?.[k] !== v);
  return missing ? s.prices.update(price.id, { metadata: { ...price.metadata, ...meta } }) : price;
}

async function product() {
  const found = await s.products.search({ query: `metadata['ecc_plan']:'${PLAN.id}'` });
  const prod = found.data[0];
  // Un producto creado con una descripción anterior se alinea con la actual (la ve el cliente en Checkout y en la factura).
  if (prod) return prod.description === PLAN.desc ? prod : s.products.update(prod.id, { description: PLAN.desc });
  return s.products.create(
    { name: PLAN.name, description: PLAN.desc, metadata: { ecc_plan: PLAN.id, app: APP } },
    { idempotencyKey: `ecc-product-${PLAN.id}` },
  );
}

async function price(prod, interval) {
  const lookup = `ecc_${PLAN.id}_${interval === "month" ? "monthly" : "yearly"}`;
  const amount = interval === "month" ? PLAN.monthly : PLAN.yearly;
  const existing = (await s.prices.list({ lookup_keys: [lookup], active: true, limit: 1 })).data[0];
  const meta = { ecc_plan: PLAN.id, ecc_interval: interval };
  if (existing && existing.unit_amount === amount && existing.product === prod.id && existing.tax_behavior === "exclusive") return withMetadata(existing, meta);
  return s.prices.create(
    { product: prod.id, currency: "eur", unit_amount: amount, recurring: { interval }, tax_behavior: "exclusive", lookup_key: lookup, transfer_lookup_key: true, metadata: meta },
    { idempotencyKey: `ecc-price-${lookup}-${amount}` },
  );
}

async function portal() {
  const list = await s.billingPortal.configurations.list({ limit: 100 });
  const existing = list.data.find((c) => c.metadata?.app === APP);
  const params = {
    business_profile: { headline: "European Commerce Compliance", privacy_policy_url: `${SITE}/privacidad/`, terms_of_service_url: `${SITE}/aviso-legal/` },
    default_return_url: `${SITE}/app/suscripcion/?portal=1`,
    features: {
      customer_update: { enabled: true, allowed_updates: ["email", "address", "tax_id", "name"] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      // Sin baja en el portal: la baja se hace en la app (motivo obligatorio, al final del periodo) y las cuotas de ofertas solo las da de baja ECC.
      subscription_cancel: { enabled: false },
      // El cliente no cambia de plan ni pausa el cobro desde el portal (la app no sincroniza una pausa: dejaría acceso sin pago).
      subscription_update: { enabled: false },
      subscription_pause: { enabled: false },
    },
    metadata: { app: APP },
  };
  return existing ? s.billingPortal.configurations.update(existing.id, params) : s.billingPortal.configurations.create(params);
}

/** Debe coincidir con la lista de src/server/billing/events.ts. */
const EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_failed",
  "charge.refunded",
  "charge.dispute.created",
  "radar.early_fraud_warning.created",
];

async function webhook() {
  const url = `${SITE}/api/stripe/webhook/`;
  const list = await s.webhookEndpoints.list({ limit: 100 });
  const existing = list.data.find((w) => w.url === url);
  if (existing) {
    await s.webhookEndpoints.update(existing.id, { enabled_events: EVENTS, description: "European Commerce Compliance" });
    return { endpoint: existing, secret: null };
  }
  const endpoint = await s.webhookEndpoints.create({ url, enabled_events: EVENTS, description: "European Commerce Compliance", metadata: { app: APP } });
  return { endpoint, secret: endpoint.secret };
}

const prod = await product();
const m = await price(prod, "month");
const y = await price(prod, "year");
const conf = await portal();
const wh = await webhook();
console.log(JSON.stringify({ product: prod.id, monthly: m.id, yearly: y.id, portalConfiguration: conf.id, webhookEndpoint: wh.endpoint.id, webhookUrl: wh.endpoint.url }, null, 2));

const envFile = ".env.stripe.local";
const prev = existsSync(envFile) ? readFileSync(envFile, "utf8") : "";
const lines = [`STRIPE_PRICE_CONTROL_MONTHLY=${m.id}`, `STRIPE_PRICE_CONTROL_YEARLY=${y.id}`, `STRIPE_PORTAL_CONFIGURATION=${conf.id}`];
if (wh.secret) lines.push(`STRIPE_WEBHOOK_SECRET=${wh.secret}`);
else if (!/STRIPE_WEBHOOK_SECRET=/.test(prev)) console.warn("El webhook ya existía: su secreto no se puede volver a leer. Cópialo del Dashboard o bórralo y repite.");
const merged = Object.fromEntries([...prev.split("\n"), ...lines].filter(Boolean).map((l) => [l.split("=")[0], l]));
writeFileSync(envFile, Object.values(merged).join("\n") + "\n", { mode: 0o600 });
console.log(`Variables escritas en ${envFile} (no se suben a git).`);
