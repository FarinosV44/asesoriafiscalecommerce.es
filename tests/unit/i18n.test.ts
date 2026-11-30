import { describe, expect, it } from "vitest";
import { buildCalendar, CALENDAR_VERSION } from "@/rules/calendar";
import { emptyAnswers, evaluateFiscal, RULES_VERSION } from "@/rules/engine";
import { catalogMatchesRules, disclaimer, disclaimerEs, getCatalog, localiseDeadline, localiseFinding, localiseQuick, type RulesCatalog } from "@/rules/i18n";
import { evaluateDac7, evaluateFiscalRep, evaluateLabelling, labellingCategories, QUICK_RULES_VERSION } from "@/rules/quick-tools";

/** Catálogo ficticio solo para probar el contrato; el real (en.ts) llega en U2. */
const fake: RulesCatalog = {
  forVersions: { engine: RULES_VERSION, quick: QUICK_RULES_VERSION, calendar: CALENDAR_VERSION },
  finding: (id, p) => (id === "vat-es" ? { title: "Spanish VAT", detail: "d" } : /^vat-/.test(id) && p.market ? { title: `VAT in ${p.market}`, detail: "d" } : undefined),
  quick: (id) => (id === "dac7-reported" ? { title: "Reported", text: "t" } : undefined),
  deadlineTitle: (p) => (p === "oss" ? "OSS one-stop shop" : undefined),
  period: (k) => (k.startsWith("oss-") ? "Q1 2027" : undefined),
  option: () => undefined,
  source: () => undefined,
  disclaimer: (v) => `Automated guidance (version ${v}).`,
};

describe("i18n: español es la identidad", () => {
  it("no cambia nada y no marca fallback", () => {
    for (const f of evaluateFiscal({ ...emptyAnswers, markets: ["ES", "DE"], stockMarkets: ["ES", "DE"] })) {
      const { fallback, ...rest } = localiseFinding(f, "es");
      expect(fallback).toBe(false);
      expect(rest).toEqual(f);
    }
    for (const q of evaluateFiscalRep({ establishment: "NON_EU", targets: ["ES", "DE"] })) expect(localiseQuick(q, "es")).toEqual({ ...q, fallback: false });
    for (const d of buildCalendar(2027, { esVatNonResident: true, oss: true, ioss: true, intraEu: true, intrastat: true })) expect(localiseDeadline(d, "es")).toEqual({ ...d, fallback: false });
  });

  it("el aviso español es el texto de la web", () => {
    expect(disclaimerEs("2026.11-r2")).toBe("Resultado generado automáticamente con reglas generales (versión 2026.11-r2). Es una orientación, no un dictamen: la conclusión sobre tu caso requiere revisión profesional de tus datos.");
    expect(disclaimer("es", "x")).toEqual({ text: disclaimerEs("x"), fallback: false });
  });
});

describe("i18n: inglés sin catálogo cae en español con fallback", () => {
  it("U0 no trae catálogo inglés todavía (lo añade U2)", () => {
    expect(getCatalog("es")).toBeUndefined();
    const en = getCatalog("en");
    if (en) expect(catalogMatchesRules(en)).toBe(true); // cuando exista, tiene que cubrir las versiones vigentes
  });

  it("devuelve el texto español y fallback: true", () => {
    const [f] = evaluateFiscal({ ...emptyAnswers, markets: ["ES", "DE"], stockMarkets: ["ES", "DE"] });
    if (!getCatalog("en")) {
      expect(localiseFinding(f, "en")).toEqual({ ...f, fallback: true });
      expect(disclaimer("en", "v").fallback).toBe(true);
    }
  });
});

describe("i18n: contrato con un catálogo (inyectado)", () => {
  it("sustituye título y detalle y pasa el mercado de las plantillas vat-{m}", () => {
    const fs = evaluateFiscal({ ...emptyAnswers, markets: ["ES", "DE"], stockMarkets: ["ES", "DE"] });
    const de = fs.find((f) => f.id === "vat-DE")!;
    const es = fs.find((f) => f.id === "vat-es")!;
    expect(localiseFinding(de, "en", fake)).toMatchObject({ title: "VAT in DE", detail: "d", fallback: false, id: "vat-DE", level: de.level, link: de.link });
    expect(localiseFinding(es, "en", fake)).toMatchObject({ title: "Spanish VAT", fallback: false });
  });

  it("entrada ausente: texto español y fallback", () => {
    const f = evaluateFiscal({ ...emptyAnswers, crossBorderB2C: "gt10k", markets: ["ES", "FR"] }).find((x) => x.id === "oss")!;
    expect(localiseFinding(f, "en", fake)).toEqual({ ...f, fallback: true });
  });

  it("hallazgos rápidos por id, que ahora existe en todos", () => {
    const q = evaluateDac7({ seller: "company", activity: "goods", sales: 100, amount: 5000, platforms: 2 }).find((x) => x.id === "dac7-reported")!;
    expect(localiseQuick(q, "en", fake)).toMatchObject({ title: "Reported", text: "t", fallback: false });
    const other = evaluateDac7({ seller: "company", activity: "goods", sales: 100, amount: 5000, platforms: 2 }).find((x) => x.id === "dac7-multi-platform")!;
    expect(localiseQuick(other, "en", fake).fallback).toBe(true);
  });

  it("plazos: título por prefijo de la clave y periodo por clave completa; si falta uno, fallback", () => {
    const ds = buildCalendar(2027, { esVatNonResident: true, oss: true, ioss: false, intraEu: true, intrastat: false });
    const oss = ds.find((d) => d.key.startsWith("oss-"))!;
    expect(localiseDeadline(oss, "en", fake)).toMatchObject({ title: "OSS one-stop shop", period: "Q1 2027", fallback: false, date: oss.date, model: oss.model });
    const m390 = ds.find((d) => d.key.startsWith("390-"))!;
    expect(localiseDeadline(m390, "en", fake)).toEqual({ ...m390, fallback: true });
  });

  it("aviso y coincidencia de versiones", () => {
    expect(disclaimer("en", "v1", fake)).toEqual({ text: "Automated guidance (version v1).", fallback: false });
    expect(catalogMatchesRules(fake)).toBe(true);
    expect(catalogMatchesRules({ ...fake, forVersions: { ...fake.forVersions, engine: "2020.01" } })).toBe(false);
  });
});

describe("ids estables en los hallazgos rápidos y en las reglas de etiquetado", () => {
  const unique = (ids: string[]) => new Set(ids).size === ids.length;

  it("todo QuickFinding tiene id no vacío y único dentro de su resultado", () => {
    const results = [
      ...(["individual", "company", "listed", "public"] as const).flatMap((seller) =>
        (["goods", "services", "rental", "transport"] as const).flatMap((activity) =>
          [{ sales: 5, amount: 100, platforms: 1 }, { sales: 100, amount: 9000, platforms: 3 }].map((v) => evaluateDac7({ seller, activity, ...v })),
        ),
      ),
      ...(["ES", "EU", "AGREEMENT", "NON_EU"] as const).flatMap((establishment) => [[], ["ES"], ["DE", "FR", "GB"], ["ES", "DE", "CH"]].map((targets) => evaluateFiscalRep({ establishment, targets }))),
      ...(["manufacturer", "importer", "distributor"] as const).flatMap((role) => [[], ["other"], labellingCategories.map((c) => c.code)].map((cats) => evaluateLabelling(role, cats as never).findings)),
    ];
    expect(results.length).toBeGreaterThan(50);
    for (const r of results) {
      for (const f of r) expect(f.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(unique(r.map((f) => f.id))).toBe(true);
    }
  });

  it("los ids de hallazgos rápidos no chocan con los del motor", () => {
    const engineIds = new Set(evaluateFiscal({ ...emptyAnswers, establishment: "NON_EU", markets: ["ES", "DE", "GB"], stockMarkets: ["ES", "GB"], importsLowValue: true, channels: ["amazon_paneu"] }).map((f) => f.id));
    const quick = [
      ...evaluateDac7({ seller: "individual", activity: "services", sales: 100, amount: 9000, platforms: 3 }),
      ...evaluateFiscalRep({ establishment: "NON_EU", targets: ["ES", "DE", "GB"] }),
      ...evaluateLabelling("importer", ["electric"]).findings,
    ];
    for (const q of quick) expect(engineIds.has(q.id), q.id).toBe(false);
  });

  it("cada LabellingRule tiene id único en todo el catálogo", () => {
    const ids = labellingCategories.flatMap((c) => evaluateLabelling("importer", [c.code]).rules.map((r) => r.id));
    expect(ids.length).toBeGreaterThanOrEqual(11);
    expect(unique(ids)).toBe(true);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
});
