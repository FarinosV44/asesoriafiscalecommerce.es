import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { REPORT_IDS, type ReportId } from "@/content/platform/reports-copy";
import type { FeatureId, Entitlements } from "@/content/plan-limits";
import { parseVatParams } from "@/lib/app/vat-input";
import type { PlatformLang } from "@/lib/platform-lang";
import { todayInMadrid } from "@/rules/today";
import type { EntityRef } from "@/server/app/entity-core";
import { displayRegistrations } from "@/server/app/status-core";
import { loadStatusView } from "@/server/app/status-data";
import { featureAccess } from "@/server/billing/entitlements";
import { buildItems, parseBundle } from "@/server/calendar/items";
import { supabaseCalendarRepo } from "@/server/calendar/supabase-repo";
import { loadEprView } from "@/server/epr/page-data";
import { loadProductsView } from "@/server/products/page-data";
import { loadVatView } from "@/server/vat/page-data";
import { buildReports } from "./build";
import type { Report } from "./types";

/**
 * Lectura de los informes (unidad REPORTS) para `/app/informes/`, la ficha imprimible y el CSV: siempre con el cliente de sesión de la
 * persona (RLS es la autorización; nunca la clave de servicio) y por `entity_id`. REUTILIZA los cargadores de las pantallas hermanas
 * (estado por país, calendario, IVA, EPR y GPSR): no hay consultas nuevas ni criterio nuevo.
 *
 * Plan: la función `ficha_exportable` (Control) se comprueba ANTES de leer nada: quien llama ya la comprobó (para enseñar la oferta o
 * responder 404) y aquí se vuelve a exigir, así que ninguna ruta nueva puede olvidarla. Además, cada informe exige la función de su
 * pantalla (`estimacion_iva`, `epr`, `productos`): el que no esté incluido en el plan se omite (y se avisa), no se lee.
 * Una lectura que falla NO equivale a «sin datos»: se propaga (`error.tsx` o 500 en el CSV), porque un informe con datos que no se han
 * podido leer diría algo falso.
 */
const FEATURE_OF: Partial<Record<ReportId, FeatureId>> = { vat: "estimacion_iva", epr: "epr", gpsr: "productos" };

export interface ReportsData {
  reports: Report[];
  /** Años elegibles para la estimación de IVA (solo el actual si el IVA no entra). */
  years: number[];
  year: number;
  today: string;
  /** Algún informe pedido no está en el plan y se dejó fuera. */
  omitted: boolean;
}

export class ReportsNotAllowedError extends Error {
  constructor() {
    super("reports_not_allowed");
  }
}

export async function loadReports(opts: {
  supabase: SupabaseClient;
  entity: EntityRef;
  entitlements: Pick<Entitlements, "plan" | "enforced">;
  lang: PlatformLang;
  rawYear?: string | string[];
  only?: readonly ReportId[];
  now?: Date;
}): Promise<ReportsData> {
  if (!featureAccess(opts.entitlements, "ficha_exportable").allowed) throw new ReportsNotAllowedError();
  const { supabase, entity, lang } = opts;
  const now = opts.now ?? new Date();
  const today = todayInMadrid(now);
  const requested = opts.only ?? REPORT_IDS;
  const ids = REPORT_IDS.filter((id) => requested.includes(id) && (!FEATURE_OF[id] || featureAccess(opts.entitlements, FEATURE_OF[id]).allowed));
  const omitted = requested.some((id) => !ids.includes(id));
  const has = (...which: ReportId[]) => which.some((id) => ids.includes(id));
  const ctx = { supabase, entity };

  const [statusData, calendar, vat, epr, products] = await Promise.all([
    has("countries", "registrations", "threshold") ? loadStatusView(ctx, lang, now) : null,
    has("deadlines")
      ? supabaseCalendarRepo(supabase)
          .loadBundle(entity.id)
          .then((raw) => {
            const bundle = parseBundle(raw);
            if (!bundle) throw new Error("calendar_unavailable");
            return buildItems(bundle, today, lang);
          })
      : null,
    has("vat") ? loadVatView({ ctx, oss: "auto", now }) : null,
    has("epr") ? loadEprView({ supabase, entityId: entity.id, lang, now }) : null,
    has("gpsr") ? loadProductsView({ supabase, entityId: entity.id, lang }) : null,
  ]);

  const currentYear = Number(today.slice(0, 4));
  const years = vat ? vat.years : [currentYear];
  const year = parseVatParams({ year: opts.rawYear }, years, currentYear).year;
  const reports = buildReports(
    {
      lang,
      today,
      year,
      ...(statusData ? { status: statusData.view, registrations: displayRegistrations(statusData.data.registrations, statusData.view.today, lang) } : {}),
      ...(calendar ? { deadlines: calendar } : {}),
      ...(vat ? { vat } : {}),
      ...(epr ? { epr } : {}),
      ...(products ? { products } : {}),
    },
    ids,
  );
  return { reports, years, year, today, omitted };
}
