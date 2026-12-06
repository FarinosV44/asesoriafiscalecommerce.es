"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { logAdmin } from "@/server/admin/audit";
import { discardEvent, reprocessEvents, resolveDiscrepancy, runDryReconcile } from "@/server/admin/billing-ops";
import { requireAdmin } from "@/server/admin/guard";
import { deleteOverride, resetPlanConfig, setEnforcement, setOverride, setPlanConfig } from "@/server/admin/plans";
import { EVENT_ID, importsOnlyWithoutEffect, parseLimitsForm, parseOverrideForm, parseReason, PlanIdSchema } from "@/server/admin/plans-form";
import { isUuid } from "@/server/admin/query";
import { assertSameOrigin } from "@/server/admin/request-guard";
import { billingEnabled } from "@/server/billing/stripe";

/**
 * Acciones de /admin/planes/ (U8b). Una acción de servidor se invoca por POST a la URL de la página sin pasar por el layout:
 * cada una (1) comprueba el origen propio, (2) requireAdmin() en el servidor, (3) valida la entrada con zod (plan de la lista
 * cerrada, límites enteros, correo, motivo, id de evento) y (4) escribe con service_role a través de src/server/admin/*.
 * La auditoría de las escrituras de planes, cortesías e interruptor la deja la propia función SQL en la misma transacción; la
 * comprobación en seco y el reprocesado de eventos (que no escriben en esas tablas) la dejan con logAdmin ANTES de actuar:
 * sin rastro no hay operación. El resultado vuelve en `?r=` como clave, nunca como texto del navegador ni de la base de datos.
 */
function back(result: string, anchor: string, extra = ""): never {
  revalidatePath("/admin/planes/");
  revalidatePath("/admin/suscripciones/");
  redirect(`/admin/planes/?r=${result}${extra}#${anchor}`);
}

/** Aviso de la página (`?r=`) de cada rechazo posible al conceder una cortesía. */
const OVERRIDE_NOTICE = { usuario: "usuario", propia: "cortesia-propia", personal: "cortesia-personal", "sin-confirmar": "cortesia-sin-confirmar", error: "error" } as const;

const planOf = (form: FormData) => {
  const p = PlanIdSchema.safeParse(form.get("plan"));
  return p.success ? p.data : null;
};

/** Guarda los límites propios de un plan. Todos vacíos = sin valores propios: se restablece a los del código. */
export async function savePlanLimitsAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const plan = planOf(form);
  if (!plan) notFound();
  const anchor = `plan-${plan}`;
  const limits = parseLimitsForm(form);
  if (!limits.ok) back("limite", anchor);
  if (importsOnlyWithoutEffect(plan, limits.limits)) back("importaciones-sin-efecto", anchor);
  const empty = Object.keys(limits.limits).length === 0;
  const res = empty ? await resetPlanConfig(admin, plan) : await setPlanConfig(admin, plan, limits.limits);
  if (!res.ok) back("error", anchor);
  back(empty ? "restablecido" : "guardado", anchor);
}

export async function resetPlanLimitsAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const plan = planOf(form);
  if (!plan) notFound();
  const res = await resetPlanConfig(admin, plan);
  if (!res.ok) back("error", `plan-${plan}`);
  back("restablecido", `plan-${plan}`);
}

/** Cortesía: concede un plan (o límites) a una cuenta, con motivo obligatorio y caducidad opcional. */
export async function saveOverrideAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const parsed = parseOverrideForm(form);
  if (!parsed.ok) back(parsed.error, "cortesias");
  const res = await setOverride(admin, parsed.value);
  if (!res.ok) back(OVERRIDE_NOTICE[res.reason], "cortesias");
  back("cortesia", "cortesias");
}

export async function deleteOverrideAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const raw = form.get("user_id");
  const id = typeof raw === "string" ? raw : "";
  if (!isUuid(id)) notFound();
  const res = await deleteOverride(admin, id);
  if (!res.ok) back("error", "cortesias");
  back("cortesia-retirada", "cortesias");
}

/**
 * Interruptor de `billing_config.enforce_limits`. Encenderlo con el cobro apagado deja a todos con los topes de Gratis sin
 * poder ampliar el plan (docs/BILLING.md): solo se hace si quien lo pide marca la confirmación expresa.
 */
export async function enforcementAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const v = form.get("enabled");
  if (v !== "on" && v !== "off") notFound();
  if (v === "on" && !billingEnabled() && form.get("confirm") !== "on") back("limites-sin-cobro", "limites");
  const res = await setEnforcement(admin, v === "on");
  if (!res.ok) back("error", "limites");
  back(v === "on" ? "limites-on" : "limites-off", "limites");
}

/** Comprueba ahora las suscripciones contra Stripe SIN corregir nada: solo deja el informe. */
export async function reconcileDryRunAction(): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  await logAdmin(admin, "billing.reconcile", "/admin/planes/", { meta: { repair: false } });
  const out = await runDryReconcile(admin);
  if (!out.ok) back(out.reason, "desajustes");
  const r = out.report;
  back("comprobado", "desajustes", `&n=${r.checked}&d=${r.discrepancies}&e=${r.errors}`);
}

/** Cierra a mano un desajuste abierto («resuelto» o «ignorar»), con motivo obligatorio. La auditoría la escribe la función SQL. */
export async function resolveDiscrepancyAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const rawId = form.get("id");
  const id = typeof rawId === "string" ? rawId : "";
  if (!isUuid(id)) notFound();
  const resolution = form.get("resolution");
  if (resolution !== "repaired" && resolution !== "ignored") notFound();
  const reason = parseReason(form.get("reason"));
  if (!reason.ok) back("motivo", "desajustes");
  const res = await resolveDiscrepancy(admin, id, resolution, reason.reason);
  if (!res.ok) back("error", "desajustes");
  back(!res.changed ? "desajuste-sin-cambio" : resolution === "ignored" ? "desajuste-ignorado" : "desajuste-resuelto", "desajustes");
}

/** Descarta un evento de Stripe fallido o atascado que no se puede arreglar (no se vuelve a procesar), con motivo obligatorio. */
export async function discardEventAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const raw = form.get("event_id");
  const eventId = typeof raw === "string" ? raw : "";
  if (!EVENT_ID.test(eventId)) notFound();
  const reason = parseReason(form.get("reason"));
  if (!reason.ok) back("motivo", "desajustes");
  const res = await discardEvent(admin, eventId, reason.reason);
  if (!res.ok) back("error", "desajustes");
  back(res.changed ? "evento-descartado" : "evento-sin-cambio", "desajustes");
}

/** Reprocesa un evento fallido por su id, o todos los pendientes si no se indica ninguno. */
export async function retryEventsAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const raw = form.get("event_id");
  const eventId = typeof raw === "string" && raw !== "" ? raw : null;
  if (eventId !== null && !EVENT_ID.test(eventId)) notFound();
  await logAdmin(admin, "billing.events_retry", "/admin/planes/", { ...(eventId ? { targetId: eventId } : {}), meta: { all: eventId === null } });
  const out = await reprocessEvents(admin, eventId);
  if (!out.ok) back(out.reason, "desajustes");
  const r = out.report;
  back("reprocesado", "desajustes", `&n=${r.retried}&ok=${r.succeeded}&ko=${r.failed}&x=${r.expired}`);
}
