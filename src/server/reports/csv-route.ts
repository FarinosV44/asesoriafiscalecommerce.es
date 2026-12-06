import { REPORT_IDS, type ReportId } from "@/content/platform/reports-copy";
import type { Entitlements, FeatureId } from "@/content/plan-limits";
import type { PlatformLang } from "@/lib/platform-lang";
import { UUID_RE } from "@/server/app/entity-core";
import type { EntityAccess } from "@/server/app/entity";
import { featureAccess } from "@/server/billing/entitlements";
import { reportCsv, reportFileName } from "./export";
import type { ReportsData } from "./page-data";

/**
 * Descarga de un informe en CSV (unidad REPORTS): `GET /app/informes/csv/?entity=<uuid>&report=<id>[&year=AAAA]`. TODA la guarda vive aquí,
 * con las dependencias inyectadas para probarla sin Next ni base de datos, y se aplica en este orden, antes de leer ningún dato de la empresa:
 *   1. petición de otro sitio (`Sec-Fetch-Site: cross-site`): 404 (una descarga no la dispara otra web);
 *   2. parámetros mal formados (`entity` no es un uuid, `report` desconocido, `year` que no son cuatro cifras): 404, sin distinguir;
 *   3. sesión verificada con segundo factor y condiciones vigentes, limitador por titular y pertenencia a ESA empresa (`access`; nunca la
 *      cookie de empresa): sin sesión, empresa ajena o inexistente = 404; límite = 429 con `Retry-After`;
 *   4. plan: `ficha_exportable` (y la función de la pantalla del informe: `estimacion_iva`, `epr`, `productos`) = 404 si no lo incluye;
 *   5. lectura con la sesión de la persona (RLS) y CSV con protección de fórmulas.
 * Cualquier fallo de lectura es un 500 sin detalle (nada de la base de datos llega al cliente) y no se cachea nada.
 */
export interface ReportCsvDeps {
  lang: () => Promise<PlatformLang>;
  /** Sesión + límite + pertenencia (`requireEntityAccessLimited`): `"rate"`, null (denegado) o el acceso. */
  access: (entityId: string, allow: (userId: string) => boolean) => Promise<EntityAccess | "rate" | null>;
  allow: (userId: string) => boolean;
  entitlements: (access: EntityAccess) => Promise<Pick<Entitlements, "plan" | "enforced">>;
  load: (a: { access: EntityAccess; entitlements: Pick<Entitlements, "plan" | "enforced">; lang: PlatformLang; only: ReportId; rawYear: string | undefined }) => Promise<ReportsData>;
  log?: (e: { op: string; code?: string }) => void;
}

const FEATURE_OF: Partial<Record<ReportId, FeatureId>> = { vat: "estimacion_iva", epr: "epr", gpsr: "productos" };

const notFound = () => new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" } });

export async function handleReportCsv(req: Request, deps: ReportCsvDeps): Promise<Response> {
  if (req.headers.get("sec-fetch-site") === "cross-site") return notFound();
  const sp = new URL(req.url).searchParams;
  const entityId = sp.get("entity");
  const report = sp.get("report");
  const year = sp.get("year") ?? undefined;
  if (!entityId || !UUID_RE.test(entityId) || !report || !(REPORT_IDS as readonly string[]).includes(report) || (year !== undefined && !/^\d{4}$/.test(year))) return notFound();
  const id = report as ReportId;

  const access = await deps.access(entityId, deps.allow);
  if (access === "rate") return new Response(null, { status: 429, headers: { "Retry-After": "60", "Cache-Control": "private, no-store" } });
  if (!access) return notFound();

  try {
    const entitlements = await deps.entitlements(access);
    if (!featureAccess(entitlements, "ficha_exportable").allowed) return notFound();
    const feature = FEATURE_OF[id];
    if (feature && !featureAccess(entitlements, feature).allowed) return notFound();

    const lang = await deps.lang();
    const data = await deps.load({ access, entitlements, lang, only: id, rawYear: year });
    const found = data.reports.find((r) => r.id === id);
    if (!found) return notFound();
    return new Response(reportCsv(found, { lang, company: access.entity.legalName, today: data.today }), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${reportFileName(found, { lang, year: data.year, today: data.today })}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  } catch (e) {
    deps.log?.({ op: "report-csv", code: e instanceof Error ? e.message.slice(0, 60) : undefined });
    return new Response(null, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }
}
