import { describe, expect, it } from "vitest";
import { centsToInput, formatCents, parseEuros } from "@/lib/offers/money";

describe("formatCents: céntimos enteros a texto", () => {
  it("es: miles con punto, coma decimal, símbolo detrás; agrupa también por debajo de 10.000", () => {
    expect(formatCents(0)).toBe("0,00 €");
    expect(formatCents(5)).toBe("0,05 €");
    expect(formatCents(90_000)).toBe("900,00 €");
    expect(formatCents(123_456)).toBe("1.234,56 €");
    expect(formatCents(99_999_999)).toBe("999.999,99 €");
    expect(formatCents(100_000_000)).toBe("1.000.000,00 €");
  });
  it("en: símbolo delante, coma de miles y punto decimal", () => {
    expect(formatCents(123_456, "en")).toBe("€1,234.56");
    expect(formatCents(7, "en")).toBe("€0.07");
  });
  it("lo que no es un entero seguro no negativo se pinta como raya, nunca como un número inventado", () => {
    for (const bad of [-1, 1.5, Number.NaN, Infinity, Number.MAX_SAFE_INTEGER + 2, null, undefined, "12" as unknown as number]) expect(formatCents(bad as number)).toBe("—");
  });
  it("no pierde céntimos en importes grandes (sin coma flotante)", () => {
    expect(formatCents(1_000_000_01)).toBe("1.000.000,01 €");
    expect(formatCents(9_999_999_999)).toBe("99.999.999,99 €");
  });
});

describe("parseEuros: lo que escribe una persona a céntimos", () => {
  it.each([
    ["900", 90_000],
    ["900,5", 90_050],
    ["900,50", 90_050],
    ["900.50", 90_050],
    ["0,01", 1],
    ["1.234,56", 123_456],
    ["1.234", 123_400],
    ["1.234.567", 123_456_700],
    ["12.345,6", 1_234_560],
    [" 150 € ", 15_000],
    ["150€", 15_000],
    ["999999,99", 99_999_999],
  ])("%s → %s", (text, cents) => expect(parseEuros(text)).toBe(cents));

  it.each(["", " ", "abc", "-5", "+5", "0", "0,00", "0,001", "1,234", "1,2,3", "1..2", "12.34.56", "1.23,4", "1e3", "0x10", "1 000", "€", "9".repeat(25), "1.234,5€€", ",5", "5,", "NaN", "Infinity", "0.900", "0.900,50", "00.900", "01.234", "01.234,56", "0.001.000"])(
    "rechaza %j",
    (text) => expect(parseEuros(text)).toBeNull(),
  );

  it("ida y vuelta: centsToInput se vuelve a leer igual", () => {
    for (const c of [1, 99, 100, 90_050, 123_456, 99_999_999]) expect(parseEuros(centsToInput(c))).toBe(c);
    expect(centsToInput(-1)).toBe("");
    expect(centsToInput(1.5)).toBe("");
  });
});
