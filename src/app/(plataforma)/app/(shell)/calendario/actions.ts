"use server";

import { revalidatePath } from "next/cache";
import { PLAN_LIMIT_ERROR_KEYS, planLimitText, type PlanLimitErrorKey } from "@/content/plan-limits";
import { calendarCopy } from "@/content/platform/calendar-copy";
import { site } from "@/content/site";
import { platformLang } from "@/lib/platform-i18n";
import { todayInMadrid } from "@/rules/today";
import { allowCalendarAction, allowCalendarFeedChange } from "@/server/auth/limiters";
import { featureAccess, loadEntityEntitlements } from "@/server/billing/entitlements";
import { feedUrl, generateFeedToken } from "@/server/calendar/feed-token";
import { verifiedAcceptedSession } from "@/server/app/guard";
import { requireCalendarAccess } from "@/server/calendar/guard";
import { addCustomDeadline, deleteCustomDeadline, revokeFeed, rotateFeed, saveReminderPrefs, setCustomDone, setDeadlineMark, type CalendarDeps } from "@/server/calendar/service";
import { supabaseCalendarRepo } from "@/server/calendar/supabase-repo";
import type { DomainResult } from "@/server/db-errors";

/**
 * Acciones de servidor del calendario (unidad D6). Una acción de servidor se puede invocar sin pasar por la página: cada una
 * comprueba aquí sesión (con 2FA y condiciones), limitador del titular, pertenencia a `entityId` (explícito, nunca la cookie) y rol
 * mínimo (`requireCalendarAccess`), valida la entrada en el servicio y escribe con la sesión de la persona bajo RLS. Marcas y plazos
 * propios exigen poder editar (owner, admin o member); recordatorios y enlace son personales (cualquier miembro). Sin servicio de
 * administración ni cliente con service_role. Los mensajes salen del idioma de la petición; del error de la base no sale ni su texto.
 */
export type CalendarActionResult<T extends object = object> = ({ ok: true } & T) | { ok: false; error: "forbidden" | "not_found" | "conflict" | "invalid" | "limit" | "plan_limit" | "unavailable"; message: string; fields?: string[]; detail?: string };

const log = (e: { op: string; error: string; code?: string }) => console.error(`[calendar] ${e.op} ${e.error}${e.code ? ` ${e.code}` : ""}`);

async function run<T extends object, D>(
  entityId: unknown,
  minRole: "viewer" | "member",
  allow: (userId: string) => boolean,
  op: (deps: CalendarDeps, userId: string, entityId: string) => Promise<DomainResult<D>>,
  shape: (data: D) => T,
): Promise<CalendarActionResult<T>> {
  const lang = await platformLang();
  const t = calendarCopy(lang).server;
  const a = await requireCalendarAccess(await verifiedAcceptedSession(), entityId, minRole, allow);
  // «Sin sesión», «límite», «no existe» y «no es tuya» se responden igual.
  if (!a) return { ok: false, error: "forbidden", message: t.forbidden };
  const deps: CalendarDeps = {
    repo: supabaseCalendarRepo(a.supabase),
    today: () => todayInMadrid(new Date()),
    now: () => new Date(),
    canRemind: async (id) => featureAccess(await loadEntityEntitlements(a.supabase, id), "avisos_correo").allowed,
    newToken: generateFeedToken,
    log,
  };
  const r = await op(deps, a.user.id, a.entity.id);
  if (r.ok) {
    revalidatePath("/app/calendario/");
    return { ok: true, ...shape(r.data) };
  }
  // plan_limit (D3): un disparador de la base rechazó la escritura por el plan (p. ej. plan_limit:avisos_correo en deadline_alert_prefs).
  const planKey = r.error === "plan_limit" && (PLAN_LIMIT_ERROR_KEYS as readonly string[]).includes(r.detail ?? "") ? (r.detail as PlanLimitErrorKey) : null;
  const message = r.error === "plan_limit" ? (planKey ? planLimitText(planKey, lang) : t.plan) : r.detail === "staff_mark" ? t.staffMark : r.detail === "plan" ? t.plan : r.error === "limit" ? (r.detail === "custom_deadlines" ? calendarCopy(lang).add.errors.limit : t.limited) : r.error === "invalid" ? t.invalid : r.error === "forbidden" ? t.forbidden : r.error === "not_found" ? t.notFound : t.unavailable;
  return { ok: false, error: r.error, message, ...(r.fields ? { fields: r.fields } : {}), ...(r.detail ? { detail: r.detail } : {}) };
}

/** Marcar un plazo del calendario: presentado, no aplica o (deshacer) abierto. */
export async function markDeadline(input: { entityId: string; key: string; state: "filed" | "not_applicable" | "open" }): Promise<CalendarActionResult<{ state: string }>> {
  return run(input?.entityId, "member", allowCalendarAction, (d, _u, entityId) => setDeadlineMark(d, { entityId, key: input.key, state: input.state }), (x) => x);
}

export async function addDeadline(input: { entityId: string; title: string; dueOn: string; country: string | null }): Promise<CalendarActionResult<{ id: string }>> {
  return run(input?.entityId, "member", allowCalendarAction, (d, _u, entityId) => addCustomDeadline(d, { entityId, title: input.title, dueOn: input.dueOn, country: input.country }), (x) => x);
}

export async function setOwnDeadlineDone(input: { entityId: string; id: string; done: boolean }): Promise<CalendarActionResult<{ done: boolean }>> {
  return run(input?.entityId, "member", allowCalendarAction, (d, _u, entityId) => setCustomDone(d, { entityId, id: input.id, done: input.done === true }), (x) => x);
}

export async function deleteOwnDeadline(input: { entityId: string; id: string }): Promise<CalendarActionResult<{ deleted: boolean }>> {
  return run(input?.entityId, "member", allowCalendarAction, (d, _u, entityId) => deleteCustomDeadline(d, { entityId, id: input.id }), (x) => x);
}

/** Recordatorios por correo de la persona en esta empresa (activar exige el plan Control; desactivar, no). */
export async function saveReminders(input: { entityId: string; topics: string[]; days: number }): Promise<CalendarActionResult<{ topics: string[] }>> {
  const lang = await platformLang();
  return run(input?.entityId, "viewer", allowCalendarAction, (d, userId, entityId) => saveReminderPrefs(d, { entityId, userId, topics: input.topics, days: input.days, lang }), (x) => x);
}

/** Crea o sustituye el enlace .ics de la persona; la dirección completa se devuelve una sola vez. */
export async function createFeedLink(input: { entityId: string }): Promise<CalendarActionResult<{ url: string }>> {
  const lang = await platformLang();
  return run(input?.entityId, "viewer", allowCalendarFeedChange, (d, userId, entityId) => rotateFeed(d, { entityId, userId }), (x) => ({ url: feedUrl(site.url, x.token, lang) }));
}

export async function revokeFeedLink(input: { entityId: string }): Promise<CalendarActionResult<{ revoked: boolean }>> {
  return run(input?.entityId, "viewer", allowCalendarFeedChange, (d, userId, entityId) => revokeFeed(d, { entityId, userId }), (x) => x);
}
