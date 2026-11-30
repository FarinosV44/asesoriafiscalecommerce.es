import { describe, expect, it } from "vitest";
import { amazonPrograms, emptyAnswers, productTypes, RULES_VERSION, type Answers } from "@/rules/engine";
import { buildCalendar, CALENDAR_VERSION, type CalendarInput } from "@/rules/calendar";
import { channels, establishments, markets, serviceOptions, situations, volumes } from "@/content/catalog";
import { tools } from "@/content/tools";
import { answerMatrix, wideMatrix } from "./answers-matrix";
import { runEvaluation, type EvalKind } from "@/rules/dispatch";
import { catalogMatchesRules, disclaimer, getCatalog, localiseDeadline, localiseFinding, localiseQuick, localiseLabellingRule } from "@/rules/i18n";
import { en } from "@/rules/i18n/en";
import { crossBorderOptions, evaluateFiscalRep, evaluateLabelling, fiscalRepEstablishments, fiscalRepTargets, labellingCategories, labellingRoles, QUICK_RULES_VERSION, type FiscalRepInput, type LabellingCategory, type Role } from "@/rules/quick-tools";

/** Rastro de texto español sin traducir: signos y vocales con tilde, eñe. Los nombres propios del catálogo no los llevan. */
const SPANISH = /[áéíóúñ¿¡ü]|\b(?:el|la|los|las|de|del|con|para|tu|tus|que|una|por|en)\b/i;

const EU = ["ES", "DE", "FR", "IT", "PT", "NL", "BE", "PL", "AT", "SE", "IE", "GB", "OTHER_EU", "NON_EU"] as const;
const subsets = <T,>(xs: readonly T[]): T[][] => {
  const out: T[][] = [[]];
  for (const x of xs) out.push(...out.map((s) => [...s, x]));
  return out;
};

/** Matriz de respuestas que recorre todas las ramas de engine.ts. */
function matrixLegacy(): Answers[] {
  const out: Answers[] = [];
  const marketSets = [...EU.map((m) => [m]), ["ES", "DE", "FR", "IT", "NL", "PL"], [...EU], ["GB", "DE"]] as unknown as Answers["markets"][];
  const stockSets = [...EU.map((m) => [m]), ["DE", "ES"], [...EU], []] as unknown as Answers["stockMarkets"][];
  const channelSets = [[], ["amazon_fba"], ["amazon_paneu"], ["shopify"], ["etsy_ebay", "woocommerce"]];
  const productSets = [...productTypes.map((p) => [p.code]), productTypes.map((p) => p.code)] as unknown as Answers["products"][];
  for (const establishment of establishments.map((e) => e.code))
    for (const m of marketSets)
      for (const s of stockSets) {
        const base: Answers = { ...emptyAnswers, establishment, markets: m, stockMarkets: s };
        for (const cb of ["none", "lt10k", "gt10k", "unknown"] as const) out.push({ ...base, crossBorderB2C: cb, importsLowValue: cb === "gt10k", channels: channelSets[out.length % channelSets.length] });
      }
  // productos, marca y programas de Amazon sobre una base fija
  for (const products of productSets)
    for (const [ownBrand, manufacturerOutsideEU] of [[false, false], [true, true]])
      for (const amazonProgram of [undefined, ...amazonPrograms.map((p) => p.code)])
        for (const m of [["ES", "FR", "DE"], ["NON_EU"], ["GB", "IT", "NL"]] as unknown as Answers["markets"][])
          out.push({ ...emptyAnswers, establishment: "NON_EU", markets: m, stockMarkets: ["ES"], products, ownBrand, manufacturerOutsideEU, amazonProgram: amazonProgram as Answers["amazonProgram"] });
  return out;
}

describe("catálogo inglés de reglas (U2)", () => {
  it("está registrado y traduce las versiones de reglas vigentes", () => {
    expect(getCatalog("en")).toBe(en);
    expect(catalogMatchesRules(en)).toBe(true);
    expect(en.forVersions).toEqual({ engine: RULES_VERSION, quick: QUICK_RULES_VERSION, calendar: CALENDAR_VERSION });
  });

  it("cubre todos los hallazgos de engine.ts que se ofrecen en inglés, sin restos de español", () => {
    const kinds: EvalKind[] = ["integral", "oss", "epr", "gpsr", "fiscal", "amazon", "expansion"];
    const seen = new Map<string, Map<string, string>>();
    const missing = new Set<string>();
    for (const a of [...answerMatrix(), ...wideMatrix(), ...matrixLegacy()])
      for (const kind of kinds)
        for (const f of runEvaluation(kind, a)) {
          const t = localiseFinding(f, "en");
          if (t.fallback) missing.add(`${f.id} (${f.level})`);
          else {
            expect(`${t.title} ${t.detail}`, `${f.id} ${f.level}`).not.toMatch(SPANISH);
            expect(t.title.length, f.id).toBeGreaterThan(5);
            const bySpanish = seen.get(f.id) ?? new Map<string, string>();
            bySpanish.set(`${f.title}|${f.detail}`, `${t.title}|${t.detail}`);
            seen.set(f.id, bySpanish);
          }
        }
    expect([...missing]).toEqual([]);
    // Cada variante española distinta de un mismo id (nivel, mercado, quien se establece) tiene su variante inglesa distinta.
    for (const [id, m] of seen) expect(new Set(m.values()).size, `variantes de ${id}`).toBe(m.size);
    expect(seen.size).toBeGreaterThan(30);
  }, 120_000);

  it("las plantillas por mercado nombran el país en inglés", () => {
    const f = runEvaluation("fiscal", { ...emptyAnswers, establishment: "NON_EU", markets: ["DE"], stockMarkets: ["PT"] }).find((x) => x.id === "vat-PT")!;
    expect(localiseFinding(f, "en").title).toBe("VAT registration in Portugal");
    const p = runEvaluation("epr", { ...emptyAnswers, markets: ["BE", "OTHER_EU"] });
    expect(p.map((x) => localiseFinding(x, "en").title)).toEqual(expect.arrayContaining(["Packaging in Belgium", "Packaging in other EU countries"]));
  });

  it("cubre los hallazgos rápidos de representante fiscal y etiquetado", () => {
    const missing: string[] = [];
    const check = (list: ReturnType<typeof evaluateFiscalRep>) => {
      for (const f of list) {
        const t = localiseQuick(f, "en");
        if (t.fallback) missing.push(f.id);
        else expect(`${t.title} ${t.text}`, f.id).not.toMatch(SPANISH);
      }
    };
    const establishments: FiscalRepInput["establishment"][] = ["ES", "EU", "AGREEMENT", "NON_EU"];
    for (const establishment of establishments)
      for (const targets of [[], ["ES"], ["DE"], ["ES", "DE", "FR"], ["GB", "CH", "NO"], ["DE", "GB"]]) check(evaluateFiscalRep({ establishment, targets }));
    for (const role of ["manufacturer", "importer", "distributor"] as Role[])
      for (const cats of [[], ...labellingCategories.map((c) => [c.code]), labellingCategories.map((c) => c.code)] as LabellingCategory[][]) {
        const r = evaluateLabelling(role, cats);
        check(r.findings);
        for (const rule of r.rules) {
          const t = localiseLabellingRule(rule, "en");
          expect(t.fallback, rule.id).toBe(false);
          expect(`${t.title} ${t.text} ${t.source.label}`, rule.id).not.toMatch(SPANISH);
          expect(t.source.url, rule.id).not.toContain("/ES/");
        }
      }
    expect([...new Set(missing)]).toEqual([]);
  });

  it("la variante con España como destino del representante fiscal se distingue", () => {
    const es = evaluateFiscalRep({ establishment: "NON_EU", targets: ["ES", "DE"] }).find((f) => f.id.startsWith("frep-required"))!;
    const other = evaluateFiscalRep({ establishment: "NON_EU", targets: ["DE"] }).find((f) => f.id.startsWith("frep-required"))!;
    expect(localiseQuick(es, "en").title).toBe("In Spain you need a fiscal representative");
    expect(localiseQuick(other, "en").title).toBe("You most likely need a fiscal representative");
    const per = evaluateFiscalRep({ establishment: "NON_EU", targets: ["ES", "DE", "FR"] }).find((f) => f.id === "frep-per-country")!;
    expect(localiseQuick(per, "en").title).toBe("Country-by-country review (3)");
  });

  it("traduce títulos, periodos y modelos de todos los plazos", () => {
    const all: CalendarInput = { esVatNonResident: true, oss: true, ioss: true, intraEu: true, intrastat: true };
    for (const year of [2026, 2027, 2028])
      for (const d of buildCalendar(year, all)) {
        const t = localiseDeadline(d, "en");
        expect(t.fallback, d.key).toBe(false);
        expect(`${t.title} ${t.period}`, d.key).not.toMatch(SPANISH);
      }
    const oss = buildCalendar(2027, { ...all, ioss: false, intrastat: false, esVatNonResident: false, intraEu: false }).find((d) => d.key === "oss-2027-1")!;
    expect(localiseDeadline(oss, "en").period).toBe("Q1 2027");
    const ioss = buildCalendar(2027, { ...all, oss: false, intrastat: false, esVatNonResident: false, intraEu: false }).find((d) => d.key === "ioss-2027-3")!;
    expect(localiseDeadline(ioss, "en").period).toBe("March 2027");
    const annual = buildCalendar(2027, all).find((d) => d.key === "390-2026")!;
    expect(localiseDeadline(annual, "en").period).toBe("2026");
  });

  it("traduce todas las opciones de los catálogos", () => {
    const lists = { markets, establishments, channels, products: productTypes, services: serviceOptions, situations, volumes, amazonPrograms, labellingCategories, fiscalRepEstablishments, fiscalRepTargets, labellingRoles, crossBorder: crossBorderOptions } as const;
    for (const [name, list] of Object.entries(lists))
      for (const o of list) {
        const label = en.option(name as keyof typeof lists, o.code);
        expect(label, `${name}:${o.code}`).toBeTruthy();
        expect(label, `${name}:${o.code}`).not.toMatch(SPANISH);
      }
    expect(en.option("markets", "ZZ")).toBeUndefined();
  });

  it("traduce las fuentes de todas las herramientas y pasa EUR-Lex a inglés", () => {
    const unmapped: string[] = [];
    for (const t of tools)
      for (const s of t.sources) {
        const x = en.source(s.url);
        if (!x) unmapped.push(`${t.slug}: ${s.url}`);
        else {
          expect(x.label, s.url).not.toMatch(SPANISH);
          if (s.url.includes("eur-lex")) expect(x.url).toContain("/legal-content/EN/");
        }
      }
    expect(unmapped).toEqual([]);
    expect(en.source("https://example.org/")).toBeUndefined();
  });

  it("el aviso lleva la versión de las reglas", () => {
    const d = disclaimer("en", RULES_VERSION);
    expect(d.fallback).toBe(false);
    expect(d.text).toContain(RULES_VERSION);
    expect(d.text).not.toMatch(SPANISH);
  });
});
