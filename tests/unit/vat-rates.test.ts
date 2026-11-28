import { describe, expect, it } from "vitest";
import { compareGrossPrice, vatBreakdown, vatRates } from "@/rules/vat-rates";

describe("calculadora de IVA", () => {
  it("tiene los 27 Estados miembros, sin repetir", () => {
    expect(vatRates).toHaveLength(27);
    expect(new Set(vatRates.map((c) => c.code)).size).toBe(27);
  });
  it("calcula desde el neto y desde el precio con IVA", () => {
    expect(vatBreakdown(100, 21, "net")).toEqual({ net: 100, vat: 21, gross: 121 });
    expect(vatBreakdown(121, 21, "gross")).toEqual({ net: 100, vat: 21, gross: 121 });
    expect(vatBreakdown(49.99, 25.5, "gross")).toEqual({ net: 39.83, vat: 10.16, gross: 49.99 });
  });
  it("rechaza importes negativos o no numéricos", () => {
    expect(vatBreakdown(-1, 21, "net")).toBeNull();
    expect(vatBreakdown(Number.NaN, 21, "net")).toBeNull();
  });
  it("ordena los países de más a menos neto para un mismo precio final", () => {
    const list = compareGrossPrice(100);
    expect(list[0].code).toBe("LU");
    expect(list.at(-1)!.code).toBe("HU");
  });
});
