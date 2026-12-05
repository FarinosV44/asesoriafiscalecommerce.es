import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { CONTROL_PRICE } from "@/content/plans";
import { site } from "@/content/site";
import { controlPriceId, planOfPrice, type Interval } from "./plans";

/**
 * Checkout de la suscripción Control (D-063) y portal del cliente. Todo con dependencias inyectadas (cliente de Stripe y
 * service_role), sin estado global.
 *
 * IVA (D-065): lo calcula Stripe Tax (`automatic_tax`) con el país y el NIF-IVA que el cliente da en Checkout
 * (`tax_id_collection`, dirección obligatoria): inversión del sujeto pasivo en B2B de la UE, sin IVA fuera de la UE. No hay
 * tipo fijo. El Price se crea con `tax_behavior: exclusive` (scripts/stripe-setup.mjs), así que el importe mostrado es sin IVA
 * y el IVA se suma al cobrar. Requiere configurar Stripe Tax (docs/BILLING.md); sin ello Checkout falla y no se cobra nada.
 */
export interface CheckoutDeps {
  stripe: Stripe;
  db: SupabaseClient;
  /** Reloj inyectable (caducidad de las sesiones y clave de idempotencia). */
  now?: () => Date;
}

export type CheckoutLocale = "es" | "en";

/** El precio de Stripe no es el que se muestra: no se cobra nada hasta que coincidan (scripts/stripe-setup.mjs). */
export class PriceMismatchError extends Error {}
/** Falta configuración de cobro (id de Price sin definir): no se abre Checkout. */
export class BillingConfigError extends Error {}

/** Precio MOSTRADO (src/content/plans.ts) en céntimos, sin IVA. Única fuente del importe que se cobra. */
export const shownCents = (interval: Interval): number => (interval === "month" ? CONTROL_PRICE.monthly : CONTROL_PRICE.yearly) * 100;

/** El Price de Stripe ha de ser exactamente el importe mostrado (céntimos, sin IVA), en euros, recurrente del periodo pedido y activo. */
export function assertPriceMatches(price: Pick<Stripe.Price, "id" | "unit_amount" | "currency" | "recurring" | "active" | "tax_behavior" | "metadata">, interval: Interval): void {
  if (
    !price.active ||
    // Tiene que ser el Price de Control (metadata.ecc_plan o el id del entorno): uno de otro plan con el mismo importe no vale.
    planOfPrice(price) !== "control" ||
    price.unit_amount !== shownCents(interval) ||
    price.currency !== "eur" ||
    price.recurring?.interval !== interval ||
    price.recurring?.interval_count !== 1 ||
    price.tax_behavior !== "exclusive"
  ) {
    throw new PriceMismatchError(`El precio de Stripe (${price.id}) no coincide con el mostrado`);
  }
}

const ALREADY_LIVE = ["active", "trialing", "past_due", "incomplete", "unpaid"];

/** ¿Tiene ya una suscripción de Stripe viva? No se abre otro Checkout encima. */
export async function hasLiveSubscription(db: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await db.from("subscriptions").select("status,stripe_subscription_id").eq("user_id", userId).maybeSingle();
  // Ante un fallo de lectura NO se supone «sin suscripción»: abriría un segundo Checkout (cobro doble).
  if (error) throw new Error(`subscriptions lookup: ${error.message}`);
  const row = data as { status: string; stripe_subscription_id: string | null } | null;
  return Boolean(row?.stripe_subscription_id && ALREADY_LIVE.includes(row.status));
}

/** Cliente de Stripe del usuario: se crea una vez y se vincula antes de cobrar (el webhook lo busca por su id). */
export async function ensureCustomer(deps: CheckoutDeps, userId: string, email: string | undefined, locale: CheckoutLocale): Promise<string> {
  const { stripe, db } = deps;
  const { data: row, error: readErr } = await db.from("subscriptions").select("stripe_customer_id").eq("user_id", userId).maybeSingle();
  // Si no se puede leer, no se crea otro cliente de Stripe encima de uno que quizá ya exista.
  if (readErr) throw new Error(`subscriptions lookup: ${readErr.message}`);
  const existing = (row as { stripe_customer_id: string | null } | null)?.stripe_customer_id;
  if (existing) return existing;

  // Un usuario creado antes de la migración puede no tener perfil: sin él falla la clave foránea de subscriptions. Se crea
  // vacío (sin presumir aceptación de la política) y no se toca si ya existe.
  const { error: profileErr } = await db.from("profiles").upsert({ id: userId }, { onConflict: "id", ignoreDuplicates: true });
  if (profileErr) console.error("[checkout] profile:", profileErr.code ?? "", profileErr.message?.slice(0, 200) ?? "");

  // Clave de idempotencia por usuario: dos clics simultáneos no crean dos clientes.
  const customer = await stripe.customers.create(
    { email, preferred_locales: [locale], metadata: { ecc_user_id: userId } },
    { idempotencyKey: `ecc-customer-${userId}` },
  );
  const { error } = await db.from("subscriptions").upsert({ user_id: userId, stripe_customer_id: customer.id }, { onConflict: "user_id" });
  if (error) {
    // Código y mensaje de Postgres/PostgREST (sin valores): p. ej. 23503 si falta el perfil del usuario.
    console.error("[checkout] link customer:", error.code ?? "", error.message?.slice(0, 200) ?? "");
    throw new Error("Could not link the Stripe customer");
  }
  return customer.id;
}

const SUBMIT_TEXT: Record<CheckoutLocale, string> = {
  es: "Al suscribirte aceptas las condiciones de contratación. Puedes cancelar cuando quieras desde tu cuenta; el plan sigue activo hasta el final del periodo pagado. El IVA se calcula con tus datos de facturación.",
  en: "By subscribing you accept the terms of service. You can cancel at any time from your account; the plan stays active until the end of the paid period. VAT is calculated from your billing details.",
};

/** Una sesión de Checkout abierta no dura 24 h: caduca entre 30 y 60 minutos después (el mínimo de Stripe es 30). */
const WINDOW_S = 30 * 60;

/** Ventana de 30 minutos en la que se comparte la clave de idempotencia; la caducidad es fija dentro de ella (Stripe exige los mismos parámetros por clave). */
export function checkoutWindow(now: Date): { bucket: number; expiresAt: number } {
  const bucket = Math.floor(now.getTime() / 1000 / WINDOW_S);
  return { bucket, expiresAt: (bucket + 2) * WINDOW_S };
}

/** Sesiones de Checkout de Control aún abiertas de este usuario (marcadas por nosotros: suscripción, ecc_plan y ecc_user_id). */
async function openControlSessions(stripe: Stripe, customer: string, userId: string): Promise<Stripe.Checkout.Session[]> {
  const list = await stripe.checkout.sessions.list({ customer, status: "open", limit: 20 });
  return list.data.filter((s) => s.mode === "subscription" && s.metadata?.ecc_plan === "control" && s.metadata?.ecc_user_id === userId);
}

/**
 * Cierra las sesiones de Control abiertas del cliente salvo la indicada (un solo Checkout vivo por usuario, S1). Se usa tras
 * activarse una suscripción: una segunda pestaña abierta antes del webhook ya no puede cobrar otra. Nunca lanza: es un cierre
 * de cortesía; el cobro doble lo cubren `duplicate_live` y la conciliación.
 */
export async function expireOtherControlSessions(stripe: Stripe, customer: string, userId: string, keepSessionId?: string): Promise<void> {
  try {
    for (const s of await openControlSessions(stripe, customer, userId)) if (s.id !== keepSessionId) await stripe.checkout.sessions.expire(s.id);
  } catch (e) {
    console.error("[checkout] could not expire the other open sessions:", e instanceof Error ? e.message.slice(0, 200) : "error");
  }
}

/**
 * Abre el Checkout de Control del periodo pedido y devuelve su URL. El plan efectivo solo cambia cuando llega el webhook.
 * Un solo Checkout de Control abierto por usuario (S1): si ya hay uno del mismo periodo se devuelve ese; los demás (otro periodo,
 * sin la marca de periodo) se cierran antes de abrir uno nuevo. Caduca en 30-60 minutos y la clave de idempotencia
 * (usuario + periodo + ventana) hace que dos clics simultáneos obtengan la misma sesión.
 */
export async function createControlCheckout(deps: CheckoutDeps, input: { userId: string; email: string | undefined; interval: Interval; locale: CheckoutLocale }): Promise<string> {
  const { stripe } = deps;
  const now = (deps.now ?? (() => new Date()))();
  const priceId = controlPriceId(input.interval);
  if (!priceId) throw new BillingConfigError(`Missing Stripe price id for Control (${input.interval})`);
  const price = await stripe.prices.retrieve(priceId);
  assertPriceMatches(price, input.interval);

  const customer = await ensureCustomer(deps, input.userId, input.email, input.locale);
  let reusable: string | null = null;
  for (const open of await openControlSessions(stripe, customer, input.userId)) {
    if (!reusable && open.metadata?.ecc_interval === input.interval && open.url) reusable = open.url;
    else await stripe.checkout.sessions.expire(open.id);
  }
  if (reusable) return reusable;

  const { bucket, expiresAt } = checkoutWindow(now);
  const meta = { ecc_user_id: input.userId, ecc_plan: "control", ecc_interval: input.interval };
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: input.userId,
    // Sin payment_method_types: métodos de pago dinámicos desde el Dashboard.
    line_items: [{ price: price.id, quantity: 1 }],
    automatic_tax: { enabled: true },
    tax_id_collection: { enabled: true },
    billing_address_collection: "required",
    customer_update: { name: "auto", address: "auto" },
    allow_promotion_codes: true,
    locale: input.locale,
    metadata: meta,
    subscription_data: { metadata: meta },
    custom_text: { submit: { message: SUBMIT_TEXT[input.locale] } },
    success_url: `${site.url}/app/plan/?pago=ok`,
    cancel_url: `${site.url}/app/plan/?pago=cancelado`,
    expires_at: expiresAt,
  }, { idempotencyKey: `ecc-ctrl-${input.userId}-${input.interval}-${bucket}` });
  if (!session.url) throw new Error("Stripe did not return the checkout URL");
  return session.url;
}

/**
 * Portal del cliente de Stripe: método de pago, facturas, datos de facturación y NIF-IVA, y baja al final del periodo. Lo que
 * el portal permite se configura en Stripe (STRIPE_PORTAL_CONFIGURATION, docs/BILLING.md).
 */
export async function createPortal(deps: CheckoutDeps, userId: string, locale: CheckoutLocale): Promise<string> {
  const { stripe, db } = deps;
  const { data: row, error: readErr } = await db.from("subscriptions").select("stripe_customer_id").eq("user_id", userId).maybeSingle();
  if (readErr) throw new Error(`subscriptions lookup: ${readErr.message}`);
  const customer = (row as { stripe_customer_id: string | null } | null)?.stripe_customer_id;
  if (!customer) throw new Error("No subscription");
  const configuration = process.env.STRIPE_PORTAL_CONFIGURATION;
  const portal = await stripe.billingPortal.sessions.create({
    customer,
    return_url: `${site.url}/app/plan/`,
    locale,
    ...(configuration ? { configuration } : {}),
  });
  return portal.url;
}
