import { describe, expect, it } from "vitest";
import { normaliseHeader, parseCountry, parseCurrency, parseMoneyCents, parseMonth } from "@/lib/import/values";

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
    ["1 234,56", 123456],
    ["1'234.50", 123450],
    ["12.3", 1230],
    ["  15.00 ", 1500],
    ["0.8333", 83],
    ["0.8350", 84],
    ["-0.8350", -84],
    ["(12.50)", -1250],
    ["1,234,567", 123456700],
  ];
  it.each(ok)("%s -> %i", (raw, cents) => {
    expect(parseMoneyCents(raw)).toBe(cents);
  });

  const bad = ["", "abc", "12.34.5", "1,23,456", "12e3", "NaN", "Infinity", "1,234", "1.234", "=1+1", "12.34 EUR", "--1", "1,2,3", "9".repeat(20), "1.", ".", ",5"];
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
  it.each(["", "2026-13-01", "2026-00-10", "32-01-2026", "yesterday", "2026-02-45", "1999-01-01", "=2026-01-01"])("rechaza %j", (raw) => {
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
    for (const raw of ["", "D", "DEU", "=HYPERLINK()", "Atlantis", "EU", "12"]) expect(parseCountry(raw)).toBeNull();
  });
  it("moneda ISO-4217 de tres letras", () => {
    expect(parseCurrency("eur")).toBe("EUR");
    expect(parseCurrency("GBP")).toBe("GBP");
    for (const raw of ["", "EU", "EURO", "E1R", "=SUM"]) expect(parseCurrency(raw)).toBeNull();
  });
});

describe("normaliseHeader", () => {
  it("minúsculas, guiones bajos, sin BOM ni espacios", () => {
    expect(normaliseHeader("﻿Paid at ")).toBe("paid_at");
    expect(normaliseHeader("TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL")).toBe("total_activity_value_amt_vat_excl");
    expect(normaliseHeader("Billing-Country")).toBe("billing_country");
  });
});
