"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { billingDeps } from "@/server/billing/deps";
import { BillingConfigError, createControlCheckout, createPortal, hasLiveSubscription, PriceMismatchError } from "@/server/billing/checkout";
import { INTERVALS } from "@/server/billing/plans";
import { createServiceCheckout, ServicePaymentError } from "@/server/billing/service-checkout";
import { billingEnabled } from "@/server/billing/stripe";
import { requireSessionUser } from "@/server/session";

/**
 * Acciones de servidor del cobro (D-055, D-057). Las invoca la pestaña «Plan y facturas» (/app/plan/, U6) y la de servicios
 * (/app/servicios/, D9) con un formulario. Cada una exige sesión (src/server/session.ts: sin sesión → /acceso/, con segundo factor
 * verificado y sesión aal1 → /acceso/mfa/), valida la entrada con zod y no se fía de nada que venga del cliente: el importe sale
 * de src/content/plans.ts (Control) o de la fila `service_payments` creada por el servidor (servicios). Con BILLING_ENABLED
 * apagado no hace nada y devuelve a /planes/. `redirect()` lanza una excepción de Next: va siempre fuera de los try/catch.
 */
const PLAN = "/app/plan/";
const SERVICES = "/app/servicios/";

const Locale = z.enum(["es", "en"]).default("en");
const ControlInput = z.object({ interval: z.enum(INTERVALS as [string, ...string[]]), locale: Locale });
const ServiceInput = z.object({ servicePaymentId: z.string().uuid(), locale: Locale });

/** Abre el Checkout de Control (mensual o anual). El plan efectivo solo cambia cuando llega el webhook. */
export async function startCheckout(form: FormData): Promise<void> {
  const { user } = await requireSessionUser(PLAN);
  const deps = billingDeps();
  if (!billingEnabled() || !deps) redirect("/planes/");
  const parsed = ControlInput.safeParse({ interval: form.get("interval"), locale: form.get("locale") ?? undefined });
  if (!parsed.success) redirect("/planes/");
  if (await hasLiveSubscription(deps.db, user.id)) redirect(`${PLAN}?error=subscribed`);
  let url: string;
  try {
    url = await createControlCheckout(deps, { userId: user.id, email: user.email, interval: parsed.data.interval as "month" | "year", locale: parsed.data.locale });
  } catch (e) {
    console.error("[checkout]", e instanceof Error ? e.message : e);
    redirect(`${PLAN}?error=${e instanceof PriceMismatchError ? "price" : e instanceof BillingConfigError ? "unavailable" : "1"}`);
  }
  redirect(url);
}

/** Portal del cliente de Stripe: método de pago, facturas, datos de facturación y baja al final del periodo. */
export async function openPortal(form?: FormData): Promise<void> {
  const { user } = await requireSessionUser(PLAN);
  const deps = billingDeps();
  if (!billingEnabled() || !deps) redirect("/planes/");
  const locale = Locale.parse(form?.get("locale") ?? undefined);
  let url: string;
  try {
    url = await createPortal(deps, user.id, locale);
  } catch (e) {
    console.error("[portal]", e instanceof Error ? e.message : e);
    redirect(`${PLAN}?error=portal`);
  }
  redirect(url);
}

/** Abre el Checkout de un cobro de servicio ya creado por el servidor (D-045). Pagar no activa el servicio. */
export async function startServiceCheckout(form: FormData): Promise<void> {
  const { user } = await requireSessionUser(SERVICES);
  const deps = billingDeps();
  if (!billingEnabled() || !deps) redirect(`${SERVICES}?error=unavailable`);
  const parsed = ServiceInput.safeParse({ servicePaymentId: form.get("servicePaymentId"), locale: form.get("locale") ?? undefined });
  if (!parsed.success) redirect(`${SERVICES}?error=invalid`);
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
