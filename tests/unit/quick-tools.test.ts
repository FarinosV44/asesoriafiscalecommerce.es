import { describe, expect, it } from "vitest";
import { evaluateDac7, evaluateFiscalRep, evaluateLabelling, marginCalc } from "@/rules/quick-tools";
import { getTool } from "@/content/tools";

describe("DAC7", () => {
  const base = { seller: "individual", activity: "goods", platforms: 1 } as const;
  it("29 ventas y 2.000 € exactos: por debajo del umbral", () => {
    expect(evaluateDac7({ ...base, sales: 29, amount: 2000 })[0]!.level).toBe("not_applicable");
  });
  it("30 ventas o más de 2.000 €: se comunica", () => {
    expect(evaluateDac7({ ...base, sales: 30, amount: 100 })[0]!.level).toBe("identified");
    expect(evaluateDac7({ ...base, sales: 1, amount: 2000.01 })[0]!.level).toBe("identified");
  });
  it("servicios: sin umbral de bienes", () => {
    expect(evaluateDac7({ ...base, activity: "services", sales: 1, amount: 10 })[0]!.level).toBe("identified");
  });
  it("cotizadas y entidades públicas excluidas", () => {
    expect(evaluateDac7({ ...base, seller: "listed", sales: 500, amount: 1e6 })).toHaveLength(1);
  });
});

describe("representante fiscal", () => {
  it("empresa española: regla general no", () => {
    expect(evaluateFiscalRep({ establishment: "ES", targets: ["DE"] })[0]!.level).toBe("not_applicable");
  });
  it("empresa de fuera de la UE sin acuerdo que se registra en España: sí", () => {
    const r = evaluateFiscalRep({ establishment: "NON_EU", targets: ["ES"] });
    expect(r[0]!.level).toBe("identified");
    expect(r[0]!.title).toContain("España");
  });
  it("sin países: pide elegir", () => {
    expect(evaluateFiscalRep({ establishment: "EU", targets: [] })[0]!.level).toBe("review");
  });
});

describe("margen", () => {
  it("comisión sobre precio con IVA y redondeo a céntimos", () => {
    const r = marginCalc({ gross: 121, vatRate: 21, cost: 40, commissionPct: 15, fixedFee: 1, shipping: 5, ads: 0, commissionOnGross: true })!;
    expect(r.net).toBe(100);
    expect(r.vat).toBe(21);
    expect(r.commission).toBe(18.15);
    expect(r.profit).toBe(35.85);
    expect(r.marginPct).toBe(35.85);
  });
  it("comisión sobre neto", () => {
    expect(marginCalc({ gross: 121, vatRate: 21, cost: 0, commissionPct: 10, fixedFee: 0, shipping: 0, ads: 0, commissionOnGross: false })!.commission).toBe(10);
  });
  it("rechaza importes no válidos", () => {
    expect(marginCalc({ gross: 0, vatRate: 21, cost: 1, commissionPct: 10, fixedFee: 0, shipping: 0, ads: 0, commissionOnGross: true })).toBeNull();
    expect(marginCalc({ gross: 10, vatRate: 21, cost: -1, commissionPct: 10, fixedFee: 0, shipping: 0, ads: 0, commissionOnGross: true })).toBeNull();
    expect(marginCalc({ gross: 10, vatRate: 21, cost: 1, commissionPct: 120, fixedFee: 0, shipping: 0, ads: 0, commissionOnGross: true })).toBeNull();
  });
});

describe("etiquetado y marcado CE", () => {
  it("eléctrico: CE con baja tensión, CEM y RoHS", () => {
    const r = evaluateLabelling("importer", ["electric"]);
    expect(r.findings[0]!.level).toBe("identified");
    expect(r.rules.map((x) => x.title).join(" ")).toMatch(/2014\/35.*2014\/30.*2011\/65/);
  });
  it("textil: sin CE, pero GPSR", () => {
    const r = evaluateLabelling("distributor", ["textile"]);
    expect(r.findings[0]!.level).toBe("not_applicable");
    expect(r.findings.some((f) => f.title.includes("GPSR"))).toBe(true);
  });
  it("las cuatro herramientas están en el catálogo", () => {
    for (const s of ["evaluador-dac7", "evaluador-representante-fiscal", "calculadora-margen-marketplace", "evaluador-etiquetado-marcado-ce"]) expect(getTool(s), s).toBeDefined();
  });
});
