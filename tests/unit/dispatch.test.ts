import { describe, expect, expectTypeOf, it } from "vitest";
import { answerMatrix } from "./answers-matrix";
import { tools, type ToolKind } from "@/content/tools";
import { ES_VAT_IDS, OSS_IDS, evalKindByTool, evalKindForTool, isOssId, isPackagingId, runEvaluation, type EvalKind } from "@/rules/dispatch";
import {
  emptyAnswers,
  evaluateAll,
  evaluateAmazon,
  evaluateEPR,
  evaluateFiscal,
  evaluateProduct,
  type Answers,
  type Finding,
} from "@/rules/engine";

/**
 * Copia literal de run() de src/components/tools/tool-runner.tsx tal como estaba antes de U0
 * (commit a5e370c, líneas 56-73). Es la referencia de equivalencia: no se edita para que pase la prueba.
 */
function legacyRun(kind: ToolKind, a: Answers): Finding[] {
  switch (kind) {
    case "oss":
      return evaluateFiscal(a).filter((f) => ["oss", "ioss", "non-eu-seller", "rep-es", "stock-transfers"].includes(f.id) || f.id.startsWith("vat-"));
    case "epr":
      return evaluateEPR(a);
    case "gpsr":
      return evaluateProduct(a);
    case "fiscal":
      return evaluateFiscal(a);
    case "amazon":
      return evaluateAmazon(a);
    case "expansion":
      return evaluateFiscal(a).filter((f) => f.level !== "not_applicable");
    default:
      return evaluateAll(a);
  }
}

const matrix = answerMatrix();
const slice = (a: Finding[]) => JSON.stringify(a);

describe("dispatch: equivalencia exacta con el run() anterior de tool-runner", () => {
  it("la matriz es lo bastante amplia para fijar el comportamiento", () => {
    expect(matrix.length).toBeGreaterThanOrEqual(150);
  });

  const kinds = Array.from(new Set(tools.map((t) => t.kind).filter((k) => k !== "audit"))) as ToolKind[];
  for (const kind of kinds) {
    it(`kind «${kind}»: mismo resultado, mismo orden, para toda la matriz`, () => {
      for (const a of matrix) {
        expect(slice(runEvaluation(evalKindForTool(kind), a)), JSON.stringify(a)).toBe(slice(legacyRun(kind, a)));
      }
    });
  }

  it("emptyAnswers: las seis ramas coinciden con las funciones de las reglas", () => {
    expect(runEvaluation("epr", emptyAnswers)).toEqual(evaluateEPR(emptyAnswers));
    expect(runEvaluation("gpsr", emptyAnswers)).toEqual(evaluateProduct(emptyAnswers));
    expect(runEvaluation("fiscal", emptyAnswers)).toEqual(evaluateFiscal(emptyAnswers));
    expect(runEvaluation("amazon", emptyAnswers)).toEqual(evaluateAmazon(emptyAnswers));
    expect(runEvaluation("integral", emptyAnswers)).toEqual(evaluateAll(emptyAnswers));
    expect(runEvaluation("expansion", emptyAnswers)).toEqual(evaluateFiscal(emptyAnswers).filter((f) => f.level !== "not_applicable"));
  });

  it("no es una prueba vacía: los filtros cambian el resultado y las ramas difieren", () => {
    const a: Answers = { ...emptyAnswers, establishment: "NON_EU", markets: ["ES", "DE"], stockMarkets: ["ES"], channels: ["amazon_fba"], importsLowValue: true };
    const fiscal = runEvaluation("fiscal", a);
    const oss = runEvaluation("oss", a);
    expect(oss.length).toBeGreaterThan(0);
    expect(oss.length).toBeLessThan(fiscal.length); // dac7 y eori no pasan el filtro OSS
    expect(oss.map((f) => f.id)).not.toContain("dac7");
    expect(runEvaluation("integral", a).length).toBeGreaterThan(fiscal.length);
    const withNa = runEvaluation("fiscal", { ...emptyAnswers, markets: ["ES"], stockMarkets: [] });
    expect(runEvaluation("expansion", { ...emptyAnswers, markets: ["ES"], stockMarkets: [] }).length).toBeLessThanOrEqual(withNa.length);
  });

  it("el kind de una herramienta sin rama propia cae en integral (como el default de run())", () => {
    for (const k of ["integral", "calendar", "vat", "dac7", "fiscal-rep", "margin", "labelling", "audit"] as const) expect(evalKindForTool(k)).toBe("integral");
    for (const k of ["oss", "epr", "gpsr", "fiscal", "amazon", "expansion"] as const) expect(evalKindForTool(k)).toBe(k);
  });

  it("toda herramienta del catálogo con pasos produce un EvalKind válido", () => {
    const valid: EvalKind[] = ["integral", "oss", "epr", "gpsr", "fiscal", "amazon", "expansion", "es-vat", "packaging"];
    for (const t of tools) expect(valid).toContain(evalKindForTool(t.kind));
  });

  it("no muta las respuestas", () => {
    const a = structuredClone(matrix[40]);
    const before = JSON.stringify(a);
    for (const k of ["integral", "oss", "epr", "gpsr", "fiscal", "amazon", "expansion", "es-vat", "packaging"] as const) runEvaluation(k, a);
    expect(JSON.stringify(a)).toBe(before);
  });
});

describe("dispatch: evalKindForTool es exhaustivo", () => {
  it("evalKindByTool cubre todos los ToolKind (si se añade un kind sin asignar, no compila)", () => {
    expectTypeOf(evalKindByTool).toEqualTypeOf<Record<ToolKind, EvalKind>>();
    for (const t of tools) expect(Object.keys(evalKindByTool)).toContain(t.kind);
    for (const k of Object.keys(evalKindByTool) as ToolKind[]) expect(evalKindForTool(k)).toBe(evalKindByTool[k]);
  });
});

describe("dispatch: selectores nuevos (solo presentación; ningún criterio nuevo)", () => {
  it("OSS_IDS e isOssId reproducen el filtro de tool-runner", () => {
    expect([...OSS_IDS]).toEqual(["oss", "ioss", "non-eu-seller", "rep-es", "stock-transfers"]);
    expect(isOssId("vat-DE")).toBe(true);
    expect(isOssId("vat-es")).toBe(true);
    expect(isOssId("dac7")).toBe(false);
    expect(isOssId("eori")).toBe(false);
  });

  it("es-vat: subconjunto de evaluateFiscal, mismo orden y mismos objetos", () => {
    for (const a of matrix) {
      const all = evaluateFiscal(a);
      const sel = runEvaluation("es-vat", a);
      expect(slice(sel)).toBe(slice(all.filter((f) => ES_VAT_IDS.includes(f.id))));
      for (const f of sel) expect(all.map((x) => x.id)).toContain(f.id);
    }
  });

  it("es-vat: empresa de fuera de la UE con stock en España recibe vat-ES y rep-es, sin vat-DE", () => {
    const ids = runEvaluation("es-vat", { ...emptyAnswers, establishment: "NON_EU", markets: ["ES"], stockMarkets: ["ES", "DE"] }).map((f) => f.id);
    expect(ids).toContain("vat-ES");
    expect(ids).toContain("rep-es");
    expect(ids).not.toContain("vat-DE");
    expect(ids).not.toContain("eori");
  });

  it("packaging: solo envases (pack-*, ppwr-ar, epr-na); RAEE, pilas y textil quedan fuera", () => {
    expect(isPackagingId("pack-de")).toBe(true);
    expect(isPackagingId("pack-NL")).toBe(true);
    expect(isPackagingId("ppwr-ar")).toBe(true);
    expect(isPackagingId("epr-na")).toBe(true);
    for (const id of ["weee", "batt", "textile", "vat-es"]) expect(isPackagingId(id)).toBe(false);
    for (const a of matrix) {
      const all = evaluateEPR(a);
      expect(slice(runEvaluation("packaging", a))).toBe(slice(all.filter((f) => isPackagingId(f.id))));
    }
    const ids = runEvaluation("packaging", { ...emptyAnswers, markets: ["DE"], products: ["electronics", "batteries", "textiles"] }).map((f) => f.id);
    expect(ids).toContain("pack-de");
    for (const x of ["weee", "batt", "textile"]) expect(ids).not.toContain(x);
  });
});
