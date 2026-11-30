import { describe, expect, it } from "vitest";
import { wideMatrix } from "./answers-matrix";
import { buildCalendar, CALENDAR_VERSION } from "@/rules/calendar";
import {
  auditQuestions,
  emptyAnswers,
  evaluateAll,
  evaluateAmazon,
  evaluateAudit,
  evaluateEPR,
  evaluateFiscal,
  evaluateLegal,
  evaluateProduct,
  RULES_VERSION,
  type AuditAnswer,
  type Finding,
} from "@/rules/engine";
import { disclaimerEs } from "@/rules/i18n/disclaimer";
import {
  catalogMatchesRules,
  disclaimer,
  getCatalog,
  localiseDeadline,
  localiseFinding,
  localiseLabellingRule,
  localiseQuick,
  type RulesCatalog,
} from "@/rules/i18n";
import {
  evaluateDac7,
  evaluateFiscalRep,
  evaluateLabelling,
  fiscalRepEstablishments,
  fiscalRepTargets,
  labellingCategories,
  labellingRoles,
  QUICK_RULES_VERSION,
  type Dac7Input,
  type QuickFinding,
} from "@/rules/quick-tools";

/** Catálogo ficticio solo para probar el contrato; el real (en.ts) llega en U2. */
const fake: RulesCatalog = {
  forVersions: { engine: RULES_VERSION, quick: QUICK_RULES_VERSION, calendar: CALENDAR_VERSION },
  finding: (id, p) => {
    if (id === "vat-es") return { title: "Spanish VAT", detail: "d" };
    if (id === "oss") return { title: `OSS ${p.level}`, detail: "d" };
    if (/^vat-/.test(id) && p.market) return { title: `VAT in ${p.market}`, detail: "d" };
    return undefined;
  },
  quick: (id, p) => {
    if (id === "dac7-reported") return { title: "Reported", text: "t" };
    if (id === "frep-per-country") return { title: `Review by country (${p.count})`, text: "t" };
    if (id === "rule-weee") return { title: "WEEE", text: "t" };
    return undefined;
  },
  deadlineTitle: (p) => (p === "oss" ? "OSS one-stop shop" : undefined),
  period: (k) => (k.startsWith("oss-") ? "Q1 2027" : undefined),
  option: () => undefined,
  source: (url) => (url.includes("32012L0019") ? { label: "WEEE Directive (EUR-Lex)", url: url.replace("/ES/", "/EN/") } : undefined),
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
    if (en) expect(catalogMatchesRules(en)).toBe(true);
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
  it("sustituye título y detalle, y pasa mercado y nivel a la plantilla", () => {
    const fs = evaluateFiscal({ ...emptyAnswers, markets: ["ES", "DE"], stockMarkets: ["ES", "DE"] });
    const de = fs.find((f) => f.id === "vat-DE")!;
    const es = fs.find((f) => f.id === "vat-es")!;
    expect(localiseFinding(de, "en", fake)).toMatchObject({ title: "VAT in DE", detail: "d", fallback: false, id: "vat-DE", level: de.level, link: de.link });
    expect(localiseFinding(es, "en", fake)).toMatchObject({ title: "Spanish VAT", fallback: false });
  });

  it("el nivel llega al catálogo: las tres variantes de «oss» se piden por separado", () => {
    const get = (crossBorderB2C: "gt10k" | "lt10k" | "unknown") => evaluateFiscal({ ...emptyAnswers, markets: ["ES", "FR"], crossBorderB2C }).find((x) => x.id === "oss")!;
    expect(localiseFinding(get("gt10k"), "en", fake).title).toBe("OSS identified");
    expect(localiseFinding(get("lt10k"), "en", fake).title).toBe("OSS possible");
    expect(localiseFinding(get("unknown"), "en", fake).title).toBe("OSS review");
  });

  it("entrada ausente: texto español y fallback", () => {
    const f = evaluateFiscal({ ...emptyAnswers, establishment: "NON_EU", markets: ["ES"], importsLowValue: true }).find((x) => x.id === "ioss")!;
    expect(localiseFinding(f, "en", fake)).toEqual({ ...f, fallback: true });
  });

  it("hallazgos rápidos por id y con parámetros (count de frep-per-country)", () => {
    const dac = evaluateDac7({ seller: "company", activity: "goods", sales: 100, amount: 5000, platforms: 2 });
    expect(localiseQuick(dac.find((x) => x.id === "dac7-reported")!, "en", fake)).toMatchObject({ title: "Reported", text: "t", fallback: false });
    expect(localiseQuick(dac.find((x) => x.id === "dac7-multi-platform")!, "en", fake).fallback).toBe(true);
    const rep = evaluateFiscalRep({ establishment: "NON_EU", targets: ["ES", "DE", "FR"] }).find((x) => x.id === "frep-per-country")!;
    expect(rep.params).toEqual({ count: 3 });
    expect(localiseQuick(rep, "en", fake)).toMatchObject({ title: "Review by country (3)", fallback: false });
  });

  it("reglas de etiquetado por id con prefijo rule- y fuente traducida", () => {
    const weee = evaluateLabelling("importer", ["electric"]).rules.find((r) => r.id === "rule-weee")!;
    const r = localiseLabellingRule(weee, "en", fake);
    expect(r).toMatchObject({ title: "WEEE", text: "t", fallback: false, ce: false });
    expect(r.source).toEqual({ label: "WEEE Directive (EUR-Lex)", url: weee.source.url.replace("/ES/", "/EN/") });
    const other = evaluateLabelling("importer", ["electric"]).rules.find((x) => x.id === "rule-lvd")!;
    expect(localiseLabellingRule(other, "en", fake)).toEqual({ ...other, fallback: true });
    expect(localiseLabellingRule(other, "es")).toEqual({ ...other, fallback: false });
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

/* ---------- Claves de catálogo: una clave, un texto ---------- */

const allAudit = (): Finding[] => {
  const out: Finding[] = [];
  for (const v of ["yes", "no", "unknown", undefined] as (AuditAnswer | undefined)[]) out.push(...evaluateAudit(Object.fromEntries(auditQuestions.map((q) => [q.id, v]))));
  return out;
};

/** Todos los hallazgos de todos los evaluadores del motor, por la matriz amplia. */
function engineFindings(): Finding[] {
  const out: Finding[] = [];
  for (const a of wideMatrix()) out.push(...evaluateAll(a), ...evaluateFiscal(a), ...evaluateEPR(a), ...evaluateProduct(a), ...evaluateLegal(a), ...evaluateAmazon(a));
  out.push(...allAudit());
  return out;
}

describe("claves de catálogo del motor: (id, nivel) identifica un único texto", () => {
  it("ningún par (id, nivel) tiene dos textos distintos", () => {
    const seen = new Map<string, Set<string>>();
    const all = engineFindings();
    expect(all.length).toBeGreaterThan(50_000);
    for (const f of all) {
      const key = `${f.id}|${f.level}`;
      (seen.get(key) ?? seen.set(key, new Set()).get(key)!).add(`${f.title}\n${f.detail}`);
    }
    const clashes = [...seen].filter(([, v]) => v.size > 1).map(([k, v]) => `${k}: ${v.size} textos`);
    expect(clashes).toEqual([]);
    expect(seen.size).toBeGreaterThan(40);
  });

  it("los ids con varios niveles siguen existiendo (por eso `level` es parte de la clave)", () => {
    const levels = new Map<string, Set<string>>();
    for (const f of engineFindings()) (levels.get(f.id) ?? levels.set(f.id, new Set()).get(f.id)!).add(f.level);
    expect(levels.get("oss")!.size).toBe(3);
    expect(levels.get("legal-shop")!.size).toBe(2);
  });
});

describe("claves de catálogo de los hallazgos rápidos: el id identifica un único texto", () => {
  const dac7Inputs = (): Dac7Input[] => {
    const out: Dac7Input[] = [];
    for (const seller of ["individual", "company", "listed", "public"] as const)
      for (const activity of ["goods", "services", "rental", "transport"] as const)
        for (const [sales, amount] of [[5, 100], [29, 2000], [30, 2000], [29, 2001], [500, 90000]])
          for (const platforms of [0, 1, 2, 5]) out.push({ seller, activity, sales, amount, platforms });
    return out;
  };

  function quickFindings(): QuickFinding[] {
    const out: QuickFinding[] = dac7Inputs().flatMap(evaluateDac7);
    const targetSets = [[], ["ES"], ["DE"], ["ES", "DE"], ["DE", "FR", "GB"], ["CH", "NO"], fiscalRepTargets.map((t) => t.code)];
    for (const e of fiscalRepEstablishments) for (const targets of targetSets) out.push(...evaluateFiscalRep({ establishment: e.code, targets }));
    const catSets = [[], ["other"], ...labellingCategories.map((c) => [c.code]), labellingCategories.map((c) => c.code)];
    for (const r of labellingRoles) for (const cats of catSets) out.push(...evaluateLabelling(r.code, cats as never).findings);
    return out;
  }

  it("ningún id tiene dos textos distintos (salvo el valor de sus parámetros)", () => {
    const seen = new Map<string, Set<string>>();
    const all = quickFindings();
    expect(all.length).toBeGreaterThan(500);
    for (const f of all) {
      const mask = (s: string) => (f.params?.count !== undefined ? s.replace(`(${f.params.count})`, "({count})") : s);
      (seen.get(f.id) ?? seen.set(f.id, new Set()).get(f.id)!).add(`${mask(f.title)}\n${f.text}`);
    }
    const clashes = [...seen].filter(([, v]) => v.size > 1).map(([k, v]) => `${k}: ${v.size} textos`);
    expect(clashes).toEqual([]);
  });

  it("los ids que mostraban variantes ahora están separados", () => {
    const ids = new Set(quickFindings().map((f) => f.id));
    for (const id of ["frep-required-es", "frep-required-other", "dac7-reconcile-individual", "dac7-reconcile-company"]) expect(ids.has(id), id).toBe(true);
    expect(ids.has("frep-required")).toBe(false);
    expect(ids.has("dac7-reconcile")).toBe(false);
  });

  it("frep-per-country lleva su parámetro y ningún otro hallazgo lo lleva", () => {
    for (const f of quickFindings()) {
      if (f.id === "frep-per-country") expect(f.params?.count).toBeGreaterThan(1);
      else expect(f.params).toBeUndefined();
    }
  });

  it("los hallazgos rápidos siguen teniendo id válido y único dentro de su resultado", () => {
    for (const r of [...dac7Inputs().map((i) => evaluateDac7(i)), ...labellingRoles.map((r) => evaluateLabelling(r.code, ["electric", "battery"]).findings)]) {
      for (const f of r) expect(f.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(new Set(r.map((f) => f.id)).size).toBe(r.length);
    }
  });
});

describe("espacios de ids: motor, hallazgos rápidos y reglas de etiquetado no se pisan", () => {
  it("los tres conjuntos son disjuntos y las reglas llevan prefijo rule-", () => {
    const engineIds = new Set(engineFindings().map((f) => f.id));
    const quickIds = new Set<string>();
    const ruleIds = new Set<string>();
    for (const role of labellingRoles) {
      for (const c of [[], ...labellingCategories.map((x) => [x.code])]) {
        const r = evaluateLabelling(role.code, c as never);
        r.findings.forEach((f) => quickIds.add(f.id));
        r.rules.forEach((x) => ruleIds.add(x.id));
      }
    }
    for (const e of fiscalRepEstablishments) evaluateFiscalRep({ establishment: e.code, targets: ["ES", "DE"] }).forEach((f) => quickIds.add(f.id));
    evaluateDac7({ seller: "individual", activity: "services", sales: 100, amount: 9000, platforms: 3 }).forEach((f) => quickIds.add(f.id));
    expect(ruleIds.size).toBeGreaterThanOrEqual(11);
    for (const id of ruleIds) expect(id).toMatch(/^rule-[a-z0-9]+(-[a-z0-9]+)*$/);
    for (const id of quickIds) expect(engineIds.has(id), `quick ${id}`).toBe(false);
    for (const id of ruleIds) {
      expect(engineIds.has(id), `rule ${id}`).toBe(false);
      expect(quickIds.has(id), `rule ${id}`).toBe(false);
    }
  });
});
