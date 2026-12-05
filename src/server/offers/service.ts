import "server-only";
import { z } from "zod";
import { generateLinkToken, hashLinkToken, isWellFormedLinkToken, type LinkToken } from "@/lib/security/link-token";
import { site } from "@/content/site";
import { OfferError, offerErrorFrom } from "./errors";
import { createOfferSchema, OFFER_STATUSES, updateOfferSchema, type PublicOffer } from "./schema";

/**
 * Operaciones de las ofertas personalizadas (docs/OFFERS.md). Todo pasa por funciones SQL que solo ejecuta service_role (la tabla
 * no tiene acceso directo): allí viven la máquina de estados, la inmutabilidad tras enviar y la auditoría (misma transacción que
 * cada acción del personal). Este módulo valida la entrada en la frontera, genera y hashea el token (en claro solo existe aquí y en
 * el correo), inyecta el reloj y traduce los errores.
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
  /** Reloj inyectable. Si falta, manda el reloj de la base de datos. */
  now?: () => Date;
  /** Generador de tokens inyectable (pruebas). */
  newToken?: () => LinkToken;
}
/** Quien actúa desde el backoffice: ya autenticado por requireAdmin(). */
export interface Actor {
  id: string;
  email: string;
}

const uuid = z.uuid();
const clock = (d: OfferDeps) => (d.now ? d.now().toISOString() : null);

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

function parseActor(actor: Actor): Actor {
  if (!uuid.safeParse(actor?.id).success || typeof actor.email !== "string") throw new OfferError("forbidden");
  return { id: actor.id, email: actor.email.slice(0, 320) };
}

/** Ruta del enlace de una oferta (con barra final, como el resto de rutas). El token va en el camino, nunca en `?next=`. */
export const offerPath = (token: string) => `/oferta/${token}/`;
export const offerUrl = (token: string, origin: string = site.url) => `${origin.replace(/\/$/, "")}${offerPath(token)}`;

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
 * TERMS_VERSION vigente, la pone el llamante). Un reenvío rota el enlace (el anterior deja de valer) y renueva la caducidad.
 * Devuelve el enlace en claro: quien llama lo mete en el correo y lo descarta.
 */
export async function sendOffer(deps: OfferDeps, actor: Actor, id: string, opts: { termsVersion: string; origin?: string }): Promise<SentOffer> {
  const a = parseActor(actor);
  const offerId = parseId(id);
  const { token, hash } = (deps.newToken ?? generateLinkToken)();
  const r = await call<Record<string, unknown>>(deps, "admin_offer_send", {
    p_admin: a.id,
    p_admin_email: a.email,
    p_id: offerId,
    p_token_hash: hash,
    p_terms_version: opts.termsVersion,
    p_now: clock(deps),
  });
  return {
    id: String(r.id),
    reference: String(r.reference),
    recipientEmail: String(r.recipient_email),
    recipientName: (r.recipient_name as string | null) ?? null,
    title: String(r.title),
    expiresAt: String(r.expires_at),
    termsVersion: String(r.terms_version),
    contentSha256: String(r.content_sha256),
    resend: r.resend === true,
    token,
    url: offerUrl(token, opts.origin),
  };
}

/** Cancela (idempotente: false si ya estaba cancelada). Una oferta pagada no se cancela: se gestiona como devolución. */
export async function cancelOffer(deps: OfferDeps, actor: Actor, id: string, reason: string | null): Promise<boolean> {
  const a = parseActor(actor);
  return call<boolean>(deps, "admin_offer_cancel", {
    p_admin: a.id,
    p_admin_email: a.email,
    p_id: parseId(id),
    p_reason: reason === null ? null : String(reason).slice(0, 300),
    p_now: clock(deps),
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
}

const listSchema = z.object({
  status: z.enum(OFFER_STATUSES).nullish(),
  search: z.string().max(100).nullish(),
  afterCreated: z.string().max(40).nullish(),
  afterId: z.uuid().nullish(),
  limit: z.number().int().min(1).max(200).optional(),
});

export async function listOffers(deps: OfferDeps, filters: z.input<typeof listSchema> = {}): Promise<OfferListRow[]> {
  const p = listSchema.safeParse(filters);
  if (!p.success) throw new OfferError("invalid");
  const data = await call<OfferListRow[] | null>(deps, "admin_offer_list", {
    p_status: p.data.status ?? null,
    p_search: p.data.search ?? null,
    p_after_created: p.data.afterCreated ?? null,
    p_after_id: p.data.afterId ?? null,
    p_limit: p.data.limit ?? 50,
    p_now: clock(deps),
  });
  return data ?? [];
}

/** Ficha completa para el administrador (la lectura queda auditada). null si no existe. */
export async function getOfferDetail(deps: OfferDeps, actor: Actor, id: string): Promise<Record<string, unknown> | null> {
  const a = parseActor(actor);
  return call(deps, "admin_offer_detail", { p_admin: a.id, p_admin_email: a.email, p_id: parseId(id), p_now: clock(deps) });
}

/** Barrido de caducidad (tarea programada): cuántas ofertas pasaron a `expired`. */
export async function expireDueOffers(deps: OfferDeps): Promise<number> {
  const n = await call<number>(deps, "offers_expire_due", { p_now: clock(deps) });
  return Number(n) || 0;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Destinatario (página pública /oferta/[token]/): ver con el enlace; aceptar y pagar con cuenta
// ---------------------------------------------------------------------------------------------------------------------------

/** Huella del token presentado, o null si no tiene la forma de un token nuestro (no se consulta la base con basura). */
export function tokenHashOrNull(token: unknown): string | null {
  return isWellFormedLinkToken(token) ? hashLinkToken(token) : null;
}

/** Ver la oferta con el enlace. No escribe nada (el GET no marca «vista»). null = no existe, es un borrador o el token no vale. */
export async function lookupOfferByToken(deps: OfferDeps, token: unknown): Promise<PublicOffer | null> {
  const hash = tokenHashOrNull(token);
  if (!hash) return null;
  return call<PublicOffer | null>(deps, "offer_lookup", { p_token_hash: hash, p_now: clock(deps) });
}

/** «Vista»: la marca el POST del navegador. Solo sent → viewed y una sola vez. Devuelve la oferta tras la marca. */
export async function markOfferViewed(deps: OfferDeps, token: unknown): Promise<PublicOffer | null> {
  const hash = tokenHashOrNull(token);
  if (!hash) return null;
  return call<PublicOffer | null>(deps, "offer_mark_viewed", { p_token_hash: hash, p_now: clock(deps) });
}

/**
 * Aceptar: con cuenta (userId de la sesión del servidor, nunca del cliente). Un solo uso; correo verificado igual al del
 * destinatario, o administrador de la empresa de la oferta. NO activa nada (D-045): paga y espera la decisión del personal.
 */
export async function acceptOffer(deps: OfferDeps, token: unknown, userId: string, entityId?: string | null): Promise<PublicOffer> {
  const hash = tokenHashOrNull(token);
  if (!hash) throw new OfferError("not_found");
  return call<PublicOffer>(deps, "offer_accept", {
    p_token_hash: hash,
    p_user: parseId(userId),
    p_entity: entityId == null ? null : parseId(entityId),
    p_now: clock(deps),
  });
}

// ---------------------------------------------------------------------------------------------------------------------------
// Cobro (O3): datos para el Checkout y marca de pago desde el webhook firmado
// ---------------------------------------------------------------------------------------------------------------------------

export interface OfferCheckoutData {
  id: string;
  reference: string;
  status: "accepted";
  title: string;
  items: PublicOffer["items"];
  amount_cents: number;
  currency: "eur";
  billing_interval: PublicOffer["billing_interval"];
  terms_version: string;
  entity_id: string | null;
  grants_plan: "empresa" | null;
  stripe_checkout_session_id: string | null;
}

/** Oferta ACEPTADA por este usuario, con el importe que fija el servidor; null si no existe, no es suya o no está aceptada. */
export async function loadOfferForCheckout(deps: OfferDeps, offerId: string, userId: string): Promise<OfferCheckoutData | null> {
  return call<OfferCheckoutData | null>(deps, "offer_checkout_data", { p_id: parseId(offerId), p_user: parseId(userId) });
}

/** Comparar y cambiar la sesión de Checkout guardada. false = otra petición se adelantó (o la oferta ya no está aceptada). */
export async function linkOfferCheckoutSession(deps: OfferDeps, offerId: string, sessionId: string, previous: string | null): Promise<boolean> {
  return call<boolean>(deps, "offer_set_checkout_session", { p_id: parseId(offerId), p_session_id: sessionId, p_previous: previous });
}

/** Pago confirmado por un evento FIRMADO de Stripe. Idempotente: 'already_paid' si ya constaba. Pagar no activa el encargo (D-045). */
export async function markOfferPaid(
  deps: OfferDeps,
  offerId: string,
  p: { sessionId: string; subscriptionId?: string | null; paymentIntentId?: string | null },
): Promise<"paid" | "already_paid"> {
  return call<"paid" | "already_paid">(deps, "offer_mark_paid", {
    p_id: parseId(offerId),
    p_session_id: p.sessionId,
    p_subscription_id: p.subscriptionId ?? null,
    p_payment_intent_id: p.paymentIntentId ?? null,
    p_now: clock(deps),
  });
}
