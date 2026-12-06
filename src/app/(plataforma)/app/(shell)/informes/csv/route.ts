import { platformLang } from "@/lib/platform-i18n";
import { requireEntityAccessLimited } from "@/server/app/entity";
import { allowReportExport } from "@/server/auth/limiters";
import { loadEntityEntitlements } from "@/server/billing/entitlements";
import { handleReportCsv } from "@/server/reports/csv-route";
import { loadReports } from "@/server/reports/page-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Descarga de un informe en CSV (REPORTS). Está bajo `/app/`, así que el proxy refresca la sesión y exige el segundo factor, pero la guarda
 * es entera de `handleReportCsv`: sesión verificada con condiciones vigentes, limitador por titular, pertenencia a la empresa pedida
 * (`?entity=`, nunca la cookie), plan (`ficha_exportable` y la función de cada informe) y, solo entonces, lectura con la sesión de la
 * persona (RLS). Solo GET: cualquier otro método recibe 405 de Next.
 */
export async function GET(req: Request) {
  return handleReportCsv(req, {
    lang: platformLang,
    access: async (entityId, allow) => {
      const r = await requireEntityAccessLimited(entityId, "viewer", allow);
      return r.ok ? r.access : r.reason === "rate" ? "rate" : null;
    },
    allow: (userId) => allowReportExport(userId),
    entitlements: (access) => loadEntityEntitlements(access.supabase, access.entity.id),
    load: ({ access, entitlements, lang, only, rawYear }) => loadReports({ supabase: access.supabase, entity: access.entity, entitlements, lang, only: [only], rawYear }),
    log: (e) => console.error("[report-csv]", e.op, e.code ?? ""),
  });
}
