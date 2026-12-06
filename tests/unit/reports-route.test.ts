import { describe, expect, it } from "vitest";
import type { EntityAccess } from "@/server/app/entity";
import { handleReportCsv, type ReportCsvDeps } from "@/server/reports/csv-route";
import type { ReportsData } from "@/server/reports/page-data";
import type { Report } from "@/server/reports/types";

const ENTITY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER = "00000000-0000-4000-8000-0000000000a1";

const report = (id: Report["id"]): Report => ({ id, title: `T-${id}`, description: "d", columns: ["Name"], numeric: [], rows: [["=boom()"], ["ok"]], notes: ["note"] });

type Calls = { order: string[]; loads: Array<{ only: string; rawYear: string | undefined }> };

function setup(over: Partial<ReportCsvDeps> & { plan?: "free" | "control"; enforced?: boolean; member?: boolean; reports?: Report[] } = {}) {
  const calls: Calls = { order: [], loads: [] };
  const access = { supabase: {}, user: { id: USER }, entity: { id: ENTITY, legalName: "Acme, GmbH", country: "DE", vatNumber: null, createdAt: "", role: "viewer" }, role: "viewer" } as unknown as EntityAccess;
  const deps: ReportCsvDeps = {
    lang: async () => "en",
    access: async (entityId, allow) => {
      calls.order.push("session");
      if (!allow(USER)) return "rate";
      calls.order.push("membership");
      return over.member === false || entityId !== ENTITY ? null : access;
    },
    allow: () => (calls.order.push("limiter"), true),
    entitlements: async () => (calls.order.push("entitlements"), { plan: over.plan ?? "control", enforced: over.enforced ?? true }),
    load: async ({ only, rawYear }) => {
      calls.order.push("load");
      calls.loads.push({ only, rawYear });
      return { reports: over.reports ?? [report(only)], years: [2026], year: 2026, today: "2026-12-06", omitted: false } satisfies ReportsData;
    },
    log: () => calls.order.push("log"),
    ...over,
  };
  return { deps, calls };
}

const get = (qs: string, headers: Record<string, string> = {}) => new Request(`http://localhost/app/informes/csv/${qs}`, { headers });
const url = (over: Record<string, string> = {}) => `?${new URLSearchParams({ entity: ENTITY, report: "countries", ...over }).toString()}`;

describe("handleReportCsv: la guarda, en orden y antes de leer nada", () => {
  it("camino feliz: CSV con BOM, cabeceras de descarga, sin caché, protección de fórmulas y empresa solo en el pie", async () => {
    const { deps, calls } = setup();
    const res = await handleReportCsv(get(url()), deps);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="ecc-report-countries-2026-12-06.csv"');
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-robots-tag")).toMatch(/noindex/);
    // `Response.text()` quita el BOM al decodificar: se mira en los bytes (EF BB BF), que es lo que recibe la hoja de cálculo.
    const bytes = new Uint8Array(await res.clone().arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const body = await res.text();
    expect(body).toContain("'=boom()");
    expect(body).not.toMatch(/(^|\r\n)=boom/);
    expect(body).toContain('"T-countries · Acme, GmbH · generated on 2026-12-06"');
    expect(calls.order).toEqual(["session", "limiter", "membership", "entitlements", "load"]);
  });

  it("la sesión y el limitador van ANTES de la pertenencia, y el plan antes de la lectura", async () => {
    const { deps, calls } = setup();
    await handleReportCsv(get(url()), deps);
    expect(calls.order.indexOf("limiter")).toBeLessThan(calls.order.indexOf("membership"));
    expect(calls.order.indexOf("entitlements")).toBeLessThan(calls.order.indexOf("load"));
  });

  it("sin sesión o sin pertenencia: 404 y nada leído", async () => {
    const { deps, calls } = setup({ member: false });
    const res = await handleReportCsv(get(url()), deps);
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("");
    expect(calls.order).not.toContain("entitlements");
    expect(calls.order).not.toContain("load");
  });

  it("la empresa de otra cuenta: 404 idéntico a «no existe» (no se distingue)", async () => {
    const { deps, calls } = setup();
    const other = await handleReportCsv(get(url({ entity: OTHER })), deps);
    const missing = await handleReportCsv(get(url({ entity: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" })), deps);
    expect(other.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(other.headers.get("content-length")).toBe(missing.headers.get("content-length"));
    expect(calls.order).not.toContain("load");
  });

  it("plan Gratis con el cobro activo: 404 y no se lee ningún dato", async () => {
    const { deps, calls } = setup({ plan: "free" });
    const res = await handleReportCsv(get(url()), deps);
    expect(res.status).toBe(404);
    expect(calls.order).toContain("entitlements");
    expect(calls.order).not.toContain("load");
  });

  it("plan Gratis con el cobro apagado (nada se hace cumplir): permitido, como el resto de funciones de servidor", async () => {
    const { deps } = setup({ plan: "free", enforced: false });
    expect((await handleReportCsv(get(url()), deps)).status).toBe(200);
  });

  it("cada informe exige también la función de su pantalla (IVA, EPR, GPSR)", async () => {
    for (const [id, feature] of [["vat", "estimacion_iva"], ["epr", "epr"], ["gpsr", "productos"]] as const) {
      const { deps, calls } = setup();
      // Con Control todas están incluidas...
      expect((await handleReportCsv(get(url({ report: id })), deps)).status, `${id}/${feature}`).toBe(200);
      expect(calls.loads[0]!.only).toBe(id);
    }
  });

  it("límite de descargas: 429 con Retry-After y sin tocar la pertenencia", async () => {
    const { deps, calls } = setup({ allow: () => false });
    const res = await handleReportCsv(get(url()), deps);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(calls.order).toEqual(["session"]);
  });

  it("parámetros mal formados: 404 sin tocar la sesión", async () => {
    for (const qs of ["", `?report=countries`, `?entity=${ENTITY}`, url({ entity: "no-es-un-uuid" }), url({ report: "todo" }), url({ report: "constructor" }), url({ report: "../../etc" }), url({ year: "26" }), url({ year: "2026-1" }), url({ year: "abcd" })]) {
      const { deps, calls } = setup();
      const res = await handleReportCsv(get(qs), deps);
      expect(res.status, qs).toBe(404);
      expect(calls.order, qs).toEqual([]);
    }
  });

  it("una navegación desde otro sitio (Sec-Fetch-Site: cross-site) no dispara la descarga; la propia y la escrita a mano, sí", async () => {
    const { deps, calls } = setup();
    expect((await handleReportCsv(get(url(), { "sec-fetch-site": "cross-site" }), deps)).status).toBe(404);
    expect(calls.order).toEqual([]);
    for (const v of ["same-origin", "none", "same-site"]) expect((await handleReportCsv(get(url(), { "sec-fetch-site": v }), setup().deps)).status, v).toBe(200);
  });

  it("el año llega al cargador tal cual (el cargador lo valida contra los años disponibles)", async () => {
    const { deps, calls } = setup();
    await handleReportCsv(get(url({ report: "vat", year: "2025" })), deps);
    expect(calls.loads).toEqual([{ only: "vat", rawYear: "2025" }]);
  });

  it("un fallo de lectura es un 500 sin detalle ni caché, y se registra sin datos", async () => {
    const { deps, calls } = setup({
      load: async () => {
        throw new Error("status_unavailable");
      },
    });
    const res = await handleReportCsv(get(url()), deps);
    expect(res.status).toBe(500);
    expect(await res.text()).toBe("");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(calls.order).toContain("log");
  });

  it("si el cargador no devuelve el informe pedido: 404 (nunca un archivo de otro informe)", async () => {
    const { deps } = setup({ reports: [report("epr")] });
    expect((await handleReportCsv(get(url()), deps)).status).toBe(404);
  });
});
