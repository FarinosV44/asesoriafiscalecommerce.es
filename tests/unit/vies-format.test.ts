/**
 * Normalización y forma del número de IVA por país (src/lib/vies/format.ts, D-093). Solo comprueba la FORMA: que el número exista lo
 * dice el VIES.
 */
import { describe, expect, it } from "vitest";
import { cleanVatInput, displayVat, normaliseVat, parseCountry, VIES_COUNTRIES, viesCode } from "@/lib/vies/format";

/** Un número con la forma correcta por país (inventado, sin dígito de control: la herramienta no los calcula). */
const SAMPLES: Record<string, string> = {
  AT: "U12345678",
  BE: "0123456789",
  BG: "123456789",
  CY: "12345678X",
  CZ: "12345678",
  DE: "123456789",
  DK: "12345678",
  EE: "123456789",
  ES: "B12345678",
  FI: "12345678",
  FR: "AB123456789",
  GR: "123456789",
  HR: "12345678901",
  HU: "12345678",
  IE: "1234567FA",
  IT: "12345678901",
  LT: "123456789",
  LU: "12345678",
  LV: "12345678901",
  MT: "12345678",
  NL: "123456789B01",
  PL: "1234567890",
  PT: "123456789",
  RO: "12",
  SE: "123456789001",
  SI: "12345678",
  SK: "1234567890",
  XI: "123456789",
};

describe("países admitidos", () => {
  it("son los 27 de la UE y Irlanda del Norte, y cada uno tiene un ejemplo", () => {
    expect(VIES_COUNTRIES).toHaveLength(28);
    expect(new Set(VIES_COUNTRIES)).toEqual(new Set(Object.keys(SAMPLES)));
    expect(VIES_COUNTRIES).not.toContain("GB");
    expect(VIES_COUNTRIES).not.toContain("EL");
  });

  it("Grecia: GR y EL valen de entrada y el VIES recibe EL", () => {
    expect(parseCountry("gr")).toBe("GR");
    expect(parseCountry(" EL ")).toBe("GR");
    expect(viesCode("GR")).toBe("EL");
    expect(viesCode("ES")).toBe("ES");
    expect(parseCountry("GB")).toBeNull();
    expect(parseCountry("")).toBeNull();
    expect(parseCountry(42)).toBeNull();
    expect(parseCountry("__proto__")).toBeNull();
    expect(parseCountry("constructor")).toBeNull();
  });
});

describe("forma por país", () => {
  for (const [cc, sample] of Object.entries(SAMPLES)) {
    it(`${cc}: acepta ${sample}, con o sin prefijo, espacios, puntos y guiones`, () => {
      expect(normaliseVat(cc, sample)).toEqual({ ok: true, country: cc, number: sample });
      const prefix = cc === "GR" ? "EL" : cc;
      expect(normaliseVat(cc, `${prefix}${sample}`)).toEqual({ ok: true, country: cc, number: sample });
      expect(normaliseVat(cc, `${prefix.toLowerCase()} ${sample.slice(0, 3)}.${sample.slice(3, 6)}-${sample.slice(6)}`)).toEqual({ ok: true, country: cc, number: sample });
    });
  }

  it("rechaza lo que no tiene la forma del país", () => {
    const bad: [string, string][] = [
      ["ES", "1234567"], // corto
      ["ES", "B1234567890"], // largo
      ["ES", "BB1234567"], // dos letras al principio
      ["DE", "12345678"],
      ["DE", "1234567890"],
      ["DE", "12345678A"],
      ["FR", "A123456789"],
      ["NL", "123456789B1"],
      ["NL", "123456789C01"],
      ["IT", "1234567890A"],
      ["PL", "123456789"],
      ["AT", "12345678"], // falta la U
      ["BE", "2123456789"], // empieza por 0 o 1
      ["SE", "1234567890"],
      ["XI", "12345678"],
    ];
    for (const [cc, n] of bad) expect(normaliseVat(cc, n), `${cc} ${n}`).toEqual({ ok: false, issue: "bad_format" });
  });

  it("pasa el número a mayúsculas y limpia separadores raros y espacios invisibles", () => {
    expect(normaliseVat("ES", "es b-12.345 678")).toEqual({ ok: true, country: "ES", number: "B12345678" });
    expect(normaliseVat("ES", " B12345678​")).toEqual({ ok: true, country: "ES", number: "B12345678" });
    expect(normaliseVat("ES", "ES–B12345678")).toEqual({ ok: true, country: "ES", number: "B12345678" });
    expect(cleanVatInput(" a.b-c/d ")).toBe("ABCD");
  });

  it("un NIF de persona física español (DNI con letra, NIE) y de sociedad pasan", () => {
    for (const n of ["12345678Z", "X1234567L", "Y1234567X", "A12345674", "N1234567J", "W2765432A"]) expect(normaliseVat("ES", n).ok, n).toBe(true);
  });

  it("Francia: un prefijo que solo es el del país se quita, pero un número válido que empieza por las mismas letras no se toca", () => {
    expect(normaliseVat("FR", "FR12345678901")).toEqual({ ok: true, country: "FR", number: "12345678901" });
    expect(normaliseVat("FR", "FR123456789")).toEqual({ ok: true, country: "FR", number: "FR123456789" });
  });

  it("detecta el prefijo de otro país elegido en el desplegable", () => {
    expect(normaliseVat("ES", "DE123456789")).toEqual({ ok: false, issue: "wrong_country_prefix" });
    expect(normaliseVat("DE", "ESB12345678")).toEqual({ ok: false, issue: "wrong_country_prefix" });
    expect(normaliseVat("ES", "DE12")).toEqual({ ok: false, issue: "bad_format" });
  });

  it("vacío, demasiado largo, caracteres no permitidos y entradas que no son texto", () => {
    expect(normaliseVat("ES", "")).toEqual({ ok: false, issue: "empty" });
    expect(normaliseVat("ES", " . - ")).toEqual({ ok: false, issue: "empty" });
    expect(normaliseVat("ES", "B".repeat(41))).toEqual({ ok: false, issue: "too_long" });
    expect(normaliseVat("ES", "B1234567;8")).toEqual({ ok: false, issue: "bad_characters" });
    expect(normaliseVat("ES", "B12345678\n--")).toEqual({ ok: true, country: "ES", number: "B12345678" });
    expect(normaliseVat("ES", "<script>")).toEqual({ ok: false, issue: "bad_characters" });
    expect(normaliseVat("ES", 12345678)).toEqual({ ok: false, issue: "bad_format" });
    expect(normaliseVat("ES", null)).toEqual({ ok: false, issue: "bad_format" });
    expect(normaliseVat("ZZ", "B12345678")).toEqual({ ok: false, issue: "bad_format" });
    expect(normaliseVat(undefined, "B12345678")).toEqual({ ok: false, issue: "bad_format" });
  });

  it("una cadena larga de repeticiones no cuelga las expresiones regulares", () => {
    const t = Date.now();
    normaliseVat("IE", "1".repeat(40));
    normaliseVat("FR", "A".repeat(40));
    expect(Date.now() - t).toBeLessThan(200);
  });

  it("displayVat da el prefijo del VIES (EL para Grecia)", () => {
    expect(displayVat("ES", "B12345678")).toBe("ESB12345678");
    expect(displayVat("GR", "123456789")).toBe("EL123456789");
  });
});
