"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { TERMS_VERSION } from "@/content/site";
import type { OfferFormState, SendOfferState } from "@/lib/offers/form-values";
import { readOfferForm, parseOfferForm } from "@/server/admin/offers-form";
import { requireAdmin } from "@/server/admin/guard";
import { offerActor, offerDeps } from "@/server/admin/offers";
import { isUuid } from "@/server/admin/query";
import { assertSameOrigin } from "@/server/admin/request-guard";
import { stripe } from "@/server/billing/stripe";
import { liveDeliverDeps } from "@/server/email/account-emails";
import { OFFER_RECURRING_PORTAL_READY } from "@/server/offers/checkout-params";
import { OfferError } from "@/server/offers/errors";
import { offerLimited } from "@/server/offers/rate-limits";
import { createOfferDraft, OFFER_TIMESTAMP_RE, updateOfferDraft } from "@/server/offers/service";
import { anonymiseOfferFlow, cancelOfferFlow, cancelSubscriptionFlow, declineOfferFlow, noticeForOfferError, sendOfferFlow, stripeOpsFrom, type StripeOps } from "@/server/offers/staff-ops";

/**
 * Acciones de /admin/ofertas/ (OFFERS O2). Una acción de servidor se invoca por POST a la URL de la página sin pasar por el layout:
 * cada una (1) comprueba el origen propio, (2) requireAdmin() en el servidor, (3) aplica el tope por administrador, (4) valida la
 * entrada en la frontera (uuid, formulario acotado y con importes en céntimos enteros, idioma de la lista cerrada) y (5) escribe SOLO a
 * través de src/server/offers/service.ts con `{id, email}` del administrador: la base vuelve a exigir administrador activo, valida
 * y audita en la misma transacción. El resultado vuelve como CLAVE cerrada (`?r=` o estado del formulario), nunca como texto de la
 * base de datos ni de Stripe. Lo que llama a Stripe va por `StripeOps` (src/server/offers/staff-ops.ts, con orden y reintentos
 * documentados en docs/OFFERS.md).
 */
const BASE = "/admin/ofertas/";

function back(id: string, result: string): never {
  revalidatePath(BASE);
  revalidatePath(`${BASE}${id}/`);
  redirect(`${BASE}${id}/?r=${result}`);
}

const idOf = (form: FormData): string => {
  const raw = form.get("id");
  const id = typeof raw === "string" ? raw : "";
  if (!isUuid(id)) notFound();
  return id.toLowerCase();
};
const reasonOf = (form: FormData): string | null => {
  const raw = form.get("reason");
  const r = typeof raw === "string" ? raw.trim().slice(0, 300) : "";
  return r === "" ? null : r;
};
/** Entero ≥ 0 escrito solo con cifras (el recuento de envíos que pintó la pantalla); lo demás es null. */
const countOf = (raw: FormDataEntryValue | null): number | null => {
  if (typeof raw !== "string" || !/^\d{1,5}$/.test(raw)) return null;
  const n = Number(raw);
  return n <= 10_000 ? n : null;
};
/** Marca de tiempo tal como la pintó la ficha (se pasa a la base como texto: Date perdería los microsegundos). */
const stampOf = (raw: FormDataEntryValue | null): string | null => (typeof raw === "string" && raw.length <= 40 && OFFER_TIMESTAMP_RE.test(raw) ? raw : null);
const stripeOps = (): StripeOps | null => {
  const client = stripe();
  return client ? stripeOpsFrom(client) : null;
};

/** Crea un borrador. Si algo no valida, devuelve el error y lo escrito para no perderlo; si va bien, abre la ficha. */
export async function createOfferAction(_prev: OfferFormState, form: FormData): Promise<OfferFormState> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const values = readOfferForm(form);
  if (offerLimited("write", admin.user.id)) return { error: "limite-uso", values };
  const parsed = parseOfferForm(values, { recurringOpen: OFFER_RECURRING_PORTAL_READY });
  if (!parsed.ok) return { error: parsed.error, values, ...(parsed.row === undefined ? {} : { row: parsed.row }) };
  let id: string;
  try {
    id = (await createOfferDraft(offerDeps(admin), offerActor(admin), parsed.input)).id;
  } catch {
    return { error: "error", values };
  }
  revalidatePath(BASE);
  redirect(`${BASE}${id}/?r=creada`);
}

/** Guarda los cambios de un borrador (solo los borradores se editan). */
export async function updateOfferAction(_prev: OfferFormState, form: FormData): Promise<OfferFormState> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const id = idOf(form);
  const values = readOfferForm(form);
  if (offerLimited("write", admin.user.id)) return { error: "limite-uso", values };
  const parsed = parseOfferForm(values, { recurringOpen: OFFER_RECURRING_PORTAL_READY });
  if (!parsed.ok) return { error: parsed.error, values, ...(parsed.row === undefined ? {} : { row: parsed.row }) };
  try {
    await updateOfferDraft(offerDeps(admin), offerActor(admin), id, parsed.input);
  } catch (e) {
    if (e instanceof OfferError && e.code === "not_found") notFound();
    return { error: e instanceof OfferError && e.code === "not_editable" ? "no-editable" : "error", values };
  }
  back(id, "guardada");
}

/**
 * Envía (borrador) o reenvía (enviada o vista) y manda el correo al destinatario. Devuelve el enlace en claro UNA vez, en el estado del
 * formulario de quien lo envía (para copiarlo): no se guarda, no se registra y no viaja en la URL. Un reenvío genera otro enlace y el
 * anterior deja de valer.
 */
export async function sendOfferAction(_prev: SendOfferState, form: FormData): Promise<SendOfferState> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const id = idOf(form);
  const mode = form.get("mode") === "resend" ? "resend" : "send";
  const lang = form.get("lang") === "en" ? "en" : "es";
  if (offerLimited("send", admin.user.id)) return { ok: false, notice: "limite-uso" };
  // Lo que vio la pantalla (L1 y N2): el recuento de envíos y el updated_at van en campos ocultos y se validan aquí; la base los compara
  // bajo el cerrojo. Sin ellos (formulario viejo o manipulado) no se envía nada: recargar la ficha los vuelve a pintar.
  const expectSendCount = countOf(form.get("expect_send_count"));
  const expectUpdatedAt = stampOf(form.get("expect_updated_at"));
  if (expectSendCount === null || expectUpdatedAt === null) return { ok: false, notice: "error-estado" };
  try {
    const r = await sendOfferFlow({ deps: offerDeps(admin), actor: offerActor(admin), email: liveDeliverDeps(), id, mode, lang, termsVersion: TERMS_VERSION, recurringOpen: OFFER_RECURRING_PORTAL_READY, confirmResend: form.get("confirm_resend") === "on", expectSendCount, expectUpdatedAt });
    revalidatePath(BASE);
    revalidatePath(`${BASE}${id}/`);
    if (r.kind === "refused") return { ok: false, notice: r.notice };
    return { ok: true, url: r.sent.url, reference: r.sent.reference, resend: r.sent.resend, expiresAt: r.sent.expiresAt, delivery: r.delivery };
  } catch (e) {
    return { ok: false, notice: noticeForOfferError(e) };
  }
}

/** Cancela una oferta no pagada y caduca sus sesiones de pago en Stripe. Con un pago en curso exige la casilla de confirmación. */
export async function cancelOfferAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const id = idOf(form);
  if (offerLimited("stripe", admin.user.id)) back(id, "limite-uso");
  let notice: string;
  try {
    notice = await cancelOfferFlow({ deps: offerDeps(admin), actor: offerActor(admin), stripe: stripeOps(), id, reason: reasonOf(form), confirmSettling: form.get("confirm_settling") === "on" });
  } catch (e) {
    notice = noticeForOfferError(e);
  }
  back(id, notice);
}

/** Rechaza el encargo de una oferta pagada (D-045) y pide la devolución íntegra en Stripe; cancela también la cuota si la hay. */
export async function declineOfferAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const id = idOf(form);
  // Devolver el cobro no se deshace: sin la casilla de confirmación no se toca nada (la pantalla también la exige, pero esto es lo que vale).
  if (form.get("confirm_refund") !== "on") back(id, "confirmar-devolucion");
  if (offerLimited("stripe", admin.user.id)) back(id, "limite-uso");
  let notice: string;
  try {
    notice = await declineOfferFlow({ deps: offerDeps(admin), actor: offerActor(admin), stripe: stripeOps(), id, reason: reasonOf(form) });
  } catch (e) {
    notice = noticeForOfferError(e);
  }
  back(id, notice);
}

/** Cancela la cuota de una oferta con dinero: primero la marca de baja iniciada por ECC y solo después Stripe. */
export async function cancelOfferSubscriptionAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const id = idOf(form);
  if (form.get("confirm_sub_cancel") !== "on") back(id, "confirmar-baja");
  if (offerLimited("stripe", admin.user.id)) back(id, "limite-uso");
  let notice: string;
  try {
    notice = await cancelSubscriptionFlow({ deps: offerDeps(admin), actor: offerActor(admin), stripe: stripeOps(), id });
  } catch (e) {
    notice = noticeForOfferError(e);
  }
  back(id, notice);
}

/** Anonimiza una oferta (derecho de supresión). Si la base dice que no procede, se enseña el motivo (estado vivo o plazo). */
export async function anonymiseOfferAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const id = idOf(form);
  if (offerLimited("erase", admin.user.id)) back(id, "limite-uso");
  back(id, await anonymiseOfferFlow({ deps: offerDeps(admin), actor: offerActor(admin), id }));
}
