import { describe, expect, it } from "vitest";
import { eprCopy } from "@/content/platform/epr-copy";
import { ambiguousReadings, formatQuantity, formYears, looksAmbiguous, materialItems, MATERIALS, parsePeriodicity, periodChoices, periodicityParam, quantityKey, quantityValue } from "@/lib/app/epr-input";
import { EPR_PACKAGING_CATEGORIES, EPR_PERIODS } from "@/rules/epr-summary";
import { isAmbiguousQuantity, parseQuantity } from "@/server/epr/validate";

describe("epr-input: formulario de kilos por material de España", () => {
  it("los materiales son exactamente los envases que ya conoce el resumen (ninguno inventado)", () => {
    expect([...MATERIALS]).toEqual([...EPR_PACKAGING_CATEGORIES]);
    for (const lang of ["en", "es"] as const) expect(Object.keys(eprCopy(lang).spain.materials).sort()).toEqual([...MATERIALS].sort());
  });

  it("años: el actual y tres atrás, nunca antes de 2021", () => {
    expect(formYears("2026-12-06")).toEqual([2026, 2025, 2024, 2023]);
    expect(formYears("2022-01-01")).toEqual([2022, 2021]);
  });

  it("periodos: los diecisiete de la base, año completo primero y meses con nombre del idioma", () => {
    for (const lang of ["en", "es"] as const) {
      const p = periodChoices(lang);
      expect(p.map((x) => x.value)).toEqual([...EPR_PERIODS]);
      expect(p[0]!.label).toBe(eprCopy(lang).spain.fullYear);
      expect(p.find((x) => x.value === "Q3")!.label).toBe("Q3");
    }
    expect(periodChoices("en").find((x) => x.value === "M03")!.label).toBe("March");
    expect(periodChoices("es").find((x) => x.value === "M03")!.label).toBe("Marzo");
  });

  it("la ambigüedad del formulario coincide con la del servidor en una batería de textos", () => {
    const samples = ["1,234", "1.234", "12,345", "123.456", "0,500", "0.500", "1234", "12,5", "1,2345", "1.234.567", "1 234", " 1,234 ", "", "abc", "999,999", "1000,000"];
    for (const s of samples) expect(looksAmbiguous(s), s).toBe(isAmbiguousQuantity(s));
  });

  it("las dos lecturas de un texto ambiguo, con el separador decimal del idioma, y el servidor las entiende sin ambigüedad", () => {
    expect(ambiguousReadings("1,234", "en")).toEqual({ whole: "1234", decimal: "1.234" });
    expect(ambiguousReadings("1.234", "es")).toEqual({ whole: "1234", decimal: "1,234" });
    expect(parseQuantity(ambiguousReadings("1,234", "en").whole)).toBe(1234);
    expect(quantityValue({ text: "1,234", decimal: true })).toBe(1.234);
    expect(quantityValue({ text: "1.234", decimal: true })).toBe(1.234);
    expect(parseQuantity(quantityValue({ text: "1,234", decimal: true }))).toBe(1.234);
    expect(quantityValue({ text: " 12,5 " })).toBe("12,5");
  });

  it("materialItems: solo las líneas con algo escrito, en orden fijo, un 0 cuenta", () => {
    expect(materialItems({ plastic: { text: "0" }, paper: { text: " 10 " }, glass: { text: "  " }, wood: { text: "1,234", decimal: true } })).toEqual([
      { category: "paper", quantity: "10" },
      { category: "plastic", quantity: "0" },
      { category: "wood", quantity: 1.234 },
    ]);
    expect(materialItems({})).toEqual([]);
  });

  it("frecuencia en la dirección: solo la forma exacta, la última de una clave gana, el resto se ignora", () => {
    expect(parsePeriodicity(["ES-packaging-quarterly", "DE-weee-monthly", "ES-packaging-monthly"])).toEqual({ "ES|packaging": "monthly", "DE|weee": "monthly" });
    expect(parsePeriodicity("FR-batteries-annual")).toEqual({ "FR|batteries": "annual" });
    for (const bad of ["", "es-packaging-annual", "ES-paper-annual", "ES-packaging-weekly", "ES|packaging|annual", "ES-packaging-annual; drop", "XXX-packaging-annual"]) expect(parsePeriodicity(bad), bad).toEqual({});
    expect(parsePeriodicity(undefined)).toEqual({});
    expect(periodicityParam("ES", "packaging", "quarterly")).toBe("ES-packaging-quarterly");
    expect(parsePeriodicity(periodicityParam("ES", "weee", "annual"))).toEqual({ "ES|weee": "annual" });
  });

  it("cantidades con los separadores del idioma, miles siempre agrupados", () => {
    expect(formatQuantity(1234.5, "en")).toBe("1,234.5");
    expect(formatQuantity(1234.5, "es")).toBe("1.234,5");
    expect(formatQuantity(0, "en")).toBe("0");
    expect(quantityKey(2026, "Y", "paper")).toBe("2026|Y|paper");
  });
});
