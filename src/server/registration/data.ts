import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isIsoDay, isPhaseId, isPhaseStatus, type PhaseMap } from "@/lib/registration/phases";
import { ALL_ITEM_IDS, isCompanyType, isItemStatus, type CompanyType, type ItemStatus } from "./checklist-content";

/**
 * Lectura del seguimiento del alta de un encargo (D-095) con un cliente de Supabase: el de la SESIÓN de la persona en el área privada (la RLS
 * deja leer solo a owner y admin de la empresa, y nunca un encargo en borrador) o el de servicio en el panel. Filtra además por empresa e id.
 * Un error de lectura se propaga: no se pinta «sin seguimiento» cuando en realidad la lectura falló. Todo lo que llega de la base se vuelve a
 * validar (estado, fase y fecha de la lista cerrada); lo desconocido se descarta. Si las tablas aún no existen (migración sin aplicar) devuelve
 * null, como un encargo que no se ve, y la pantalla no se rompe. Pide columnas explícitas: el cliente no tiene privilegio sobre `updated_by`.
 */
export interface TrackerView {
  engagement: { id: string; reference: string; status: string };
  /** null = el equipo aún no ha elegido el tipo de empresa (o aún no hay seguimiento). */
  companyType: CompanyType | null;
  started: boolean;
  phases: PhaseMap;
  items: Partial<Record<string, ItemStatus>>;
}

/** La tabla aún no existe (migración sin aplicar): PostgREST la llama PGRST205 y Postgres 42P01. No es un fallo de lectura: es «sin seguimiento». */
export function isMissingTable(e: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!e) return false;
  return e.code === "42P01" || e.code === "PGRST205" || /relation .* does not exist|could not find the table/i.test(e.message ?? "");
}

const fail = (op: string): never => {
  throw new Error(`registration_${op}_unavailable`);
};

export function parseTracker(
  engagement: { id: string; reference: string; status: string },
  tracker: unknown,
  phases: unknown,
  items: unknown,
): TrackerView {
  const t = tracker && typeof tracker === "object" ? (tracker as Record<string, unknown>) : null;
  const phaseMap: PhaseMap = {};
  for (const row of Array.isArray(phases) ? phases : []) {
    const r = row as Record<string, unknown>;
    if (!isPhaseId(r?.phase) || !isPhaseStatus(r.status)) continue;
    const on = typeof r.occurred_on === "string" && isIsoDay(r.occurred_on) ? r.occurred_on : null;
    phaseMap[r.phase] = { status: r.status, on: r.status === "done" ? on : null, note: typeof r.note === "string" && r.note !== "" ? r.note : null };
  }
  const itemMap: Partial<Record<string, ItemStatus>> = {};
  for (const row of Array.isArray(items) ? items : []) {
    const r = row as Record<string, unknown>;
    if (typeof r?.item === "string" && ALL_ITEM_IDS.includes(r.item) && isItemStatus(r.status)) itemMap[r.item] = r.status;
  }
  return { engagement, companyType: isCompanyType(t?.company_type) ? t.company_type : null, started: t !== null, phases: phaseMap, items: itemMap };
}

export async function loadTracker(supabase: SupabaseClient, entityId: string, engagementId: string): Promise<TrackerView | null> {
  const e = await supabase.from("engagements").select("id,reference,status").eq("id", engagementId).eq("entity_id", entityId).neq("status", "draft").maybeSingle();
  if (e.error) return fail("engagement");
  if (!e.data || typeof e.data.id !== "string" || typeof e.data.reference !== "string" || typeof e.data.status !== "string") return null;
  const [t, p, c] = await Promise.all([
    supabase.from("registration_trackers").select("engagement_id,company_type").eq("engagement_id", engagementId).maybeSingle(),
    supabase.from("registration_phases").select("phase,status,occurred_on,note").eq("engagement_id", engagementId).limit(20),
    supabase.from("registration_checklist").select("item,status").eq("engagement_id", engagementId).limit(100),
  ]);
  if (isMissingTable(t.error) || isMissingTable(p.error) || isMissingTable(c.error)) return null;
  if (t.error || p.error || c.error) return fail("tracker");
  return parseTracker({ id: e.data.id, reference: e.data.reference, status: e.data.status }, t.data, p.data, c.data);
}
