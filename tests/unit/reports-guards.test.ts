import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { visibleNav } from "@/components/app/nav-config";
import { FEATURE_MIN_PLAN, planAllows } from "@/content/plan-limits";
import { FEATURE_BUILT } from "@/content/feature-build";
import { allow, resetRateLimits, scopePolicy } from "@/lib/leads/rate-limit";
import { REPORT_IDS } from "@/content/platform/reports-copy";
import { reportCsvHref, sheetHref } from "@/lib/reports/links";
import { allowReportExport } from "@/server/auth/limiters";
import { loadReports, ReportsNotAllowedError } from "@/server/reports/page-data";

const ROOT = path.resolve(import.meta.dirname, "../..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const SHELL = "src/app/(plataforma)/app/(shell)";
const PAGE = `${SHELL}/informes/page.tsx`;
const SHEET = `${SHELL}/informes/ficha/page.tsx`;
const ROUTE = `${SHELL}/informes/csv/route.ts`;

function sources(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir)).flatMap((f) => {
    const rel = `${dir}/${f}`;
    return statSync(path.join(ROOT, rel)).isDirectory() ? sources(rel) : /\.(ts|tsx)$/.test(f) ? [rel] : [];
  });
}
const ALL = [...sources("src/server/reports"), ...sources("src/components/app/reports"), ...sources("src/lib/reports"), PAGE, SHEET, ROUTE];

/** Redes estructurales de /app/informes/ (unidad REPORTS): el plan se comprueba en el servidor y ANTES de leer nada de la empresa. */
describe("/app/informes/: el plan se comprueba en el servidor antes de tocar datos", () => {
  it("la función de plan es `ficha_exportable` (Control) y se hace cumplir en el servidor", () => {
    expect(FEATURE_MIN_PLAN.ficha_exportable).toBe("control");
    expect(planAllows("free", "ficha_exportable", true)).toBe(false);
    expect(planAllows("control", "ficha_exportable", true)).toBe(true);
    expect(planAllows("free", "ficha_exportable", false)).toBe(true);
  });

  for (const [name, file] of [["la lista", PAGE], ["la ficha", SHEET]] as const) {
    it(`${name}: entra por requireEntity, pide el derecho y devuelve la oferta ANTES de leer ningún dato`, () => {
      const page = read(file);
      expect(page).toMatch(/requireEntity\("\/app\/informes\//);
      expect(page).toMatch(/featureAccess\(entitlements, "ficha_exportable"\)/);
      const denied = page.indexOf("if (!access.allowed)");
      expect(denied).toBeGreaterThan(-1);
      expect(page.indexOf("requireEntity(")).toBeLessThan(page.indexOf("loadEntityEntitlements("));
      expect(page.indexOf("featureAccess(")).toBeLessThan(denied);
      expect(denied).toBeLessThan(page.indexOf("loadReports("));
      expect(page.slice(denied, page.indexOf("loadReports("))).toMatch(/return \(/);
      expect(page.slice(denied, page.indexOf("loadReports("))).toContain("<ReportsUpsell");
    });
  }

  it("el cargador vuelve a exigir el derecho (una ruta nueva no puede olvidarlo) y lo hace antes de cualquier lectura", async () => {
    const src = read("src/server/reports/page-data.ts");
    expect(src.indexOf('featureAccess(opts.entitlements, "ficha_exportable")')).toBeGreaterThan(-1);
    expect(src.indexOf('featureAccess(opts.entitlements, "ficha_exportable")')).toBeLessThan(src.indexOf("loadStatusView("));
    await expect(
      loadReports({ supabase: {} as never, entity: { id: "e", legalName: "x", country: "DE", vatNumber: null, createdAt: "", role: "owner" }, entitlements: { plan: "free", enforced: true }, lang: "en" }),
    ).rejects.toBeInstanceOf(ReportsNotAllowedError);
  });

  it("cada informe de pago exige la función de su pantalla", () => {
    const src = read("src/server/reports/page-data.ts");
    expect(src).toMatch(/vat: "estimacion_iva", epr: "epr", gpsr: "productos"/);
    const route = read("src/server/reports/csv-route.ts");
    expect(route).toMatch(/vat: "estimacion_iva", epr: "epr", gpsr: "productos"/);
  });
});

describe("/app/informes/: solo lectura, con la sesión de la persona", () => {
  it("ni acciones de servidor ni escrituras ni clave de servicio en ningún archivo de la unidad", () => {
    for (const f of ALL) {
      const s = read(f);
      expect(s, f).not.toMatch(/"use server"/);
      expect(s, f).not.toMatch(/\.(insert|update|upsert|delete)\(/);
      expect(s, f).not.toMatch(/\.rpc\(/);
      expect(s, f).not.toMatch(/service[-_ ]?role|createServiceClient|createAdminClient/i);
    }
  });

  it("el cargador no hace consultas propias: reutiliza los de las pantallas hermanas", () => {
    const src = read("src/server/reports/page-data.ts");
    expect(src.startsWith('import "server-only";')).toBe(true);
    expect(src).not.toMatch(/\.from\("/);
    for (const fn of ["loadStatusView(", "loadVatView(", "loadEprView(", "loadProductsView(", "loadBundle("]) expect(src).toContain(fn);
  });

  it("el armado de informes no calcula IVA ni importa tipos: proyecta lo que devuelven los módulos", () => {
    const s = read("src/server/reports/build.ts");
    expect(s).not.toMatch(/vat-rates|vatRates|VAT_RATES\b/);
    expect(s).not.toMatch(/\*\s*(bp|rate|pct)\b|\/\s*10000/);
    expect(s).toContain("buildVatYearView(");
    expect(s).not.toMatch(/from "(react|next|@supabase)/);
  });

  it("los datos de personas no entran en los informes: sin correos, usuarios, facturación ni notas libres", () => {
    const s = read("src/server/reports/build.ts") + read("src/server/reports/page-data.ts");
    expect(s).not.toMatch(/\.email\b|full_name|profiles\b|subscription|stripe|\bproduct\.notes\b|\br\.notes\b|notRequiredReason|addedBy|\.author\b/i);
  });
});

describe("/app/informes/csv/: ruta de descarga", () => {
  const route = read(ROUTE);
  const core = read("src/server/reports/csv-route.ts");

  it("solo GET, con la guarda de handleReportCsv, el limitador por titular y la pertenencia explícita", () => {
    expect(route).toMatch(/export async function GET\(/);
    expect(route).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)\(/);
    expect(route).toContain("handleReportCsv(");
    expect(route).toMatch(/requireEntityAccessLimited\(entityId, "viewer", allow\)/);
    expect(route).toContain("allowReportExport(");
    expect(route).toContain("force-dynamic");
    // El orden de la guarda: otro sitio, parámetros, sesión+limitador+pertenencia, plan, lectura.
    const order = ["sec-fetch-site", "UUID_RE.test(entityId)", "deps.access(", "deps.entitlements(", 'featureAccess(entitlements, "ficha_exportable")', "deps.load("].map((k) => core.indexOf(k));
    expect(order.every((i) => i > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("no usa la cookie de empresa activa: la empresa va en la URL y se comprueba contra la pertenencia", () => {
    for (const s of [route, core]) expect(s).not.toMatch(/ENTITY_COOKIE|ecc_entity|cookies\(/);
  });

  it("la respuesta no se cachea, no se indexa y es un adjunto", () => {
    expect(core).toContain('"Cache-Control": "private, no-store"');
    expect(core).toContain('"X-Content-Type-Options": "nosniff"');
    expect(core).toContain('"X-Robots-Tag": "noindex, nofollow"');
    expect(core).toContain("attachment; filename=");
  });

  it("el ámbito del limitador está clasificado, falla cerrado y limita al titular", () => {
    expect(scopePolicy("report-export")).toMatchObject({ explicit: true, whenFull: "deny" });
    resetRateLimits();
    const u = "11111111-1111-4111-8111-111111111111";
    const T0 = Date.now();
    for (let i = 0; i < 20; i++) expect(allowReportExport(u, T0), `uso ${i + 1}`).toBe(true);
    expect(allowReportExport(u, T0)).toBe(false);
    expect(allowReportExport("22222222-2222-4222-8222-222222222222", T0)).toBe(true);
    expect(allow(`report-export:${u}`, 20, 60_000, T0 + 61_000)).toBe(true);
    resetRateLimits();
  });

  it("los enlaces de descarga llevan la empresa y el año y NO son next/link (un Link precargaría la descarga)", () => {
    expect(reportCsvHref("abc", "vat", 2026)).toBe("/app/informes/csv/?entity=abc&report=vat&year=2026");
    expect(reportCsvHref("abc", "epr")).toBe("/app/informes/csv/?entity=abc&report=epr");
    expect(sheetHref(2026)).toBe("/app/informes/ficha/?year=2026");
    const list = read("src/components/app/reports/ReportsList.tsx");
    expect(list).toContain("reportCsvHref(");
    expect(list).not.toMatch(/import [^;]*AppLink|from "next\/link"/);
    expect(list).toMatch(/<a\s+href=\{reportCsvHref/);
  });
});

describe("/app/informes/: menú, ruta, impresión y estado de construcción", () => {
  it("hay una entrada de menú con su página, en cumplimiento, en los dos idiomas", () => {
    const item = visibleNav().find((n) => n.id === "informes");
    expect(item).toMatchObject({ href: "/app/informes/", group: "cumplimiento", label: { en: "Reports", es: "Informes" } });
    for (const f of [PAGE, SHEET, ROUTE]) expect(existsSync(path.join(ROOT, f)), f).toBe(true);
  });

  it("la función `control.reports` figura como construida (hay pantalla, guarda de plan y pruebas)", () => {
    expect(FEATURE_BUILT["control.reports"]).toBe(true);
  });

  it("la ficha imprime sin el marco de la aplicación: el layout oculta menú, barra y selector al imprimir, y el botón de imprimir no se imprime", () => {
    const layout = read(`${SHELL}/layout.tsx`);
    for (const piece of ["print:hidden", "print:block", "print:p-0"]) expect(layout).toContain(piece);
    expect(layout.match(/print:hidden/g)!.length).toBeGreaterThanOrEqual(4);
    const sheet = read(SHEET);
    expect(sheet).toContain("print:break-before-page");
    expect(sheet).toMatch(/<PrintButton/);
    expect(sheet.indexOf("print:hidden")).toBeGreaterThan(-1);
    expect(read("src/components/app/reports/ReportTable.tsx")).toContain("print:break-inside-avoid");
  });

  it("una acción principal por vista: la lista tiene un solo botón primario (la ficha); las descargas y el filtro son secundarios", () => {
    const page = read(PAGE);
    expect(page.match(/buttonClasses\(\{ className/g)).toHaveLength(1);
    expect(read("src/components/app/reports/ReportsList.tsx")).toContain('variant: "ghost"');
    expect(read("src/components/app/reports/ReportsFilters.tsx")).toContain('variant: "secondary"');
  });

  it("los selectores son PremiumSelect, nunca un <select> nativo", () => {
    for (const f of sources("src/components/app/reports")) expect(read(f), f).not.toMatch(/<select[\s>]/);
    expect(read("src/components/app/reports/ReportsFilters.tsx")).toContain("PremiumSelect");
  });

  it("hay siete informes y cada uno tiene título y descripción en inglés y en español", async () => {
    const { reportsCopy } = await import("@/content/platform/reports-copy");
    expect(REPORT_IDS).toHaveLength(7);
    for (const lang of ["en", "es"] as const) {
      for (const id of REPORT_IDS) {
        const c = reportsCopy(lang).reports[id];
        expect(c.title.length, `${lang}/${id}`).toBeGreaterThan(3);
        expect(c.description.length).toBeGreaterThan(20);
        expect(c.columns.length).toBeGreaterThan(1);
        expect(c.columns.length).toBe(reportsCopy("en").reports[id].columns.length);
      }
    }
  });
});
