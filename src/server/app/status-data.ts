import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayInMadrid } from "@/rules/today";
import type { PlatformLang } from "@/lib/platform-lang";
import { loadEntityDetail, type EntityContext } from "./entity";
import { buildStatusView, customDeadlines, documentSnapshots, markSnapshots, ossSaleRows, registrationSnapshots, type StatusView } from "./status-core";

/**
 * Lectura de los datos de la empresa activa para Inicio y Países y registros (unidad D5). Siempre con el cliente de sesión de la
 * persona (RLS es la autorización; nunca la clave de servicio) y filtrando por `entity_id` aunque RLS ya lo exija. Una consulta que
 * falla NO equivale a «sin datos»: se propaga a `error.tsx` (mostrar un estado en verde con datos que no se han podido leer sería
 * decir algo falso).
 */

/** Columnas de `country_registrations` que lee la pantalla. `engagement_id` solo decide si la fila es editable (nunca se pinta ni se envía al navegador: el cliente no ve encargos, §2.5). */
export const REGISTRATION_COLUMNS =
  "id,country,kind,stream,identifier,status,not_required_reason,requested_on,granted_on,valid_until,deregistered_on,managed_by,managed_by_name,representative,representative_name,notes,engagement_id,created_at";

const PAGE = 1000;

type Page = PromiseLike<{ data: unknown[] | null; error: unknown }>;

/**
 * Lee todas las páginas de una consulta ordenada de forma estable. Un `db-max-rows` de PostgREST por debajo del tamaño de página
 * devuelve páginas cortas que no son el final (F8 de APP-DESIGN §2.12): se avanza por las filas RECIBIDAS y se sigue hasta una
 * página vacía. Al pasar el tope duro con filas por leer falla cerrado: calcular el estado con datos cortados sería decir algo falso.
 */
export async function fetchAll(page: (from: number, to: number) => Page, max = 6000): Promise<unknown[]> {
  const out: unknown[] = [];
  for (;;) {
    const { data, error } = await page(out.length, out.length + PAGE - 1);
    if (error) throw new Error("status_unavailable");
    if (!data || data.length === 0) return out;
    out.push(...data);
    if (out.length > max) throw new Error("status_unavailable");
  }
}

export interface EntityData {
  registrations: unknown[];
  marks: unknown[];
  custom: unknown[];
  sales: unknown[];
  documents: unknown[];
}

export async function loadEntityData(supabase: SupabaseClient, entityId: string, year: number): Promise<EntityData> {
  const [registrations, marks, custom, sales, documents] = await Promise.all([
    fetchAll((a, b) => supabase.from("country_registrations").select(REGISTRATION_COLUMNS).eq("entity_id", entityId).order("country").order("kind").order("id").range(a, b)),
    fetchAll((a, b) => supabase.from("deadline_marks").select("deadline_key,state").eq("entity_id", entityId).order("deadline_key").range(a, b)),
    fetchAll((a, b) => supabase.from("custom_deadlines").select("id,due_on,title,country,done_at").eq("entity_id", entityId).is("done_at", null).order("due_on").order("id").range(a, b)),
    // El contador usa el año en curso y el anterior.
    fetchAll((a, b) => supabase.from("oss_sales").select("year,month,destination_country,net_amount_cents,source").eq("entity_id", entityId).gte("year", year - 1).order("id").range(a, b)),
    fetchAll((a, b) => supabase.from("documents").select("id,category,country,registration_id,expires_on").eq("entity_id", entityId).not("expires_on", "is", null).order("id").range(a, b)),
  ]);
  return { registrations, marks, custom, sales, documents };
}

/** Estado completo de la empresa activa: lectura de datos más `buildStatusView` con el día de hoy en Madrid. */
export async function loadStatusView(ctx: Pick<EntityContext, "supabase" | "entity">, lang: PlatformLang, now: Date = new Date()): Promise<{ view: StatusView; data: EntityData }> {
  const today = todayInMadrid(now);
  const [detail, data] = await Promise.all([loadEntityDetail(ctx.supabase, ctx.entity.id), loadEntityData(ctx.supabase, ctx.entity.id, Number(today.slice(0, 4)))]);
  // La empresa activa se acaba de leer de `entity_members`: si `entities` no devuelve la fila, algo está mal (no es «sin perfil»).
  if (!detail) throw new Error("entities_unavailable");
  const view = buildStatusView({
    entity: ctx.entity,
    detail,
    registrations: registrationSnapshots(data.registrations),
    marks: markSnapshots(data.marks),
    custom: customDeadlines(data.custom),
    sales: ossSaleRows(data.sales),
    documents: documentSnapshots(data.documents),
    today,
    lang,
  });
  return { view, data };
}
