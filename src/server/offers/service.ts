import "server-only";
import { z } from "zod";
import { generateLinkToken, hashLinkToken, isWellFormedLinkToken, type LinkToken } from "@/lib/security/link-token";
import { site } from "@/content/site";
import { OfferError, offerErrorFrom } from "./errors";
import { createOfferSchema, OFFER_STATUSES, offerItemSchema, updateOfferSchema, type OfferInterval, type OfferItem, type PublicOffer, type PublicOfferOpen } from "./schema";

/**
 * Operaciones de las ofertas personalizadas (docs/OFFERS.md). Todo pasa por funciones SQL que solo ejecuta service_role (la tabla
 * no tiene acceso directo): allí viven la máquina de estados, la inmutabilidad tras enviar y la auditoría (misma transacción que
 * cada acción del personal). Este módulo valida la entrada en la frontera, genera y hashea el token (en claro solo existe aquí y en
 * el correo) y traduce los errores.
 *
 * Reloj: ninguna función SQL acepta una hora del llamante; todo usa now() de la base. Por eso no hay reloj inyectable aquí (el
 * único cálculo con hora en TypeScript, la ventana de la clave de idempotencia, lo hace `buildOfferCheckout`, que recibe `now`).
 *
 * No lleva ninguna comprobación de «quién es administrador»: el llamante (acción de /admin/) ya pasó por requireAdmin() y la base
 * lo vuelve a exigir con el id del administrador (app_private.require_admin_user). Nada de esto llama a Stripe.
 */
export interface OfferRpcResult {
  data: unknown;
  error: { message?: string; code?: string; hint?: string } | null;
}
/** Lo que se usa del cliente de Supabase con service role. */
export interface OfferDb {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<OfferRpcResult>;
}
export interface OfferDeps {
  db: OfferDb;
  /** Generador de tokens inyectable (pruebas). */
  newToken?: () => LinkToken;
}
/** Quien actúa desde el backoffice: ya autenticado por requireAdmin(). */
export interface Actor {
  id: string;
  email: string;
}

const uuid = z.uuid();
/** Id de sesión de Checkout de Stripe: solo letras y cifras tras el prefijo (la base lo comprueba igual). */
const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{1,200}$/;
const REFUND_ID = /^re_[A-Za-z0-9]{1,200}$/;
const PAYMENT_INTENT_ID = /^pi_[A-Za-z0-9]{1,200}$/;
const SUBSCRIPTION_ID = /^sub_[A-Za-z0-9]{1,200}$/;

async function call<T = unknown>(deps: OfferDeps, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await deps.db.rpc(fn, args);
  if (error) throw offerErrorFrom(fn, error);
  return data as T;
}

function parseId(id: unknown): string {
  const r = uuid.safeParse(id);
  if (!r.success) throw new OfferError("invalid", "id");
  return r.data;
}

function parseSession(id: unknown): string {
  if (typeof id !== "string" || !SESSION_ID.test(id)) throw new OfferError("invalid", "session");
  return id;
}

function parseActor(actor: Actor): Actor {
  if (!uuid.safeParse(actor?.id).success || typeof actor.email !== "string") throw new OfferError("forbidden");
  return { id: actor.id, email: actor.email.slice(0, 320) };
}

/**
 * Ruta del enlace de una oferta (con barra final, como el resto de rutas). El token va en el camino, nunca en `?next=`. El origen
 * es siempre el del sitio (`site.url`, que en staging sale de NEXT_PUBLIC_SITE_URL): no se acepta otro origen.
 */
export const offerPath = (token: string) => `/oferta/${token}/`;
export const offerUrl = (token: string) => `${site.url}${offerPath(token)}`;

// ---------------------------------------------------------------------------------------------------------------------------
// Personal
// ---------------------------------------------------------------------------------------------------------------------------

export async function createOfferDraft(deps: OfferDeps, actor: Actor, input: unknown): Promise<{ id: string; reference: string }> {
  const a = parseActor(actor);
  const parsed = createOfferSchema.safeParse(input);
  if (!parsed.success) throw new OfferError("invalid", parsed.error.issues[0]?.path.join(".") || undefined);
  return call(deps, "admin_offer_create", { p_admin: a.id, p_admin_email: a.email, p_data: parsed.data });
}

export async function updateOfferDraft(deps: OfferDeps, actor: Actor, id: string, input: unknown): Promise<void> {
  const a = parseActor(actor);
  const parsed = updateOfferSchema.safeParse(input);
  if (!parsed.success) throw new OfferError("invalid", parsed.error.issues[0]?.path.join(".") || undefined);
  await call(deps, "admin_offer_update", { p_admin: a.id, p_admin_email: a.email, p_id: parseId(id), p_data: parsed.data });
}

export interface SentOffer {
  id: string;
  reference: string;
  recipientEmail: string;
  recipientName: string | null;
  title: string;
  expiresAt: string;
  /** Importe total sin IVA (céntimos) y periodicidad, tal como los devuelve la base al enviar: el correo se arma solo con esto (L2). */
  amountCents: number;
  billingInterval: OfferInterval;
  /** Partidas congeladas (honorarios, descuento, suplidos), tal como las devuelve la base al enviar: el correo enseña los suplidos y el precio de entrada. */
  items: OfferItem[];
  termsVersion: string;
  /** Huella del contenido congelado (sha256 hex). */
  contentSha256: string;
  resend: boolean;
  /** EL ENLACE EN CLARO: se entrega una vez (correo al destinatario) y no se guarda ni se registra en ningún sitio. */
  token: string;
  url: string;
}

/**
 * Envía (o reenvía) una oferta. En el primer envío congela el contenido y la versión de términos (`termsVersion`: la de
 * TERMS_VERSION vigente, la pone el llamante). Un reenvío (solo con el enlace aún vigente) rota el enlace (el anterior deja de
 * valer) y renueva la caducidad. Devuelve el enlace en claro: quien llama lo mete en el correo y lo descarta.
 */
/** Marca de tiempo tal como la devuelve la ficha (ISO con zona, hasta microsegundos): se pasa a la base como texto, sin pasar por Date (perdería los microsegundos). */
export const OFFER_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;

/**
 * `expectSendCount` y `expectUpdatedAt` son lo que PINTÓ la pantalla (campos ocultos del formulario), no una relectura: la base los compara
 * bajo el cerrojo de la fila (L1: otro envío se adelantó; N2: el borrador se editó después de revisarlo, solo en el primer envío).
 */
export async function sendOffer(deps: OfferDeps, actor: Actor, id: string, opts: { termsVersion: string; expectSendCount?: number; expectUpdatedAt?: string }): Promise<SentOffer> {
  if (opts.expectSendCount !== undefined && !(Number.isInteger(opts.expectSendCount) && opts.expectSendCount >= 0 && opts.expectSendCount <= 10_000)) throw new OfferError("invalid", "send_count");
  if (opts.expectUpdatedAt !== undefined && !(opts.expectUpdatedAt.length <= 40 && OFFER_TIMESTAMP_RE.test(opts.expectUpdatedAt))) throw new OfferError("invalid", "updated_at");
  const a = parseActor(actor);
  const offerId = parseId(id);
  const { token, hash } = (deps.newToken ?? generateLinkToken)();
  const r = await call<Record<string, unknown>>(deps, "admin_offer_send", {
    p_admin: a.id,
    p_admin_email: a.email,
    p_id: offerId,
    p_token_hash: hash,
    p_terms_version: opts.termsVersion,
    // Comprobación bajo el cerrojo de la fila: si otra petición se adelantó, la base responde offer_transition_invalid y no rota el enlace (L1).
    p_expect_send_count: opts.expectSendCount ?? null,
    p_expect_updated_at: opts.expectUpdatedAt ?? null,
  });
  return {
    id: String(r.id),
    reference: String(r.reference),
    recipientEmail: String(r.recipient_email),
    recipientName: (r.recipient_name as string | null) ?? null,
    title: String(r.title),
    expiresAt: String(r.expires_at),
    amountCents: Number(r.amount_cents),
    billingInterval: String(r.billing_interval) as OfferInterval,
    items: z.array(offerItemSchema).catch([]).parse(r.items),
    termsVersion: String(r.terms_version),
    contentSha256: String(r.content_sha256),
    resend: r.resend === true,
    token,
    url: offerUrl(token),
  };
}

export interface CancelResult {
  /** false si ya estaba cancelada. */
  changed: boolean;
  /**
   * TODAS las sesiones de Checkout que la oferta aún tenía abiertas: QUIEN CANCELA DEBE CADUCAR CADA UNA en Stripe
   * (`stripe.checkout.sessions.expire`) y registrarlo con `recordOfferSession(..., "expired")`. Si aun así se pagara una,
   * `markOfferPaid` devuelve `not_payable` y el webhook devuelve el importe.
   */
  openSessionIds: string[];
  /**
   * Alguna sesión de Checkout de la oferta consta completada: hay un pago EN CURSO (método asíncrono sin liquidar). Cancelar sigue
   * siendo posible, pero O2 debe avisar al personal ANTES de confirmar: el dinero llegará y habrá que devolverlo (`not_payable`).
   */
  hasSettlingPayment: boolean;
}

/** Cancela (idempotente). Una oferta pagada no se cancela: se rechaza con `declineOffer` o se devuelve. */
export async function cancelOffer(deps: OfferDeps, actor: Actor, id: string, reason: string | null): Promise<CancelResult> {
  const a = parseActor(actor);
  const r = await call<{ changed: boolean; open_session_ids: string[] | null; has_settling_payment: boolean | null }>(deps, "admin_offer_cancel", {
    p_admin: a.id,
    p_admin_email: a.email,
    p_id: parseId(id),
    p_reason: reason === null ? null : String(reason).slice(0, 300),
  });
  return { changed: r.changed === true, openSessionIds: r.open_session_ids ?? [], hasSettlingPayment: r.has_settling_payment === true };
}

/**
 * ECC rechaza el encargo tras el pago (D-045): la oferta pasa a `declined` y hay que devolver el importe íntegro; cuando Stripe
 * confirma la devolución, el webhook llama a `markOfferRefunded`. Idempotente (false si ya estaba declinada o devuelta).
 */
export async function declineOffer(deps: OfferDeps, actor: Actor, id: string, reason: string | null): Promise<boolean> {
  const a = parseActor(actor);
  return call<boolean>(deps, "admin_offer_decline", {
    p_admin: a.id,
    p_admin_email: a.email,
    p_id: parseId(id),
    p_reason: reason === null ? null : String(reason).slice(0, 300),
  });
}

export interface OfferListRow {
  id: string;
  reference: string;
  status: string;
  effective_status: string;
  recipient_email: string;
  title: string;
  amount_cents: number;
  billing_interval: string;
  grants_plan: string | null;
  sent_at: string | null;
  expires_at: string | null;
  created_at: string;
  /** Pago en curso (sesión de Checkout completada, oferta sin pagar) desde hace más de 7 días: aviso del listado. */
  settling_overdue: boolean;
}

const listSchema = z.object({
  status: z.enum(OFFER_STATUSES).nullish(),
  search: z.string().max(100).nullish(),
  afterCreated: z.string().max(40).nullish(),
  afterId: z.uuid().nullish(),
  limit: z.number().int().min(1).max(200).optional(),
});

/** Listado del backoffice: exige administrador y queda auditado (solo metadatos de los filtros). */
export async function listOffers(deps: OfferDeps, actor: Actor, filters: z.input<typeof listSchema> = {}): Promise<OfferListRow[]> {
  const a = parseActor(actor);
  const p = listSchema.safeParse(filters);
  if (!p.success) throw new OfferError("invalid");
  const data = await call<OfferListRow[] | null>(deps, "admin_offer_list", {
    p_admin: a.id,
    p_admin_email: a.email,
    p_status: p.data.status ?? null,
    p_search: p.data.search ?? null,
    p_after_created: p.data.afterCreated ?? null,
    p_after_id: p.data.afterId ?? null,
    p_limit: p.data.limit ?? 50,
  });
  return data ?? [];
}

/** Ficha completa para el administrador (la lectura queda auditada). null si no existe. */
export async function getOfferDetail(deps: OfferDeps, actor: Actor, id: string): Promise<Record<string, unknown> | null> {
  const a = parseActor(actor);
  return call(deps, "admin_offer_detail", { p_admin: a.id, p_admin_email: a.email, p_id: parseId(id) });
}

/**
 * Anonimiza una oferta (derecho de supresión): correo, nombre, condiciones y motivos. Solo estados finales; con dinero, solo pasado el
 * plazo de conservación (`not_erasable`). Idempotente (false si ya estaba).
 */
export async function anonymiseOffer(deps: OfferDeps, actor: Actor, id: string): Promise<boolean> {
  const a = parseActor(actor);
  return call<boolean>(deps, "admin_offer_anonymise", { p_admin: a.id, p_admin_email: a.email, p_id: parseId(id) });
}

/** Barrido de caducidad (tarea programada): cuántas ofertas pasaron a `expired`. */
export async function expireDueOffers(deps: OfferDeps): Promise<number> {
  return Number(await call<number>(deps, "offers_expire_due", {})) || 0;
}

/** Purga (tarea programada, tras el barrido): cuántas ofertas se anonimizaron por plazo de conservación (docs/OFFERS.md). */
export async function purgeDueOffers(deps: OfferDeps): Promise<number> {
  return Number(await call<number>(deps, "offers_purge_due", {})) || 0;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Destinatario (página pública /oferta/[token]/): ver con el enlace; aceptar y pagar con cuenta
// ---------------------------------------------------------------------------------------------------------------------------

/** Huella del token presentado, o null si no tiene la forma de un token nuestro (no se consulta la base con basura). */
export function tokenHashOrNull(token: unknown): string | null {
  return isWellFormedLinkToken(token) ? hashLinkToken(token) : null;
}

/**
 * Ver la oferta con el enlace. No escribe nada (el GET no marca «vista»). null = no existe, es un borrador o el token no vale. En
 * estados finales solo trae referencia y estado; el correo viene enmascarado (usa `offerRecipientEmail` en el servidor para precargar).
 */
export async function lookupOfferByToken(deps: OfferDeps, token: unknown): Promise<PublicOffer | null> {
  const hash = tokenHashOrNull(token);
  if (!hash) return null;
  return call<PublicOffer | null>(deps, "offer_lookup", { p_token_hash: hash });
}

/** Correo completo del destinatario SOLO para precargar el alta o el acceso en el servidor. null si ya no procede. */
export async function offerRecipientEmail(deps: OfferDeps, token: unknown): Promise<string | null> {
  const hash = tokenHashOrNull(token);
  if (!hash) return null;
  return call<string | null>(deps, "offer_recipient_email", { p_token_hash: hash });
}

/** «Vista»: la marca el POST del navegador. Solo sent → viewed y una sola vez. Devuelve la oferta tras la marca. */
export async function markOfferViewed(deps: OfferDeps, token: unknown): Promise<PublicOffer | null> {
  const hash = tokenHashOrNull(token);
  if (!hash) return null;
  return call<PublicOffer | null>(deps, "offer_mark_viewed", { p_token_hash: hash });
}

/**
 * Aceptar: con cuenta (userId de la sesión del servidor, nunca del cliente). Un solo uso; correo verificado igual al del
 * destinatario, o administrador de la empresa de la oferta. NO activa nada (D-045): paga y espera la decisión del personal.
 * EL LLAMANTE DEBE EXIGIR aal2 (segundo factor) antes de llamar si la cuenta lo tiene: la base no ve el JWT del usuario.
 */
export async function acceptOffer(deps: OfferDeps, token: unknown, userId: string, entityId?: string | null): Promise<PublicOfferOpen> {
  const hash = tokenHashOrNull(token);
  if (!hash) throw new OfferError("not_found");
  return call<PublicOfferOpen>(deps, "offer_accept", {
    p_token_hash: hash,
    p_user: parseId(userId),
    p_entity: entityId == null ? null : parseId(entityId),
  });
}

// ---------------------------------------------------------------------------------------------------------------------------
// Cobro (O3): datos para el Checkout y marcas del webhook firmado
// ---------------------------------------------------------------------------------------------------------------------------

export interface OfferCheckoutData {
  id: string;
  reference: string;
  status: "accepted";
  title: string;
  items: OfferItem[];
  amount_cents: number;
  currency: "eur";
  billing_interval: OfferInterval;
  terms_version: string;
  entity_id: string | null;
  grants_plan: "empresa" | null;
  stripe_checkout_session_id: string | null;
  /** Alguna sesión de la oferta consta completada: no se abre otra (docs/OFFERS.md, reusableSession). */
  has_completed_session: boolean;
}

/** Oferta ACEPTADA por este usuario, con el importe que fija el servidor; null si no existe, no es suya o no está aceptada. */
export async function loadOfferForCheckout(deps: OfferDeps, offerId: string, userId: string): Promise<OfferCheckoutData | null> {
  return call<OfferCheckoutData | null>(deps, "offer_checkout_data", { p_id: parseId(offerId), p_user: parseId(userId) });
}

/**
 * Comparar y cambiar la sesión de Checkout guardada, y apuntarla en el historial. Solo quien aceptó la oferta. false = otra petición se
 * adelantó. Lanza `session_completed` si alguna sesión de la oferta ya está completada (no se abre otra).
 */
export async function linkOfferCheckoutSession(deps: OfferDeps, offerId: string, userId: string, sessionId: string, previous: string | null): Promise<boolean> {
  return call<boolean>(deps, "offer_set_checkout_session", {
    p_id: parseId(offerId),
    p_user: parseId(userId),
    p_session_id: parseSession(sessionId),
    p_previous: previous === null ? null : parseSession(previous),
  });
}

export type OfferSessionState = "open" | "completed" | "expired" | "failed";

/**
 * Estado de una sesión del historial según Stripe: `completed` (checkout.session.completed, también de un método asíncrono aún sin
 * cobrar), `expired` (checkout.session.expired) o `failed` (checkout.session.async_payment_failed: no se cobró y NO impide abrir otra).
 * Una completada solo pasa a `failed`, y no si es la sesión que ya cobró la oferta. Devuelve el estado resultante.
 */
export async function recordOfferSession(deps: OfferDeps, offerId: string, sessionId: string, state: "completed" | "expired" | "failed"): Promise<OfferSessionState> {
  if (state !== "completed" && state !== "expired" && state !== "failed") throw new OfferError("invalid", "state");
  return call(deps, "offer_record_session", { p_id: parseId(offerId), p_session_id: parseSession(sessionId), p_state: state });
}

export type InitiatedRefundReason = "mismatch" | "duplicate" | "not_payable";

/**
 * Anota una devolución que el WEBHOOK inició en Stripe (importe que no cuadra, cobro duplicado u oferta ya cerrada), enlazada a la oferta,
 * la sesión y el PaymentIntent (migración 20261208153000_offers_o3, M1). Con ella el `charge.refunded` posterior se resuelve desde la base
 * y queda `recorded_other` aunque la oferta aún no tenga cobro propio. Idempotente: `recorded` o `exists`.
 */
export async function recordOfferInitiatedRefund(
  deps: OfferDeps,
  offerId: string,
  p: { sessionId: string; paymentIntentId: string; refundId: string; reason: InitiatedRefundReason },
): Promise<"recorded" | "exists"> {
  if (!PAYMENT_INTENT_ID.test(String(p.paymentIntentId))) throw new OfferError("invalid", "payment_intent");
  if (!REFUND_ID.test(String(p.refundId))) throw new OfferError("invalid", "refund");
  if (p.reason !== "mismatch" && p.reason !== "duplicate" && p.reason !== "not_payable") throw new OfferError("invalid", "reason");
  return call(deps, "offer_record_initiated_refund", {
    p_id: parseId(offerId),
    p_session_id: parseSession(p.sessionId),
    p_payment_intent_id: p.paymentIntentId,
    p_refund_id: p.refundId,
    p_reason: p.reason,
  });
}

/**
 * Sesión de Checkout creada que NO quedó enlazada a la oferta (perdió la carrera o el enlace falló): se anota ya caducada en el historial
 * ANTES de caducarla en Stripe (M2), para que su `checkout.session.expired` se resuelva desde la base. Devuelve el estado que queda.
 */
export async function noteOfferUnlinkedSession(deps: OfferDeps, offerId: string, sessionId: string): Promise<OfferSessionState> {
  return call(deps, "offer_note_unlinked_session", { p_id: parseId(offerId), p_session_id: parseSession(sessionId) });
}

export type PaidOutcome =
  | "paid" // primer cobro correcto
  | "already_paid" // reintento del mismo evento
  | "duplicate" // segundo cobro de una oferta ya pagada: DEVOLVER
  | "not_payable"; // oferta cancelada o no aceptada: DEVOLVER

/**
 * Pago confirmado por un evento FIRMADO de Stripe, con lo que dice Stripe de la sesión: `payment_status` (solo `paid`: con `unpaid` el
 * pago es asíncrono y se espera a async_payment_succeeded; `payment_not_settled` si no es `paid`), subtotal sin IVA en céntimos, moneda
 * y `client_reference_id`. Idempotente. `payment_mismatch` = importe, moneda o pagador no coinciden (o la cuenta ya no existe): el
 * cobro hay que devolverlo. `duplicate` y `not_payable` también exigen devolver. Pagar NO activa el encargo (D-045).
 */
export async function markOfferPaid(
  deps: OfferDeps,
  offerId: string,
  p: {
    sessionId: string;
    paymentStatus: string;
    amountSubtotalCents: number;
    currency: string;
    payerId: string;
    /** Obligatoria en las ofertas recurrentes y prohibida en las de pago único (la base lo exige). */
    subscriptionId?: string | null;
    /** Obligatorio: sin el PaymentIntent una devolución total no podría cerrar la oferta (en las recurrentes, el de la primera factura). */
    paymentIntentId: string;
  },
): Promise<PaidOutcome> {
  if (!Number.isSafeInteger(p.amountSubtotalCents) || p.amountSubtotalCents < 0) throw new OfferError("invalid", "amount");
  if (!PAYMENT_INTENT_ID.test(String(p.paymentIntentId))) throw new OfferError("invalid", "payment_intent");
  if (p.paymentStatus !== "paid") throw new OfferError("payment_not_settled");
  return call<PaidOutcome>(deps, "offer_mark_paid", {
    p_id: parseId(offerId),
    p_session_id: parseSession(p.sessionId),
    p_subscription_id: p.subscriptionId ?? null,
    p_payment_intent_id: p.paymentIntentId,
    p_amount_subtotal: p.amountSubtotalCents,
    p_currency: String(p.currency).slice(0, 10),
    p_payer: parseId(p.payerId),
    p_payment_status: p.paymentStatus,
  });
}

export type RefundOutcome =
  | "refunded" // devolución total del cobro de la oferta: oferta cerrada
  | "already_refunded" // reintento
  | "partial" // devolución parcial del cobro de la oferta: registrada, sin cambio de estado (la revisa una persona)
  | "recorded_other"; // devolución de otro cobro (duplicado, oferta cancelada): registrada, sin cambio de estado

/**
 * Devolución confirmada por Stripe (`charge.refunded`): `paymentIntentId` es el del cargo devuelto, `refundId` el de la devolución y
 * `full` el `charge.refunded` del cargo (devuelto por completo). Solo la devolución TOTAL del PaymentIntent registrado de la oferta la
 * pasa a `refunded`; las demás se registran sin cambiar su estado. Si el pago de la oferta aún no consta lanza `not_refundable`: el
 * evento debe fallar para que Stripe lo reintente (como `markServicePaymentRefunded`).
 */
export async function markOfferRefunded(deps: OfferDeps, offerId: string, p: { paymentIntentId: string; refundId: string; full: boolean }): Promise<RefundOutcome> {
  if (!REFUND_ID.test(p.refundId) || !PAYMENT_INTENT_ID.test(p.paymentIntentId) || typeof p.full !== "boolean") throw new OfferError("invalid", "refund");
  return call(deps, "offer_mark_refunded", {
    p_id: parseId(offerId),
    p_payment_intent_id: p.paymentIntentId,
    p_refund_id: p.refundId,
    p_full: p.full,
  });
}

/**
 * PaymentIntent de la primera factura de una oferta RECURRENTE (el Checkout en modo suscripción no tiene PaymentIntent propio): el
 * webhook de esa factura, resuelta por la suscripción, lo enlaza. Una sola vez; false si ya había uno.
 */
export async function bindOfferPaymentIntent(deps: OfferDeps, offerId: string, subscriptionId: string, paymentIntentId: string): Promise<boolean> {
  if (!SUBSCRIPTION_ID.test(subscriptionId) || !PAYMENT_INTENT_ID.test(paymentIntentId)) throw new OfferError("invalid", "stripe id");
  return call<boolean>(deps, "offer_bind_payment_intent", { p_id: parseId(offerId), p_subscription_id: subscriptionId, p_payment_intent_id: paymentIntentId });
}

/**
 * Oferta a la que pertenece un id de Stripe (sesión del historial, suscripción o PaymentIntent de la oferta o de una devolución ya
 * registrada), para los eventos sin metadata. null si ninguno es de una oferta.
 */
export async function lookupOfferByStripe(deps: OfferDeps, ids: { sessionId?: string | null; subscriptionId?: string | null; paymentIntentId?: string | null }): Promise<string | null> {
  if (ids.sessionId != null) parseSession(ids.sessionId);
  if (ids.subscriptionId != null && !SUBSCRIPTION_ID.test(ids.subscriptionId)) throw new OfferError("invalid", "subscription");
  if (ids.paymentIntentId != null && !PAYMENT_INTENT_ID.test(ids.paymentIntentId)) throw new OfferError("invalid", "payment_intent");
  return call<string | null>(deps, "offer_lookup_by_stripe", {
    p_session_id: ids.sessionId ?? null,
    p_subscription_id: ids.subscriptionId ?? null,
    p_payment_intent_id: ids.paymentIntentId ?? null,
  });
}

/**
 * Anota que ECC va a cancelar la suscripción de una oferta (pagada, declinada o devuelta). O2 lo llama ANTES de cancelar en Stripe
 * (`subscriptions.cancel`) y cancela la suscripción que devuelve; así el webhook sabe que esa baja la inició el personal.
 * Idempotente. `invalid` si la oferta no tiene suscripción o no tiene dinero.
 */
export async function markOfferSubscriptionCancel(deps: OfferDeps, actor: Actor, offerId: string): Promise<{ changed: boolean; subscriptionId: string }> {
  const a = parseActor(actor);
  const r = await call<{ changed: boolean; subscription_id: string }>(deps, "admin_offer_mark_subscription_cancel", { p_admin: a.id, p_admin_email: a.email, p_id: parseId(offerId) });
  return { changed: r.changed === true, subscriptionId: r.subscription_id };
}

/** ¿Marcó el personal la baja de esta suscripción? (solo webhook). false si no es de ninguna oferta o no consta marca. */
export async function isOfferSubscriptionCancelMarked(deps: OfferDeps, subscriptionId: string): Promise<boolean> {
  if (!SUBSCRIPTION_ID.test(subscriptionId)) throw new OfferError("invalid", "subscription");
  return call<boolean>(deps, "offer_subscription_cancel_marked", { p_subscription_id: subscriptionId });
}

/** Llamadas a Stripe del personal que se dejan en el rastro de auditoría (L3 de la auditoría de O2). */
export type StripeAuditAction = "offer.refund_requested" | "offer.sub_cancel_stripe" | "offer.session_expired";
/** Código de resultado (cerrado): nunca texto de Stripe. «already» = Stripe dijo que ya estaba hecho; «completed» = la sesión ya estaba completada. */
export type StripeAuditOutcome = "ok" | "already" | "completed" | "failed" | "unavailable";

/** Deja en admin_audit_log quién pidió una llamada a Stripe y cómo terminó. Se llama DESPUÉS de la llamada. */
export async function auditOfferStripe(deps: OfferDeps, actor: Actor, id: string, action: StripeAuditAction, outcome: StripeAuditOutcome, count = 1): Promise<void> {
  const a = parseActor(actor);
  await call(deps, "admin_offer_audit_stripe", { p_admin: a.id, p_admin_email: a.email, p_id: parseId(id), p_action: action, p_outcome: outcome, p_count: count });
}
