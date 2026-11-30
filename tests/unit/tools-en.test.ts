import { describe, expect, it } from "vitest";
import { intlPages } from "@/content/intl";
import { expansionTextEn } from "@/content/intl/tool-labels-en";
import { intentPathEn, needOfFinding, needsOfFindings, quoteHrefEn } from "@/content/intl/tool-links";
import { esToolOf, getToolEn, hubEn, toolEnForEsSlug, toolEnPath, toolsEn } from "@/content/intl/tools-en";
import { channels, establishments, markets } from "@/content/catalog";
import { tools } from "@/content/tools";
import { QUOTE_PATH_EN } from "@/lib/prefill";
import { toolAlternates } from "@/lib/tools-en-seo";
import { buildCalendar, toIcs } from "@/rules/calendar";
import { emptyAnswers, expansionPlan, productTypes, type Answers } from "@/rules/engine";
import { localiseDeadline } from "@/rules/i18n";
import { evaluateFiscal } from "@/rules/engine";

const SPANISH = /[áéíóúñ¿¡]/;

describe("herramientas en inglés (U2)", () => {
  it("cubren las ocho herramientas de captación internacional y ninguna doméstica", () => {
    expect(toolsEn.map((t) => t.esSlug).sort()).toEqual(
      [
        "calendario-fiscal-ecommerce",
        "evaluador-amazon-fba",
        "evaluador-epr-envases",
        "evaluador-etiquetado-marcado-ce",
        "evaluador-gpsr",
        "evaluador-obligaciones-ecommerce",
        "evaluador-oss-ioss",
        "evaluador-representante-fiscal",
      ].sort(),
    );
    for (const dom of ["evaluador-dac7", "calculadora-iva-paises-ue", "calculadora-margen-marketplace", "auditoria-juridica-tienda-online"]) expect(toolEnForEsSlug(dom)).toBeUndefined();
  });

  it("cada una apunta a una herramienta española real y los slugs son únicos", () => {
    for (const t of toolsEn) expect(esToolOf(t).slug).toBe(t.esSlug);
    expect(new Set(toolsEn.map((t) => t.slug)).size).toBe(toolsEn.length);
    for (const f of ["metaTitle", "metaDescription", "h1"] as const) expect(new Set(toolsEn.map((t) => t[f])).size, f).toBe(toolsEn.length);
    expect(getToolEn("oss-ioss-checker")?.esSlug).toBe("evaluador-oss-ioss");
  });

  it("el contenido está en inglés y no promete cifras ni estados de revisión visibles", () => {
    for (const t of toolsEn) {
      const text = [t.name, t.metaTitle, t.metaDescription, t.h1, t.intro, t.scope, ...t.faqs.flatMap((f) => [f.q, f.a]), ...t.sources.map((s) => s.label)].join(" ");
      expect(text, t.slug).not.toMatch(SPANISH);
      expect(text, t.slug).not.toMatch(/\b(?:pending|approved)\b|reviewed by/i);
      expect(t.review.status).toBe("pending");
    }
    expect(`${hubEn.h1} ${hubEn.intro}`).not.toMatch(SPANISH);
  });

  it("las rutas de servicio coinciden con prefill y con páginas inglesas que existen", () => {
    expect(intentPathEn).toEqual({ ...QUOTE_PATH_EN });
    const en = new Set(intlPages.filter((p) => p.locale === "en").map((p) => `/en/${p.slug}/`));
    for (const p of Object.values(intentPathEn)) expect(en.has(p), p).toBe(true);
    for (const t of toolsEn) expect(en.has(intentPathEn[t.need]), t.slug).toBe(true);
  });

  it("de un hallazgo al formulario inglés: necesidad, ruta y #quote", () => {
    // Hallazgos de otros países no enlazan a páginas de España
    for (const id of ["vat-DE", "vat-FR", "vat-gb", "vat-other", "eori", "pack-de", "pack-fr", "pack-it", "pack-nl", "pack-gb", "pack-BE", "stock-transfers"])
      expect(needOfFinding({ id, service: id.startsWith("pack") ? "epr" : "vat" }), id).toBeUndefined();
    expect(needOfFinding({ id: "vat-ES", service: "vat" })).toBe("vat");
    expect(needOfFinding({ id: "pack-es", service: "epr" })).toBe("packaging");
    expect(needOfFinding({ id: "ppwr-ar", service: "epr" })).toBe("epr-rep");
    expect(needOfFinding({ id: "efn", service: "oss" })).toBe("amazon");
    expect(needOfFinding({ id: "dac7", service: "tax" })).toBeUndefined();
    expect(needOfFinding({ id: "frep-required", link: "/servicios/representacion-fiscal/" })).toBe("fiscal-rep");
    const fs = evaluateFiscal({ ...emptyAnswers, establishment: "NON_EU", markets: ["ES"], stockMarkets: ["ES"] });
    const needs = needsOfFindings(fs, "fiscal-rep");
    expect(needs[0]).toBe("fiscal-rep");
    expect(new Set(needs).size).toBe(needs.length);
    expect(quoteHrefEn(["fiscal-rep", "vat"])).toBe("/en/fiscal-representative-spain/?need=fiscal-rep,vat#quote");
  });

  it("hreflang recíproco entre la herramienta española y la inglesa, con x-default inglés", () => {
    const t = toolsEn[0];
    const alt = toolAlternates(t);
    expect(alt.en).toContain(toolEnPath(t));
    expect(alt["x-default"]).toBe(alt.en);
    // Con HOLD_UNREVIEWED (entorno de pruebas) las herramientas no se indexan y no se anuncia la española.
    expect(alt["es-ES"]).toBeUndefined();
  });

  it("los textos del plan de expansión inglés cubren todo lo que produce el motor", () => {
    const mk = (over: Partial<Answers>): Answers => ({ ...emptyAnswers, ...over });
    const seen = new Set<string>();
    for (const establishment of establishments.map((e) => e.code))
      for (const m of markets) {
        const plan = expansionPlan(mk({ establishment, markets: [m.code], stockMarkets: [m.code], products: ["general"] }));
        for (const r of plan.rows) {
          for (const s of r.setup) seen.add(s);
          for (const x of r.recurring) seen.add(x.label);
        }
      }
    for (const p of productTypes) expansionPlan(mk({ products: [p.code], markets: ["DE", "FR", "GB"], stockMarkets: ["DE", "GB"] })).rows.forEach((r) => [...r.setup, ...r.recurring.map((x) => x.label)].forEach((x) => seen.add(x)));
    expect(seen.size).toBeGreaterThan(5);
    expect([...seen].filter((x) => !(x in expansionTextEn))).toEqual([]);
    expect(channels.length).toBeGreaterThan(0);
  });

  it("el archivo .ics inglés usa textos ingleses y el español no cambia", () => {
    const list = buildCalendar(2027, { esVatNonResident: false, oss: true, ioss: false, intraEu: false, intrastat: false }).map((d) => localiseDeadline(d, "en"));
    const en = toIcs(list, "2026-11-30T10:00:00Z", "en");
    expect(en).toContain("X-WR-CALNAME:EU e-commerce compliance calendar");
    expect(en).toContain("SUMMARY:Form 369 · One-Stop Shop (OSS) return (Q1 2027)");
    expect(en).not.toMatch(/Modelo|Calendario/);
    const es = toIcs(buildCalendar(2027, { esVatNonResident: false, oss: true, ioss: false, intraEu: false, intrastat: false }), "2026-11-30T10:00:00Z");
    expect(es).toContain("X-WR-CALNAME:Calendario fiscal ecommerce");
    expect(es).toContain("Modelo 369");
  });

  it("las herramientas españolas siguen siendo las 14 de siempre", () => {
    expect(tools).toHaveLength(14);
  });
});
