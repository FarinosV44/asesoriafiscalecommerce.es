import "server-only";
import type Stripe from "stripe";
import { inferOfferLang, type OfferLang } from "@/lib/offers/copy";
import { computeOfferTotals, type OfferTotals } from "@/lib/offers/totals";
import { mfaBlocked, type FactorLike } from "@/lib/mfa-gate";
import { isWellFormedLinkToken } from "@/lib/security/link-token";
import { createOpenSession, ensureCustomer, type CheckoutDeps, type CheckoutLocale } from "@/server/billing/checkout";
import { buildOfferCheckout, OFFER_RECURRING_PORTAL_READY, OfferCheckoutError } from "./checkout-params";
import { ensureOfferCoupons } from "./coupons";
import { OfferError } from "./errors";
import { isOpenOffer, type PublicOfferFinal, type PublicOfferOpen } from "./schema";
import { acceptOffer, linkOfferCheckoutSession, loadOfferForCheckout, lookupOfferByToken, markOfferViewed, noteOfferUnlinkedSession, recordOfferSession, type OfferDeps } from "./service";

/**
 * Lo que hace la página pública de una oferta (`/oferta/continuar/`, docs/OFFERS.md, O3), separado de Next para probarlo con dobles:
 * leer la oferta con el token de la cookie, marcarla vista, aceptarla y abrir su Checkout. Todo recibe el token y la sesión como
 * funciones (los lee la acción: cookie httpOnly y sesión del servidor) y devuelve códigos CERRADOS, nunca texto de la base ni de Stripe.
 *
 * Reglas:
 *  - Un GET solo lee (`offer_lookup` no escribe). La marca de «vista» es un POST del navegador (`markViewedCore`).
 *  - Aceptar y pagar exigen sesión; el usuario sale SIEMPRE de la sesión del servidor. Si la cuenta tiene un factor verificado y la
 *    sesión no es aal2, no se hace nada (`mfa_required`, L6): la base no ve el JWT con service_role, así que la comprobación es de esta
 *    capa. La acción ya pasa por `requireSessionUser` (que redirige al desafío); esta es la segunda capa, pura y con prueba propia.
 *  - Pagar: solo una oferta ACEPTADA por esta cuenta (`offer_checkout_data`), solo de pago único mientras `OFFER_RECURRING_PORTAL_READY`
 *    sea falso, con la regla de `reusableSession` (M4): sesión completada → «pago en curso»; abierta → se reutiliza; si no, otra con
 *    «comparar y cambiar» (`linkOfferCheckoutSession`) y, si se pierde la carrera, se caduca la nueva. Ninguna fila de service_payments
 *    antes del cobro (F6): la crea el webhook ya pagada.
 */

export type OfferView =
  | {
      kind: "open";
      offer: PublicOfferOpen;
      totals: OfferTotals;
      lang: OfferLang | null;
      /**
       * Solo con la oferta aceptada y una sesión: true si la aceptó ESTA cuenta, false si otra (L4). Lo calcula el servidor con
       * `offer_checkout_data` (que solo responde a quien aceptó); la oferta pública nunca dice quién aceptó. null en los demás casos.
       */
      acceptedByMe: boolean | null;
    }
  | { kind: "final"; reference: string; status: PublicOfferFinal["status"] }
  | { kind: "not_found" }
  | { kind: "busy" }
  | { kind: "error" };

/**
 * La oferta del token, para pintarla. `allowed` es el limitador (va ANTES de la base); `catalogLabels` sirve para inferir el idioma de la
 * oferta (null si no se puede: quien llama usa el de la plataforma). Un token mal formado no consulta nada.
 */
export async function loadOfferView(
  deps: OfferDeps | null,
  token: string | null | undefined,
  allowed: () => boolean,
  catalogLabels: readonly Record<OfferLang, string>[] = [],
  /** Usuario de la sesión del servidor, si la hay (para `acceptedByMe`). */
  userId: string | null = null,
): Promise<OfferView> {
  if (!isWellFormedLinkToken(token)) return { kind: "not_found" };
  if (!allowed()) return { kind: "busy" };
  if (!deps) return { kind: "error" };
  let offer: Awaited<ReturnType<typeof lookupOfferByToken>>;
  try {
    offer = await lookupOfferByToken(deps, token);
  } catch {
    return { kind: "error" };
  }
  if (!offer) return { kind: "not_found" };
  if (!isOpenOffer(offer)) return { kind: "final", reference: offer.reference, status: offer.status };
  const items = Array.isArray(offer.items) ? offer.items : [];
  let acceptedByMe: boolean | null = null;
  if (offer.status === "accepted" && userId) {
    try {
      acceptedByMe = (await loadOfferForCheckout(deps, offer.id, userId)) !== null;
    } catch {
      return { kind: "error" };
    }
  }
  return { kind: "open", offer: { ...offer, items }, totals: computeOfferTotals(items), lang: inferOfferLang(items, catalogLabels), acceptedByMe };
}

/** POST del navegador al ver la oferta: `sent` → `viewed` una sola vez. Nunca lanza ni devuelve nada útil (no confirma si el token vale). */
export async function markViewedCore(deps: OfferDeps | null, token: string | null | undefined, allowed: () => boolean): Promise<void> {
  if (!deps || !isWellFormedLinkToken(token) || !allowed()) return;
  try {
    await markOfferViewed(deps, token);
  } catch {
    // Sin efecto para quien mira: la marca es informativa para el personal.
  }
}

/** Sesión de quien acepta o paga, tal como la da el servidor (getUser + aal del JWT verificado). */
export interface OfferSession {
  userId: string;
  email?: string | null;
  aal: string | null;
  factors: readonly FactorLike[] | null | undefined;
}

/** Segunda capa de L6: con un factor verificado, solo una sesión aal2. Pura. */
export const offerNeedsMfa = (s: Pick<OfferSession, "aal" | "factors">): boolean => mfaBlocked(s.factors, s.aal);

export type AcceptCode = "rate_limited" | "mfa_required" | "not_found" | "email_mismatch" | "unverified" | "not_available" | "expired" | "entity_forbidden" | "unavailable";
export type AcceptResult = { ok: true; offer: PublicOfferOpen } | { ok: false; code: AcceptCode; clearToken?: boolean };

export async function acceptOfferCore(input: {
  session: () => Promise<OfferSession | "limited">;
  token: () => Promise<string | null>;
  deps: OfferDeps | null;
  /** Aviso al equipo (nunca lanza; deduplicado por oferta en email_log). */
  onAccepted?: (offer: PublicOfferOpen, userId: string) => void;
}): Promise<AcceptResult> {
  const s = await input.session();
  if (s === "limited") return { ok: false, code: "rate_limited" };
  if (offerNeedsMfa(s)) return { ok: false, code: "mfa_required" };
  const token = await input.token();
  if (!isWellFormedLinkToken(token)) return { ok: false, code: "not_found", clearToken: true };
  if (!input.deps) return { ok: false, code: "unavailable" };
  try {
    // Sin empresa: el encargo y la empresa los vincula el personal al aceptar el encargo (la base admite la de la oferta si ya la tiene).
    const offer = await acceptOffer(input.deps, token, s.userId, null);
    input.onAccepted?.(offer, s.userId);
    return { ok: true, offer };
  } catch (e) {
    if (!(e instanceof OfferError)) return { ok: false, code: "unavailable" };
    switch (e.code) {
      case "email_mismatch":
        return { ok: false, code: e.hint === "unverified" ? "unverified" : "email_mismatch" };
      case "not_available":
        return { ok: false, code: e.hint === "expired" ? "expired" : "not_available" };
      case "entity_forbidden":
        return { ok: false, code: "entity_forbidden" };
      case "not_found":
        return { ok: false, code: "not_found", clearToken: true };
      default:
        return { ok: false, code: "unavailable" };
    }
  }
}

/** Lo que se usa de Stripe para pagar (dobles en las pruebas; nunca se llama a Stripe en las pruebas). */
export type OfferCheckoutStripe = Pick<Stripe, "checkout" | "coupons" | "customers">;

export type PayCode = "rate_limited" | "mfa_required" | "not_found" | "closed" | "not_accepted" | "in_progress" | "recurring_closed" | "billing_closed" | "unavailable";
export type PayResult = { ok: true; url: string } | { ok: false; code: PayCode };

const isMissing = (e: unknown): boolean => (e as { code?: unknown } | null)?.code === "resource_missing";

/** Sesión guardada: abierta → su URL; completa → «pago en curso» (se anota); caducada o inexistente → null (se abre otra). */
async function reuseStored(stripe: OfferCheckoutStripe, deps: OfferDeps, offerId: string, sessionId: string | null): Promise<string | "in_progress" | null> {
  if (!sessionId) return null;
  let s: Stripe.Checkout.Session;
  try {
    s = await stripe.checkout.sessions.retrieve(sessionId);
  } catch (e) {
    // Solo «no existe» permite abrir otra: ante un fallo de red no se sabe si la anterior se pagó.
    if (isMissing(e)) return null;
    throw e;
  }
  if (s.status === "complete") {
    // Una completada que el webhook dejó «failed» (su cobro se devolvió: importe que no cuadra, M1) no bloquea: se abre otra.
    const state = await recordOfferSession(deps, offerId, sessionId, "completed").catch(() => null);
    return state === "failed" ? null : "in_progress";
  }
  return s.status === "open" && s.url ? s.url : null;
}

export async function payOfferCore(input: {
  session: () => Promise<OfferSession | "limited">;
  token: () => Promise<string | null>;
  deps: OfferDeps | null;
  checkout: CheckoutDeps | null;
  locale: CheckoutLocale;
  /** `billingEnabled()`: el titular abrió el cobro y todo lo de Control está construido (D-070). */
  billingOpen: boolean;
  now?: () => Date;
}): Promise<PayResult> {
  const s = await input.session();
  if (s === "limited") return { ok: false, code: "rate_limited" };
  if (offerNeedsMfa(s)) return { ok: false, code: "mfa_required" };
  const token = await input.token();
  if (!isWellFormedLinkToken(token)) return { ok: false, code: "not_found" };
  if (!input.deps) return { ok: false, code: "unavailable" };
  const deps = input.deps;
  try {
    // El id de la oferta sale del token (cookie) en el servidor, nunca del formulario.
    const pub = await lookupOfferByToken(deps, token);
    if (!pub) return { ok: false, code: "not_found" };
    if (!isOpenOffer(pub)) return { ok: false, code: "closed" };
    if (pub.status !== "accepted") return { ok: false, code: "not_accepted" };
    if (!input.billingOpen || !input.checkout) return { ok: false, code: "billing_closed" };
    const data = await loadOfferForCheckout(deps, pub.id, s.userId);
    // Aceptada por otra cuenta (o ya no aceptada): no es de quien pide pagar.
    if (!data) return { ok: false, code: "not_accepted" };
    if (data.billing_interval !== "one_off" && !OFFER_RECURRING_PORTAL_READY) return { ok: false, code: "recurring_closed" };
    if (data.has_completed_session) return { ok: false, code: "in_progress" };
    const { stripe } = input.checkout;
    const previous = data.stripe_checkout_session_id;
    const reused = await reuseStored(stripe, deps, data.id, previous);
    if (reused === "in_progress") return { ok: false, code: "in_progress" };
    if (reused) return { ok: true, url: reused };

    const customer = await ensureCustomer(input.checkout, s.userId, s.email ?? undefined, input.locale);
    const now = (input.now ?? input.checkout.now ?? (() => new Date()))();
    const built = buildOfferCheckout({ offer: data, userId: s.userId, customer, locale: input.locale, now, previousSessionId: previous });
    await ensureOfferCoupons(stripe.coupons, built.coupons);
    const session = await createOpenSession(stripe, built.params, built.idempotencyKey);

    let linked: boolean;
    try {
      linked = await linkOfferCheckoutSession(deps, data.id, s.userId, session.id, previous);
    } catch (e) {
      if (e instanceof OfferError && e.code === "session_completed") {
        // Primero en la base (M2): así su checkout.session.expired se resuelve y no falla para siempre.
        await noteOfferUnlinkedSession(deps, data.id, session.id).catch(() => undefined);
        await stripe.checkout.sessions.expire(session.id).catch(() => undefined);
        return { ok: false, code: "in_progress" };
      }
      throw e;
    }
    if (linked) return { ok: true, url: session.url };

    // Otra petición se adelantó. Con la misma clave de idempotencia puede ser la MISMA sesión: entonces es la nuestra.
    const fresh = await loadOfferForCheckout(deps, data.id, s.userId);
    if (fresh?.stripe_checkout_session_id === session.id) return { ok: true, url: session.url };
    // Si no, la nuestra ha perdido: se anota caducada en la base ANTES de caducarla en Stripe (M2: su checkout.session.expired se resuelve
    // desde la base) y se ofrece la ganadora si sigue abierta.
    await noteOfferUnlinkedSession(deps, data.id, session.id).catch(() => undefined);
    await stripe.checkout.sessions.expire(session.id).catch(() => undefined);
    if (!fresh) return { ok: false, code: "not_accepted" };
    if (fresh.has_completed_session) return { ok: false, code: "in_progress" };
    const winner = await reuseStored(stripe, deps, data.id, fresh.stripe_checkout_session_id);
    if (winner === "in_progress") return { ok: false, code: "in_progress" };
    return winner ? { ok: true, url: winner } : { ok: false, code: "unavailable" };
  } catch (e) {
    if (e instanceof OfferCheckoutError) return { ok: false, code: e.code === "portal" ? "recurring_closed" : "unavailable" };
    if (e instanceof OfferError && e.code === "session_completed") return { ok: false, code: "in_progress" };
    // Código cerrado en el registro, sin valores (ni el token ni datos de Stripe).
    console.error("[offers] pay:", e instanceof OfferError ? e.code : e instanceof Error ? e.name : "error");
    return { ok: false, code: "unavailable" };
  }
}
