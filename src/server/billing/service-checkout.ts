import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { site } from "@/content/site";
import { checkoutWindow, createOpenSession, ensureCustomer, legalLinks, type CheckoutDeps, type CheckoutLocale } from "./checkout";
import { SERVICE_PAYMENT_METADATA_KEY } from "./service-payments";

/**
 * Checkout de un servicio de precio cerrado (D-045, D-065). La fila `service_payments` en estado `pending` (con payer_id, item_id,
 * price_ref y amount_cents, que fija el servidor desde fees.ts/prices.ts al crearla) es la única fuente del importe: aquí nunca se
 * lee un importe del cliente. `amount_cents` es el TOTAL sin IVA de la fila (cantidad incluida); el IVA lo añade Stripe Tax.
 * El cobro no activa el servicio: sujeto a aceptación del encargo, y si no se acepta se devuelve íntegro. La fila solo pasa a
 * `paid` desde el webhook firmado (service-payments.ts); la página de vuelta no escribe nada.
 */
export class ServicePaymentError extends Error {
  constructor(readonly code: "not_found" | "forbidden" | "not_pending" | "amount" | "offer") {
    super(`service_payment_${code}`);
  }
}

const TEXT = {
  es: {
    submit: "Pagar no activa el servicio: queda sujeto a la aceptación del encargo. Si no lo aceptamos, te devolvemos el importe íntegro. Importe sin IVA; el IVA se calcula con tus datos de facturación.",
    terms: (url: string) => `Al pagar aceptas las [condiciones de uso y contratación](${url}).`,
    name: "Servicio de European Commerce Compliance",
  },
  en: {
    submit: "Paying does not start the service: it is subject to us accepting the engagement. If we do not accept it, we refund the full amount. Price excludes VAT; VAT is calculated from your billing details.",
    terms: (url: string) => `By paying you accept the [terms of use](${url}).`,
    name: "European Commerce Compliance service",
  },
} as const;

/** Texto bajo el botón de pago de un servicio: aviso de D-045 y enlace a las condiciones, en el idioma del Checkout. */
export function serviceSubmitText(locale: CheckoutLocale): string {
  return `${TEXT[locale].submit} ${TEXT[locale].terms(legalLinks(locale).terms)}`;
}

/**
 * Nombre del servicio que ve el cliente en Checkout y en la factura. Mientras no exista el catálogo de cobro, el artículo se
 * muestra con su id; quien lo construya sustituye esta función por el rótulo del catálogo (siempre una cadena de nuestro código).
 */
export function itemLabel(itemId: string, locale: CheckoutLocale): string {
  return `${TEXT[locale].name} (${itemId})`.slice(0, 120);
}

interface Row {
  id: string;
  payer_id: string | null;
  entity_id: string | null;
  item_id: string;
  quantity: number;
  amount_cents: number;
  currency: string;
  status: string;
  stripe_checkout_session_id: string | null;
  /** Fila nacida de una oferta personalizada: se paga SOLO con el Checkout de la oferta (src/server/offers), nunca por aquí. */
  offer_id: string | null;
}

const tag = (userId: string, id: string) => ({ ecc_user_id: userId, [SERVICE_PAYMENT_METADATA_KEY]: id });

/**
 * Sesión que ya guardamos para esta fila. Abierta: un segundo clic reabre la misma en lugar de crear otra. Completada (pagada o
 * pendiente de un método asíncrono) mientras la fila sigue `pending`: el webhook aún no ha llegado, y abrir otra sesión
 * cobraría dos veces. Caducada o ilegible: se crea una nueva.
 */
async function reusableSession(stripe: Stripe, sessionId: string | null): Promise<string | null> {
  if (!sessionId) return null;
  let s: Stripe.Checkout.Session;
  try {
    s = await stripe.checkout.sessions.retrieve(sessionId);
  } catch (e) {
    // Solo «no existe» permite crear otra: ante un fallo de red no se sabe si la anterior se pagó.
    if ((e as { code?: string })?.code === "resource_missing") return null;
    throw e;
  }
  if (s.status === "complete") throw new ServicePaymentError("not_pending");
  return s.status === "open" && s.url ? s.url : null;
}

export async function createServiceCheckout(
  deps: CheckoutDeps,
  input: { userId: string; email: string | undefined; servicePaymentId: string; locale: CheckoutLocale },
): Promise<string> {
  const { stripe, db } = deps;
  const { data, error } = await db
    .from("service_payments")
    .select("id,payer_id,entity_id,item_id,quantity,amount_cents,currency,status,stripe_checkout_session_id,offer_id")
    .eq("id", input.servicePaymentId)
    .maybeSingle();
  if (error) throw new Error(`service_payments lookup: ${error.message}`);
  const row = data as Row | null;
  if (!row) throw new ServicePaymentError("not_found");
  // Solo quien creó el cobro lo paga: un id ajeno responde como inexistente.
  if (row.payer_id !== input.userId) throw new ServicePaymentError("not_found");
  // Una fila de una oferta tiene su propio flujo (aceptación con cuenta, sesión en el historial de la oferta, un solo cobro): por aquí
  // se podría cobrar dos veces o saltarse la aceptación. Se rechaza antes de mirar nada más.
  if (row.offer_id) throw new ServicePaymentError("offer");
  if (row.status !== "pending") throw new ServicePaymentError("not_pending");
  if (row.currency !== "eur" || row.quantity < 1 || row.amount_cents <= 0 || row.amount_cents % row.quantity !== 0) throw new ServicePaymentError("amount");

  const previous = row.stripe_checkout_session_id;
  const reuse = await reusableSession(stripe, previous);
  if (reuse) return reuse;

  const customer = await ensureCustomer(deps, input.userId, input.email, input.locale);
  const name = itemLabel(row.item_id, input.locale);
  const meta = tag(input.userId, row.id);
  const { bucket, expiresAt } = checkoutWindow((deps.now ?? (() => new Date()))());
  // Siempre una sesión ABIERTA (createOpenSession): Stripe reproduce la respuesta de una clave aunque la sesión ya se cerrara.
  const session = await createOpenSession(stripe, {
    mode: "payment",
    customer,
    client_reference_id: input.userId,
    line_items: [
      {
        quantity: row.quantity,
        price_data: { currency: "eur", unit_amount: row.amount_cents / row.quantity, tax_behavior: "exclusive", product_data: { name } },
      },
    ],
    automatic_tax: { enabled: true },
    tax_id_collection: { enabled: true },
    billing_address_collection: "required",
    customer_update: { name: "auto", address: "auto" },
    locale: input.locale,
    metadata: meta,
    payment_intent_data: { metadata: meta, description: name },
    invoice_creation: { enabled: true, invoice_data: { description: name, metadata: meta } },
    custom_text: { submit: { message: serviceSubmitText(input.locale) } },
    success_url: `${site.url}/app/servicios/?pago=ok`,
    cancel_url: `${site.url}/app/servicios/?pago=cancelado`,
    expires_at: expiresAt,
    // Misma fila, sesión previa, ventana e idioma = misma petición: dos clics simultáneos obtienen la misma sesión de Stripe. La
    // ventana y el idioma van en la clave porque Stripe rechaza la misma clave con otros parámetros (expires_at, locale).
  }, `ecc-svc-${row.id}-${previous ?? "first"}-${bucket}-${input.locale}`);

  // Comparar y cambiar: solo se guarda si la fila sigue apuntando a la sesión que leímos. Así nunca hay una sesión pagable que la
  // fila no conozca (el webhook rechaza una sesión distinta de la guardada).
  const link = await saveSession(db, row.id, session.id, previous);
  if (link === "saved") return session.url;
  if (link === "error") {
    await stripe.checkout.sessions.expire(session.id).catch(() => undefined);
    throw new Error("Could not link the checkout session to the service payment");
  }
  // Otra petición se nos adelantó. Se lee la fila: si guardó la misma sesión (misma clave de idempotencia), es la nuestra; si
  // guardó otra, se cierra la nuestra y se devuelve la guardada.
  const { data: fresh, error: freshErr } = await db.from("service_payments").select("status,stripe_checkout_session_id").eq("id", row.id).maybeSingle();
  const stored = freshErr ? null : (fresh as { status: string; stripe_checkout_session_id: string | null } | null);
  if (stored?.stripe_checkout_session_id === session.id && stored.status === "pending") return session.url;
  await stripe.checkout.sessions.expire(session.id).catch(() => undefined);
  if (!stored) throw new Error("Could not link the checkout session to the service payment");
  if (stored.status !== "pending") throw new ServicePaymentError("not_pending");
  const winner = await reusableSession(stripe, stored.stripe_checkout_session_id);
  if (!winner) throw new Error("Could not link the checkout session to the service payment");
  return winner;
}

async function saveSession(db: SupabaseClient, id: string, sessionId: string, previous: string | null): Promise<"saved" | "lost" | "error"> {
  const q = db.from("service_payments").update({ stripe_checkout_session_id: sessionId }).eq("id", id).eq("status", "pending");
  const { data, error } = await (previous ? q.eq("stripe_checkout_session_id", previous) : q.is("stripe_checkout_session_id", null)).select("id");
  if (error) {
    console.error("[service-checkout] link session:", error.code ?? "", error.message?.slice(0, 200) ?? "");
    return "error";
  }
  return data?.length ? "saved" : "lost";
}
