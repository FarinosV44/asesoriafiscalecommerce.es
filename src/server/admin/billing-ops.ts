import "server-only";
import { loadBillingHealth, ReconcileBusyError, reconcileSubscriptions, type BillingHealth, type ReconcileReport } from "@/server/billing/reconcile";
import { retryPendingEvents, type RetryReport } from "@/server/billing/events";
import { stripe } from "@/server/billing/stripe";
import type { AdminContext } from "./guard";

/**
 * Desajustes con Stripe y reprocesado de eventos para /admin/planes/ (U8b). Reutiliza el motor de U7 (src/server/billing) con el
 * cliente de servicio del AdminContext (nunca crea otro): solo se alcanza tras requireAdmin(). Lo que se hace aquí:
 *  - leer el estado (eventos fallidos o atascados, desajustes abiertos, último informe, aviso de límites);
 *  - comprobar ahora EN SECO (`repair: false`, sin reprocesar eventos): compara cada suscripción local con Stripe y anota el
 *    informe en billing_reconciliation_runs / billing_discrepancies, pero NO modifica `subscriptions`;
 *  - reprocesar un evento fallido (o todos los pendientes), ignorando la espera y el tope de intentos automáticos. Los eventos
 *    se releen de Stripe por su id y lo que se aplica es idempotente (events.ts).
 * La corrección automática de suscripciones sigue siendo del webhook y del cron (POST /api/stripe/reconcile/).
 */
export const stripeConfigured = (): boolean => stripe() !== null;

export function loadHealth(admin: AdminContext): Promise<BillingHealth> {
  return loadBillingHealth(admin.db);
}

export type DryRunOutcome = { ok: true; report: ReconcileReport } | { ok: false; reason: "sin-stripe" | "en-curso" | "error" };

export async function runDryReconcile(admin: AdminContext): Promise<DryRunOutcome> {
  const s = stripe();
  if (!s) return { ok: false, reason: "sin-stripe" };
  try {
    const report = await reconcileSubscriptions({ stripe: s, db: admin.db }, { trigger: "admin", repair: false, retryEvents: false, adminId: admin.user.id });
    return { ok: true, report };
  } catch (e) {
    if (e instanceof ReconcileBusyError) return { ok: false, reason: "en-curso" };
    console.error("[admin-planes] conciliación en seco:", e instanceof Error ? e.message.slice(0, 120) : "error");
    return { ok: false, reason: "error" };
  }
}

export type ReprocessOutcome = { ok: true; report: RetryReport } | { ok: false; reason: "sin-stripe" | "error" };

/** `eventId` null = todos los pendientes (hasta 50). */
export async function reprocessEvents(admin: AdminContext, eventId: string | null): Promise<ReprocessOutcome> {
  const s = stripe();
  if (!s) return { ok: false, reason: "sin-stripe" };
  try {
    const report = await retryPendingEvents({ stripe: s, db: admin.db }, { force: true, limit: 50, ...(eventId ? { eventId } : {}) });
    return { ok: true, report };
  } catch (e) {
    console.error("[admin-planes] reprocesado:", e instanceof Error ? e.message.slice(0, 120) : "error");
    return { ok: false, reason: "error" };
  }
}
