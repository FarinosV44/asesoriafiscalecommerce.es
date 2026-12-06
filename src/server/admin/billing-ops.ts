import "server-only";
import { loadBillingHealth, ReconcileBusyError, reconcileSubscriptions, type BillingHealth, type ReconcileReport } from "@/server/billing/reconcile";
import { retryPendingEvents, type RetryReport } from "@/server/billing/events";
import { stripe } from "@/server/billing/stripe";
import type { AdminContext } from "./guard";

/**
 * Desajustes con Stripe y reprocesado de eventos para /admin/planes/ (U8b). Reutiliza el motor de U7 (src/server/billing) con el
 * cliente de servicio del AdminContext (nunca crea otro): solo se alcanza tras requireAdmin(). Lo que se hace aquí:
 *  - leer el estado (eventos fallidos o atascados, desajustes abiertos, último informe, aviso de límites);
 *  - comprobar ahora «en seco» (`repair: false`, sin reprocesar eventos): compara cada suscripción local con Stripe y NO corrige
 *    ni el plan ni el estado de ninguna. Lo que SÍ escribe (es el mismo motor que el cron): una fila nueva en
 *    billing_reconciliation_runs (que hace de bloqueo: solo una a la vez); la marca `reconciled_at` de las suscripciones que
 *    cuadran; los desajustes nuevos en billing_discrepancies y el paso a «resuelto» de los abiertos que ya no difieren (salvo
 *    duplicate_live y unlinked_customer, que cierra una persona); y el marcado como abandonadas de las ejecuciones «en curso»
 *    de hace más de 10 minutos;
 *  - reprocesar un evento fallido (o todos los pendientes, los más recientes primero), ignorando la espera y el tope de intentos
 *    automáticos. Los eventos se releen de Stripe por su id y lo que se aplica es idempotente (events.ts);
 *  - cerrar un desajuste a mano o descartar un evento imposible de arreglar, con motivo (funciones SQL auditadas).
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

export type CloseOutcome = { ok: true; changed: boolean } | { ok: false };

/**
 * Cierra un desajuste abierto a mano (`repaired`: ya está corregido fuera de la aplicación; `ignored`: se acepta tal cual) con su
 * motivo. La función SQL exige admin activo, valida estado y motivo y audita (solo la longitud) en la misma transacción.
 * `changed` false = ya no estaba abierto.
 */
export async function resolveDiscrepancy(admin: AdminContext, id: string, status: "repaired" | "ignored", reason: string): Promise<CloseOutcome> {
  const { data, error } = await admin.db.rpc("admin_resolve_discrepancy", { p_admin: admin.user.id, p_admin_email: admin.user.email, p_id: id, p_status: status, p_reason: reason });
  return error ? { ok: false } : { ok: true, changed: data === true };
}

/**
 * Descarta un evento fallido o atascado que nadie puede arreglar (queda tratado: nada vuelve a procesarlo). No toca Stripe.
 * `changed` false = ya no se puede descartar (tratado, en curso o inexistente).
 */
export async function discardEvent(admin: AdminContext, eventId: string, reason: string): Promise<CloseOutcome> {
  const { data, error } = await admin.db.rpc("admin_discard_event", { p_admin: admin.user.id, p_admin_email: admin.user.email, p_event_id: eventId, p_reason: reason });
  return error ? { ok: false } : { ok: true, changed: data === true };
}

export type ReprocessOutcome = { ok: true; report: RetryReport } | { ok: false; reason: "sin-stripe" | "error" };

/** `eventId` null = todos los pendientes (hasta 50). */
export async function reprocessEvents(admin: AdminContext, eventId: string | null): Promise<ReprocessOutcome> {
  const s = stripe();
  if (!s) return { ok: false, reason: "sin-stripe" };
  try {
    const report = await retryPendingEvents({ stripe: s, db: admin.db }, { force: true, limit: 50, newestFirst: true, ...(eventId ? { eventId } : {}) });
    return { ok: true, report };
  } catch (e) {
    console.error("[admin-planes] reprocesado:", e instanceof Error ? e.message.slice(0, 120) : "error");
    return { ok: false, reason: "error" };
  }
}
