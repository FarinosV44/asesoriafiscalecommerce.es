import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OssChoice } from "@/lib/app/vat-input";
import { planForEntity } from "@/rules/status";
import { todayInMadrid } from "@/rules/today";
import { loadEntityDetail, type EntityContext } from "@/server/app/entity";
import { entitySnapshot, registrationSnapshots } from "@/server/app/status-core";
import { fetchAll, REGISTRATION_COLUMNS } from "@/server/app/status-data";
import type { ImportNotesTotals } from "@/lib/app/import-notes";
import { loadImportNotes } from "@/server/sales/data";
import { computeVat, type VatCoreResult } from "./core";

/**
 * Lectura de `/app/iva/` (unidad VATEST-UI), siempre con el cliente de sesión de la persona (RLS es la autorización; nunca la clave de
 * servicio) y filtrando por `entity_id` aunque RLS ya lo exija. Solo se llama con el derecho `estimacion_iva` del plan ya comprobado.
 * Una lectura que falla NO equivale a «sin ventas»: se propaga a `error.tsx`, porque pintar «no hay ventas» con datos que no se han
 * podido leer sería decir algo falso.
 */
export interface VatView extends VatCoreResult {
  today: string;
  /** Avisos de las importaciones vigentes (salida desde otro Estado de la UE…). */
  importNotes?: ImportNotesTotals;
}

/** Todas las ventas con país y mes de la empresa (la base limita a 5.000 filas por empresa; `fetchAll` falla cerrado si pasara de 6.000). */
function salesRows(supabase: SupabaseClient, entityId: string) {
  return fetchAll((a, b) => supabase.from("oss_sales").select("year,month,destination_country,net_amount_cents,source").eq("entity_id", entityId).order("id").range(a, b));
}

export async function loadVatView(opts: { ctx: Pick<EntityContext, "supabase" | "entity">; oss: OssChoice; now?: Date }): Promise<VatView> {
  const { supabase, entity } = opts.ctx;
  const today = todayInMadrid(opts.now ?? new Date());
  const [detail, registrations, sales, importNotes] = await Promise.all([
    loadEntityDetail(supabase, entity.id),
    fetchAll((a, b) => supabase.from("country_registrations").select(REGISTRATION_COLUMNS).eq("entity_id", entity.id).eq("kind", "oss_union").order("country").order("id").range(a, b)),
    salesRows(supabase, entity.id),
    loadImportNotes(opts.ctx),
  ]);
  // La empresa activa se acaba de leer de `entity_members`: si `entities` no devuelve la fila, algo está mal (no es «sin perfil»).
  if (!detail) throw new Error("entities_unavailable");
  const plan = planForEntity(entitySnapshot(entity, detail));
  const core = computeVat({ today, establishmentCountry: entity.country, ossSales: sales, registrations: registrationSnapshots(registrations), stockMarkets: plan ? plan.stockMarkets : null, oss: opts.oss, amazonSellerCollected: !importNotes.amazonCollectionUnknown });
  return { ...core, today, importNotes };
}
