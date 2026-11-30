import { describe, expect, it } from "vitest";
import { reachable, rel } from "./import-graph";
import { applyPrefill, intlSelectionFromPrefill, quoteSelectionFromPrefill, servicesToAddFromPrefill } from "@/lib/prefill-state";
import { parseQuotePrefillLight } from "@/lib/prefill-light";
import { getTool } from "@/content/tools";
import { evalKindForTool, runEvaluation } from "@/rules/dispatch";
import { RULES_VERSION, emptyAnswers, type Answers } from "@/rules/engine";
import { buildQuoteUrl, diagnosisFromPrefill, parseQuotePrefill } from "@/lib/prefill";

const ORIGIN = "https://asesoriafiscalecommerce.es";
const sp = (q: string) => new URLSearchParams(q);

describe("parámetros → selección del presupuesto español", () => {
  it("convierte servicios, mercados, establecimiento, canales, volumen y situación en la selección de QuickQuote", () => {
    const light = parseQuotePrefillLight(sp("servicios=epr,rep&mercados=DE,FR&establecimiento=NON_EU&canales=amazon_fba&volumen=lt10k&situacion=expanding"));
    expect(quoteSelectionFromPrefill(light)).toEqual({
      services: ["epr", "rep"],
      markets: ["DE", "FR"],
      establishment: ["NON_EU"],
      channels: ["amazon_fba"],
      volume: "lt10k",
      situation: ["expanding"],
    });
  });

  it("sin parámetros no hay nada que aplicar: el español queda como está", () => {
    expect(quoteSelectionFromPrefill(parseQuotePrefillLight(sp("")))).toEqual({});
    expect(quoteSelectionFromPrefill(parseQuotePrefillLight(sp("desde=herramienta&utm_source=x")))).toEqual({});
  });

  it("?servicio= (herramientas rápidas) se suma a lo que haya; solo ?servicios= sustituye", () => {
    const only = parseQuotePrefillLight(sp("servicio=oss"));
    expect(only.legacyService).toBe("oss");
    expect(quoteSelectionFromPrefill(only)).toEqual({});
    expect(servicesToAddFromPrefill(only)).toEqual(["oss"]);
    const both = parseQuotePrefillLight(sp("servicio=oss&servicios=epr"));
    expect(quoteSelectionFromPrefill(both)).toEqual({ services: ["epr"] });
    expect(servicesToAddFromPrefill(both)).toEqual(["oss"]);
    // Si el singular ya está en la lista explícita, es parte de ella
    const inList = parseQuotePrefillLight(sp("servicio=oss&servicios=oss,epr"));
    expect(inList.legacyService).toBeUndefined();
    expect(quoteSelectionFromPrefill(inList)).toEqual({ services: ["oss", "epr"] });
    expect(servicesToAddFromPrefill(inList)).toEqual([]);
    expect(servicesToAddFromPrefill(parseQuotePrefillLight(sp("servicio=inventado")))).toEqual([]);
  });

  it("descarta códigos desconocidos y no lee ningún dato personal de la URL", () => {
    const light = parseQuotePrefillLight(sp("servicios=epr,magia&mercados=XX&nombre=Ana&email=a@b.es&telefono=600000000&empresa=ACME&mensaje=hola&name=Ana&volumen=mucho"));
    const sel = quoteSelectionFromPrefill(light);
    expect(sel).toEqual({ services: ["epr"] });
    expect(JSON.stringify(sel)).not.toMatch(/Ana|a@b\.es|600000000|ACME|hola/);
  });
});

describe("parámetros → selección del formulario internacional", () => {
  it("convierte país, todas las necesidades y el embudo EPR", () => {
    const light = parseQuotePrefillLight(sp("need=epr-rep,packaging,vat&country=CN&materials=glass,plastic&tonnes=gt50&flow=both&scheme=no"));
    expect(intlSelectionFromPrefill(light)).toEqual({
      country: "CN",
      needs: ["epr-rep", "packaging", "vat"],
      materials: ["glass", "plastic"],
      tonnes: ["gt50"],
      flow: ["both"],
      scheme: ["no"],
    });
  });

  it("sin parámetros no hay nada que aplicar y se ignoran valores fuera de catálogo", () => {
    expect(intlSelectionFromPrefill(parseQuotePrefillLight(sp("")))).toEqual({});
    expect(intlSelectionFromPrefill(parseQuotePrefillLight(sp("need=nada&country=ZZ&tonnes=mucho&materials=uranio")))).toEqual({});
  });

  it("lee lo que escribe buildQuoteUrl en inglés, con varias necesidades", () => {
    const url = buildQuoteUrl(ORIGIN, { lang: "en", services: [], needs: ["fiscal-rep", "vat", "gpsr"], country: "US", eprFunnel: { materials: ["paper"], tonnes: "lt1" }, campaign: "t" });
    expect(intlSelectionFromPrefill(parseQuotePrefillLight(new URL(url).searchParams))).toEqual({ country: "US", needs: ["fiscal-rep", "vat", "gpsr"], materials: ["paper"], tonnes: ["lt1"] });
  });
});

describe("applyPrefill: la URL manda en lo que trae y deja lo demás", () => {
  const base = { establishment: ["ES"], markets: ["FR"], services: ["vat"], volume: "gt10k", situation: [] as string[] };
  it("sustituye los campos presentes y conserva el resto", () => {
    expect(applyPrefill(base, { markets: ["DE"], volume: "lt10k" })).toEqual({ ...base, markets: ["DE"], volume: "lt10k" });
  });
  it("sin nada que aplicar devuelve el mismo estado", () => {
    expect(applyPrefill(base, {})).toEqual(base);
  });
  it("no sustituye con vacíos ni con undefined", () => {
    expect(applyPrefill(base, { markets: [], volume: undefined })).toEqual(base);
  });
});

describe("diagnóstico de la URL → diagnóstico guardado (servidor)", () => {
  const answers: Answers = { ...emptyAnswers, establishment: "NON_EU", markets: ["DE", "FR"], channels: ["amazon_fba"], products: ["electronics"], ownBrand: true };
  const url = (a: Answers, tool = "evaluador-epr-envases") => new URL(buildQuoteUrl(ORIGIN, { lang: "es", services: ["epr"], diagnosis: { tool, answers: a }, campaign: "t" })).searchParams;

  it("tiene el formato de saveDiagnosis, con los hallazgos calculados en servidor como hace toQuote", () => {
    const parsed = parseQuotePrefill(url(answers));
    const d = diagnosisFromPrefill(parsed.diagnosis!);
    expect(d.slug).toBe("evaluador-epr-envases");
    expect(d.name).toMatch(/EPR/);
    expect(d.rulesVersion).toBe(RULES_VERSION);
    const expected = runEvaluation(evalKindForTool(getTool("evaluador-epr-envases")!.kind), parsed.diagnosis!.answers).filter((f) => f.level !== "not_applicable");
    expect(expected.length).toBeGreaterThan(0);
    expect(d.findings).toEqual(expected);
    expect(d.findings.some((f) => f.level === "not_applicable")).toBe(false);
    expect(Object.keys(d).sort()).toEqual(["findings", "name", "rulesVersion", "selection", "slug"]);
  });

  it("la selección sale de lo que pregunta la herramienta y de los servicios de los hallazgos", () => {
    // El evaluador de EPR pregunta establecimiento, mercados y productos: los canales no se prefijan.
    const epr = diagnosisFromPrefill(parseQuotePrefill(url(answers)).diagnosis!);
    const services = Array.from(new Set(epr.findings.filter((f) => f.service).map((f) => f.service!)));
    expect(services.length).toBeGreaterThan(0);
    expect(epr.selection).toEqual({ establishment: ["NON_EU"], markets: ["DE", "FR"], services });
    const integral = diagnosisFromPrefill(parseQuotePrefill(url(answers, "evaluador-obligaciones-ecommerce")).diagnosis!);
    expect(integral.selection).toMatchObject({ establishment: ["NON_EU"], markets: ["DE", "FR"], channels: ["amazon_fba"] });
    expect(integral.selection.services?.length).toBeGreaterThan(0);
  });

  it("una herramienta que no pregunta por establecimiento no lo prefija con el valor por defecto", () => {
    const d = diagnosisFromPrefill(parseQuotePrefill(url({ ...emptyAnswers, markets: ["DE"] }, "evaluador-gpsr")).diagnosis!);
    expect(d.slug).toBe("evaluador-gpsr");
    expect(d.selection.establishment).toBeUndefined();
    expect(d.selection.markets).toEqual(["DE"]);
  });

  it("un diagnóstico con respuestas inválidas o herramienta desconocida no llega", () => {
    expect(parseQuotePrefill(sp("diagnostico=evaluador-epr-envases&respuestas=!!!")).diagnosis).toBeUndefined();
    expect(parseQuotePrefill(sp("diagnostico=no-existe&respuestas=e30")).diagnosis).toBeUndefined();
  });
});

describe("grafo de importaciones de los formularios", () => {
  const heavy = ["lib/prefill.ts", "rules/inputs.ts", "rules/engine.ts", "content/tools.ts", "rules/quick-tools.ts"];
  for (const entry of ["components/forms/quick-quote.tsx", "components/intl/intl-quote.tsx", "lib/prefill-state.ts"]) {
    it(`desde ${entry} solo se usa el analizador ligero`, () => {
      const files = rel(reachable(entry));
      for (const h of heavy) expect(files, h).not.toContain(h);
    });
  }
  it("los formularios sí llegan a la conversión, y el internacional al analizador ligero (control positivo)", () => {
    // QuickQuote recibe la selección ya leída por la página de servidor; IntlQuote lee la URL en el navegador.
    expect(rel(reachable("components/forms/quick-quote.tsx"))).toContain("lib/prefill-state.ts");
    const intl = rel(reachable("components/intl/intl-quote.tsx"));
    expect(intl).toContain("lib/prefill-state.ts");
    expect(intl).toContain("lib/prefill-light.ts");
  });
  it("la página de servidor que valida el diagnóstico sí llega a las reglas (control positivo)", () => {
    expect(rel(reachable("app/(es)/presupuesto/page.tsx"))).toContain("lib/prefill.ts");
  });
});
