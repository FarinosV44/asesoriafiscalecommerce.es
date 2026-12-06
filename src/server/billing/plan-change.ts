import "server-only";
import type Stripe from "stripe";
import { assertPriceMatches, PriceMismatchError } from "./checkout";
import type { BillingDeps } from "./events";
import { controlPriceId, planOfPrice } from "./plans";
import { loadOwnSubscription, SubscriptionError } from "./subscription";
import { syncSubscription } from "./sync";

/**
 * Cambio de periodo de Control de mensual a anual (PLANUI), con el importe CON IVA delante antes de confirmar. Es lo único que
 * cambia dentro de la aplicación: Gratis ↔ Control se hace con Checkout (alta) y la baja (§ subscription.ts); de anual a mensual no se
 * ofrece en la aplicación (haría falta un calendario de suscripción que el cobro de U7 no gestiona): se baja al final del periodo y se
 * vuelve a contratar, o se escribe al equipo.
 *
 *  - Se cobra AL INSTANTE el prorrateo que calcula Stripe (`invoices.createPreview` con `proration_date`); al confirmar se aplica con
 *    esa MISMA fecha, así que el importe cobrado es el que se vio. El IVA lo calcula Stripe Tax (`automatic_tax` de la suscripción).
 *  - El importe que la persona dice haber visto (`expectedCents`) NUNCA se cobra: solo confirma que aceptó lo que el servidor vuelve a
 *    calcular. Si difiere, no se hace nada y se enseña el nuevo.
 *  - Mostrado = cobrado: el Price anual de Stripe ha de ser exactamente el de `CONTROL_PRICE` (`assertPriceMatches`).
 *  - Si el cobro falla, la suscripción NO cambia (`payment_behavior: error_if_incomplete`).
 *  - No depende de la baja: una suscripción que ya se cancela al final del periodo no se cambia (se reactiva antes).
 */
export type PeriodChangeErrorCode = "not_subscribed" | "cancelling" | "unavailable" | "same" | "yearly_only" | "price" | "preview" | "amount_changed" | "expired" | "payment_failed" | "sync_failed" | "rate";

export class PeriodChangeError extends Error {
  constructor(
    readonly code: PeriodChangeErrorCode,
    message?: string,
  ) {
    super(message ?? code);
  }
}

export interface Money {
  baseCents: number;
  /** null si el IVA aún no se conoce (estimación de la próxima renovación sin IVA calculado). */
  taxCents: number | null;
  totalCents: number | null;
  taxPercent: number | null;
}

export interface PeriodChangePreview {
  /** Segundos Unix: la fecha de prorrateo que se vuelve a usar al confirmar. */
  prorationDate: number;
  /** Lo que se cobra al confirmar, con IVA. */
  dueNow: { baseCents: number; taxCents: number; totalCents: number; taxPercent: number | null };
  lines: { description: string; amountCents: number }[];
  /** Lo que se cobrará en cada renovación anual y cuándo es la primera (estimada: Stripe confirma el importe final al cobrar). */
  then: Money & { at: string };
  /** El total que la persona acepta (céntimos con IVA). */
  confirmCents: number;
}

/** Importe de una factura de Stripe (o de su vista previa) en céntimos: base, IVA y total. Función pura. */
export function moneyOf(inv: Pick<Stripe.Invoice, "total" | "total_excluding_tax">): PeriodChangePreview["dueNow"] {
  const total = inv.total;
  const base = inv.total_excluding_tax ?? inv.total;
  const tax = total - base;
  return { baseCents: base, taxCents: tax, totalCents: total, taxPercent: base > 0 && tax > 0 ? Math.round((tax / base) * 1000) / 10 : null };
}

const MAX_PRORATION_AGE_S = 15 * 60;
const nowOf = (deps: BillingDeps) => (deps.now ?? (() => new Date()))();

function checkProrationDate(deps: BillingDeps, prorationDate: number): void {
  const nowS = Math.floor(nowOf(deps).getTime() / 1000);
  if (!Number.isInteger(prorationDate) || prorationDate > nowS + 60 || nowS - prorationDate > MAX_PRORATION_AGE_S) throw new PeriodChangeError("expired");
}

/** Suscripción propia y Price anual, ya validados. Traduce los errores de la suscripción a los de este módulo. */
async function load(deps: BillingDeps, userId: string) {
  let own;
  try {
    own = await loadOwnSubscription(deps, userId);
  } catch (e) {
    if (e instanceof SubscriptionError) throw new PeriodChangeError(e.code === "not_subscribed" ? "not_subscribed" : "unavailable");
    throw e;
  }
  if (own.sub.status !== "active" && own.sub.status !== "trialing") throw new PeriodChangeError("not_subscribed");
  if (own.sub.cancel_at_period_end || own.sub.cancel_at) throw new PeriodChangeError("cancelling");
  if (own.sub.items.data.length !== 1 || own.sub.schedule) throw new PeriodChangeError("unavailable");
  const raw = own.item.price.recurring?.interval;
  if (raw === "year") throw new PeriodChangeError("same");
  if (raw !== "month") throw new PeriodChangeError("unavailable");
  // Solo Control mensual (F3): el Price de la línea debe ser EL mensual de Control configurado, no cualquier Price con `ecc_plan`
  // (una suscripción de Empresa acabaría en el Price anual de Control). La baja en la app sí vale para cualquier plan nuestro.
  const monthlyId = controlPriceId("month");
  if (planOfPrice(own.item.price) !== "control" || !monthlyId || own.item.price.id !== monthlyId) throw new PeriodChangeError("unavailable", "Not a Control monthly subscription");
  const priceId = controlPriceId("year");
  if (!priceId) throw new PeriodChangeError("price", "Missing Stripe price id for Control (year)");
  const price = await deps.stripe.prices.retrieve(priceId, { expand: ["currency_options"] });
  try {
    assertPriceMatches(price, "year");
  } catch (e) {
    if (e instanceof PriceMismatchError) throw new PeriodChangeError("price", e.message);
    throw e;
  }
  return { own, price };
}

/** Calcula lo que pasaría con el cambio a anual, sin tocar nada. Lanza `PeriodChangeError` con un código que la pantalla traduce. */
export async function previewPeriodChange(deps: BillingDeps, userId: string, prorationDate?: number): Promise<PeriodChangePreview> {
  const { own, price } = await load(deps, userId);
  const now = nowOf(deps);
  const date = prorationDate ?? Math.floor(now.getTime() / 1000);
  if (prorationDate !== undefined) checkProrationDate(deps, date);
  const unitAmount = price.unit_amount;
  if (typeof unitAmount !== "number") throw new PeriodChangeError("price");
  let inv: Stripe.Invoice;
  try {
    inv = await deps.stripe.invoices.createPreview({
      customer: typeof own.sub.customer === "string" ? own.sub.customer : own.sub.customer.id,
      subscription: own.sub.id,
      subscription_details: { items: [{ id: own.item.id, price: price.id, quantity: 1 }], proration_behavior: "always_invoice", proration_date: date },
    });
  } catch (e) {
    console.error("[period-change:preview]", e instanceof Error ? e.message : e);
    throw new PeriodChangeError("preview");
  }
  const dueNow = moneyOf(inv);
  const nextAt = new Date(now.getTime());
  nextAt.setUTCFullYear(nextAt.getUTCFullYear() + 1);
  const pct = dueNow.taxPercent;
  const tax = pct === null ? null : Math.round((unitAmount * pct) / 100);
  return {
    prorationDate: date,
    dueNow,
    lines: inv.lines.data.slice(0, 8).map((l) => ({ description: (l.description ?? "").slice(0, 140), amountCents: l.amount })),
    then: { baseCents: unitAmount, taxCents: tax, totalCents: tax === null ? null : unitAmount + tax, taxPercent: pct, at: nextAt.toISOString() },
    confirmCents: dueNow.totalCents,
  };
}

export interface ApplyPeriodChange {
  userId: string;
  prorationDate: number;
  /** Lo que la persona vio y acepta (céntimos con IVA). Solo se compara: nunca se cobra. */
  expectedCents: number;
}

/** Aplica el cambio a anual que la persona confirmó, si el servidor sigue calculando lo mismo que le enseñó. */
export async function applyPeriodChange(deps: BillingDeps, input: ApplyPeriodChange): Promise<void> {
  const preview = await previewPeriodChange(deps, input.userId, input.prorationDate);
  if (preview.confirmCents !== input.expectedCents) throw new PeriodChangeError("amount_changed");
  const { own, price } = await load(deps, input.userId);
  try {
    await deps.stripe.subscriptions.update(
      own.sub.id,
      {
        items: [{ id: own.item.id, price: price.id, quantity: 1 }],
        proration_behavior: "always_invoice",
        proration_date: input.prorationDate,
        // Si el cobro falla, la suscripción NO cambia.
        payment_behavior: "error_if_incomplete",
      },
      { idempotencyKey: `ecc-period-${own.sub.id}-${price.id}-${input.prorationDate}` },
    );
  } catch (e) {
    const code = (e as { code?: string }).code ?? "";
    console.error("[period-change:apply]", e instanceof Error ? e.message : e);
    throw new PeriodChangeError((e as { type?: string }).type === "StripeCardError" || code === "payment_intent_authentication_failure" || /payment|card/i.test(code) ? "payment_failed" : "unavailable");
  }
  // El cambio ya está hecho en Stripe: si solo falla reflejarlo aquí, no es un fallo del cambio (el webhook y la conciliación lo harán).
  let synced = false;
  try {
    const fresh = await deps.stripe.subscriptions.retrieve(own.sub.id);
    await syncSubscription(deps.db, fresh, nowOf(deps), deps.stripe);
    synced = true;
  } catch (e) {
    console.error("[period-change:sync]", e instanceof Error ? e.message : e);
  }
  const { error } = await deps.db.from("subscription_events").insert({
    user_id: input.userId,
    kind: "interval_changed",
    stripe_subscription_id: own.sub.id,
    plan: "control",
    billing_interval: "year",
    period_end: new Date(own.periodEnd * 1000).toISOString(),
    meta: { from: "month", to: "year", charged_cents: preview.confirmCents },
  });
  if (error) console.error("[period-change:audit]", error.message.slice(0, 160));
  if (!synced) throw new PeriodChangeError("sync_failed");
}
