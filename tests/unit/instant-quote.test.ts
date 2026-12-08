/**
 * Presupuesto al instante público (D-096): cada cifra sale de la fuente única de honorarios (fees.ts, prices.ts) y cambia con ella, lo que
 * no tiene precio publicado sale «a medida», los costes de terceros van aparte sin cifras inventadas, español e inglés son paralelos,
 * ningún texto interno del personal llega al navegador, el formulario de presupuesto se rellena con la selección y la ruta está en los
 * registros (mapa del sitio, catálogo de agentes, selector de idioma).
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InstantQuote as InstantQuoteComponent } from "@/components/instant-quote/instant-quote";
import { feesByEsSlug, feesByIntent, formatFee } from "@/content/fees";
import { roadmapEs } from "@/content/roadmap-es";
import { roadmapEn } from "@/content/intl/roadmap-en";
import { ROADMAP_FLAGS } from "@/rules/roadmap";
import {
  DEFAULT_NEEDS,
  INSTANT_QUOTE_COPY,
  LINE_DEFS,
  needAvailable,
  QUOTE_CHANNELS,
  QUOTE_COMPANIES,
  QUOTE_NEEDS,
  THIRD_PARTY_DEFS,
  type QuoteChannel,
  type QuoteCompany,
  type QuoteInput,
  type QuoteLang,
  type QuoteNeed,
} from "@/content/instant-quote";
import { pricesByEsSlug } from "@/content/prices";
import { feeOf } from "@/content/service-catalog";
import { FNMT_REPRESENTATIVE_CERTIFICATE_CENTS } from "@/content/third-party-costs";
import { buildInstantQuote, defaultInput, instantQuoteSearch, normalizeInput, parseInstantQuoteParams, quoteFormHref, quoteNote } from "@/lib/instant-quote/engine";
import { INSTANT_QUOTE_NOTE_KEY, readInstantQuoteNote, saveInstantQuoteNote } from "@/lib/instant-quote/note";
import { intlSelectionFromPrefill, quoteSelectionFromPrefill } from "@/lib/prefill-state";
import { parseQuotePrefillLight } from "@/lib/prefill-light";
import { reachable, rel, SRC } from "./import-graph";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 30_000 });

const T = await import("@/server/offers/templates");
const { buildOfferCatalog } = await import("@/server/offers/catalog-data");
const catalog = buildOfferCatalog();

const LANGS: QuoteLang[] = ["es", "en"];
const subsets = <T,>(xs: readonly T[]): T[][] => xs.reduce<T[][]>((acc, x) => acc.concat(acc.map((s) => [...s, x])), [[]]);
/** Todas las entradas posibles: 3 tipos de empresa × 2 canales × 128 combinaciones de necesidades. */
const ALL_INPUTS: QuoteInput[] = QUOTE_COMPANIES.flatMap((company) => QUOTE_CHANNELS.flatMap((channel) => subsets(QUOTE_NEEDS).map((needs) => ({ company, channel, needs }))));

const rows = (q: ReturnType<typeof buildInstantQuote>) => [...q.sections[0].rows, ...q.sections[1].rows];
const rowOf = (q: ReturnType<typeof buildInstantQuote>, id: string) => rows(q).find((r) => r.id === id);

describe("las cifras salen de la fuente única de honorarios", () => {
  const nonEu = (needs: QuoteNeed[], channel: QuoteChannel = "amazon"): QuoteInput => ({ company: "non-eu", channel, needs });

  it("cada partida con precio enseña exactamente el honorario publicado, con «desde» y rangos tal cual", () => {
    const q = buildInstantQuote(nonEu(["vat-registration", "roi-vies", "fiscal-rep", "vat-management", "oss", "epr-packaging", "lucid"]), "es");
    // Se lee directamente de las tablas, sin pasar por las referencias del catálogo.
    const rep = feesByEsSlug["representacion-fiscal"]!;
    const expected: Record<string, ReturnType<typeof feeOf>> = {
      "vat-nif-alta": rep[0],
      "roi-alta": pricesByEsSlug["intrastat-roi-vies"]![0].fee,
      "rep-annual": rep[1],
      "vat-mgmt": pricesByEsSlug["iva-internacional"]![2].fee,
      "oss-alta": pricesByEsSlug["oss-ioss"]![0].fee,
      "oss-returns": pricesByEsSlug["oss-ioss"]![1].fee,
      "epr-rep-registration": feesByIntent["epr-rep"]![0],
      "epr-rep-annual": feesByIntent["epr-rep"]![1],
      "epr-returns": pricesByEsSlug["epr-registro-envases"]![2].fee,
      "lucid-prep": pricesByEsSlug["registro-lucid-alemania"]![0].fee,
      "lucid-annual": pricesByEsSlug["registro-lucid-alemania"]![1].fee,
    };
    for (const [id, fee] of Object.entries(expected)) {
      const row = rowOf(q, id);
      expect(row, id).toBeDefined();
      expect(row!.price, id).toBe(formatFee(fee!, "es"));
    }
    expect(rowOf(q, "rep-annual")!.price).toContain("–"); // rango publicado
    expect(rowOf(q, "oss-returns")!.price).toContain("desde"); // «desde» publicado
  });

  it("el importe de la fila es el honorario por la cantidad, con «desde» y rango conservados", () => {
    const q = buildInstantQuote(nonEu(["vat-management", "oss", "fiscal-rep"]), "es");
    const mgmt = pricesByEsSlug["iva-internacional"]![2].fee!;
    expect(rowOf(q, "vat-mgmt")!.amount).toBe(formatFee({ from: mgmt.from * 12, unit: "once", startingAt: true }, "es"));
    const ret = pricesByEsSlug["oss-ioss"]![1].fee!;
    expect(rowOf(q, "oss-returns")!.amount).toBe(formatFee({ from: ret.from * 4, unit: "once", startingAt: true }, "es"));
    const rep = feesByEsSlug["representacion-fiscal"]![1]!;
    expect(rowOf(q, "rep-annual")!.amount).toBe(formatFee({ from: rep.from, to: rep.to, unit: "once" }, "es"));
  });

  it("los totales suman los honorarios publicados y no cuentan las partidas a medida", () => {
    const q = buildInstantQuote(nonEu(["vat-registration", "roi-vies", "fiscal-rep"]), "es");
    const rep = feesByEsSlug["representacion-fiscal"]!;
    const roi = pricesByEsSlug["intrastat-roi-vies"]![0].fee!;
    const setupLow = rep[0]!.from + roi.from;
    const setupHigh = rep[0]!.to! + roi.from;
    expect(q.sections[0].total.text).toBe(formatFee({ from: setupLow, to: setupHigh, unit: "once" }, "es"));
    expect(q.sections[0].total.custom).toBe(2); // NIF-M y ayuda con la FNMT
    expect(q.sections[1].total.text).toBe(formatFee({ from: rep[1]!.from, to: rep[1]!.to, unit: "once" }, "es"));
    expect(q.firstYear.text).toBe(formatFee({ from: setupLow + rep[1]!.from, to: setupHigh + rep[1]!.to!, unit: "once" }, "es"));
    expect(q.secondYear.text).toBe(q.sections[1].total.text);
  });

  it("con un «desde» en la suma, el total es «desde» (nunca un máximo inventado)", () => {
    const q = buildInstantQuote(nonEu(["fiscal-rep", "oss"]), "es");
    expect(q.firstYear.text).toMatch(/^desde /);
    expect(q.sections[1].total.text).toMatch(/^desde /);
  });

  it("si cambia un honorario en la fuente única, cambia la tabla (precio, importe y totales)", () => {
    const rep = feesByEsSlug["representacion-fiscal"]!;
    const original = rep[1];
    const input = nonEu(["fiscal-rep"]);
    const before = buildInstantQuote(input, "es");
    try {
      rep[1] = { from: 777, to: 888, unit: "year" };
      const after = buildInstantQuote(input, "es");
      expect(after.sections[1].rows[0].price).toBe(formatFee(rep[1], "es"));
      expect(after.sections[1].rows[0].price).toContain("777");
      expect(after.sections[1].total.text).toContain("777");
      expect(after.firstYear.text).not.toBe(before.firstYear.text);
      expect(JSON.stringify(after)).not.toContain(String(original!.from));
    } finally {
      rep[1] = original;
    }
    expect(buildInstantQuote(input, "es")).toEqual(before);
  });

  it("si una partida pierde su precio publicado, pasa a «a medida» y deja de sumar", () => {
    const list = pricesByEsSlug["intrastat-roi-vies"]!;
    const original = list[0].fee;
    const input = nonEu(["roi-vies"]);
    try {
      list[0].fee = null;
      const q = buildInstantQuote(input, "es");
      const row = rowOf(q, "roi-alta")!;
      expect(row.price).toBeNull();
      expect(row.amount).toBeNull();
      expect(q.firstYear.text).toBeNull();
    } finally {
      list[0].fee = original;
    }
  });

  it("para cualquier entrada, todo importe de una fila es un honorario publicado por su cantidad (barrido completo)", () => {
    const published = new Set<number>();
    const collect = (f: { from: number; to?: number } | null | undefined) => {
      if (!f) return;
      published.add(f.from);
      if (f.to !== undefined) published.add(f.to);
    };
    Object.values(feesByEsSlug).forEach((l) => l.forEach(collect));
    Object.values(feesByIntent).forEach((l) => l?.forEach(collect));
    Object.values(pricesByEsSlug).forEach((l) => l.forEach((i) => collect(i.fee)));
    for (const input of ALL_INPUTS) {
      for (const lang of LANGS) {
        const q = buildInstantQuote(input, lang);
        for (const r of rows(q)) {
          if (r.price === null) {
            expect(r.amount, `${r.id} sin precio no puede tener importe`).toBeNull();
            continue;
          }
          const price = r.price.replace(/ /g, " ");
          const nums = (price.match(/\d+/g) ?? []).map(Number);
          expect(nums.length, `${r.id}: ${price}`).toBeGreaterThan(0);
          for (const n of nums) expect(published.has(n), `${r.id}: ${n} no es un honorario publicado`).toBe(true);
        }
      }
    }
  });
});

describe("lo que no tiene precio publicado sale «a medida»", () => {
  it("las partidas sin honorario no llevan precio ni importe y no suman", () => {
    const q = buildInstantQuote({ company: "non-eu", channel: "amazon", needs: ["vat-registration", "vat-management"] }, "es");
    for (const id of ["vat-nif-m", "vat-fnmt-help", "vat-mgmt-nil"]) {
      const r = rowOf(q, id)!;
      expect(r.price, id).toBeNull();
      expect(r.amount, id).toBeNull();
    }
    expect(q.sections[0].total.custom).toBe(2);
    expect(q.sections[1].total.custom).toBe(1);
  });

  it("la tabla enseña «A medida» (y «Tailored» en inglés) y lleva al formulario, sin ninguna cifra en esas filas", () => {
    const es = renderToStaticMarkup(createElement(InstantQuoteComponent, { lang: "es" }));
    expect(es).toContain("A medida");
    expect(es).toContain("Sin precio publicado: pídenos presupuesto.");
    // next/link quita la barra final fuera de Next (en la aplicación, `trailingSlash` la devuelve).
    expect(es).toMatch(/href="\/presupuesto\/?\?servicios=/);
    const en = renderToStaticMarkup(createElement(InstantQuoteComponent, { lang: "en" }));
    expect(en).toContain("Tailored");
    expect(en).toContain("No published price: ask us for a quote.");
    expect(en).toMatch(/href="\/en\/quote\/?\?need=/);
  });

  it("una empresa de la UE sin representante tiene el alta y la ventanilla única a medida (D-092: sin honorario publicado)", () => {
    const q = buildInstantQuote({ company: "eu", channel: "amazon", needs: ["vat-registration", "oss"] }, "en");
    expect(rowOf(q, "vat-nif-alta-eu")!.price).toBeNull();
    expect(rowOf(q, "oss-eu")!.price).toBeNull();
    expect(rowOf(q, "vat-nif-alta")).toBeUndefined();
    expect(q.firstYear.text).toBeNull();
  });

  it("con representante, la empresa de la UE usa el honorario publicado de NIF y alta", () => {
    const q = buildInstantQuote({ company: "eu", channel: "amazon", needs: ["vat-registration", "fiscal-rep"] }, "en");
    expect(rowOf(q, "vat-nif-alta")!.price).toBe(formatFee(feesByEsSlug["representacion-fiscal"]![0], "en"));
    expect(rowOf(q, "vat-nif-alta-eu")).toBeUndefined();
  });
});

describe("costes de terceros: suplidos aparte, sin cifras inventadas", () => {
  it("la FNMT lleva su tarifa pública (24 € + IVA) y el resto «según presupuesto del tercero»", () => {
    const q = buildInstantQuote({ company: "non-eu", channel: "amazon", needs: ["vat-registration", "fiscal-rep", "epr-packaging", "lucid"] }, "es");
    const byId = Object.fromEntries([...q.thirdParty, ...q.direct].map((t) => [t.id, t]));
    expect(FNMT_REPRESENTATIVE_CERTIFICATE_CENTS).toBe(2400);
    expect(byId["fnmt-certificate"].amount).toBe(formatFee({ from: 24, unit: "once" }, "es"));
    expect(byId["fnmt-certificate"].amount).toContain("24");
    expect(byId["fnmt-certificate"].amount).toContain("IVA");
    for (const id of ["translations", "notary", "apostille", "scrap", "dual-system"]) {
      expect(byId[id], id).toBeDefined();
      expect(byId[id].amount, id).toBeNull();
    }
    // Solo FNMT, traducciones, notaría y apostilla son suplidos; SCRAP y sistema dual los contrata y paga la empresa directamente (M4).
    expect(q.thirdParty.map((t) => t.id)).toEqual(["fnmt-certificate", "translations", "notary", "apostille"]);
    expect(q.direct.map((t) => t.id)).toEqual(["scrap", "dual-system"]);
    // Ningún suplido suma a los honorarios.
    const withoutThird = buildInstantQuote({ company: "non-eu", channel: "amazon", needs: ["vat-registration", "fiscal-rep", "epr-packaging", "lucid"] }, "es");
    expect(withoutThird.firstYear.text).not.toContain("24 €");
  });

  it("la apostilla y el certificado de la FNMT solo salen para empresas de fuera de la UE", () => {
    const eu = buildInstantQuote({ company: "eu", channel: "amazon", needs: ["vat-registration", "fiscal-rep"] }, "es");
    expect(eu.thirdParty.map((t) => t.id)).toEqual(["translations", "notary"]);
    const nif = buildInstantQuote({ company: "eu-nif", channel: "amazon", needs: ["roi-vies"] }, "es");
    expect(nif.thirdParty).toEqual([]);
    expect(nif.direct).toEqual([]);
  });

  it("la página separa los suplidos de lo que la empresa contrata y paga directamente", () => {
    const html = (lang: QuoteLang) => renderToStaticMarkup(createElement(InstantQuoteComponent, { lang }));
    // La selección por defecto no tiene envases: no sale el bloque de pago directo.
    expect(html("es")).not.toContain("Costes que contratas y pagas directamente");
    const q = buildInstantQuote({ company: "non-eu", channel: "amazon", needs: ["epr-packaging", "lucid"] }, "es");
    expect(q.thirdParty).toEqual([]);
    expect(q.direct.map((t) => t.id)).toEqual(["scrap", "dual-system"]);
    expect(INSTANT_QUOTE_COPY.es.quote.thirdParty.directTitle).toBe("Costes que contratas y pagas directamente");
    expect(INSTANT_QUOTE_COPY.en.quote.thirdParty.directTitle).toBe("Costs you contract and pay directly");
  });

  it("los únicos costes de terceros con cifra son los que tienen tarifa pública", () => {
    expect(THIRD_PARTY_DEFS.filter((t) => t.fee).map((t) => t.id)).toEqual(["fnmt-certificate"]);
  });

  it("la página dice que son suplidos estimados que se facturan al coste", () => {
    expect(renderToStaticMarkup(createElement(InstantQuoteComponent, { lang: "es" }))).toContain("Costes de terceros: suplidos estimados, se facturan al coste");
    expect(renderToStaticMarkup(createElement(InstantQuoteComponent, { lang: "en" }))).toContain("Third-party costs: estimated disbursements, invoiced at cost");
  });
});

describe("estructura del presupuesto", () => {
  it("separa alta, primer año y renovación; el segundo año repite lo recurrente sin el alta", () => {
    const q = buildInstantQuote({ company: "non-eu", channel: "amazon", needs: ["vat-registration", "fiscal-rep", "vat-management"] }, "es");
    const [setup, y1, y2] = q.sections;
    expect(setup.rows.map((r) => r.id)).toEqual(["vat-nif-alta", "vat-nif-m", "vat-fnmt-help"]);
    expect(y1.rows.map((r) => r.id)).toEqual(["rep-annual", "vat-mgmt", "vat-mgmt-nil"]);
    expect(y2.rows).toEqual(y1.rows);
    expect(y2.rows.some((r) => setup.rows.some((s) => s.id === r.id))).toBe(false);
  });

  it("marca obligatorio, según el caso y opcional", () => {
    const nonEu = buildInstantQuote({ company: "non-eu", channel: "amazon", needs: ["vat-registration", "roi-vies", "fiscal-rep", "vat-management", "oss"] }, "es");
    expect(rowOf(nonEu, "rep-annual")!.requirement).toBe("mandatory");
    expect(rowOf(nonEu, "vat-nif-alta")!.requirement).toBe("mandatory");
    expect(rowOf(nonEu, "roi-alta")!.requirement).toBe("conditional");
    expect(rowOf(nonEu, "vat-nif-m")!.requirement).toBe("conditional");
    expect(rowOf(nonEu, "vat-mgmt")!.requirement).toBe("optional");
    expect(rowOf(nonEu, "oss-alta")!.requirement).toBe("optional");
    const eu = buildInstantQuote({ company: "eu", channel: "own-shop", needs: ["vat-registration", "roi-vies", "fiscal-rep"] }, "es");
    expect(rowOf(eu, "rep-annual")!.requirement).toBe("optional");
    expect(rowOf(eu, "roi-alta")!.requirement).toBe("conditional"); // también con tienda propia (L2)
    expect(rowOf(eu, "vat-nif-alta")!.requirement).toBe("conditional");
  });

  it("la representación fiscal solo es obligatoria con Amazon o con el alta de IVA elegida; si no, según el caso (M2)", () => {
    const rep = (company: QuoteCompany, channel: QuoteChannel, needs: QuoteNeed[]) => rowOf(buildInstantQuote({ company, channel, needs }, "es"), "rep-annual")!.requirement;
    expect(rep("non-eu", "amazon", ["fiscal-rep"])).toBe("mandatory");
    expect(rep("non-eu", "own-shop", ["fiscal-rep", "vat-registration"])).toBe("mandatory");
    expect(rep("non-eu", "own-shop", ["fiscal-rep"])).toBe("conditional");
    expect(rep("eu", "amazon", ["fiscal-rep"])).toBe("optional");
    for (const lang of LANGS) {
      const why = rowOf(buildInstantQuote({ company: "non-eu", channel: "own-shop", needs: ["fiscal-rep"] }, lang), "rep-annual")!.why;
      expect(why.startsWith(lang === "es" ? "Si tienes obligaciones de IVA en España" : "If you have VAT obligations in Spain")).toBe(true);
      expect(why).toContain(lang === "es" ? "solo Noruega" : "only Norway");
    }
  });

  it("el ROI con tienda propia es según el caso y la comprobación censal es un paso nuestro, no un requisito (L2)", () => {
    expect(rowOf(buildInstantQuote({ company: "non-eu", channel: "own-shop", needs: ["roi-vies"] }, "es"), "roi-alta")!.requirement).toBe("conditional");
    const census = rowOf(buildInstantQuote({ company: "eu-nif", channel: "amazon", needs: ["roi-vies"] }, "es"), "roi-census-check")!;
    expect(census.requirement).toBe("optional");
    expect(census.why).toContain("paso nuestro");
  });

  it("el representante autorizado de envases en Alemania es una partida a medida, según el caso, con el texto de la hoja de ruta (M3)", () => {
    const flags = ROADMAP_FLAGS.ppwrRepSuspension;
    // Si el acuerdo provisional se publica, hay que revisar este texto y el de la hoja de ruta.
    expect(flags.inForce).toBe(false);
    const q = buildInstantQuote({ company: "eu", channel: "amazon", needs: ["lucid"] }, "es");
    const rep = rowOf(q, "lucid-de-rep")!;
    expect(rep.price).toBeNull();
    expect(rep.amount).toBeNull();
    expect(rep.requirement).toBe("conditional");
    expect(rep.prior).toBe(true);
    for (const [lang, roadmap] of [["es", roadmapEs], ["en", roadmapEn]] as const) {
      for (const [company, euEstablished] of [["non-eu", false], ["eu", true]] as const) {
        const step = roadmap.steps["pack-de-rep"]({ euEstablished, flags: ROADMAP_FLAGS } as never);
        const mine = rowOf(buildInstantQuote({ company, channel: "amazon", needs: ["lucid"] }, lang), "lucid-de-rep")!;
        // El texto de la hoja de ruta, tal cual, más la nota de la hoja de ruta cuando existe.
        expect(mine.why.startsWith(step.why), `${lang} ${company}`).toBe(true);
        if (step.note) expect(mine.why.endsWith(step.note), `${lang} ${company} nota`).toBe(true);
      }
    }
  });

  it("los textos no dan plazos de tramitación ni duraciones en semanas", () => {
    const all = JSON.stringify(INSTANT_QUOTE_COPY) + ALL_INPUTS.filter((_, i) => i % 5 === 0).flatMap((i) => LANGS.map((l) => JSON.stringify(buildInstantQuote(i, l)))).join(" ");
    expect(all).not.toMatch(/semanas?|weeks?/i);
  });

  it("si no se acepta el encargo, se devuelve íntegro lo pagado (D-045), no «no se cobra» (M1)", () => {
    expect(INSTANT_QUOTE_COPY.es.quote.priorNote).toContain("Si no la aceptamos, te devolvemos íntegro lo que hayas pagado por ella");
    expect(INSTANT_QUOTE_COPY.en.quote.priorNote).toContain("If we do not accept it, we refund in full anything you paid for it");
    expect(INSTANT_QUOTE_COPY.es.quote.priorNote).not.toContain("no se cobra");
    expect(INSTANT_QUOTE_COPY.en.quote.priorNote).not.toContain("not charged");
  });

  it("los títulos de las páginas caben en 60 caracteres (nit)", () => {
    for (const lang of LANGS) expect(INSTANT_QUOTE_COPY[lang].meta.title.length).toBeLessThanOrEqual(60);
  });

  it("el total del pie de la tabla repite cuántas partidas a medida no cuenta, y el alta vacía lo dice (L4)", () => {
    const html = renderToStaticMarkup(createElement(InstantQuoteComponent, { lang: "es" }));
    expect(html).toContain("Sin contar 2 partidas a medida");
    // Por defecto hay alta, así que la tarjeta no usa el texto de «sin alta»; el texto existe para cuando la selección no tiene trámites de alta.
    expect(html).not.toContain("Sin partidas de alta");
    expect(buildInstantQuote({ company: "eu-nif", channel: "amazon", needs: ["vat-management"] }, "es").sections[0].rows).toEqual([]);
    expect(INSTANT_QUOTE_COPY.es.quote.summary.noSetup).toBe("Sin partidas de alta");
    expect(INSTANT_QUOTE_COPY.en.quote.summary.noSetup).toBe("No set-up items");
  });

  it("marca lo que necesita la aceptación previa del encargo (representación fiscal y EPR), y nada más", () => {
    const q = buildInstantQuote({ company: "non-eu", channel: "amazon", needs: [...QUOTE_NEEDS] }, "es");
    const prior = rows(q).filter((r) => r.prior).map((r) => r.id).sort();
    expect(prior).toEqual(["epr-rep-annual", "epr-rep-registration", "epr-returns", "lucid-de-rep", "rep-annual", "vat-nif-alta"].sort());
    expect(q.hasPrior).toBe(true);
    expect(buildInstantQuote({ company: "eu-nif", channel: "amazon", needs: ["roi-vies", "vat-management"] }, "es").hasPrior).toBe(false);
    // Coincide con el catálogo de servicios: la representación fiscal y el EPR de envases con representante exigen aceptación previa.
    const html = renderToStaticMarkup(createElement(InstantQuoteComponent, { lang: "es" }));
    expect(html).toContain("Sujeto a aceptación previa del encargo");
  });

  it("una empresa con NIF español no ve el alta de IVA y su selección se limpia", () => {
    expect(needAvailable("vat-registration", "eu-nif")).toBe(false);
    const q = buildInstantQuote({ company: "eu-nif", channel: "amazon", needs: ["vat-registration", "roi-vies"] }, "es");
    expect(q.input.needs).toEqual(["roi-vies"]);
    expect(rowOf(q, "roi-census-check")).toBeDefined();
    expect(rowOf(q, "roi-census-check")!.price).toBeNull();
  });

  it("sin necesidades marcadas, el presupuesto está vacío y no falla", () => {
    const q = buildInstantQuote({ company: "non-eu", channel: "amazon", needs: [] }, "es");
    expect(q.empty).toBe(true);
    expect(q.firstYear.text).toBeNull();
    expect(q.thirdParty).toEqual([]);
  });

  it("una entrada hostil se normaliza (códigos desconocidos y repetidos)", () => {
    const n = normalizeInput({ company: "non-eu", channel: "amazon", needs: ["oss", "oss", "nada" as QuoteNeed, "vat-registration"] });
    expect(n.needs).toEqual(["vat-registration", "oss"]);
  });

  it("el IVA y el carácter orientativo van en la página, en español y en inglés", () => {
    const es = renderToStaticMarkup(createElement(InstantQuoteComponent, { lang: "es" }));
    expect(es).toContain("Los importes no incluyen IVA");
    expect(es).toContain("Stripe Tax");
    expect(es).toContain("Presupuesto orientativo y sin compromiso");
    const en = renderToStaticMarkup(createElement(InstantQuoteComponent, { lang: "en" }));
    expect(en).toContain("Amounts exclude VAT");
    expect(en).toContain("Stripe Tax");
  });

  it("la tabla es una tabla accesible, con acciones de correo y de impresión", () => {
    const html = renderToStaticMarkup(createElement(InstantQuoteComponent, { lang: "es" }));
    expect(html).toContain("<table");
    expect(html).toContain('scope="col"');
    expect(html).toContain("Recibir este presupuesto por correo");
    expect(html).toContain("Imprimir / PDF");
    expect(html).toContain("data-print-quote");
  });
});

describe("español e inglés son paralelos", () => {
  const shape = (v: unknown): unknown => (typeof v === "function" ? "fn" : Array.isArray(v) ? v.map(shape) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v);

  it("los textos tienen las mismas claves y ninguno está vacío", () => {
    expect(shape(INSTANT_QUOTE_COPY.en)).toEqual(shape(INSTANT_QUOTE_COPY.es));
    const empties: string[] = [];
    const walk = (v: unknown, p: string) => {
      if (typeof v === "string") {
        if (!v.trim()) empties.push(p);
      } else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${p}.${k}`);
    };
    walk(INSTANT_QUOTE_COPY, "copy");
    expect(empties).toEqual([]);
  });

  it("toda partida tiene etiqueta, motivo y notas en los dos idiomas", () => {
    for (const l of LINE_DEFS) {
      for (const input of ALL_INPUTS.filter((i) => i.needs.includes(l.need)).slice(0, 40)) {
        const label = typeof l.label === "function" ? l.label(input) : l.label;
        for (const lang of LANGS) {
          expect(label[lang].trim(), `${l.id} etiqueta ${lang}`).not.toBe("");
          expect(l.why(input)[lang].trim(), `${l.id} motivo ${lang}`).not.toBe("");
          if (l.note) expect(l.note[lang].trim(), `${l.id} nota ${lang}`).not.toBe("");
          if (l.qty) expect(l.qty.text[lang].trim()).not.toBe("");
        }
      }
    }
    for (const t of THIRD_PARTY_DEFS) for (const lang of LANGS) expect(t.label[lang].trim(), t.id).not.toBe("");
  });

  it("para cualquier entrada, el español y el inglés dan las mismas filas, requisitos y totales numéricos", () => {
    for (const input of ALL_INPUTS) {
      const es = buildInstantQuote(input, "es");
      const en = buildInstantQuote(input, "en");
      expect(rows(en).map((r) => [r.id, r.requirement, r.prior, r.price === null])).toEqual(rows(es).map((r) => [r.id, r.requirement, r.prior, r.price === null]));
      expect(en.thirdParty.map((t) => [t.id, t.amount === null])).toEqual(es.thirdParty.map((t) => [t.id, t.amount === null]));
      expect(en.firstYear.text === null).toBe(es.firstYear.text === null);
      for (const r of rows(en)) {
        // El inglés no lleva palabras del español en los importes.
        expect(`${r.price ?? ""} ${r.amount ?? ""}`).not.toMatch(/desde|por declaración|\/año|\/mes|\bIVA\b/);
        expect(`${r.price ?? ""} ${r.amount ?? ""}`).not.toMatch(/undefined|NaN/);
      }
    }
  });

  it("las dos páginas pintan sus textos y ninguna lleva «undefined» ni «NaN»", () => {
    for (const lang of LANGS) {
      const html = renderToStaticMarkup(createElement(InstantQuoteComponent, { lang }));
      expect(html).not.toMatch(/undefined|NaN/);
      expect(html).toContain(INSTANT_QUOTE_COPY[lang].quote.sections.setup.title);
      expect(html).toContain(INSTANT_QUOTE_COPY[lang].quote.sections.year2.title);
    }
  });
});

describe("el formulario de presupuesto se rellena con la selección", () => {
  const parse = (href: string) => parseQuotePrefillLight(new URLSearchParams(href.split("?")[1]));

  it("español: servicios, establecimiento, canales y mercado como códigos del catálogo, más la campaña", () => {
    const href = quoteFormHref({ company: "non-eu", channel: "amazon", needs: ["vat-registration", "roi-vies", "fiscal-rep", "oss", "epr-packaging"] }, "es");
    expect(href.startsWith("/presupuesto/?")).toBe(true);
    const p = parse(href);
    expect(p.services).toEqual(["vat", "tax", "rep", "oss", "epr"]);
    expect(p.establishment).toBe("NON_EU");
    expect(p.channels).toEqual(["amazon_fba", "amazon_paneu"]);
    expect(p.markets).toEqual(["ES"]);
    expect(p.campaign).toBe("presupuesto-instantaneo");
    const sel = quoteSelectionFromPrefill(p);
    expect(sel.services).toEqual(["vat", "tax", "rep", "oss", "epr"]);
    expect(sel.establishment).toEqual(["NON_EU"]);
  });

  it("inglés: necesidades del formulario internacional y campaña", () => {
    const href = quoteFormHref({ company: "eu", channel: "amazon", needs: ["vat-registration", "fiscal-rep", "epr-packaging", "lucid"] }, "en");
    expect(href.startsWith("/en/quote/?")).toBe(true);
    const p = parse(href);
    expect(p.needs).toEqual(["vat", "fiscal-rep", "epr-rep", "packaging", "amazon"]);
    expect(p.campaign).toBe("presupuesto-instantaneo");
    expect(intlSelectionFromPrefill(p).needs).toEqual(["vat", "fiscal-rep", "epr-rep", "packaging", "amazon"]);
  });

  it("tienda propia no marca Amazon; nunca viajan datos personales ni texto libre", () => {
    const href = quoteFormHref({ company: "eu-nif", channel: "own-shop", needs: ["roi-vies"] }, "es");
    expect(parse(href).channels).toEqual(["woocommerce"]);
    expect(parse(quoteFormHref({ company: "eu", channel: "own-shop", needs: ["vat-registration"] }, "en")).needs).toEqual(["vat"]);
    const keys = [...new URLSearchParams(href.split("?")[1]).keys()].sort();
    expect(keys).toEqual(["canales", "establecimiento", "mercados", "servicios", "utm_campaign", "utm_medium", "utm_source"]);
  });

  it("todo código del enlace es del catálogo, para cualquier entrada", () => {
    for (const input of ALL_INPUTS.filter((_, i) => i % 7 === 0)) {
      for (const lang of LANGS) {
        const href = quoteFormHref(input, lang);
        const p = parse(href);
        const q = new URLSearchParams(href.split("?")[1]);
        if (lang === "es") {
          expect(p.markets).toEqual(["ES"]);
          expect(p.establishment).toBeDefined();
          expect(p.channels.length).toBeGreaterThan(0);
          expect(p.services.join(",")).toBe(q.get("servicios") ?? "");
        } else {
          expect(p.needs.join(",")).toBe(q.get("need") ?? "");
        }
      }
    }
  });

  it("la página pinta el enlace con la selección por defecto", () => {
    const html = renderToStaticMarkup(createElement(InstantQuoteComponent, { lang: "es" }));
    const href = quoteFormHref(defaultInput(), "es");
    // Fuera de Next, `next/link` quita la barra final de la ruta; los parámetros no cambian.
    expect(html).toContain(`href="${href.replace("/presupuesto/?", "/presupuesto?").replaceAll("&", "&amp;")}"`);
  });

  describe("la nota que va como mensaje inicial", () => {
    const store = new Map<string, string>();
    afterEach(() => {
      store.clear();
      vi.unstubAllGlobals();
    });
    const stub = () => vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });

    it("resume la selección sin datos personales", () => {
      const note = quoteNote(buildInstantQuote(defaultInput(), "es"));
      expect(note).toContain("Presupuesto al instante");
      expect(note).toContain("Empresa de fuera de la UE");
      expect(note).toContain("Total orientativo del primer año");
      expect(note.length).toBeLessThanOrEqual(900);
      expect(quoteNote(buildInstantQuote(defaultInput(), "en"))).toContain("Estimated first-year total");
    });

    it("solo se lee en una visita que llega con la campaña del presupuesto al instante", () => {
      stub();
      saveInstantQuoteNote("Resumen");
      expect(store.get(INSTANT_QUOTE_NOTE_KEY)).toBe("Resumen");
      expect(readInstantQuoteNote("?utm_campaign=presupuesto-instantaneo&servicios=vat")).toBe("Resumen");
      expect(readInstantQuoteNote("?utm_campaign=otra")).toBeNull();
      expect(readInstantQuoteNote("")).toBeNull();
    });

    it("sin almacenamiento no falla", () => {
      vi.stubGlobal("sessionStorage", {
        getItem: () => {
          throw new Error("bloqueado");
        },
        setItem: () => {
          throw new Error("bloqueado");
        },
      });
      expect(() => saveInstantQuoteNote("x")).not.toThrow();
      expect(readInstantQuoteNote("?utm_campaign=presupuesto-instantaneo")).toBeNull();
    });
  });

  it("la selección viaja y vuelve por la URL de la propia página", () => {
    for (const lang of LANGS) {
      for (const input of ALL_INPUTS.filter((_, i) => i % 11 === 0)) {
        const n = normalizeInput(input);
        const back = parseInstantQuoteParams(new URLSearchParams(instantQuoteSearch(n, lang)), lang);
        expect(back).toEqual(n);
      }
    }
    expect(parseInstantQuoteParams(new URLSearchParams(""), "es")).toBeNull();
    expect(parseInstantQuoteParams(new URLSearchParams("empresa=nada&canal=x&necesidades=oss,zzz"), "es")).toEqual({ company: "non-eu", channel: "amazon", needs: ["oss"] });
    expect(parseInstantQuoteParams(new URLSearchParams("company=eu-nif"), "en")).toEqual({ company: "eu-nif", channel: "amazon", needs: [...DEFAULT_NEEDS["eu-nif"]] });
  });
});

describe("coherencia con las plantillas del superadmin (D-092) y sin avisos internos", () => {
  /** Partida pública → id del catálogo de ofertas con el que comparte honorario. */
  const CATALOG_ID: Record<string, string> = {
    "vat-nif-alta": "fiscal-representation",
    "roi-alta": "roi-registration",
    "rep-annual": "x-fiscal-rep-annual",
    "vat-mgmt": "x-vat-recurring",
    "oss-alta": "oss-registration",
    "oss-returns": "oss-returns",
    "epr-rep-registration": "epr-authorised-rep",
    "epr-rep-annual": "x-epr-rep-annual",
    "epr-returns": "epr-packaging-returns",
    "lucid-prep": "x-lucid-registration",
    "lucid-annual": "x-lucid-annual",
  };

  it("cada partida con precio tiene el mismo honorario que su entrada del catálogo de ofertas", () => {
    for (const [lineId, catalogId] of Object.entries(CATALOG_ID)) {
      const line = LINE_DEFS.find((l) => l.id === lineId)!;
      const entry = catalog.find((c) => c.id === catalogId)!;
      expect(line.price, lineId).not.toBeNull();
      const fee = feeOf(line.price!)!;
      expect(entry.cents, lineId).toBe(fee.from * 100);
      expect(entry.unit, lineId).toBe(fee.unit);
      expect(entry.approximate, lineId).toBe(!!fee.startingAt || fee.to !== undefined);
    }
    // Las partidas con precio que no están aquí son solo las que no tienen plantilla propia.
    const priced = LINE_DEFS.filter((l) => l.price).map((l) => l.id);
    expect(priced.filter((id) => !(id in CATALOG_ID))).toEqual([]);
  });

  it("las partidas sin precio de las plantillas salen sin precio también aquí, con el mismo texto", () => {
    const nonEu = T.OFFER_TEMPLATE_DEFS.find((d) => d.id === "alta-iva-extracomunitaria")!;
    const text = (id: string) => LINE_DEFS.find((l) => l.id === id)!.label as { es: string; en: string };
    const unpriced = nonEu.items.filter((i) => i.catalogId === undefined && i.fixedCents === undefined);
    const byEs = new Map(unpriced.map((i) => [i.text!.es, i.text!.en]));
    expect(byEs.get(text("vat-nif-m").es)).toBe(text("vat-nif-m").en);
    expect(byEs.get(text("vat-fnmt-help").es)).toBe(text("vat-fnmt-help").en);
    for (const id of ["translations", "notary", "apostille"]) {
      const t = THIRD_PARTY_DEFS.find((x) => x.id === id)!;
      expect(byEs.get(t.label.es), id).toBe(t.label.en);
    }
    for (const id of ["vat-nif-m", "vat-fnmt-help", "vat-mgmt-nil", "vat-nif-alta-eu", "roi-census-check", "oss-eu", "lucid-de-rep"]) expect(LINE_DEFS.find((l) => l.id === id)!.price, id).toBeNull();
  });

  it("la gestión del IVA sale del mismo honorario que el «por país» de las tarifas y que «gestión recurrente» de la representación fiscal", () => {
    const fromVat = pricesByEsSlug["iva-internacional"]![2].fee;
    const fromRep = feesByEsSlug["representacion-fiscal"]![3];
    expect(fromVat).toEqual(fromRep);
    expect(feeOf(LINE_DEFS.find((l) => l.id === "vat-mgmt")!.price!)).toEqual(fromRep);
    expect(catalog.find((c) => c.id === "x-vat-recurring")!.cents).toBe(fromRep!.from * 100);
    // La alternativa por declaración sale de la misma tabla (representacion-fiscal[2]).
    expect(LINE_DEFS.find((l) => l.id === "vat-mgmt")!.alt!.price).toEqual({ source: "fees-es", key: "representacion-fiscal", index: 2 });
  });

  it("la cifra de la FNMT es la misma que usa la plantilla", () => {
    expect(T.FNMT_REPRESENTATIVE_CERTIFICATE_CENTS).toBe(FNMT_REPRESENTATIVE_CERTIFICATE_CENTS);
    const fnmt = THIRD_PARTY_DEFS.find((t) => t.id === "fnmt-certificate")!;
    expect(fnmt.fee!.from * 100).toBe(T.FNMT_REPRESENTATIVE_CERTIFICATE_CENTS);
  });

  it("ningún aviso interno del personal aparece en lo que enseña la página", () => {
    const everything = JSON.stringify([INSTANT_QUOTE_COPY, LINE_DEFS.map((l) => [l.label instanceof Function ? "" : l.label, l.note]), THIRD_PARTY_DEFS]);
    const html = LANGS.map((lang) => renderToStaticMarkup(createElement(InstantQuoteComponent, { lang }))).join("\n");
    for (const def of T.OFFER_TEMPLATE_DEFS) {
      for (const note of [...def.staffNotes, ...(def.staffNotesWhileRecurringClosed ?? [])]) {
        expect(everything.includes(JSON.stringify(note).slice(1, -1)), note).toBe(false);
        expect(html.includes(note), note).toBe(false);
      }
      expect(html).not.toContain(def.summary);
    }
    expect(html).not.toContain("{{precio}}");
  });

  it("el código del navegador no alcanza nada de src/server ni las plantillas (D-084)", () => {
    for (const entry of ["components/instant-quote/instant-quote.tsx", "components/instant-quote/instant-quote-page.tsx", "app/(es)/presupuesto/instantaneo/page.tsx", "app/(intl)/[locale]/quote/instant/page.tsx"]) {
      const files = rel(reachable(entry));
      expect(files.length, entry).toBeGreaterThan(3);
      expect(files.filter((f) => f.startsWith("server/")), entry).toEqual([]);
      expect(files, entry).not.toContain("server/offers/templates.ts");
    }
    expect(rel(reachable("content/instant-quote.ts")).filter((f) => f.startsWith("server/"))).toEqual([]);
    expect(rel(reachable("lib/instant-quote/engine.ts")).filter((f) => f.startsWith("server/"))).toEqual([]);
  });
});

describe("registros: mapa del sitio, catálogo de agentes, selector de idioma y rutas", () => {
  it("las dos rutas existen y declaran hreflang recíproco con x-default inglés", async () => {
    const { enStatic, enStaticAlternates } = await import("@/content/intl/en-static");
    const { site } = await import("@/content/site");
    const p = enStatic.find((x) => x.key === "quote-instant")!;
    expect(p.es).toBe("/presupuesto/instantaneo/");
    expect(p.en).toBe("/en/quote/instant/");
    expect(existsSync(path.join(SRC, "app/(es)/presupuesto/instantaneo/page.tsx"))).toBe(true);
    expect(existsSync(path.join(SRC, "app/(intl)/[locale]/quote/instant/page.tsx"))).toBe(true);
    const alt = enStaticAlternates(p);
    expect(alt).toEqual({ "es-ES": `${site.url}/presupuesto/instantaneo/`, en: `${site.url}/en/quote/instant/`, "x-default": `${site.url}/en/quote/instant/` });
    const { alternatesForEsPath } = await import("@/content/intl");
    expect(alternatesForEsPath(p.es)).toEqual(alt);
  });

  const load = async (hold: boolean) => {
    vi.resetModules();
    vi.stubEnv("HOLD_UNREVIEWED", String(hold));
    const [{ default: sitemap }, { agentCatalog }, { llmsTxt, pageMarkdown }, { site }] = await Promise.all([import("@/app/sitemap"), import("@/lib/agent/catalog"), import("@/lib/agent/markdown"), import("@/content/site")]);
    return { entries: sitemap(), catalog: agentCatalog(), llmsTxt, pageMarkdown, site };
  };
  afterEach(() => vi.unstubAllEnvs());

  it("con el contenido sin revisar abierto, el mapa del sitio incluye las dos rutas, cada una con el hreflang de la otra", async () => {
    const { entries, site } = await load(false);
    const es = entries.find((e) => e.url === `${site.url}/presupuesto/instantaneo/`);
    const en = entries.find((e) => e.url === `${site.url}/en/quote/instant/`);
    expect(es).toBeDefined();
    expect(en).toBeDefined();
    const langs = { "es-ES": `${site.url}/presupuesto/instantaneo/`, en: `${site.url}/en/quote/instant/`, "x-default": `${site.url}/en/quote/instant/` };
    expect(es!.alternates?.languages).toEqual(langs);
    expect(en!.alternates?.languages).toEqual(langs);
    expect(entries.filter((e) => e.url === es!.url)).toHaveLength(1);
    expect(entries.filter((e) => e.url === en!.url)).toHaveLength(1);
  });

  it("con HOLD_UNREVIEWED=true no se anuncian (mapa del sitio, catálogo, llms.txt) y las páginas no se indexan (L6)", async () => {
    const { entries, catalog, llmsTxt } = await load(true);
    expect(entries.some((e) => e.url.includes("/instantaneo/") || e.url.includes("/quote/instant/"))).toBe(false);
    for (const e of entries) expect(JSON.stringify(e.alternates ?? {}), e.url).not.toContain("instant");
    expect(catalog.map((p) => p.path)).not.toContain("/presupuesto/instantaneo/");
    expect(catalog.map((p) => p.path)).not.toContain("/en/quote/instant/");
    expect(llmsTxt()).not.toContain("instantaneo");
    const { readFileSync } = await import("node:fs");
    for (const f of ["app/(es)/presupuesto/instantaneo/page.tsx", "app/(intl)/[locale]/quote/instant/page.tsx"]) expect(readFileSync(path.join(SRC, f), "utf8"), f).toMatch(/index: indexUnreviewed/);
  });

  it("con el contenido sin revisar abierto, el catálogo de agentes (llms.txt, Markdown y MCP) incluye las dos rutas", async () => {
    const { catalog, llmsTxt, pageMarkdown } = await load(false);
    const paths = catalog.map((p) => p.path);
    expect(paths).toContain("/presupuesto/instantaneo/");
    expect(paths).toContain("/en/quote/instant/");
    const llms = llmsTxt();
    expect(llms).toContain("/api/md/presupuesto/instantaneo/");
    expect(llms).toContain("/api/md/en/quote/instant/");
    const md = pageMarkdown("/en/quote/instant/")!;
    expect(md).toContain("# Instant quote");
    // El pie de la gemela inglesa lleva al formulario inglés (nit).
    expect(md).toContain("/en/quote/");
    expect(md).not.toContain("/presupuesto/");
  });

  it("el selector de idioma enlaza la ruta española con la inglesa", async () => {
    const { buildLangMap } = await import("@/components/intl/lang-map");
    const map = buildLangMap();
    expect(map["/presupuesto/instantaneo/"].en).toBe("/en/quote/instant/");
    expect(map["/en/quote/instant/"].es).toBe("/presupuesto/instantaneo/");
  });

  it("las páginas de presupuesto actuales enlazan al presupuesto al instante", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync(path.join(SRC, "app/(es)/presupuesto/page.tsx"), "utf8")).toContain("/presupuesto/instantaneo/");
    expect(readFileSync(path.join(SRC, "app/(intl)/[locale]/quote/page.tsx"), "utf8")).toContain("/en/quote/instant/");
  });
});
