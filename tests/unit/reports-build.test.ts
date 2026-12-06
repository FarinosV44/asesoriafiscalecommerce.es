import { describe, expect, it } from "vitest";
import { homeCopy } from "@/content/platform/home-copy";
import { REPORT_IDS, reportsCopy } from "@/content/platform/reports-copy";
import { displayCell } from "@/lib/reports/display";
import { emptyAnswers } from "@/rules/engine";
import { gpsrChecklist, type ProductInput } from "@/rules/gpsr-checklist";
import { summariseEpr } from "@/rules/epr-summary";
import { buildStatusView, displayRegistrations } from "@/server/app/status-core";
import type { CalendarItem } from "@/server/calendar/items";
import { computeVat } from "@/server/vat/core";
import { buildReports } from "@/server/reports/build";
import { reportCsv } from "@/server/reports/export";
import { dataRowCount, type ReportsInput } from "@/server/reports/types";
import type { EprView } from "@/server/epr/page-data";
import type { ProductsView } from "@/server/products/page-data";
import type { VatView } from "@/server/vat/page-data";

const TODAY = "2026-12-06";
const YEAR = 2026;
const PROFILE = { ...emptyAnswers, markets: ["ES", "FR"], stockMarkets: ["DE"], channels: ["amazon_fba"], crossBorderB2C: "none", importsLowValue: false, products: ["general"], ownBrand: false, manufacturerOutsideEU: false };
const sale = (year: number, month: number, country: string, cents: number) => ({ year, month, destination_country: country, net_amount_cents: cents, source: "manual" });
const SALES = [sale(2025, 1, "FR", 500_000), sale(2025, 2, "FR", 700_000), sale(2025, 2, "IT", 100_000), sale(2026, 1, "FR", 100_000)];

const REGS = [
  { id: "r1", country: "ES", kind: "vat", stream: null, identifier: "=ESB12345678", status: "granted", granted_on: "2025-03-01", valid_until: "2026-01-01", representative: "none", managed_by: "client", managed_by_name: null, representative_name: null, requested_on: "2025-02-01", engagement_id: null, notes: "nota privada" },
  { id: "r2", country: "FR", kind: "oss_union", stream: null, identifier: null, status: "requested", managed_by: "ecc", representative: "none", engagement_id: null },
];

function fixtures(): ReportsInput {
  const status = buildStatusView({
    entity: { country: "DE", vatNumber: "DE123456789", createdAt: "2026-01-01T00:00:00Z" },
    detail: { complianceProfile: PROFILE, intraEuOperations: null, intrastatObliged: null },
    registrations: [],
    sales: SALES.map((s) => ({ ...s, source: "manual" as const })),
    today: TODAY,
    lang: "en",
  });
  const vatCore = computeVat({ today: TODAY, establishmentCountry: "DE", ossSales: SALES, registrations: [], stockMarkets: ["DE"], oss: "auto" });
  const vat: VatView = { ...vatCore, today: TODAY };
  const epr: EprView = {
    summary: summariseEpr({
      registrations: [{ id: "e1", country: "ES", kind: "epr", stream: "packaging", status: "granted" }],
      quantities: [{ country: "ES", stream: "packaging", category: "paper", year: 2026, period: "Y", unit: "kg", quantity: 12.5 }],
      expectations: [{ country: "ES", stream: "packaging" }],
      today: TODAY,
      lang: "en",
    }),
    profileComplete: true,
    spainQuantities: [],
    registrations: [],
  };
  const product: ProductInput & { notes: string | null; entity_id: string } = { id: "p1", entity_id: "e", name: "=Cmd Mug", sku: "-SKU1", category: "general", countries_sold: ["ES", "FR"], manufacturer_in_eu: true, notes: "no debe salir" };
  const products: ProductsView = { entries: [{ product: product as never, checklist: gpsrChecklist({ product, lang: "en" }) }], findings: {} };
  const deadlines: CalendarItem[] = [
    { id: "d2", kind: "custom", key: "c1", date: "2026-11-01", title: "@Call the agency", model: null, period: null, country: null, topic: "custom", state: "overdue", daysLeft: -35, addedBy: { userId: null, name: "Ana" } },
    { id: "d3", kind: "model", key: "k3", date: "2026-11-20", title: "Done already", model: "349", period: null, country: "ES", topic: "vat" as never, state: "filed", daysLeft: -16, addedBy: null },
    { id: "d1", kind: "model", key: "k1", date: "2026-12-20", title: "VAT return", model: "303", period: "4T 2026", country: "ES", topic: "vat" as never, state: "due_soon", daysLeft: 14, addedBy: null },
    { id: "d4", kind: "model", key: "k4", date: "2028-06-01", title: "Too far away", model: "390", period: null, country: "ES", topic: "vat" as never, state: "open", daysLeft: 543, addedBy: null },
  ];
  return { lang: "en", today: TODAY, year: YEAR, status, registrations: displayRegistrations(REGS, TODAY, "en"), deadlines, vat, epr, products };
}

describe("buildReports: ensamblado desde datos de ejemplo", () => {
  const input = fixtures();
  const reports = buildReports(input);
  const by = (id: string) => reports.find((r) => r.id === id)!;

  it("salen los siete informes, en el orden fijo, con título y descripción en el idioma", () => {
    expect(reports.map((r) => r.id)).toEqual([...REPORT_IDS]);
    for (const r of reports) {
      expect(r.title).toBe(reportsCopy("en").reports[r.id].title);
      expect(r.columns).toEqual(reportsCopy("en").reports[r.id].columns);
      for (const row of r.rows) expect(row.length, `${r.id}: fila con distinto número de columnas`).toBe(r.columns.length);
    }
  });

  it("países: una fila por país seguido, con estado en texto y requisitos cubiertos y abiertos", () => {
    const r = by("countries");
    expect(r.rows.length).toBeGreaterThan(0);
    const light = Object.values(homeCopy("en").countries.light);
    for (const row of r.rows) {
      expect(light).toContain(row[1]);
      expect(row[2]).toMatchObject({ decimals: 0 });
      expect(row[3]).toMatchObject({ decimals: 0 });
    }
    expect(r.notes.join(" ")).toMatch(/not a tax return/);
  });

  it("registros: número tal como lo escribió la empresa, fechas ISO, caducado dicho en texto y sin notas libres", () => {
    const r = by("registrations");
    expect(dataRowCount(r)).toBe(2);
    const es = r.rows.find((row) => row[0] === "Spain")!;
    expect(es[2]).toBe("=ESB12345678");
    expect(es[3]).toMatch(/Granted/);
    expect(es[3]).toMatch(/Validity date has passed|expired|passed/i);
    expect(es[5]).toEqual({ date: "2025-03-01" });
    expect(JSON.stringify(r)).not.toContain("nota privada");
    expect(JSON.stringify(r)).not.toContain("engagement");
  });

  it("plazos: solo los abiertos dentro de la ventana (no los marcados, no los de dentro de más de un año), con el propio y su título", () => {
    const r = by("deadlines");
    expect(r.rows.map((row) => row[4])).toEqual(["@Call the agency", "VAT return"]);
    expect(r.rows[0]![5]).toBe("Past due, not confirmed");
    expect(r.rows[1]![5]).toBe("Due soon");
    expect(r.rows[1]![6]).toEqual({ num: 14, decimals: 0 });
    // El nombre de quien lo añadió no sale.
    expect(JSON.stringify(r)).not.toContain("Ana");
  });

  it("umbral: ventas por país de destino con total, estado y mensaje del módulo", () => {
    const r = by("threshold");
    expect(r.subtitle).toBe(`Net sales counted for ${YEAR}`);
    expect(r.totalRow).toBe(true);
    expect(r.rows.at(-1)![0]).toBe("Total counted");
    expect(r.notes.some((n) => /^State: /.test(n))).toBe(true);
  });

  it("IVA: filas por trimestre y país con las cifras del módulo, total y avisos (primero «no es una declaración»)", () => {
    const r = by("vat");
    expect(r.subtitle).toBe(`Year ${YEAR}`);
    const fr = r.rows.find((row) => row[1] === "France")!;
    // El año anterior superó el umbral: este año va a destino desde enero, 1.000 € al 20 %.
    expect(fr[0]).toBe(`Q1 ${YEAR}`);
    expect(fr[2]).toBe("Destination country VAT");
    expect(fr[4]).toEqual({ num: 1000, decimals: 2 });
    expect(fr[5]).toEqual({ num: 200, decimals: 2 });
    expect(r.rows.at(-1)![0]).toBe("Total");
    expect(r.notes[0]).toMatch(/not a VAT return/);
    expect(r.notes.at(-1)).toMatch(/VAT estimate rules version/);
  });

  it("otro año del IVA usa ese año", () => {
    const r = buildReports({ ...input, year: 2025 }, ["vat"])[0]!;
    expect(r.subtitle).toBe("Year 2025");
    expect(r.rows.some((row) => row[1] === "Germany")).toBe(true);
  });

  it("EPR: cantidades por país, flujo y año, con la unidad y el estado del registro", () => {
    const r = by("epr");
    const row = r.rows.find((x) => x[1] === "Packaging")!;
    expect(row[0]).toBe("Spain");
    expect(row[4]).toBe("2026");
    expect(row[5]).toEqual({ num: 12.5, decimals: 3 });
    expect(row[6]).toBe("kg");
  });

  it("GPSR: nombre y SKU del producto, tipo en texto y recuentos; sin notas libres", () => {
    const r = by("gpsr");
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]![0]).toBe("=Cmd Mug");
    expect(r.rows[0]![1]).toBe("-SKU1");
    expect(r.rows[0]![2]).toBe("Physical products in general");
    expect(JSON.stringify(r)).not.toContain("no debe salir");
  });

  it("un informe cuya fuente no se leyó no sale (nunca una tabla vacía que parezca «sin datos»)", () => {
    const { vat, epr, products, ...rest } = input;
    void vat; void epr; void products;
    expect(buildReports(rest).map((r) => r.id)).toEqual(["countries", "registrations", "deadlines", "threshold"]);
    expect(buildReports(input, ["epr"]).map((r) => r.id)).toEqual(["epr"]);
  });

  it("en español: títulos, estados y formatos del idioma", () => {
    const es = buildReports({ ...input, lang: "es", status: input.status ? { ...input.status, lang: "es" } : undefined }, ["vat", "gpsr"]);
    expect(es[0]!.title).toBe("Estimación de IVA por país y trimestre");
    expect(es[0]!.rows.find((row) => row[1] === "Francia")![2]).toBe("IVA del país de destino");
    expect(displayCell(es[0]!.rows.find((row) => row[1] === "Francia")![5]!, "es")).toMatch(/200,00/);
    expect(es[1]!.columns[0]).toBe("Producto");
  });

  it("ningún texto dice que la empresa cumpla ni promete nada (estimación según los datos introducidos)", () => {
    for (const lang of ["en", "es"] as const) {
      const text = buildReports({ ...input, lang }).flatMap((r) => [r.title, r.description, ...r.notes]).join(" ");
      expect(text).not.toMatch(/\bcompliant\b|you comply|en regla|cumples|coming soon|próximamente/i);
    }
  });

  it("el CSV del informe de IVA trae el aviso de estimación y las cifras con el formato del idioma", () => {
    const csv = reportCsv(by("vat"), { lang: "en", company: "Acme GmbH", today: TODAY });
    expect(csv).toContain("not a VAT return");
    expect(csv).toContain("200.00");
    const es = reportCsv(buildReports({ ...input, lang: "es" }, ["vat"])[0]!, { lang: "es", company: "Acme GmbH", today: TODAY });
    expect(es).toContain("200,00");
    expect(es.split("\r\n")[0]).toContain(";");
  });
});
