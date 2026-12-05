import { describe, expect, it } from "vitest";
import { IMPORT_MAX_YEAR, IMPORT_MIN_YEAR, daysInPeriod, normaliseHeader, parseCountry, parseCurrency, parseDateParts, parseMoneyCents, parseMonth, resolveDate } from "@/lib/import/values";

describe("parseMoneyCents", () => {
  const ok: Array<[string, number]> = [
    ["12.34", 1234],
    ["12,34", 1234],
    ["12", 1200],
    ["0.5", 50],
    ["0,05", 5],
    ["-12.34", -1234],
    ["+7.10", 710],
    ["1,234.56", 123456],
    ["1.234,56", 123456],
    ["1.234.567,89", 123456789],
    ["1,234,567.89", 123456789],
    ["1 234,56", 123456],
    ["1\u00A0234,56", 123456],
    ["1'234.50", 123450],
    ["12.3", 1230],
    ["  15.00 ", 1500],
    ["0.8333", 83],
    ["0.8350", 84],
    ["-0.8350", -84],
    ["(12.50)", -1250],
    ["1,234,567", 123456700],
    ["1 234 567,89", 123456789],
    ["1\u202F234,5", 123450],
    ["1'234'567.00", 123456700],
  ];
  it.each(ok)("%s -> %i", (raw, cents) => {
    expect(parseMoneyCents(raw)).toBe(cents);
  });

  const bad = ["12 50", "1 2,5", "1 234 5", "12'5", "(-12.50)", "(+12.50)", "1 234.5 6", "1,234 567", "1 23", "- 12", "1\u00A0234\u202F567,5 1", "", "abc", "12.34.5", "1,23,456", "12e3", "NaN", "Infinity", "1,234", "1.234", "=1+1", "12.34 EUR", "--1", "1,2,3", "9".repeat(20), "1.", ".", ",5"];
  it.each(bad)("rechaza %j", (raw) => {
    expect(parseMoneyCents(raw)).toBeNull();
  });
});

describe("parseMonth", () => {
  it.each([
    ["2026-03-15", "2026-03"],
    ["2026-03-15 10:30:00 +0100", "2026-03"],
    ["2026-03-15T23:59:59+00:00", "2026-03"],
    ["15-03-2026", "2026-03"],
    ["15/03/2026", "2026-03"],
    ["5.3.2026", "2026-03"],
    ["31-12-2025 04:00:00 UTC", "2025-12"],
  ])("%s -> %s", (raw, month) => {
    expect(parseMonth(raw)).toBe(month);
  });
  it.each(["", "2026-13-01", "2026-00-10", "32-01-2026", "yesterday", "2026-02-45", "2020-12-31", "2100-01-01", "1999-01-01", "=2026-01-01"])("rechaza %j", (raw) => {
    expect(parseMonth(raw)).toBeNull();
  });
});

describe("parseCountry y parseCurrency", () => {
  it("acepta ISO-2, EL como GR, UK como GB y nombres en inglés", () => {
    expect(parseCountry("de")).toBe("DE");
    expect(parseCountry(" ES ")).toBe("ES");
    expect(parseCountry("EL")).toBe("GR");
    expect(parseCountry("UK")).toBe("GB");
    expect(parseCountry("Germany")).toBe("DE");
    expect(parseCountry("United Kingdom")).toBe("GB");
  });
  it("rechaza lo que no es un país", () => {
    for (const raw of ["", "D", "DEU", "=HYPERLINK()", "Atlantis", "EU", "12", "ZZ", "QQ", "AA"]) expect(parseCountry(raw)).toBeNull();
  });
  it("moneda ISO-4217 de tres letras", () => {
    expect(parseCurrency("eur")).toBe("EUR");
    expect(parseCurrency("GBP")).toBe("GBP");
    for (const raw of ["", "EU", "EURO", "E1R", "=SUM", "ZZZ", "XXX", "ABC"]) expect(parseCurrency(raw)).toBeNull();
  });
});

describe("normaliseHeader", () => {
  it("minúsculas, guiones bajos, sin BOM ni espacios", () => {
    expect(normaliseHeader("\uFEFFPaid at ")).toBe("paid_at");
    expect(normaliseHeader("TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL")).toBe("total_activity_value_amt_vat_excl");
    expect(normaliseHeader("Billing-Country")).toBe("billing_country");
  });
});

describe("fechas: partes sin decidir el orden", () => {
  it("ISO no es ambigua; las demás guardan los dos primeros números", () => {
    expect(parseDateParts("2026-03-15 10:00:00")).toEqual({ iso: true, year: 2026, a: 3, b: 15 });
    expect(parseDateParts("05-06-2026")).toEqual({ iso: false, year: 2026, a: 5, b: 6 });
  });
  it("resuelve según el orden elegido y rechaza fechas que no existen", () => {
    const p = parseDateParts("05-06-2026");
    expect(p && resolveDate(p, "dmy")).toEqual({ period: "2026-06", day: 5 });
    expect(p && resolveDate(p, "mdy")).toEqual({ period: "2026-05", day: 6 });
    const q = parseDateParts("31-02-2026");
    expect(q && resolveDate(q, "dmy")).toBeNull();
    expect(q && resolveDate(q, "mdy")).toBeNull();
    const iso = parseDateParts("2026-03-15");
    expect(iso && resolveDate(iso, "mdy")).toEqual({ period: "2026-03", day: 15 });
  });
  it("años admitidos: los que acepta la función de importación (2021 a 2099)", () => {
    expect(IMPORT_MIN_YEAR).toBe(2021);
    expect(IMPORT_MAX_YEAR).toBe(2099);
    expect(parseDateParts("13-13-2026")).toBeNull();
    expect(parseDateParts("31-31-2026")).toBeNull();
    expect(parseDateParts("2021-01-01")).not.toBeNull();
    expect(parseDateParts("2099-12-31")).not.toBeNull();
    expect(parseDateParts("2020-12-31")).toBeNull();
    expect(parseDateParts("2100-01-01")).toBeNull();
    expect(daysInPeriod("2028-02")).toBe(29);
  });
});
