import "server-only";
import { ossThreshold, type ThresholdStatus } from "@/rules/status";
import { todayInMadrid } from "@/rules/today";
import type { PlatformLang } from "@/lib/platform-lang";
import { loadEntityDetail, type EntityContext } from "@/server/app/entity";
import { entitySnapshot, registrationSnapshots } from "@/server/app/status-core";
import { fetchAll, REGISTRATION_COLUMNS } from "@/server/app/status-data";
import { importNotesOf, type ImportNotesTotals } from "@/lib/app/import-notes";
import { uncountedOf, type Uncounted } from "@/lib/app/sales-uncounted";
import { importEntries, saleEntries, sortEntries, toThresholdRows, type ImportEntry, type SaleEntry } from "./view";

/**
 * Lectura de los datos de `/app/ventas/` (unidad D7), siempre con el cliente de sesión de la persona (RLS es la autorización; nunca la
 * clave de servicio) y filtrando por `entity_id` aunque RLS ya lo exija. Una consulta que falla NO equivale a «sin datos»: se propaga a
 * `error.tsx` (enseñar «0 € de ventas» con datos que no se han podido leer sería decir algo falso).
 */
export interface SalesView {
  today: string;
  threshold: ThresholdStatus;
  entries: SaleEntry[];
  imports: ImportEntry[];
  /** Filas de las importaciones vigentes que no entraron en el contador (otra moneda, importe ilegible…); null si no hay ninguna. */
  uncounted: Uncounted | null;
  /** Avisos de las importaciones vigentes que no descartan filas (salida desde otro Estado de la UE…). */
  notes: ImportNotesTotals;
}

export async function loadSalesView(ctx: Pick<EntityContext, "supabase" | "entity">, lang: PlatformLang, now: Date = new Date()): Promise<SalesView> {
  const today = todayInMadrid(now);
  const year = Number(today.slice(0, 4));
  const entityId = ctx.entity.id;
  const [detail, sales, imports, registrations] = await Promise.all([
    loadEntityDetail(ctx.supabase, entityId),
    // El contador usa el año en curso y el anterior; lo anterior no se enseña ni se cuenta.
    fetchAll((a, b) => ctx.supabase.from("oss_sales").select("id,year,month,destination_country,net_amount_cents,source,import_id").eq("entity_id", entityId).gte("year", year - 1).order("id").range(a, b)),
    fetchAll((a, b) => ctx.supabase.from("sales_imports").select("id,source,periods,rows_read,rows_used,status,skipped,created_at").eq("entity_id", entityId).order("created_at", { ascending: false }).order("id").range(a, b)),
    fetchAll((a, b) => ctx.supabase.from("country_registrations").select(REGISTRATION_COLUMNS).eq("entity_id", entityId).order("country").order("kind").order("id").range(a, b)),
  ]);
  // La empresa activa se acaba de leer de `entity_members`: si `entities` no devuelve la fila, algo está mal (no es «sin perfil»).
  if (!detail) throw new Error("entities_unavailable");
  const entries = sortEntries(saleEntries(sales), lang);
  const threshold = ossThreshold({ entity: entitySnapshot(ctx.entity, detail), registrations: registrationSnapshots(registrations), sales: toThresholdRows(entries), today, lang });
  const importList = importEntries(imports);
  return { today, threshold, entries, imports: importList, uncounted: uncountedOf(importList), notes: importNotesOf(importList) };
}

/**
 * Lo mismo para el contador de Inicio: lee solo las importaciones vigentes (id y recuentos de descarte, paginado) con el cliente de
 * sesión. Si la lectura falla, se propaga (no se enseña «no hay nada sin contar» con datos que no se han podido leer).
 */
export async function loadUncountedSales(ctx: Pick<EntityContext, "supabase" | "entity">): Promise<Uncounted | null> {
  const rows = await fetchAll((a, b) => ctx.supabase.from("sales_imports").select("id,source,periods,rows_read,rows_used,status,skipped,created_at").eq("entity_id", ctx.entity.id).eq("status", "completed").order("created_at", { ascending: false }).order("id").range(a, b));
  return uncountedOf(importEntries(rows));
}

/** Avisos de las importaciones vigentes (lectura de las importaciones, con el cliente de sesión). Una lectura que falla se propaga. Para `/app/iva/`. */
export async function loadImportNotes(ctx: Pick<EntityContext, "supabase" | "entity">): Promise<ImportNotesTotals> {
  const rows = await fetchAll((a, b) => ctx.supabase.from("sales_imports").select("id,source,periods,rows_read,rows_used,status,skipped,created_at").eq("entity_id", ctx.entity.id).eq("status", "completed").order("created_at", { ascending: false }).order("id").range(a, b));
  return importNotesOf(importEntries(rows));
}
