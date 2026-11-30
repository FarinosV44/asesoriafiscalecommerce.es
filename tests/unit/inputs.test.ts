import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import { tools } from "@/content/tools";
import { runEvaluation, evalKindForTool } from "@/rules/dispatch";
import { emptyAnswers, type Answers } from "@/rules/engine";
import { buildCalendar, type CalendarInput } from "@/rules/calendar";
import {
  answersFieldsFor,
  answersFromInput,
  answersInput,
  answersInputFor,
  calendarInput,
  fiscalRepInput,
  fiscalRepTargets,
  labellingInput,
  pickAnswers,
} from "@/rules/inputs";
import type { FiscalRepInput } from "@/rules/quick-tools";
import { evaluateFiscalRep, evaluateLabelling, labellingCategories, type LabellingCategory, type Role } from "@/rules/quick-tools";

const FORBIDDEN = ["name", "email", "phone", "company", "message", "website", "privacy"];

const full: Answers = {
  establishment: "NON_EU",
  markets: ["ES", "DE"],
  stockMarkets: ["ES"],
  channels: ["amazon_fba"],
  crossBorderB2C: "gt10k",
  importsLowValue: true,
  products: ["electronics", "batteries"],
  ownBrand: true,
  manufacturerOutsideEU: true,
  amazonProgram: "paneu",
};

describe("answersInput", () => {
  it("acepta respuestas válidas y rellena los valores por defecto como emptyAnswers", () => {
    const r = answersInput.parse({ establishment: "ES", markets: ["ES"] });
    expect(r).toEqual({ establishment: "ES", markets: ["ES"], stockMarkets: [], channels: [], crossBorderB2C: "unknown", importsLowValue: false, products: ["general"], ownBrand: false, manufacturerOutsideEU: false });
  });

  it("rechaza códigos desconocidos, campos extra y datos de contacto", () => {
    const base = { establishment: "ES", markets: ["ES"] };
    expect(answersInput.safeParse({ ...base, establishment: "XX" }).success).toBe(false);
    expect(answersInput.safeParse({ ...base, markets: ["ES", "ZZ"] }).success).toBe(false);
    expect(answersInput.safeParse({ ...base, channels: ["mercadolibre"] }).success).toBe(false);
    expect(answersInput.safeParse({ ...base, products: ["armas"] }).success).toBe(false);
    expect(answersInput.safeParse({ ...base, amazonProgram: "x" }).success).toBe(false);
    for (const k of FORBIDDEN) expect(answersInput.safeParse({ ...base, [k]: "algo" }).success, k).toBe(false);
  });

  it("acota los arrays", () => {
    expect(answersInput.safeParse({ establishment: "ES", markets: [] }).success).toBe(false);
    expect(answersInput.safeParse({ establishment: "ES", markets: Array(15).fill("ES") }).success).toBe(false);
    expect(answersInput.safeParse({ establishment: "ES", markets: ["ES"], channels: Array(10).fill("other") }).success).toBe(false);
    expect(answersInput.safeParse({ establishment: "ES", markets: ["ES"], products: [] }).success).toBe(false);
  });

  it("su salida es asignable a Answers", () => {
    expectTypeOf<z.output<typeof answersInput>>().toExtend<Answers>();
  });

  it("el esquema JSON es estricto y no tiene propiedades de contacto", () => {
    const js = z.toJSONSchema(answersInput, { io: "input" }) as { properties: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };
    expect(js.additionalProperties).toBe(false);
    expect(js.required).toEqual(["establishment", "markets"]);
    for (const k of FORBIDDEN) expect(js.properties).not.toHaveProperty(k);
  });
});

describe("answersInputFor: campos = steps de la herramienta web", () => {
  const withSteps = tools.filter((t) => t.steps.length > 0);

  it("hay siete herramientas con pasos", () => {
    expect(withSteps.map((t) => t.slug).sort()).toEqual(
      ["evaluador-amazon-fba", "evaluador-epr-envases", "evaluador-fiscalidad-internacional", "evaluador-gpsr", "evaluador-obligaciones-ecommerce", "evaluador-oss-ioss", "calculadora-costes-expansion"].sort(),
    );
  });

  const expected: Record<string, string[]> = {
    "evaluador-obligaciones-ecommerce": ["establishment", "markets", "stockMarkets", "channels", "crossBorderB2C", "importsLowValue", "products", "ownBrand", "manufacturerOutsideEU"],
    "evaluador-oss-ioss": ["establishment", "markets", "stockMarkets", "crossBorderB2C", "importsLowValue"],
    "evaluador-epr-envases": ["establishment", "markets", "products"],
    "evaluador-gpsr": ["markets", "products", "ownBrand", "manufacturerOutsideEU"],
    "evaluador-fiscalidad-internacional": ["establishment", "markets", "stockMarkets", "channels", "crossBorderB2C", "importsLowValue"],
    "evaluador-amazon-fba": ["establishment", "amazonProgram", "markets", "products", "ownBrand", "manufacturerOutsideEU"],
    "calculadora-costes-expansion": ["establishment", "markets", "stockMarkets", "crossBorderB2C", "importsLowValue", "products"],
  };

  for (const t of withSteps) {
    it(`${t.slug}: esquema = pasos`, () => {
      const keys = Object.keys(answersInputFor(t.slug).shape).sort();
      expect(keys).toEqual([...expected[t.slug]].sort());
      expect(answersFieldsFor(t.slug).sort()).toEqual(keys);
      const js = z.toJSONSchema(answersInputFor(t.slug), { io: "input" }) as { properties: Record<string, unknown>; additionalProperties?: boolean };
      expect(js.additionalProperties).toBe(false);
      for (const k of FORBIDDEN) expect(js.properties).not.toHaveProperty(k);
    });
  }

  it("rechaza campos que la herramienta web no pregunta", () => {
    expect(answersInputFor("evaluador-epr-envases").safeParse({ establishment: "ES", markets: ["DE"], stockMarkets: ["ES"] }).success).toBe(false);
  });

  it("lanza con una herramienta inexistente o sin pasos", () => {
    expect(() => answersInputFor("no-existe")).toThrow();
    expect(() => answersInputFor("calendario-fiscal-ecommerce")).toThrow();
  });

  it("MCP y web dan el mismo resultado con las mismas respuestas (paridad por construcción)", () => {
    for (const t of withSteps) {
      const input = answersInputFor(t.slug).parse(pickAnswers(t.slug, full));
      const viaInput = answersFromInput(input);
      // Lo que hace la interfaz: parte de emptyAnswers y sustituye lo que pregunta.
      const viaUi: Answers = { ...emptyAnswers };
      for (const f of answersFieldsFor(t.slug)) (viaUi as Record<string, unknown>)[f] = full[f];
      expect(viaInput, t.slug).toEqual(viaUi);
      const kind = evalKindForTool(t.kind);
      expect(runEvaluation(kind, viaInput)).toEqual(runEvaluation(kind, viaUi));
    }
  });

  it("pickAnswers solo conserva lo que pregunta la herramienta", () => {
    expect(Object.keys(pickAnswers("evaluador-epr-envases", full)).sort()).toEqual(["establishment", "markets", "products"]);
    expect(pickAnswers("no-existe", full)).toEqual({});
  });

  it("answersFromInput no deja undefined sobre emptyAnswers", () => {
    expect(answersFromInput({ markets: ["FR"], amazonProgram: undefined })).toEqual({ ...emptyAnswers, markets: ["FR"] });
  });
});

describe("calendarInput", () => {
  it("coincide con CalendarInput y año", () => {
    const r = calendarInput.parse({ oss: true, year: 2027 });
    expect(r).toEqual({ esVatNonResident: false, oss: true, ioss: false, intraEu: false, intrastat: false, year: 2027 });
    expectTypeOf<z.output<typeof calendarInput>>().toExtend<CalendarInput & { year: number }>();
    const { year, ...input } = r;
    expect(buildCalendar(year, input).length).toBeGreaterThan(0);
  });
  it("rechaza año inválido y campos extra", () => {
    expect(calendarInput.safeParse({ year: 2027.5 }).success).toBe(false);
    expect(calendarInput.safeParse({ year: 1999 }).success).toBe(false);
    expect(calendarInput.safeParse({}).success).toBe(false);
    expect(calendarInput.safeParse({ year: 2027, email: "a@b.c" }).success).toBe(false);
  });
});

describe("fiscalRepInput", () => {
  it("valida y alimenta evaluateFiscalRep", () => {
    const r = fiscalRepInput.parse({ establishment: "NON_EU", targets: ["ES", "DE"] });
    expectTypeOf<z.output<typeof fiscalRepInput>>().toExtend<FiscalRepInput>();
    expect(evaluateFiscalRep(r).some((f) => f.level === "identified")).toBe(true);
  });
  it("rechaza vacío, países desconocidos y extras", () => {
    expect(fiscalRepInput.safeParse({ establishment: "NON_EU", targets: [] }).success).toBe(false);
    expect(fiscalRepInput.safeParse({ establishment: "NON_EU", targets: ["XX"] }).success).toBe(false);
    expect(fiscalRepInput.safeParse({ establishment: "MARS", targets: ["ES"] }).success).toBe(false);
    expect(fiscalRepInput.safeParse({ establishment: "ES", targets: ["ES"], company: "x" }).success).toBe(false);
    expect(fiscalRepTargets).toContain("ES");
  });
});

describe("labellingInput", () => {
  it("valida y alimenta evaluateLabelling", () => {
    const r = labellingInput.parse({ role: "importer", categories: ["electric", "battery"] });
    expectTypeOf<z.output<typeof labellingInput>>().toExtend<{ role: Role; categories: LabellingCategory[] }>();
    expect(evaluateLabelling(r.role, r.categories).rules.length).toBeGreaterThan(0);
  });
  it("rechaza categorías desconocidas, vacías y extras", () => {
    expect(labellingInput.safeParse({ role: "importer", categories: [] }).success).toBe(false);
    expect(labellingInput.safeParse({ role: "importer", categories: ["armas"] }).success).toBe(false);
    expect(labellingInput.safeParse({ role: "retailer", categories: ["other"] }).success).toBe(false);
    expect(labellingInput.safeParse({ role: "importer", categories: ["other"], message: "hola" }).success).toBe(false);
    expect(labellingCategories.length).toBe(9);
  });
});

describe("guarda de privacidad: ningún esquema de entrada de reglas tiene propiedades de contacto", () => {
  const schemas: [string, z.ZodType][] = [
    ["answersInput", answersInput],
    ["calendarInput", calendarInput],
    ["fiscalRepInput", fiscalRepInput],
    ["labellingInput", labellingInput],
    ...tools.filter((t) => t.steps.length).map((t) => [t.slug, answersInputFor(t.slug)] as [string, z.ZodType]),
  ];
  for (const [name, schema] of schemas) {
    it(name, () => {
      const js = z.toJSONSchema(schema, { io: "input" }) as { properties: Record<string, unknown>; additionalProperties?: boolean };
      expect(js.additionalProperties).toBe(false);
      for (const k of FORBIDDEN) expect(js.properties).not.toHaveProperty(k);
      // Sin texto libre: ninguna propiedad es un string sin enumerar.
      for (const [k, v] of Object.entries(js.properties as Record<string, { type?: string; enum?: unknown[]; items?: { enum?: unknown[] } }>)) {
        if (v.type === "string") expect(v.enum, `${name}.${k}`).toBeDefined();
        if (v.type === "array") expect(v.items?.enum, `${name}.${k}`).toBeDefined();
      }
    });
  }
});
