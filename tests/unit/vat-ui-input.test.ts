import { describe, expect, it } from "vitest";
import { aggregatesFromOssSales, parseOssChoice, parseVatParams, parseYear, vatHref } from "@/lib/app/vat-input";
import { availableYears, buildVatYearView, formatRate, quarterLabel } from "@/lib/app/vat-view";
import { computeVat, stockCountriesOf } from "@/server/vat/core";

const sale = (year: number, month: number | null, country: string, cents: number, source: "manual" | "csv_generic" = "manual") => ({ year, month, destination_country: country, net_amount_cents: cents, source });
const TODAY = "2026-12-06";

/** Vendedor alemán: enero 5.000 € a FR (por debajo del umbral), febrero 7.000 € a FR y 1.000 € a IT (el acumulado pasa de 10.000 €), mayo 2.000 € a NL; diciembre de 2025, 1.000 € a ES. */
const SALES = [sale(2026, 1, "FR", 500_000), sale(2026, 2, "FR", 700_000), sale(2026, 2, "IT", 100_000), sale(2026, 5, "NL", 200_000), sale(2025, 12, "ES", 100_000)];

describe("parámetros de la URL", () => {
  it("`?oss=` solo admite auto, yes y no; lo demás es auto", () => {
    expect(parseOssChoice("yes")).toBe("yes");
    expect(parseOssChoice("no")).toBe("no");
    expect(parseOssChoice("auto")).toBe("auto");
    for (const bad of [undefined, "", "YES", "true", "1", "yes ", ["x"]]) expect(parseOssChoice(bad as never)).toBe("auto");
    expect(parseOssChoice(["no", "yes"])).toBe("no");
  });

  it("`?year=` solo vale si es de los que se pueden elegir; si no, el de por defecto", () => {
    expect(parseYear("2025", [2026, 2025], 2026)).toBe(2025);
    for (const bad of ["2024", "20255", "2025.0", "-2025", "abc", "", undefined, "2025 OR 1=1"]) expect(parseYear(bad as never, [2026, 2025], 2026)).toBe(2026);
  });

  it("año por defecto: el de hoy si se puede elegir, y si no el más reciente", () => {
    expect(parseVatParams({}, [2026, 2025], 2026)).toEqual({ year: 2026, oss: "auto" });
    expect(parseVatParams({ year: "2025", oss: "yes" }, [2026, 2025], 2026)).toEqual({ year: 2025, oss: "yes" });
    expect(parseVatParams({}, [2025], 2026).year).toBe(2025);
  });

  it("vatHref no ensucia la URL con los valores por defecto", () => {
    expect(vatHref({})).toBe("/app/iva/");
    expect(vatHref({ year: 2026, oss: "auto" })).toBe("/app/iva/?year=2026");
    expect(vatHref({ year: 2025, oss: "no" })).toBe("/app/iva/?year=2025&oss=no");
  });
});

describe("filas de oss_sales → agregados del módulo", () => {
  it("pasa mes, país, origen e importe tal cual: bienes a consumidores, sin país de salida", () => {
    const r = aggregatesFromOssSales([sale(2026, 3, "FR", 12345, "csv_generic")]);
    expect(r.aggregates).toEqual([{ period: "2026-03", arrivalCountry: "FR", source: "csv_generic", customer: "b2c", supply: "goods", netCents: 12345 }]);
    expect(r).toMatchObject({ annualRows: 0, unreadableRows: 0, overlappingSources: false });
  });

  it("los totales anuales no entran (no tienen mes) y se cuentan; las filas ilegibles se cuentan y se descartan", () => {
    const r = aggregatesFromOssSales([
      sale(2026, null, "FR", 100),
      sale(2026, 13, "FR", 100),
      sale(2026, 1, "fr", 100),
      sale(2026, 1, "FR", -5),
      sale(2026, 1, "FR", 1.5),
      sale(1999, 1, "FR", 100),
      { year: 2026, month: 1, destination_country: "FR", net_amount_cents: 100, source: "amazon_vtr" },
      null,
      "x",
      sale(2026, 1, "DE", 700),
    ]);
    expect(r.aggregates).toHaveLength(1);
    expect(r.annualRows).toBe(1);
    expect(r.unreadableRows).toBe(8);
  });

  it("una entrada que no es una lista no rompe nada", () => {
    expect(aggregatesFromOssSales(null).aggregates).toEqual([]);
    expect(aggregatesFromOssSales({}).aggregates).toEqual([]);
  });

  it("avisa cuando el mismo mes y país tiene importes manuales y de archivo", () => {
    expect(aggregatesFromOssSales([sale(2026, 1, "FR", 1), sale(2026, 1, "FR", 1, "csv_generic")]).overlappingSources).toBe(true);
    expect(aggregatesFromOssSales([sale(2026, 1, "FR", 1), sale(2026, 2, "FR", 1, "csv_generic")]).overlappingSources).toBe(false);
  });
});

describe("stock y registro OSS que se pasan al módulo", () => {
  it("solo países de la UE distintos del de establecimiento; OTHER_EU, GB y los códigos raros no cuentan; EL es GR", () => {
    expect(stockCountriesOf(["ES", "PL", "OTHER_EU", "GB", "XX", "EL", "PL"], "ES")).toEqual(["GR", "PL"]);
    expect(stockCountriesOf(null, "DE")).toEqual([]);
  });

  it("`auto` aplica el OSS solo si hay un registro de la Unión concedido; los pendientes no cuentan; sí y no mandan sobre los registros", () => {
    const base = { today: TODAY, establishmentCountry: "DE", ossSales: SALES, stockMarkets: [] as string[] };
    const granted = [{ kind: "oss_union" as const, status: "granted" as const }];
    const pending = [{ kind: "oss_union" as const, status: "in_progress" as const }, { kind: "oss_non_union" as const, status: "granted" as const }, { kind: "vat" as const, status: "granted" as const }];
    expect(computeVat({ ...base, registrations: granted, oss: "auto" }).ossApplied).toBe(true);
    expect(computeVat({ ...base, registrations: pending, oss: "auto" }).ossApplied).toBe(false);
    expect(computeVat({ ...base, registrations: pending, oss: "yes" }).ossApplied).toBe(true);
    expect(computeVat({ ...base, registrations: granted, oss: "no" }).ossApplied).toBe(false);
    expect(computeVat({ ...base, registrations: granted, oss: "no" }).ossFromRegistrations).toBe(true);
  });
});

describe("estimación de un año (vendedor alemán, módulo VATEST)", () => {
  const core = computeVat({ today: TODAY, establishmentCountry: "DE", ossSales: SALES, registrations: [], stockMarkets: [], oss: "auto" });

  it("los años elegibles salen del módulo, del más reciente al más antiguo, e incluyen el actual", () => {
    expect(core.years).toEqual([2026, 2025]);
    expect(availableYears(core.estimate)).toEqual([2026, 2025]);
  });

  it("2026: base, tipo del país y IVA por trimestre y país; enero en origen con el tipo alemán y el mes del cruce entero en destino", () => {
    const v = buildVatYearView(core.estimate, 2026, "en");
    const row = (q: string, country: string) => v.quarters.find((r) => r.quarter === q && r.country === country)!;
    expect(row("2026-Q1", "DE")).toMatchObject({ regime: "origin", ratePcts: [19], baseCents: 500_000, vatCents: 95_000 });
    expect(row("2026-Q1", "FR")).toMatchObject({ regime: "destination", ratePcts: [20], baseCents: 700_000, vatCents: 140_000 });
    expect(row("2026-Q1", "IT")).toMatchObject({ regime: "destination", ratePcts: [22], baseCents: 100_000, vatCents: 22_000 });
    expect(row("2026-Q2", "NL")).toMatchObject({ regime: "destination", ratePcts: [21], baseCents: 200_000, vatCents: 42_000 });
    expect(v.quarters).toHaveLength(4);
    expect(v.totals).toEqual({ baseCents: 1_500_000, vatCents: 299_000, vatComplete: true });
    expect(v.quarterTotals.map((t) => [t.quarter, t.baseCents, t.vatCents])).toEqual([["2026-Q1", 1_300_000, 257_000], ["2026-Q2", 200_000, 42_000]]);
  });

  it("los países de un año suman sus trimestres y no mezclan años; DE queda como origen", () => {
    const v = buildVatYearView(core.estimate, 2026, "en");
    expect(v.countries.map((c) => c.country).sort()).toEqual(["DE", "FR", "IT", "NL"]);
    expect(v.countries.reduce((n, c) => n + c.baseCents, 0)).toBe(v.totals.baseCents);
    expect(v.countries.find((c) => c.country === "DE")!.regimes).toEqual(["origin"]);
    const prev = buildVatYearView(core.estimate, 2025, "en");
    expect(prev.countries.map((c) => c.country)).toEqual(["DE"]);
    expect(prev.totals).toEqual({ baseCents: 100_000, vatCents: 19_000, vatComplete: true });
  });

  it("orden por nombre del país en cada idioma", () => {
    // En inglés: France, Germany, Italy, Netherlands. En español: Alemania, Francia, Italia, Países Bajos.
    expect(buildVatYearView(core.estimate, 2026, "en").countries.map((c) => c.country)).toEqual(["FR", "DE", "IT", "NL"]);
    expect(buildVatYearView(core.estimate, 2026, "es").countries.map((c) => c.country)).toEqual(["DE", "FR", "IT", "NL"]);
  });

  it("el umbral del año sale del módulo: superado en febrero, destino desde febrero", () => {
    const v = buildVatYearView(core.estimate, 2026, "en");
    expect(v.threshold).toMatchObject({ year: 2026, applicable: true, crossBorderCents: 1_500_000, crossedInMonth: 2, destinationFromMonth: 2 });
    expect(core.estimate.threshold.current).toMatchObject({ year: 2026, state: "exceeded_current_year", crossedInMonth: 2 });
  });

  it("con OSS supuesto, todo el año va a destino desde enero (el módulo lo dice, la pantalla no recalcula)", () => {
    const oss = computeVat({ today: TODAY, establishmentCountry: "DE", ossSales: SALES, registrations: [], stockMarkets: [], oss: "yes" });
    const v = buildVatYearView(oss.estimate, 2026, "en");
    expect(v.quarters.find((r) => r.country === "FR" && r.quarter === "2026-Q1")!.baseCents).toBe(1_200_000);
    expect(v.quarters.some((r) => r.regime === "origin")).toBe(false);
    expect(oss.estimate.caveats).toContain("oss_registration_date_unknown");
  });

  it("un año sin ventas da una vista vacía, no un error", () => {
    const v = buildVatYearView(core.estimate, 2024, "en");
    expect(v).toMatchObject({ hasSales: false, countries: [], quarters: [], totals: { baseCents: 0, vatCents: 0, vatComplete: true }, threshold: null });
  });

  it("sin ventas con mes, la estimación existe y el año en curso figura", () => {
    const none = computeVat({ today: TODAY, establishmentCountry: "ES", ossSales: [sale(2026, null, "FR", 100)], registrations: [], stockMarkets: null, oss: "auto" });
    expect(none.aggregation.aggregates).toEqual([]);
    expect(none.aggregation.annualRows).toBe(1);
    expect(none.years).toEqual([2026]);
    expect(none.profileComplete).toBe(false);
  });

  it("vendedor de fuera de la UE: sin umbral y todo en destino", () => {
    const us = computeVat({ today: TODAY, establishmentCountry: "US", ossSales: [sale(2026, 3, "DE", 100_000)], registrations: [], stockMarkets: [], oss: "auto" });
    expect(us.estimate.threshold.applicable).toBe(false);
    // Sin umbral el módulo solo resume el año en curso, pero el año de la venta tiene que poder elegirse.
    const prev = computeVat({ today: TODAY, establishmentCountry: "US", ossSales: [sale(2025, 3, "DE", 100_000), sale(2026, 3, "DE", 100_000)], registrations: [], stockMarkets: [], oss: "auto" });
    expect(prev.years).toEqual([2026, 2025]);
    const v = buildVatYearView(us.estimate, 2026, "en");
    expect(v.quarters).toHaveLength(1);
    expect(v.quarters[0]).toMatchObject({ country: "DE", regime: "destination", vatCents: 19_000 });
  });

  it("país con tipo sin lista (Irlanda del Norte): IVA no calculable, y la vista lo dice", () => {
    const xi = computeVat({ today: TODAY, establishmentCountry: "DE", ossSales: [sale(2026, 3, "XI", 100_000)], registrations: [], stockMarkets: [], oss: "yes" });
    const v = buildVatYearView(xi.estimate, 2026, "en");
    expect(v.totals.vatComplete).toBe(false);
    expect(v.quarters[0]!.ratePcts).toEqual([null]);
  });
});

describe("formatos", () => {
  it("trimestres y tipos", () => {
    expect(quarterLabel("2026-Q3")).toBe("Q3 2026");
    expect(quarterLabel("raro")).toBe("raro");
    expect(formatRate(21, "en")).toBe("21%");
    expect(formatRate(5.5, "es")).toBe("5,5 %");
    expect(formatRate(null, "es")).toBe("—");
  });
});
