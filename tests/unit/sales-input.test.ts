import { describe, expect, it } from "vitest";
import { ANNUAL, centsToInput, inputFromSale, saleYears, validateSale, type SaleInput } from "@/lib/app/sales-input";

const TODAY = "2026-12-06";
const ctx = { today: TODAY, ownCountry: "ES" as string | null };
const input = (over: Partial<SaleInput> = {}): SaleInput => ({ year: "2026", month: "3", country: "DE", amount: "1250.50", ...over });

describe("validateSale: lo que cuenta para el umbral", () => {
  it("acepta un mes de este año y devuelve céntimos enteros", () => {
    expect(validateSale(input(), ctx)).toEqual({ ok: true, row: { year: 2026, month: 3, destination_country: "DE", net_amount_cents: 125050 } });
  });

  it("acepta el total del año (month null) y el año anterior", () => {
    expect(validateSale(input({ month: ANNUAL }), ctx)).toMatchObject({ ok: true, row: { month: null } });
    expect(validateSale(input({ year: "2025", month: "12" }), ctx)).toMatchObject({ ok: true, row: { year: 2025, month: 12 } });
  });

  it("solo valen el año en curso y el anterior (el contador no mira más atrás ni al futuro)", () => {
    expect(saleYears(TODAY)).toEqual([2026, 2025]);
    for (const year of ["2024", "2027", "20266", "", "abc"]) expect(validateSale(input({ year }), ctx)).toMatchObject({ ok: false, field: "year", code: "year_invalid" });
  });

  it("un mes que todavía no ha llegado se rechaza este año pero no el anterior", () => {
    expect(validateSale(input({ month: "12" }), ctx)).toMatchObject({ ok: true });
    expect(validateSale(input({ month: "12" }), { ...ctx, today: "2026-11-30" })).toMatchObject({ ok: false, field: "month", code: "month_future" });
    expect(validateSale(input({ year: "2025", month: "12" }), { ...ctx, today: "2026-01-02" })).toMatchObject({ ok: true });
  });

  it("el mes ha de ser 1 a 12 o «annual»", () => {
    for (const month of ["", "0", "13", "-1", "3.5", "marzo"]) expect(validateSale(input({ month }), ctx)).toMatchObject({ ok: false, field: "month", code: "month_invalid" });
  });

  it("el destino ha de ser un Estado miembro distinto del propio (Grecia como EL o GR)", () => {
    expect(validateSale(input({ country: "" }), ctx)).toMatchObject({ ok: false, field: "country", code: "country_required" });
    for (const country of ["US", "GB", "XX", "DEU", "EU", "12"]) expect(validateSale(input({ country }), ctx)).toMatchObject({ ok: false, field: "country", code: "country_invalid" });
    expect(validateSale(input({ country: "ES" }), ctx)).toMatchObject({ ok: false, field: "country", code: "country_own" });
    expect(validateSale(input({ country: "es" }), ctx)).toMatchObject({ ok: false, code: "country_own" });
    expect(validateSale(input({ country: "ES" }), { ...ctx, ownCountry: "DE" })).toMatchObject({ ok: true });
    expect(validateSale(input({ country: "el" }), ctx)).toMatchObject({ ok: true, row: { destination_country: "GR" } });
    // Sin país de establecimiento conocido no se puede excluir ninguno, pero el resto se valida igual.
    expect(validateSale(input({ country: "ES" }), { ...ctx, ownCountry: null })).toMatchObject({ ok: true });
  });

  it("el importe es positivo, con coma o punto decimal, y no admite lo ambiguo", () => {
    expect(validateSale(input({ amount: "1250,50" }), ctx)).toMatchObject({ ok: true, row: { net_amount_cents: 125050 } });
    expect(validateSale(input({ amount: "1.234,56" }), ctx)).toMatchObject({ ok: true, row: { net_amount_cents: 123456 } });
    expect(validateSale(input({ amount: "" }), ctx)).toMatchObject({ ok: false, field: "amount", code: "amount_required" });
    for (const amount of ["0", "0.00", "-5", "(5.00)", "1,234", "1.234", "abc", "12 50", "1e3", "NaN"]) {
      expect(validateSale(input({ amount }), ctx), amount).toMatchObject({ ok: false, field: "amount", code: "amount_invalid" });
    }
    expect(validateSale(input({ amount: "1000000000.01" }), ctx)).toMatchObject({ ok: false, code: "amount_too_large" });
    expect(validateSale(input({ amount: "1000000000.00" }), ctx)).toMatchObject({ ok: true });
  });

  it("ignora campos de más y valores que no son texto (nunca lanza)", () => {
    const r = validateSale({ ...input(), entity_id: "otra", source: "csv_generic", import_id: "x" }, ctx);
    expect(r).toEqual({ ok: true, row: { year: 2026, month: 3, destination_country: "DE", net_amount_cents: 125050 } });
    for (const bad of [null, undefined, 5, "x", [], { year: 2026, month: 3, country: ["DE"], amount: {} }]) expect(validateSale(bad, ctx).ok).toBe(false);
  });
});

describe("edición: de la fila guardada al formulario", () => {
  it("el importe vuelve sin separador de miles y con dos decimales, y se vuelve a validar igual", () => {
    expect(centsToInput(125050)).toBe("1250.50");
    expect(centsToInput(5)).toBe("0.05");
    expect(inputFromSale({ year: 2026, month: null, destination_country: "FR", net_amount_cents: 100000 })).toEqual({ year: "2026", month: ANNUAL, country: "FR", amount: "1000.00" });
    const back = validateSale(inputFromSale({ year: 2026, month: 3, destination_country: "DE", net_amount_cents: 99999999 }), ctx);
    expect(back).toMatchObject({ ok: true, row: { net_amount_cents: 99999999 } });
  });
});
