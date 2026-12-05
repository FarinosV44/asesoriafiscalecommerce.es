"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { parseCancelInput } from "@/content/cancel-reasons";
import { billingDeps } from "@/server/billing/deps";
import { AlreadySubscribedError, BillingConfigError, createControlCheckout, createPortal, hasLiveSubscription, PriceMismatchError } from "@/server/billing/checkout";
import { applyPeriodChange, PeriodChangeError } from "@/server/billing/plan-change";
import { INTERVALS } from "@/server/billing/plans";
import { billingLimited } from "@/server/billing/rate-limits";
import { createServiceCheckout, ServicePaymentError } from "@/server/billing/service-checkout";
import { billingEnabled } from "@/server/billing/stripe";
import { cancelAtPeriodEnd, reactivate, SubscriptionError } from "@/server/billing/subscription";
import { requireSessionUser } from "@/server/session";

/**
 * Acciones de servidor del cobro (D-063, D-065). Las invoca la pestaña «Plan y facturas» (/app/plan/, U6) y la de servicios
 * (/app/servicios/, D9) con un formulario. Cada una exige sesión (src/server/session.ts: sin sesión → /acceso/, con segundo factor
 * verificado y sesión aal1 → /acceso/mfa/), valida la entrada con zod y no se fía de nada que venga del cliente: el importe sale
 * de src/content/plans.ts (Control) o de la fila `service_payments` creada por el servidor (servicios). Con BILLING_ENABLED
 * apagado no hace nada y devuelve a /planes/. `redirect()` lanza una excepción de Next: va siempre fuera de los try/catch.
 */
const PLAN = "/app/plan/";
const SERVICES = "/app/servicios/";

const Locale = z.enum(["es", "en"]).default("en");
/** Idioma de un formulario: lo que no sea es/en cae al inglés, sin lanzar (un campo manipulado no debe dar un 500). */
const localeOf = (v: FormDataEntryValue | null | undefined) => {
  const r = Locale.safeParse(v ?? undefined);
  return r.success ? r.data : "en";
};

const limited = billingLimited;
const ControlInput = z.object({ interval: z.enum(INTERVALS as [string, ...string[]]), locale: Locale });
const ServiceInput = z.object({ servicePaymentId: z.string().uuid(), locale: Locale });

/** Abre el Checkout de Control (mensual o anual). El plan efectivo solo cambia cuando llega el webhook. */
export async function startCheckout(form: FormData): Promise<void> {
  const { user } = await requireSessionUser(PLAN);
  const deps = billingDeps();
  if (!billingEnabled() || !deps) redirect("/planes/");
  const parsed = ControlInput.safeParse({ interval: form.get("interval"), locale: localeOf(form.get("locale")) });
  if (!parsed.success) redirect("/planes/");
  if (limited("checkout", user.id)) redirect(`${PLAN}?error=rate`);
  let live: boolean;
  try {
    live = await hasLiveSubscription(deps.db, user.id);
  } catch (e) {
    // No se pudo comprobar: no se abre Checkout a ciegas (podría ser un segundo cobro).
    console.error("[checkout]", e instanceof Error ? e.message : e);
    redirect(`${PLAN}?error=1`);
  }
  if (live) redirect(`${PLAN}?error=subscribed`);
  let url: string;
  try {
    url = await createControlCheckout(deps, { userId: user.id, email: user.email, interval: parsed.data.interval as "month" | "year", locale: parsed.data.locale });
  } catch (e) {
    console.error("[checkout]", e instanceof Error ? e.message : e);
    redirect(`${PLAN}?error=${e instanceof AlreadySubscribedError ? "subscribed" : e instanceof PriceMismatchError ? "price" : e instanceof BillingConfigError ? "unavailable" : "1"}`);
  }
  redirect(url);
}

/** Portal del cliente de Stripe: método de pago, facturas y datos de facturación (la baja se hace en la aplicación, no aquí). */
export async function openPortal(form?: FormData): Promise<void> {
  const { user } = await requireSessionUser(PLAN);
  const deps = billingDeps();
  if (!billingEnabled() || !deps) redirect("/planes/");
  const locale = localeOf(form?.get("locale"));
  if (limited("portal", user.id)) redirect(`${PLAN}?error=rate`);
  let url: string;
  try {
    url = await createPortal(deps, user.id, locale);
  } catch (e) {
    console.error("[portal]", e instanceof Error ? e.message : e);
    redirect(`${PLAN}?error=${e instanceof BillingConfigError ? "unavailable" : "portal"}`);
  }
  redirect(url);
}

/**
 * Baja de Control (PLANUI): motivo obligatorio, comentario opcional, SIEMPRE al final del periodo pagado. No depende de la puerta de
 * lanzamiento: quien tiene una suscripción viva puede salir siempre (solo hace falta Stripe configurado). Idempotente (subscription.ts).
 */
export async function cancelSubscription(form: FormData): Promise<void> {
  const { user } = await requireSessionUser(PLAN);
  const input = parseCancelInput({ reason: form.get("reason"), comment: form.get("comment") });
  if (!input) redirect(`${PLAN}?error=reason`);
  const deps = billingDeps();
  if (!deps) redirect(`${PLAN}?error=unavailable`);
  if (limited("cancel", user.id)) redirect(`${PLAN}?error=rate`);
  try {
    await cancelAtPeriodEnd(deps, user.id, input, nonceOf(form.get("nonce")));
  } catch (e) {
    console.error("[cancel]", e instanceof Error ? e.message : e);
    redirect(`${PLAN}?error=${e instanceof SubscriptionError && e.code !== "unavailable" ? e.code : "cancel"}`);
  }
  redirect(`${PLAN}?r=cancelled`);
}

/** Deshace la baja programada (mientras siga el periodo pagado). Idempotente. */
export async function reactivateSubscription(form?: FormData): Promise<void> {
  const { user } = await requireSessionUser(PLAN);
  const deps = billingDeps();
  if (!deps) redirect(`${PLAN}?error=unavailable`);
  if (limited("cancel", user.id)) redirect(`${PLAN}?error=rate`);
  try {
    await reactivate(deps, user.id, nonceOf(form?.get("nonce")));
  } catch (e) {
    console.error("[reactivate]", e instanceof Error ? e.message : e);
    redirect(`${PLAN}?error=${e instanceof SubscriptionError && e.code !== "unavailable" ? e.code : "reactivate"}`);
  }
  redirect(`${PLAN}?r=reactivated`);
}

/** Nonce del formulario (la pantalla lo genera en cada pintado): hexadecimal acotado, o nada. Va a la clave de idempotencia de Stripe. */
const nonceOf = (v: FormDataEntryValue | null | undefined): string | null => (typeof v === "string" && /^[a-f0-9]{16,64}$/.test(v) ? v : null);

const PeriodInput = z.object({ prorationDate: z.coerce.number().int().positive(), expectedCents: z.coerce.number().int().positive() });
const CHANGE = "/app/plan/cambiar/";

/**
 * Confirma el cambio de Control de mensual a anual que se enseñó en /app/plan/cambiar/. El servidor vuelve a calcular el importe con
 * la misma fecha de prorrateo; el que traiga el formulario solo se compara (plan-change.ts). Con el cobro cerrado no hace nada.
 */
export async function confirmPeriodChange(form: FormData): Promise<void> {
  const { user } = await requireSessionUser(CHANGE);
  const deps = billingDeps();
  if (!billingEnabled() || !deps) redirect(PLAN);
  const parsed = PeriodInput.safeParse({ prorationDate: form.get("prorationDate"), expectedCents: form.get("expectedCents") });
  if (!parsed.success) redirect(PLAN);
  if (limited("change", user.id)) redirect(`${PLAN}?error=rate`);
  try {
    await applyPeriodChange(deps, { userId: user.id, ...parsed.data });
  } catch (e) {
    if (e instanceof PeriodChangeError) {
      // Estos tres se corrigen en la propia pantalla de confirmación; el resto vuelve al plan con su mensaje.
      if (e.code === "amount_changed" || e.code === "expired" || e.code === "payment_failed") redirect(`${CHANGE}?error=${e.code}`);
      if (e.code === "sync_failed") redirect(`${PLAN}?r=changed&sync=late`);
      redirect(`${PLAN}?error=change-${e.code}`);
    }
    console.error("[period-change]", e instanceof Error ? e.message : e);
    redirect(`${PLAN}?error=change-unavailable`);
  }
  redirect(`${PLAN}?r=changed`);
}

/** Abre el Checkout de un cobro de servicio ya creado por el servidor (D-045). Pagar no activa el servicio. */
export async function startServiceCheckout(form: FormData): Promise<void> {
  const { user } = await requireSessionUser(SERVICES);
  const deps = billingDeps();
  if (!billingEnabled() || !deps) redirect(`${SERVICES}?error=unavailable`);
  const parsed = ServiceInput.safeParse({ servicePaymentId: form.get("servicePaymentId"), locale: localeOf(form.get("locale")) });
  if (!parsed.success) redirect(`${SERVICES}?error=invalid`);
  if (limited("service", user.id)) redirect(`${SERVICES}?error=rate`);
  let url: string;
  try {
    url = await createServiceCheckout(deps, { userId: user.id, email: user.email, servicePaymentId: parsed.data.servicePaymentId, locale: parsed.data.locale });
  } catch (e) {
    if (e instanceof ServicePaymentError) redirect(`${SERVICES}?error=${e.code}`);
    console.error("[service-checkout]", e instanceof Error ? e.message : e);
    redirect(`${SERVICES}?error=1`);
  }
  redirect(url);
}
