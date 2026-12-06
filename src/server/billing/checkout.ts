import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { CONTROL_PRICE } from "@/content/plans";
import { site } from "@/content/site";
import { controlPriceId, liveOwnPlans, type Interval } from "./plans";
import { billingRequested } from "./stripe";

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
/** Stripe ya tiene una suscripción de plan viva de este cliente (la fila local puede ir por detrás del webhook): no se cobra otra. */
export class AlreadySubscribedError extends Error {}

/** Precio MOSTRADO (src/content/plans.ts) en céntimos, sin IVA. Única fuente del importe que se cobra. */
export const shownCents = (interval: Interval): number => Math.round((interval === "month" ? CONTROL_PRICE.monthly : CONTROL_PRICE.yearly) * 100);

/**
 * El Price de Stripe ha de ser exactamente el importe mostrado (céntimos, sin IVA), en euros, recurrente del periodo pedido y activo,
 * y plano: `billing_scheme: per_unit`, sin `transform_quantity`, uso licenciado (no medido) y sin importes en otra moneda
 * (`currency_options`, que Stripe solo devuelve si se pide expandido: ver createControlCheckout).
 */
export function assertPriceMatches(
  price: Pick<Stripe.Price, "id" | "unit_amount" | "currency" | "recurring" | "active" | "tax_behavior" | "metadata" | "billing_scheme" | "transform_quantity" | "currency_options">,
  interval: Interval,
): void {
  if (
    !price.active ||
    price.billing_scheme !== "per_unit" ||
    price.transform_quantity != null ||
    price.recurring?.usage_type !== "licensed" ||
    Object.keys(price.currency_options ?? {}).some((c) => c !== "eur") ||
    // Tiene que ser el Price de Control: lo dice SU metadata (la escribe el script de configuración), no el id del entorno ni el
    // importe; uno de otro plan, o sin marca, con el mismo importe no vale.
    price.metadata?.ecc_plan !== "control" ||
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

/**
 * Enlaces a las condiciones y al encargo de tratamiento (LEGAL-2, D-072) en el idioma del Checkout. Stripe muestra Markdown en
 * `custom_text`. Solo dependen del idioma y de `site.url`: ya van en la clave de idempotencia (idioma) y en los parámetros fijos de
 * la petición, así que el texto no añade nada que la clave deba incluir.
 */
export function legalLinks(locale: CheckoutLocale): { terms: string; dpa: string } {
  return locale === "en" ? { terms: `${site.url}/en/terms/`, dpa: `${site.url}/en/dpa/` } : { terms: `${site.url}/condiciones/`, dpa: `${site.url}/encargo-tratamiento/` };
}

/** Texto bajo el botón de pago de Control, con los enlaces a las condiciones y al encargo de tratamiento. */
export function controlSubmitText(locale: CheckoutLocale): string {
  const l = legalLinks(locale);
  return locale === "en"
    ? `By subscribing you accept the [terms of use](${l.terms}) and the [data processing agreement](${l.dpa}). You can cancel at any time from your account; the plan stays active until the end of the paid period. VAT is calculated from your billing details.`
    : `Al suscribirte aceptas las [condiciones de uso y contratación](${l.terms}) y el [encargo de tratamiento](${l.dpa}). Puedes cancelar cuando quieras desde tu cuenta; el plan sigue activo hasta el final del periodo pagado. El IVA se calcula con tus datos de facturación.`;
}

/** Una sesión de Checkout abierta no dura 24 h: caduca entre 35 y 65 minutos después (Stripe exige 30 como mínimo AL RECIBIR la petición). */
const WINDOW_S = 30 * 60;
/** Margen sobre el mínimo de Stripe: cubre la latencia, los reintentos de red del SDK y el reloj. */
const EXPIRY_MARGIN_S = 5 * 60;

/** Ventana de 30 minutos en la que se comparte la clave de idempotencia; la caducidad es fija dentro de ella (Stripe exige los mismos parámetros por clave). */
export function checkoutWindow(now: Date): { bucket: number; expiresAt: number } {
  const bucket = Math.floor(now.getTime() / 1000 / WINDOW_S);
  return { bucket, expiresAt: (bucket + 2) * WINDOW_S + EXPIRY_MARGIN_S };
}

/**
 * Crea una sesión de Checkout con clave de idempotencia y devuelve SIEMPRE una sesión abierta. Stripe reproduce la primera
 * respuesta de una clave aunque la sesión ya se haya cerrado (la cerramos nosotros o caducó): se relee y, si no está abierta,
 * se crea otra con una clave derivada de la sesión muerta (nunca se entrega ni se guarda una sesión cerrada).
 */
export async function createOpenSession(stripe: Stripe, params: Stripe.Checkout.SessionCreateParams, idempotencyKey: string): Promise<Stripe.Checkout.Session & { url: string }> {
  let key = idempotencyKey;
  for (let attempt = 0; attempt < 2; attempt++) {
    const created = await stripe.checkout.sessions.create(params, { idempotencyKey: key });
    const fresh = await stripe.checkout.sessions.retrieve(created.id);
    if (fresh.status === "open" && fresh.url) return fresh as Stripe.Checkout.Session & { url: string };
    // Clave derivada de la sesión muerta (hash: Stripe admite 255 caracteres como máximo y las claves llevan ids).
    key = `ecc-redo-${createHash("sha256").update(`${idempotencyKey}|${created.id}`).digest("hex").slice(0, 40)}`;
  }
  throw new Error("Stripe did not return an open checkout session");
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
  const price = await stripe.prices.retrieve(priceId, { expand: ["currency_options"] });
  assertPriceMatches(price, input.interval);

  const customer = await ensureCustomer(deps, input.userId, input.email, input.locale);
  // La fila local puede ir por detrás de Stripe (el webhook aún no llegó): lo que manda es lo que Stripe tiene vivo ahora.
  const subs = await stripe.subscriptions.list({ customer, status: "all", limit: 100 });
  if (liveOwnPlans(subs.data).length > 0) throw new AlreadySubscribedError("Stripe already has a live plan subscription for this customer");

  // Solo se reutiliza una sesión del mismo periodo Y del Price vigente (si cambió el precio, la abierta cobraría el antiguo).
  let reusable: string | null = null;
  const expired: string[] = [];
  for (const open of await openControlSessions(stripe, customer, input.userId)) {
    if (!reusable && open.metadata?.ecc_interval === input.interval && open.metadata?.ecc_price === price.id && open.url) reusable = open.url;
    else {
      await stripe.checkout.sessions.expire(open.id);
      expired.push(open.id);
    }
  }
  if (reusable) return reusable;

  const { bucket, expiresAt } = checkoutWindow(now);
  const meta = { ecc_user_id: input.userId, ecc_plan: "control", ecc_interval: input.interval };
  // Stripe reproduce la respuesta de una clave ya usada: lo que esta petición cerró la cambia, y el idioma va en ella (otros
  // parámetros con la misma clave son un error).
  const closed = expired.length ? createHash("sha256").update([...expired].sort().join(".")).digest("hex").slice(0, 16) : "0";
  const session = await createOpenSession(stripe, {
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
    // ecc_price: la sesión solo se reutiliza mientras el Price vigente sea este.
    metadata: { ...meta, ecc_price: price.id },
    subscription_data: { metadata: meta },
    custom_text: { submit: { message: controlSubmitText(input.locale) } },
    // Vuelta a /app/suscripcion/ (PLANUI): esa página solo lee, nunca escribe; el plan lo cambia el webhook.
    success_url: `${site.url}/app/suscripcion/?pago=ok`,
    cancel_url: `${site.url}/app/suscripcion/?pago=cancelado`,
    expires_at: expiresAt,
  }, `ecc-ctrl-${input.userId}-${input.interval}-${input.locale}-${bucket}-${closed}`);
  return session.url;
}

/**
 * Portal del cliente de Stripe: método de pago, facturas, datos de facturación y NIF-IVA. SIN baja: la baja de Control se hace en la
 * aplicación (src/server/billing/subscription.ts) y las cuotas de ofertas solo las da de baja ECC. Lo que el portal permite se
 * configura en Stripe (STRIPE_PORTAL_CONFIGURATION, scripts/stripe-setup.mjs, docs/BILLING.md).
 */
/** Cuánto vale una comprobación de la configuración del portal (R4): pasado el plazo se vuelve a leer, así que un cambio en el Dashboard se nota. */
const PORTAL_CHECK_TTL_MS = 5 * 60_000;
/** Configuraciones del portal comprobadas en este proceso (id → caduca): no se consulta a Stripe en cada apertura, pero sí cada pocos minutos. */
const checkedPortalConfigs = new Map<string, number>();
/** Solo para las pruebas. */
export const resetPortalConfigCheck = () => checkedPortalConfigs.clear();

/**
 * El portal no puede dar de baja, cambiar de plan ni pausar el cobro (F8): la baja es de la app y las cuotas de oferta solo las da de
 * baja ECC. Si alguien activa una de esas funciones en el Dashboard, no se abre el portal (y el operador lo ve en el registro).
 */
async function assertPortalConfiguration(stripe: Stripe, id: string): Promise<void> {
  const until = checkedPortalConfigs.get(id);
  if (until !== undefined && until > Date.now()) return;
  const cfg = await stripe.billingPortal.configurations.retrieve(id);
  const features = (cfg.features ?? {}) as unknown as Record<string, { enabled?: boolean } | undefined>;
  const open = ["subscription_cancel", "subscription_update", "subscription_pause"].filter((f) => features[f]?.enabled !== false);
  if (open.length > 0) {
    console.error(`[portal:config] OPERATOR: the portal configuration ${id} allows ${open.join(", ")}; it must not (re-run scripts/stripe-setup.mjs). The portal stays closed.`);
    throw new BillingConfigError(`Stripe portal configuration allows: ${open.join(", ")}`);
  }
  checkedPortalConfigs.set(id, Date.now() + PORTAL_CHECK_TTL_MS);
}

export async function createPortal(deps: CheckoutDeps, userId: string, locale: CheckoutLocale): Promise<string> {
  const { stripe, db } = deps;
  const { data: row, error: readErr } = await db.from("subscriptions").select("stripe_customer_id").eq("user_id", userId).maybeSingle();
  if (readErr) throw new Error(`subscriptions lookup: ${readErr.message}`);
  const customer = (row as { stripe_customer_id: string | null } | null)?.stripe_customer_id;
  if (!customer) throw new Error("No subscription");
  const configuration = process.env.STRIPE_PORTAL_CONFIGURATION;
  // Sin configuración propia Stripe usaría la del Dashboard por defecto (permite pausar o cambiar de plan por su cuenta, y la
  // app no lo sincroniza): con el cobro abierto no se abre el portal sin ella.
  if (billingRequested() && !configuration) throw new BillingConfigError("STRIPE_PORTAL_CONFIGURATION is required when billing is enabled");
  if (configuration) await assertPortalConfiguration(stripe, configuration);
  const portal = await stripe.billingPortal.sessions.create({
    customer,
    return_url: `${site.url}/app/suscripcion/?portal=1`,
    locale,
    ...(configuration ? { configuration } : {}),
  });
  return portal.url;
}
