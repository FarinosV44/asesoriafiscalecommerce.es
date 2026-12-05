import { describe, expect, it } from "vitest";
import {
  estimateVat,
  VAT_ESTIMATE_REVIEW_STATUS,
  VAT_ESTIMATE_TEXT_EN,
  VAT_ESTIMATE_VERSION,
  type SalesAggregate,
  type VatEstimateInput,
} from "@/rules/vat-estimate";
import { VAT_RATES_CHECKED, VAT_RATES_REVIEW, vatRates } from "@/rules/vat-rates";
import { OSS_THRESHOLD_CENTS, ossThreshold } from "@/rules/status";
import { entity, sale } from "./status-fixtures";
import { reachable, rel } from "./import-graph";

/** Agregado B2C de ventas a distancia por defecto; cada prueba cambia solo lo que importa. */
const agg = (over: Partial<SalesAggregate> & Pick<SalesAggregate, "period" | "arrivalCountry" | "netCents">): SalesAggregate => ({
  source: "csv_generic",
  customer: "b2c",
  ...over,
});

const input = (over: Partial<VatEstimateInput> = {}): VatEstimateInput => ({
  today: "2026-12-05",
  establishmentCountry: "ES",
  aggregates: [],
  ...over,
});

const lineOf = (r: ReturnType<typeof estimateVat>, country: string, month: string) => r.lines.filter((l) => l.country === country && l.month === month);

describe("VAT_ESTIMATE_VERSION y estado de revisión", () => {
  it("la versión es una constante estable y sale en cada resultado", () => {
    expect(VAT_ESTIMATE_VERSION).toMatch(/^\d{4}\.\d{2}-v\d+$/);
    const r = estimateVat(input());
    expect(r.versions.estimate).toBe(VAT_ESTIMATE_VERSION);
    expect(r.versions.ratesChecked).toBe(VAT_RATES_CHECKED);
    expect(r.versions.ratesReview).toBe(VAT_RATES_REVIEW);
  });
  it("sigue pendiente de revisión jurídica (no se marca approved sin revisor)", () => {
    expect(VAT_ESTIMATE_REVIEW_STATUS).toBe("pending");
  });
  it("todo código de aviso tiene su texto en inglés", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "FR", netCents: 1000, vatCents: 5 })] }));
    for (const c of r.caveats) expect(VAT_ESTIMATE_TEXT_EN[c], c).toBeTruthy();
  });
});

describe("entrada vacía", () => {
  it("devuelve ceros, sin líneas, y siempre «estimación, no declaración»", () => {
    const r = estimateVat(input());
    expect(r.estimate).toBe(true);
    expect(r.lines).toEqual([]);
    expect(r.periods).toEqual([]);
    expect(r.byCountry).toEqual([]);
    expect(r.totals).toEqual({ baseCents: 0, vatCents: 0, vatComplete: true });
    expect(r.caveats).toContain("estimate_not_a_filing");
    expect(r.threshold.applicable).toBe(true);
    expect(r.threshold.thresholdCents).toBe(OSS_THRESHOLD_CENTS);
    expect(r.threshold.current.state).toBe("below");
  });
  it("con la tasa de revisión pendiente avisa de que los tipos no están contrastados", () => {
    expect(VAT_RATES_REVIEW).toBe("pending");
    expect(estimateVat(input()).caveats).toContain("rates_pending_review");
  });
});

describe("umbral de 10.000 EUR", () => {
  // 3.000 EUR al mes a Francia: acumulado 3.000, 6.000, 9.000, 12.000 → se supera en abril.
  const monthly = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05"].map((period) => agg({ period, arrivalCountry: "FR", netCents: 300_000 }));

  it("cruza a mitad de año: IVA de origen antes, IVA de destino desde el mes que lo supera", () => {
    const r = estimateVat(input({ aggregates: monthly }));
    const y = r.threshold.years.find((x) => x.year === 2026)!;
    expect(y.crossedInMonth).toBe(4);
    expect(y.destinationFromMonth).toBe(4);
    expect(y.previousYearExceeded).toBeNull(); // sin datos de 2025
    expect(y.crossBorderCents).toBe(1_500_000);

    // Enero a marzo: IVA de España al 21 % (origen), declarado en la autoliquidación española.
    const jan = lineOf(r, "ES", "2026-01");
    expect(jan).toHaveLength(1);
    expect(jan[0]).toMatchObject({ regime: "origin", ratePct: 21, baseCents: 300_000, vatCents: 63_000, vatSource: "estimated" });
    // Abril y mayo: IVA de Francia al 20 % (destino).
    const apr = lineOf(r, "FR", "2026-04");
    expect(apr[0]).toMatchObject({ regime: "destination", ratePct: 20, baseCents: 300_000, vatCents: 60_000 });
    expect(lineOf(r, "FR", "2026-05")[0].regime).toBe("destination");
    expect(r.caveats).toContain("crossing_month_not_split");
    expect(r.threshold.current.state).toBe("exceeded_current_year");
    expect(r.threshold.current.crossedInMonth).toBe(4);
    expect(r.hints.some((h) => h.year === 2026 && h.code === "oss_union_or_local_registration")).toBe(true);
  });

  it("exactamente 10.000,00 EUR no supera el umbral; 10.000,01 sí", () => {
    const at = estimateVat(input({ aggregates: [agg({ period: "2026-03", arrivalCountry: "DE", netCents: 1_000_000 })] }));
    expect(at.threshold.years[0].crossedInMonth).toBeNull();
    expect(at.lines[0].regime).toBe("origin");
    const over = estimateVat(input({ aggregates: [agg({ period: "2026-03", arrivalCountry: "DE", netCents: 1_000_001 })] }));
    expect(over.threshold.years[0].crossedInMonth).toBe(3);
    expect(over.lines[0].regime).toBe("destination");
  });

  it("cerca del umbral (80 % o más) se informa sin cambiar el régimen", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-02", arrivalCountry: "IT", netCents: 850_000 })] }));
    expect(r.threshold.current.state).toBe("near");
    expect(r.threshold.current.percent).toBe(85);
    expect(r.lines[0].regime).toBe("origin");
  });

  it("superado el año anterior: IVA de destino desde el 1 de enero", () => {
    const r = estimateVat(
      input({
        today: "2027-03-15",
        aggregates: [
          agg({ period: "2026-06", arrivalCountry: "FR", netCents: 1_200_000 }),
          agg({ period: "2027-01", arrivalCountry: "FR", netCents: 10_000 }),
        ],
      }),
    );
    const y27 = r.threshold.years.find((y) => y.year === 2027)!;
    expect(y27.previousYearExceeded).toBe(true);
    expect(y27.destinationFromMonth).toBe(1);
    expect(lineOf(r, "FR", "2027-01")[0].regime).toBe("destination");
    expect(r.threshold.current.state).toBe("exceeded_previous_year");
  });

  it("sin datos del año anterior lo supone no superado y lo avisa", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "FR", netCents: 100 })] }));
    expect(r.caveats).toContain("previous_year_missing");
    expect(r.threshold.years[0].previousYearExceeded).toBeNull();
  });

  it("los reembolsos (importes negativos) restan del acumulado", () => {
    const r = estimateVat(
      input({
        aggregates: [
          agg({ period: "2026-01", arrivalCountry: "FR", netCents: 1_100_000 }),
          agg({ period: "2026-02", arrivalCountry: "FR", netCents: -200_000 }),
        ],
      }),
    );
    // El acumulado supera el umbral en enero: se mantiene superado aunque febrero lo deje por debajo.
    expect(r.threshold.years[0].crossedInMonth).toBe(1);
    expect(lineOf(r, "FR", "2026-02")[0]).toMatchObject({ regime: "destination", baseCents: -200_000, vatCents: -40_000 });
  });

  it("el registro en OSS (régimen de destino) aplica el IVA de destino desde el primer mes y lo avisa", () => {
    const r = estimateVat(input({ ossRegistered: true, aggregates: [agg({ period: "2026-01", arrivalCountry: "FR", netCents: 100_000 })] }));
    expect(r.lines[0]).toMatchObject({ country: "FR", regime: "destination", vatCents: 20_000 });
    expect(r.caveats).toContain("oss_registration_date_unknown");
    expect(r.hints.some((h) => h.code === "oss_union_registered")).toBe(true);
  });

  it("no cuentan para el umbral las ventas nacionales, las B2B ni las de fuera de la UE", () => {
    const r = estimateVat(
      input({
        aggregates: [
          agg({ period: "2026-01", arrivalCountry: "ES", netCents: 5_000_000 }),
          agg({ period: "2026-01", arrivalCountry: "FR", netCents: 5_000_000, customer: "b2b" }),
          agg({ period: "2026-01", arrivalCountry: "US", netCents: 5_000_000 }),
        ],
      }),
    );
    expect(r.threshold.years.find((y) => y.year === 2026)?.crossBorderCents ?? 0).toBe(0);
    expect(r.threshold.current.state).toBe("below");
  });
});

describe("varios países", () => {
  it("agrupa por país de IVA, trimestre y régimen, y suma los totales", () => {
    const r = estimateVat(
      input({
        aggregates: [
          agg({ period: "2026-01", arrivalCountry: "FR", netCents: 700_000 }),
          agg({ period: "2026-02", arrivalCountry: "DE", netCents: 700_000 }), // acumulado 14.000: cruza en febrero
          agg({ period: "2026-03", arrivalCountry: "DE", netCents: 100_000 }),
          agg({ period: "2026-03", arrivalCountry: "ES", netCents: 200_000 }),
        ],
      }),
    );
    expect(r.threshold.years[0].crossedInMonth).toBe(2);
    const q = r.periods.filter((p) => p.period === "2026-Q1");
    const key = (c: string, g: string) => q.find((p) => p.country === c && p.regime === g);
    expect(key("ES", "origin")).toMatchObject({ baseCents: 700_000, vatCents: 147_000 }); // enero a Francia, IVA español
    expect(key("DE", "destination")).toMatchObject({ baseCents: 800_000, vatCents: 152_000 });
    expect(key("ES", "domestic")).toMatchObject({ baseCents: 200_000, vatCents: 42_000 });
    expect(r.totals).toEqual({ baseCents: 1_700_000, vatCents: 341_000, vatComplete: true });
    // Orden determinista: periodo, país, régimen.
    expect(q.map((p) => `${p.country}/${p.regime}`)).toEqual(["DE/destination", "ES/domestic", "ES/origin"]);
    expect(r.byCountry.map((c) => c.country)).toEqual(["DE", "ES"]);
  });

  it("Grecia se acepta como EL y se trata como GR (24 %)", () => {
    const r = estimateVat(input({ ossRegistered: true, aggregates: [agg({ period: "2026-01", arrivalCountry: "EL", netCents: 10_000 })] }));
    expect(r.lines[0]).toMatchObject({ country: "GR", ratePct: 24, vatCents: 2_400 });
  });

  it("cada país de la UE-27 de vat-rates.ts tiene tipo general en el resultado", () => {
    const rows = vatRates.map((c) => agg({ period: "2026-01", arrivalCountry: c.code, netCents: 10_000 }));
    const r = estimateVat(input({ establishmentCountry: "US", aggregates: rows }));
    expect(r.lines).toHaveLength(27);
    for (const c of vatRates) expect(r.lines.find((l) => l.country === c.code)?.ratePct, c.code).toBe(c.rate);
  });
});

describe("B2B y exclusiones", () => {
  it("excluye las ventas B2B transfronterizas y las cuenta aparte", () => {
    const r = estimateVat(
      input({
        aggregates: [
          agg({ period: "2026-01", arrivalCountry: "FR", netCents: 100_000, customer: "b2b" }),
          agg({ period: "2026-01", arrivalCountry: "FR", netCents: 50_000, scheme: "intra_eu_b2b" }),
          agg({ period: "2026-01", arrivalCountry: "FR", netCents: 20_000 }),
        ],
      }),
    );
    expect(r.excluded.b2b.cents).toBe(150_000);
    expect(r.excluded.b2b.rows).toBe(2);
    expect(r.totals.baseCents).toBe(20_000);
    expect(r.caveats).toContain("excluded_b2b");
  });

  it("la venta B2B nacional sí lleva IVA y entra como nacional", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "ES", netCents: 100_000, customer: "b2b" })] }));
    expect(r.lines[0]).toMatchObject({ country: "ES", regime: "domestic", vatCents: 21_000 });
    expect(r.excluded.b2b.rows).toBe(0);
  });

  it("excluye exportaciones, importaciones, traspasos de stock y servicios", () => {
    const r = estimateVat(
      input({
        aggregates: [
          agg({ period: "2026-01", arrivalCountry: "US", netCents: 1_000 }),
          agg({ period: "2026-01", arrivalCountry: "FR", netCents: 2_000, scheme: "export" }),
          agg({ period: "2026-01", arrivalCountry: "FR", netCents: 3_000, scheme: "import" }),
          agg({ period: "2026-01", arrivalCountry: "FR", netCents: 4_000, scheme: "stock_transfer" }),
          agg({ period: "2026-01", arrivalCountry: "FR", netCents: 5_000, supply: "services" }),
        ],
      }),
    );
    expect(r.lines).toEqual([]);
    expect(r.excluded.outsideEu.cents).toBe(3_000);
    expect(r.excluded.imports.cents).toBe(3_000);
    expect(r.excluded.stockTransfers.cents).toBe(4_000);
    expect(r.excluded.services.cents).toBe(5_000);
  });

  it("excluye por moneda distinta del EUR sin convertir", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "FR", netCents: 9_000_000, currency: "GBP" })] }));
    expect(r.lines).toEqual([]);
    expect(r.excluded.nonEur.rows).toBe(1);
    expect(r.threshold.current.state).toBe("below");
    expect(r.caveats).toContain("excluded_non_eur");
  });
});

describe("proveedor presunto del mercado", () => {
  it("excluye lo que el mercado cobra y declara (collectedBy marketplace o scheme deemed_supplier)", () => {
    const r = estimateVat(
      input({
        aggregates: [
          agg({ period: "2026-01", arrivalCountry: "FR", netCents: 2_000_000, source: "amazon_vtr", collectedBy: "marketplace" }),
          agg({ period: "2026-01", arrivalCountry: "DE", netCents: 1_000_000, source: "amazon_vtr", scheme: "deemed_supplier" }),
        ],
      }),
    );
    expect(r.lines).toEqual([]);
    expect(r.excluded.deemedSupplier.cents).toBe(3_000_000);
    expect(r.threshold.current.state).toBe("below"); // no suma para el umbral
    expect(r.caveats).toContain("excluded_deemed_supplier");
  });

  it("en Amazon con collectedBy desconocido, incluye pero avisa", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "FR", netCents: 10_000, source: "amazon_vtr" })] }));
    expect(r.lines).toHaveLength(1);
    expect(r.caveats).toContain("marketplace_deemed_supplier_unknown");
  });

  it("vendedor de fuera de la UE: aviso reforzado de que el mercado suele ser proveedor presunto", () => {
    const r = estimateVat(
      input({ establishmentCountry: "US", aggregates: [agg({ period: "2026-01", arrivalCountry: "FR", netCents: 10_000, source: "amazon_vtr" })] }),
    );
    expect(r.caveats).toContain("non_eu_marketplace_deemed_supplier_likely");
  });
});

describe("vendedor establecido fuera de la UE", () => {
  it("no hay umbral: IVA de destino desde el primer euro, con indicación de registro local o IOSS", () => {
    const r = estimateVat(input({ establishmentCountry: "US", aggregates: [agg({ period: "2026-01", arrivalCountry: "FR", netCents: 10_000 })] }));
    expect(r.threshold.applicable).toBe(false);
    expect(r.threshold.current.state).toBe("not_applicable");
    expect(r.lines[0]).toMatchObject({ country: "FR", regime: "destination", vatCents: 2_000 });
    expect(r.hints.some((h) => h.code === "non_eu_union_oss_or_local_registration")).toBe(true);
  });
  it("las ventas a su propio país (fuera de la UE) no cuentan como nacionales de la UE", () => {
    const r = estimateVat(input({ establishmentCountry: "US", aggregates: [agg({ period: "2026-01", arrivalCountry: "US", netCents: 10_000 })] }));
    expect(r.lines).toEqual([]);
    expect(r.excluded.outsideEu.cents).toBe(10_000);
  });
});

describe("stock en otro Estado miembro", () => {
  it("las ventas al país del stock son locales, con IVA de ese país desde el primer euro y fuera del umbral", () => {
    const r = estimateVat(input({ stockCountries: ["PL"], aggregates: [agg({ period: "2026-01", arrivalCountry: "PL", netCents: 5_000_000 })] }));
    expect(r.lines[0]).toMatchObject({ country: "PL", regime: "local_stock", ratePct: 23, vatCents: 1_150_000 });
    expect(r.threshold.current.state).toBe("below");
    expect(r.hints.some((h) => h.code === "local_registration_stock" && h.countries?.includes("PL"))).toBe(true);
    expect(r.caveats).toContain("stock_in_other_state_threshold_nuance");
  });
});

describe("tipo general y tipo reducido", () => {
  const sale = (over: Partial<SalesAggregate> = {}) => agg({ period: "2026-01", arrivalCountry: "FR", netCents: 100_000, ...over });

  it("sin categoría usa el tipo general", () => {
    const r = estimateVat(input({ ossRegistered: true, aggregates: [sale()] }));
    expect(r.lines[0]).toMatchObject({ rateKind: "standard", ratePct: 20, category: null, vatCents: 20_000 });
    expect(r.caveats).toContain("standard_rate_only");
  });

  it("con categoría y tipo reducido aportado por quien llama, usa el reducido", () => {
    const r = estimateVat(
      input({ ossRegistered: true, reducedRates: { FR: { books: 5.5 } }, aggregates: [sale({ goodsCategory: "books" }), sale({ netCents: 100_000 })] }),
    );
    const reduced = r.lines.find((l) => l.rateKind === "reduced")!;
    expect(reduced).toMatchObject({ category: "books", ratePct: 5.5, vatCents: 5_500 });
    const standard = r.lines.find((l) => l.rateKind === "standard")!;
    expect(standard).toMatchObject({ ratePct: 20, vatCents: 20_000 });
    expect(r.caveats).not.toContain("standard_rate_only");
  });

  it("categoría sin tipo conocido: tipo general y aviso, nunca un tipo inventado", () => {
    const r = estimateVat(input({ ossRegistered: true, aggregates: [sale({ goodsCategory: "books" })] }));
    expect(r.lines[0]).toMatchObject({ rateKind: "standard", ratePct: 20, category: null });
    expect(r.caveats).toContain("reduced_rate_unknown");
  });

  it("un tipo reducido no válido se ignora con aviso", () => {
    const r = estimateVat(input({ ossRegistered: true, reducedRates: { FR: { books: -3 } }, aggregates: [sale({ goodsCategory: "books" })] }));
    expect(r.lines[0].rateKind).toBe("standard");
    expect(r.caveats).toContain("reduced_rate_unknown");
  });

  it("la categoría «standard» es explícita y no avisa", () => {
    const r = estimateVat(input({ ossRegistered: true, aggregates: [sale({ goodsCategory: "standard" })] }));
    expect(r.lines[0].rateKind).toBe("standard");
    expect(r.caveats).not.toContain("reduced_rate_unknown");
  });
});

describe("redondeo", () => {
  const one = (netCents: number, country = "ES") => estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: country, netCents })] })).lines[0].vatCents;
  it("medio hacia arriba por línea (país, mes, régimen, tipo), en céntimos enteros", () => {
    expect(one(333)).toBe(70); // 69,93
    expect(one(250)).toBe(53); // 52,5
    expect(one(249)).toBe(52); // 52,29
    expect(one(1)).toBe(0); // 0,21
    expect(one(3)).toBe(1); // 0,63
  });
  it("los negativos redondean simétricos (reembolsos)", () => {
    expect(one(-250)).toBe(-53);
    expect(one(-249)).toBe(-52);
  });
  it("tipo con decimales: Finlandia 25,5 %", () => {
    const r = estimateVat(input({ ossRegistered: true, aggregates: [agg({ period: "2026-01", arrivalCountry: "FI", netCents: 10_001 })] }));
    expect(r.lines[0]).toMatchObject({ ratePct: 25.5, vatCents: 2_550 }); // 2550,255
  });
  it("las líneas se redondean antes de sumar: el total es la suma de líneas redondeadas", () => {
    const r = estimateVat(
      input({
        aggregates: [
          agg({ period: "2026-01", arrivalCountry: "ES", netCents: 250 }),
          agg({ period: "2026-02", arrivalCountry: "ES", netCents: 250 }),
        ],
      }),
    );
    expect(r.totals.vatCents).toBe(106); // 53 + 53, no 105
    expect(r.periods[0].vatCents).toBe(106);
  });
  it("importes enormes siguen siendo exactos (sin pérdida de precisión de coma flotante)", () => {
    expect(one(100_000_000_000)).toBe(21_000_000_000);
  });
});

describe("IVA informado por el mercado", () => {
  it("usa el IVA informado en lugar de recalcularlo y lo dice", () => {
    const r = estimateVat(
      input({ ossRegistered: true, aggregates: [agg({ period: "2026-01", arrivalCountry: "FR", netCents: 100_000, vatCents: 19_990, source: "amazon_vtr" })] }),
    );
    expect(r.lines[0]).toMatchObject({ vatCents: 19_990, vatSource: "reported" });
    expect(r.caveats).toContain("vat_reported_used");
  });
  it("mezcla: suma el informado y calcula el resto de filas sin IVA informado", () => {
    const r = estimateVat(
      input({
        ossRegistered: true,
        aggregates: [
          agg({ period: "2026-01", arrivalCountry: "FR", netCents: 100_000, vatCents: 19_990, source: "amazon_vtr" }),
          agg({ period: "2026-01", arrivalCountry: "FR", netCents: 50_000 }),
        ],
      }),
    );
    expect(r.lines[0]).toMatchObject({ baseCents: 150_000, vatCents: 29_990, vatSource: "mixed" });
  });
});

describe("países desconocidos y filas no válidas", () => {
  it("país no válido: se descarta con aviso y no entra en ningún total", () => {
    const r = estimateVat(
      input({
        aggregates: [
          agg({ period: "2026-01", arrivalCountry: "ZZ1", netCents: 1_000 }),
          agg({ period: "2026-01", arrivalCountry: "", netCents: 1_000 }),
          agg({ period: "2026-01", arrivalCountry: "EU", netCents: 1_000 }),
          agg({ period: "2026-01", arrivalCountry: "fr", netCents: 1_000 }),
        ],
      }),
    );
    expect(r.lines).toEqual([]);
    expect(r.excluded.invalid.rows).toBe(4);
    expect(r.caveats).toContain("invalid_rows_ignored");
  });
  it("país válido de fuera de la UE sin tipo conocido: va a «fuera de la UE»", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "BR", netCents: 1_000 }), agg({ period: "2026-01", arrivalCountry: "GB", netCents: 500 })] }));
    expect(r.excluded.outsideEu.cents).toBe(1_500);
    expect(r.lines).toEqual([]);
  });
  it("periodo mal formado, mes 13, importe no entero o no seguro: filas descartadas", () => {
    const bad = [
      agg({ period: "2026-13", arrivalCountry: "FR", netCents: 1 }),
      agg({ period: "2026-1", arrivalCountry: "FR", netCents: 1 }),
      agg({ period: "2026-01", arrivalCountry: "FR", netCents: 1.5 }),
      agg({ period: "2026-01", arrivalCountry: "FR", netCents: Number.MAX_SAFE_INTEGER + 2 }),
      agg({ period: "2026-01", arrivalCountry: "FR", netCents: Number.NaN }),
      agg({ period: "2026-01", arrivalCountry: "FR", netCents: 1, vatCents: 0.5 }),
    ];
    const r = estimateVat(input({ aggregates: bad }));
    expect(r.excluded.invalid.rows).toBe(6);
    expect(r.lines).toEqual([]);
  });
  it("filas de meses posteriores a hoy se ignoran con aviso", () => {
    const r = estimateVat(input({ today: "2026-03-10", aggregates: [agg({ period: "2026-03", arrivalCountry: "FR", netCents: 100 }), agg({ period: "2026-04", arrivalCountry: "FR", netCents: 100 })] }));
    expect(r.lines).toHaveLength(1);
    expect(r.caveats).toContain("future_rows_ignored");
  });
  it("Irlanda del Norte cuenta para el umbral pero no tiene tipo en el repositorio: IVA sin calcular y aviso", () => {
    const r = estimateVat(input({ ossRegistered: true, aggregates: [agg({ period: "2026-01", arrivalCountry: "XI", netCents: 100_000 })] }));
    expect(r.lines[0]).toMatchObject({ country: "XI", ratePct: null, vatCents: null, vatSource: "unavailable" });
    expect(r.totals.vatComplete).toBe(false);
    expect(r.caveats).toContain("rate_unavailable");
    expect(r.threshold.years[0].crossBorderCents).toBe(100_000);
  });
});

describe("validación de la entrada", () => {
  it("today no válido o país de establecimiento no válido: error explícito", () => {
    expect(() => estimateVat(input({ today: "2026-02-30" }))).toThrow(RangeError);
    expect(() => estimateVat(input({ today: "hoy" }))).toThrow(RangeError);
    expect(() => estimateVat(input({ establishmentCountry: "Spain" }))).toThrow(RangeError);
    expect(() => estimateVat(input({ establishmentCountry: "EU" }))).toThrow(RangeError);
  });
  it("no depende del reloj ni modifica la entrada, y es determinista", () => {
    const rows = Object.freeze([
      Object.freeze(agg({ period: "2026-01", arrivalCountry: "FR", netCents: 700_000 })),
      Object.freeze(agg({ period: "2026-02", arrivalCountry: "DE", netCents: 700_000 })),
    ]);
    const i = Object.freeze(input({ aggregates: rows }));
    const a = estimateVat(i);
    const b = estimateVat({ ...i, aggregates: [...rows].reverse() });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
  it("las filas de varios años se calculan año a año", () => {
    const r = estimateVat(
      input({
        today: "2027-06-01",
        aggregates: [agg({ period: "2026-12", arrivalCountry: "FR", netCents: 1_100_000 }), agg({ period: "2027-02", arrivalCountry: "FR", netCents: 100 })],
      }),
    );
    expect(r.threshold.years.map((y) => y.year)).toEqual([2026, 2027]);
    expect(r.threshold.current.year).toBe(2027);
  });
});

describe("tipo de cliente sin informar", () => {
  it("en Amazon o Shopify, cliente desconocido cuenta como B2C (prudente) y se avisa", () => {
    const r = estimateVat(input({ aggregates: [{ period: "2026-01", arrivalCountry: "FR", netCents: 10_000, source: "shopify_orders", customer: "unknown" }] }));
    expect(r.lines).toHaveLength(1);
    expect(r.caveats).toContain("customer_unknown_assumed_b2c");
  });
  it("en manual y CSV genérico (solo B2C por contrato) no se avisa", () => {
    const r = estimateVat(input({ aggregates: [{ period: "2026-01", arrivalCountry: "FR", netCents: 10_000, source: "manual" }] }));
    expect(r.caveats).not.toContain("customer_unknown_assumed_b2c");
  });
});

describe("revisión: año en curso sin filas, salida desde otro Estado y local", () => {
  it("superado el año anterior y sin filas este año: el estado y la indicación lo reflejan (P19)", () => {
    const r = estimateVat(input({ today: "2027-02-01", aggregates: [agg({ period: "2026-05", arrivalCountry: "FR", netCents: 2_000_000 })] }));
    expect(r.threshold.years.map((y) => y.year)).toEqual([2026, 2027]);
    const y27 = r.threshold.years.find((y) => y.year === 2027)!;
    expect(y27).toMatchObject({ previousYearExceeded: true, destinationFromMonth: 1, crossBorderCents: 0 });
    expect(r.threshold.current.state).toBe("exceeded_previous_year");
    expect(r.hints.some((h) => h.year === 2027 && h.code === "oss_union_or_local_registration")).toBe(true);
  });

  it("coincide con ossThreshold de status.ts en el estado del año en curso", () => {
    const cases: { rows: [number, number, string, number][]; today: string }[] = [
      { rows: [[2026, 5, "FR", 20_000]], today: "2027-02-01" },
      { rows: [[2026, 5, "FR", 9_000]], today: "2027-02-01" },
      { rows: [[2027, 1, "FR", 11_000]], today: "2027-06-15" },
      { rows: [[2027, 1, "FR", 8_500]], today: "2027-06-15" },
      { rows: [[2027, 1, "FR", 1_000]], today: "2027-06-15" },
      { rows: [], today: "2027-06-15" },
    ];
    for (const c of cases) {
      const st = ossThreshold({ entity: entity("ES"), registrations: [], sales: c.rows.map((x) => sale(x[0], x[1], x[2], x[3])), today: c.today });
      const mine = estimateVat(
        input({ today: c.today, aggregates: c.rows.map((x) => agg({ period: `${x[0]}-${String(x[1]).padStart(2, "0")}`, arrivalCountry: x[2], netCents: x[3] * 100 })) }),
      );
      expect(mine.threshold.current.state, JSON.stringify(c)).toBe(st.state);
    }
  });

  it("venta al país donde se sirve desde stock propio (scheme domestic, salida = llegada) es local aunque no se declare stockCountries (P1)", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-01", departureCountry: "DE", arrivalCountry: "DE", source: "amazon_vtr", scheme: "domestic", collectedBy: "seller", netCents: 2_000_000 })] }));
    expect(r.lines[0]).toMatchObject({ country: "DE", regime: "local_stock", ratePct: 19, vatCents: 380_000 });
    expect(r.threshold.years[0].crossBorderCents).toBe(0);
    expect(r.threshold.years[0].crossedInMonth).toBeNull();
  });

  it("scheme domestic con salida y llegada en FR: local en FR al 20 %, fuera del umbral (P17)", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-01", departureCountry: "FR", arrivalCountry: "FR", source: "amazon_vtr", scheme: "domestic", netCents: 100_000 })] }));
    expect(r.lines[0]).toMatchObject({ country: "FR", regime: "local_stock", vatCents: 20_000 });
  });

  it("venta a distancia desde otro Estado: el límite no se aplica ese año (art. 73 LIVA), destino desde enero y sin sumar al umbral (P2)", () => {
    const r = estimateVat(
      input({
        stockCountries: ["DE"],
        aggregates: [
          agg({ period: "2026-03", departureCountry: "DE", arrivalCountry: "FR", source: "amazon_vtr", scheme: "intra_eu_b2c_distance", collectedBy: "seller", netCents: 500_000 }),
          agg({ period: "2026-01", departureCountry: "ES", arrivalCountry: "IT", source: "amazon_vtr", scheme: "intra_eu_b2c_distance", collectedBy: "seller", netCents: 100_000 }),
        ],
      }),
    );
    const y = r.threshold.years.find((x) => x.year === 2026)!;
    expect(y).toMatchObject({ applicable: false, destinationFromMonth: 1 });
    expect(y.crossBorderCents).toBe(600_000); // el total de ventas a distancia cuenta salga de donde salga
    expect(lineOf(r, "FR", "2026-03")[0]).toMatchObject({ regime: "destination", vatCents: 100_000 });
    expect(lineOf(r, "IT", "2026-01")[0]).toMatchObject({ regime: "destination", ratePct: 22 }); // también enero, aunque salga de ES
    expect(r.threshold.current.state).toBe("not_applicable");
    expect(r.caveats).toContain("threshold_not_applicable_foreign_dispatch");
    expect(r.caveats).not.toContain("crossing_month_not_split");
  });

  it("salida desde cualquier Estado de la UE suma al total del umbral (art. 59 quater, art. 73.Uno LIVA)", () => {
    const r = estimateVat(
      input({
        aggregates: [
          agg({ period: "2026-01", departureCountry: "DE", arrivalCountry: "FR", netCents: 600_000 }),
          agg({ period: "2026-02", departureCountry: "ES", arrivalCountry: "IT", netCents: 600_000 }),
        ],
      }),
    );
    expect(r.threshold.years[0]).toMatchObject({ crossBorderCents: 1_200_000, crossedInMonth: 2, applicable: false, destinationFromMonth: 1 });
  });

  it("N1: la superación del año anterior con ventas desde otro Estado se arrastra al año siguiente aunque este salga de ES", () => {
    const r = estimateVat(
      input({
        today: "2027-06-01",
        aggregates: [
          agg({ period: "2026-03", departureCountry: "DE", arrivalCountry: "FR", netCents: 5_000_000 }),
          agg({ period: "2027-02", departureCountry: "ES", arrivalCountry: "FR", netCents: 1_000 }),
        ],
      }),
    );
    const y27 = r.threshold.years.find((y) => y.year === 2027)!;
    expect(y27).toMatchObject({ previousYearExceeded: true, destinationFromMonth: 1, applicable: true });
    expect(lineOf(r, "FR", "2027-02")[0].regime).toBe("destination");
    expect(r.threshold.current.state).toBe("exceeded_previous_year");
  });

  it("venta desde otro Estado hacia el propio país: no suma al total (art. 59 quater: solo bienes a otro Estado), pero sí apaga el límite ese año (pregunta abierta)", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-01", departureCountry: "DE", arrivalCountry: "ES", scheme: "intra_eu_b2c_distance", netCents: 10_000 })] }));
    expect(r.threshold.years[0]).toMatchObject({ crossBorderCents: 0, applicable: false });
  });

  it("salida desde el país de establecimiento o sin informar sí suma al umbral", () => {
    const r = estimateVat(
      input({
        aggregates: [
          agg({ period: "2026-01", departureCountry: "ES", arrivalCountry: "FR", netCents: 600_000 }),
          agg({ period: "2026-01", arrivalCountry: "DE", netCents: 600_000 }),
        ],
      }),
    );
    expect(r.threshold.years[0]).toMatchObject({ crossBorderCents: 1_200_000, crossedInMonth: 1, applicable: true });
  });

  it("salida desde otro Estado hacia el propio país: nacional al 21 % y el límite no se aplica (P3)", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-01", departureCountry: "DE", arrivalCountry: "ES", scheme: "intra_eu_b2c_distance", netCents: 100_000 })] }));
    expect(r.lines[0]).toMatchObject({ country: "ES", regime: "domestic", vatCents: 21_000 });
    expect(r.threshold.years[0].applicable).toBe(false);
  });

  it("salida fuera de la UE con llegada en la UE es una importación y se excluye", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-01", departureCountry: "CN", arrivalCountry: "FR", netCents: 5_000 })] }));
    expect(r.lines).toEqual([]);
    expect(r.excluded.imports.cents).toBe(5_000);
  });

  it("el stock declarado sigue valiendo como respaldo cuando no hay país de salida, y no si el scheme dice venta a distancia", () => {
    const local = estimateVat(input({ stockCountries: ["PL"], aggregates: [agg({ period: "2026-01", arrivalCountry: "PL", netCents: 1_000 })] }));
    expect(local.lines[0].regime).toBe("local_stock");
    const dist = estimateVat(input({ stockCountries: ["PL"], aggregates: [agg({ period: "2026-01", arrivalCountry: "PL", scheme: "intra_eu_b2c_distance", netCents: 1_000 })] }));
    expect(dist.lines[0].regime).toBe("origin");
  });

  it("el aviso de stock cita la regla del art. 73 LIVA", () => {
    expect(VAT_ESTIMATE_TEXT_EN.stock_in_other_state_threshold_nuance).toMatch(/art\. 73/);
    expect(VAT_ESTIMATE_TEXT_EN.stock_in_other_state_threshold_nuance).toMatch(/even partly/);
  });
});

describe("revisión: servicios TBE, Mónaco, monedas y avisos", () => {
  it("los servicios TBE a consumidores de la UE suman al umbral junto con los bienes, sin estimar su IVA (art. 59 quater)", () => {
    const r = estimateVat(
      input({
        aggregates: [
          agg({ period: "2026-02", arrivalCountry: "FR", supply: "tbe_services", netCents: 1_100_000 }),
          agg({ period: "2026-03", arrivalCountry: "DE", netCents: 10_000 }),
        ],
      }),
    );
    expect(r.threshold.years[0]).toMatchObject({ crossedInMonth: 2, crossBorderCents: 1_110_000 });
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]).toMatchObject({ country: "DE", regime: "destination" });
    expect(r.excluded.tbeServices).toEqual({ rows: 1, cents: 1_100_000 });
    expect(r.caveats).toContain("tbe_services_counted_not_estimated");
  });

  it("otros servicios no se estiman ni cuentan, y el aviso no repite que solo los TBE siguen reglas de destino", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "FR", supply: "services", netCents: 5_000_000 })] }));
    expect(r.threshold.years[0].crossBorderCents).toBe(0);
    expect(r.excluded.services.cents).toBe(5_000_000);
    expect(VAT_ESTIMATE_TEXT_EN.excluded_services).not.toMatch(/only electronic/i);
  });

  it("TBE B2B se excluye como B2B", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "FR", supply: "tbe_services", customer: "b2b", netCents: 5_000_000 })] }));
    expect(r.excluded.b2b.cents).toBe(5_000_000);
    expect(r.threshold.years[0].crossBorderCents).toBe(0);
  });

  it("Mónaco cuenta como Francia, como en status.ts (P4)", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "MC", netCents: 1_200_000 })] }));
    expect(r.threshold.years[0].crossBorderCents).toBe(1_200_000);
    expect(r.lines[0]).toMatchObject({ country: "FR", regime: "destination", ratePct: 20 });
  });

  it("un año del que solo hay filas en otra moneda no cuenta como año con datos (P7), y se avisa de que el umbral puede estar infravalorado", () => {
    const r = estimateVat(
      input({
        aggregates: [
          agg({ period: "2025-05", arrivalCountry: "FR", netCents: 2_000_000, currency: "GBP" }),
          agg({ period: "2026-01", arrivalCountry: "FR", netCents: 1_000 }),
        ],
      }),
    );
    expect(r.threshold.years.find((y) => y.year === 2025)).toBeUndefined();
    expect(r.threshold.years.find((y) => y.year === 2026)!.previousYearExceeded).toBeNull();
    expect(r.caveats).toContain("threshold_may_be_understated");
    expect(r.caveats).toContain("previous_year_missing");
  });

  it("el aviso de cliente desconocido solo sale con customer === 'unknown' explícito", () => {
    const r = estimateVat(input({ aggregates: [{ period: "2026-01", arrivalCountry: "FR", netCents: 10_000, source: "amazon_vtr" }] }));
    expect(r.caveats).not.toContain("customer_unknown_assumed_b2c");
  });

  it("stockCountries no válidos (minúsculas, fuera de la UE) se ignoran con aviso (P14)", () => {
    const r = estimateVat(input({ stockCountries: ["EL", "pl", "US"], aggregates: [agg({ period: "2026-01", arrivalCountry: "PL", netCents: 1_000 }), agg({ period: "2026-01", arrivalCountry: "GR", netCents: 1_000 })] }));
    expect(r.caveats).toContain("invalid_stock_countries_ignored");
    expect(r.lines.find((l) => l.country === "GR")!.regime).toBe("local_stock"); // EL se acepta
    expect(r.lines.find((l) => l.regime === "origin")).toBeDefined(); // PL (minúscula, no válido) no es stock: venta a distancia, IVA de origen
    expect(r.lines.some((l) => l.country === "PL")).toBe(false);
    const ok = estimateVat(input({ stockCountries: ["DE", "ES"], aggregates: [] }));
    expect(ok.caveats).not.toContain("invalid_stock_countries_ignored");
  });

  it("IVA informado que no concuerda con el régimen de la línea se marca (origen al 21 % frente a lo informado al 19 %)", () => {
    const row = (vat: number) => agg({ period: "2026-01", arrivalCountry: "DE", source: "amazon_vtr", collectedBy: "seller", netCents: 100_000, vatCents: vat });
    const bad = estimateVat(input({ aggregates: [row(19_000)] }));
    expect(bad.lines[0]).toMatchObject({ regime: "origin", vatSource: "reported", reportedVatMismatch: true });
    expect(bad.caveats).toContain("reported_vat_differs_from_regime");
    const good = estimateVat(input({ aggregates: [row(21_000)] }));
    expect(good.lines[0].reportedVatMismatch).toBe(false);
    expect(good.caveats).not.toContain("reported_vat_differs_from_regime");
  });

  it("avisa de las ventas a ES (Canarias, Ceuta y Melilla deben salir de ES antes) y de un establecimiento en XI", () => {
    expect(estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "ES", netCents: 1_000 })] })).caveats).toContain("spain_special_territories");
    expect(estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "FR", netCents: 1_000 })] })).caveats).not.toContain("spain_special_territories");
    expect(estimateVat(input({ establishmentCountry: "XI" })).caveats).toContain("northern_ireland_establishment_unverified");
  });

  it("textos: vendedor fuera de la UE sin umbral, proveedor presunto sin «usually», OSS de la Unión para ventas a distancia", () => {
    expect(VAT_ESTIMATE_TEXT_EN.non_eu_union_oss_or_local_registration).toMatch(/^For sellers established outside the EU, there is no threshold/);
    expect(VAT_ESTIMATE_TEXT_EN.non_eu_union_oss_or_local_registration).toMatch(/Union OSS/);
    expect(VAT_ESTIMATE_TEXT_EN.non_eu_union_oss_or_local_registration).toMatch(/IOSS.*imports/);
    expect(VAT_ESTIMATE_TEXT_EN.non_eu_marketplace_deemed_supplier_likely).not.toMatch(/usually/);
    expect(VAT_ESTIMATE_TEXT_EN.excluded_deemed_supplier).toMatch(/may still/);
  });

  it("el vendedor de fuera de la UE con mercado desconocido ve el aviso de proveedor presunto obligatorio", () => {
    const r = estimateVat(input({ establishmentCountry: "US", aggregates: [agg({ period: "2026-01", arrivalCountry: "FR", netCents: 10_000, source: "amazon_vtr" })] }));
    expect(r.caveats).toContain("non_eu_marketplace_deemed_supplier_likely");
  });
});

describe("re-revisión (v3): motivo de no aplicable, B2B local, TBE, indicaciones y proveedor presunto probable", () => {
  it("current.reason distingue vendedor de fuera de la UE de salida desde otro Estado", () => {
    const nonEu = estimateVat(input({ establishmentCountry: "US" }));
    expect(nonEu.threshold.current).toMatchObject({ state: "not_applicable", reason: "non_eu" });
    const foreign = estimateVat(input({ aggregates: [agg({ period: "2026-01", departureCountry: "DE", arrivalCountry: "FR", netCents: 1_000 })] }));
    expect(foreign.threshold.current).toMatchObject({ state: "not_applicable", reason: "foreign_dispatch" });
    const normal = estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "FR", netCents: 1_000 })] }));
    expect(normal.threshold.current.reason).toBeNull();
  });

  it("el texto de la indicación de OSS cubre «superado» y «no aplicable»", () => {
    expect(VAT_ESTIMATE_TEXT_EN.oss_union_or_local_registration).toMatch(/Destination VAT applies \(threshold exceeded or not applicable\)/);
  });

  it("B2B local desde un país con stock: se incluye y avisa de la posible inversión del sujeto pasivo", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-01", departureCountry: "FR", arrivalCountry: "FR", customer: "b2b", netCents: 100_000 })] }));
    expect(r.lines[0]).toMatchObject({ country: "FR", regime: "local_stock", vatCents: 20_000 });
    expect(r.caveats).toContain("b2b_local_reverse_charge_possible");
    const dom = estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "ES", customer: "b2b", netCents: 100_000 })] }));
    expect(dom.caveats).not.toContain("b2b_local_reverse_charge_possible");
  });

  it("TBE a Irlanda del Norte no cuenta (el Marco de Windsor solo cubre bienes): fuera de la UE", () => {
    const r = estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "XI", supply: "tbe_services", netCents: 1_100_000 })] }));
    expect(r.threshold.years[0].crossBorderCents).toBe(0);
    expect(r.excluded.outsideEu.cents).toBe(1_100_000);
    expect(r.excluded.tbeServices.rows).toBe(0);
  });

  it("TBE de un vendedor de fuera de la UE: aviso sin hablar del umbral", () => {
    const r = estimateVat(input({ establishmentCountry: "US", aggregates: [agg({ period: "2026-01", arrivalCountry: "FR", supply: "tbe_services", netCents: 600_000 })] }));
    expect(r.caveats).toContain("tbe_services_not_estimated");
    expect(r.caveats).not.toContain("tbe_services_counted_not_estimated");
    expect(VAT_ESTIMATE_TEXT_EN.tbe_services_not_estimated).not.toMatch(/threshold/i);
  });

  it("no se emite «por debajo del umbral, IVA de origen» si no hay ventas a distancia", () => {
    expect(estimateVat(input()).hints.some((h) => h.code === "below_threshold_origin_vat")).toBe(false);
    const dom = estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "ES", netCents: 100 })] }));
    expect(dom.hints.some((h) => h.code === "below_threshold_origin_vat")).toBe(false);
    const dist = estimateVat(input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "FR", netCents: 100 })] }));
    expect(dist.hints.some((h) => h.code === "below_threshold_origin_vat" && h.year === 2026)).toBe(true);
  });

  it("vendedor de fuera de la UE con el cobrador sin informar en el mercado: proveedor presunto probable, fuera del total", () => {
    const r = estimateVat(
      input({
        establishmentCountry: "CN",
        aggregates: [
          agg({ period: "2026-01", departureCountry: "DE", arrivalCountry: "FR", source: "amazon_vtr", netCents: 100_000 }),
          agg({ period: "2026-01", departureCountry: "DE", arrivalCountry: "FR", source: "amazon_vtr", collectedBy: "seller", netCents: 50_000 }),
        ],
      }),
    );
    expect(r.excluded.likelyDeemedSupplier).toEqual({ rows: 1, cents: 100_000 });
    expect(r.totals.baseCents).toBe(50_000);
    expect(r.caveats).toContain("non_eu_marketplace_deemed_supplier_likely");
    expect(r.caveats).not.toContain("marketplace_deemed_supplier_unknown");
    expect(VAT_ESTIMATE_TEXT_EN.non_eu_marketplace_deemed_supplier_likely).toMatch(/art\. 14a\(2\)/);
  });

  it("D2: proveedor presunto probable solo para B2C; la B2B local de un vendedor de fuera de la UE se queda en la estimación con su aviso", () => {
    const r = estimateVat(
      input({
        establishmentCountry: "CN",
        aggregates: [agg({ period: "2026-01", departureCountry: "DE", arrivalCountry: "DE", source: "amazon_vtr", customer: "b2b", netCents: 100_000 })],
      }),
    );
    expect(r.excluded.likelyDeemedSupplier.rows).toBe(0);
    expect(r.lines[0]).toMatchObject({ country: "DE", regime: "local_stock", vatCents: 19_000 });
    expect(r.caveats).toContain("b2b_local_reverse_charge_possible");
    expect(r.caveats).not.toContain("non_eu_marketplace_deemed_supplier_likely");
  });

  it("D2: una fila B2C excluida como proveedor presunto probable no activa el aviso de B2B local", () => {
    const r = estimateVat(
      input({
        establishmentCountry: "CN",
        aggregates: [agg({ period: "2026-01", departureCountry: "DE", arrivalCountry: "DE", source: "amazon_vtr", netCents: 100_000 })],
      }),
    );
    expect(r.excluded.likelyDeemedSupplier.rows).toBe(1);
    expect(r.caveats).not.toContain("b2b_local_reverse_charge_possible");
  });

  it("límite conocido de la comprobación del IVA informado: mismo tipo en otro país no se detecta", () => {
    const r = estimateVat(
      input({ aggregates: [agg({ period: "2026-01", arrivalCountry: "NL", source: "amazon_vtr", collectedBy: "seller", netCents: 100_000, vatCents: 21_000 })] }),
    );
    expect(r.lines[0]).toMatchObject({ regime: "origin", reportedVatMismatch: false }); // 21 % de NL = 21 % de ES: no distinguible
  });
});

describe("módulo puro", () => {
  it("no alcanza React, Next, Supabase ni el servidor", () => {
    const names = rel(reachable("rules/vat-estimate.ts"));
    expect(names).toContain("rules/vat-estimate.ts");
    expect(names).toContain("rules/vat-rates.ts");
    for (const f of names) {
      expect(f, f).not.toMatch(/^(app|components|server|lib\/supabase|hooks)\//);
      expect(f, f).not.toMatch(/\.tsx$/);
    }
  });
});
