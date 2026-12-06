import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlatformLang } from "@/lib/platform-lang";
import type { EprPeriodicity, EprSummary } from "@/rules/epr-summary";
import { todayInMadrid } from "@/rules/today";
import { displayRegistrations, type RegistrationDisplay } from "@/server/app/status-core";
import { fetchAll, REGISTRATION_COLUMNS } from "@/server/app/status-data";
import { getEprSummary, listEprQuantities, type EprQuantityRow, type EprRepo } from "./service";
import { supabaseEprRepo } from "./supabase-repo";

/**
 * Lectura de `/app/epr/` (unidad EPR, interfaz), siempre con el cliente de sesión de la persona (RLS es la autorización; nunca la clave
 * de servicio). Solo se llama con el derecho `epr` del plan ya comprobado (la página lo hace antes). Una lectura que falla NO equivale
 * a «sin datos»: se propaga a `error.tsx`, porque pintar «nada falta» con datos que no se han podido leer sería decir algo falso.
 */
export interface EprView {
  summary: EprSummary;
  profileComplete: boolean;
  /** Cantidades de envases de España (las únicas que el formulario escribe), de todos los años. */
  spainQuantities: EprQuantityRow[];
  /** Registros de tipo EPR de la empresa, con su número. */
  registrations: RegistrationDisplay[];
}

/** La lista de cantidades se lee una sola vez por petición aunque la pidan el resumen y la pantalla. */
function memoised(repo: EprRepo): EprRepo {
  const cache = new Map<string, Promise<EprQuantityRow[]>>();
  return {
    ...repo,
    listQuantities: (entityId, filter) => {
      const key = `${entityId}|${filter?.year ?? ""}`;
      const hit = cache.get(key);
      if (hit) return hit;
      const p = repo.listQuantities(entityId, filter);
      cache.set(key, p);
      return p;
    },
  };
}

export async function loadEprView(opts: { supabase: SupabaseClient; entityId: string; lang: PlatformLang; periodicity?: Record<string, EprPeriodicity>; now?: Date }): Promise<EprView> {
  const today = todayInMadrid(opts.now ?? new Date());
  const deps = { repo: memoised(supabaseEprRepo(opts.supabase)), today: () => today };
  const [summary, quantities, regRows] = await Promise.all([
    getEprSummary(deps, { entityId: opts.entityId, lang: opts.lang, ...(opts.periodicity && Object.keys(opts.periodicity).length ? { periodicity: opts.periodicity } : {}) }),
    listEprQuantities(deps, { entityId: opts.entityId }),
    fetchAll((a, b) => opts.supabase.from("country_registrations").select(REGISTRATION_COLUMNS).eq("entity_id", opts.entityId).eq("kind", "epr").order("country").order("id").range(a, b)),
  ]);
  if (!summary.ok || !quantities.ok) throw new Error("epr_unavailable");
  return {
    summary: summary.data.summary,
    profileComplete: summary.data.profileComplete,
    spainQuantities: quantities.data.filter((q) => q.country === "ES" && q.stream === "packaging"),
    registrations: displayRegistrations(regRows, today, opts.lang),
  };
}
