import { describe, expect, it } from "vitest";
import { roadmapEs } from "@/content/roadmap-es";
import { roadmapEn } from "@/content/intl/roadmap-en";
import { enPages, enPathOf } from "@/content/intl/en-content";
import { intlPages } from "@/content/intl";
import { pageByPath } from "@/content/registry";
import { getTool } from "@/content/tools";
import { toolEnForEsSlug } from "@/content/intl/tools-en";
import { en } from "@/rules/i18n/en";
import { buildCalendar, toIcs } from "@/rules/calendar";
import { evalKindForTool } from "@/rules/dispatch";
import {
  emptyRoadmapInput,
  evaluateRoadmap,
  laterIds,
  phaseOrder,
  ROADMAP_FLAGS,
  ROADMAP_SERVICES,
  ROADMAP_SOURCES,
  roadmapContext,
  stepIds,
  type RoadmapInput,
} from "@/rules/roadmap";

const TODAY = "2026-12-08";
const SPANISH = /[áéíóúñ¿¡]/;

/** Caso tipo de las consultas: S.L. española recién creada, web propia a consumidores y B2B a comercios alemanes, envía desde España. */
const spanishSl: RoadmapInput = {
  establishment: "ES",
  product: "general",
  supply: "own-eu",
  eudr: false,
  channels: ["own_b2c", "b2b_eu"],
  targets: ["DE"],
  distance: "unknown",
  stock: ["ES"],
};
/** Empresa de fuera de la UE que entra en España por TikTok Shop con stock en un 3PL español. */
const tiktok: RoadmapInput = {
  establishment: "NON_EU",
  product: "general",
  supply: "import",
  eudr: false,
  channels: ["marketplace"],
  targets: ["ES"],
  distance: "none",
  stock: ["ES"],
};

const ids = (i: RoadmapInput) => evaluateRoadmap(i, TODAY).steps.map((s) => s.id);
const step = (i: RoadmapInput, id: string) => evaluateRoadmap(i, TODAY).steps.find((s) => s.id === id);

describe("hoja de ruta: caso de una S.L. española que vende a Alemania", () => {
  const r = evaluateRoadmap(spanishSl, TODAY);
  it("incluye los pasos de España y de Alemania que le tocan, y no los que no le tocan", () => {
    for (const id of ["fnmt", "roi-vies", "vat-b2c-regime", "sme-scheme", "oss-register", "b2b-supply", "form-349", "intrastat", "pack-de-b2c", "pack-de-rep", "pack-de-b2b", "pack-es-na", "gpsr"])
      expect(ids(spanishSl), id).toContain(id);
    for (const id of ["vat-es-registration", "nonEu-import", "nonEu-marketplace", "vat-foreign-registration", "pack-es", "amazon-paneu", "weee", "eudr"]) expect(ids(spanishSl), id).not.toContain(id);
  });
  it("sin saber si supera 10.000 €, el régimen es «unknown» y la OSS queda en revisión", () => {
    expect(r.ctx.regime).toBe("unknown");
    expect(step(spanishSl, "oss-register")?.level).toBe("review");
    expect(step(spanishSl, "oss-return")).toBeUndefined();
  });
  it("ordena por fase: antes de vender, antes del primer envío, periódico y vigilancia", () => {
    const order = r.steps.map((s) => phaseOrder.indexOf(s.phase));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(r.steps.map((s) => s.id)).size).toBe(r.steps.length);
  });
  it("el representante autorizado de envases en Alemania queda pendiente de publicación para un productor de la UE", () => {
    const s = step(spanishSl, "pack-de-rep")!;
    expect(s.level).toBe("review");
    expect(s.flags).toContain("pending-publication");
    expect(roadmapEs.steps["pack-de-rep"](r.ctx).why).toContain("01/12/2026");
    expect(roadmapEs.steps["pack-de-rep"](r.ctx).why).toContain("Diario Oficial");
  });
  it("derivación única a la firma hermana solo para quien se establece en España", () => {
    expect(r.domesticReferral).toBe(true);
    expect(evaluateRoadmap(tiktok, TODAY).domesticReferral).toBe(false);
    expect(evaluateRoadmap({ ...spanishSl, establishment: "EU" }, TODAY).domesticReferral).toBe(false);
  });
  it("lleva el aviso de qué hay que añadir si llega Amazon y no lo repite con Pan-EU", () => {
    expect(r.later).toEqual([...laterIds]);
    expect(evaluateRoadmap({ ...spanishSl, channels: ["own_b2c", "amazon_paneu"] }, TODAY).later).toEqual([]);
  });
});

describe("hoja de ruta: empresa de fuera de la UE que entra en España con TikTok Shop y stock en un 3PL español", () => {
  it("pide alta de IVA con representante, importación, rol del marketplace y envases en España", () => {
    const got = ids(tiktok);
    for (const id of ["vat-es-registration", "nonEu-import", "nonEu-marketplace", "pack-es", "gpsr"]) expect(got, id).toContain(id);
    for (const id of ["fnmt", "roi-vies", "sme-scheme", "vat-b2c-regime", "oss-register", "pack-es-na", "pack-de-b2c"]) expect(got, id).not.toContain(id);
    expect(step(tiktok, "vat-es-registration")?.level).toBe("identified");
    expect(step(tiktok, "vat-es-registration")?.services).toContain("fiscal-rep");
    expect(step(tiktok, "nonEu-marketplace")?.level).toBe("review");
  });
  it("si además vende a otros países desde ese stock, aparece la OSS de la Unión sin el umbral de 10.000 €", () => {
    const i = { ...tiktok, targets: ["ES", "FR"] as RoadmapInput["targets"] };
    expect(step(i, "oss-register")?.level).toBe("review");
    expect(roadmapEs.steps["oss-register"](roadmapContext(i)).why).toContain("no tienen el umbral");
    expect(step(i, "oss-return")?.level).toBe("review");
  });
  it("sin stock en la UE y con stock fuera, la importación queda en revisión", () => {
    expect(step({ ...tiktok, stock: ["OUTSIDE_EU"], targets: ["DE"] }, "nonEu-import")?.level).toBe("review");
  });
});

describe("hoja de ruta: franquicia transfronteriza de la UE (bandera spainSmeCrossBorder)", () => {
  it("está desactivada y con fecha de revisión", () => {
    expect(ROADMAP_FLAGS.spainSmeCrossBorder.available).toBe(false);
    expect(ROADMAP_FLAGS.spainSmeCrossBorder.reviewBy).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(ROADMAP_FLAGS.spainSmeCrossBorder.reviewBy > ROADMAP_FLAGS.spainSmeCrossBorder.checkedAt).toBe(true);
  });
  it("con la bandera apagada, el paso dice «no disponible» y da el contexto de Alemania solo si Alemania es destino", () => {
    expect(step(spanishSl, "sme-scheme")?.flags).toContain("not-available");
    const ctx = roadmapContext(spanishSl);
    const es = roadmapEs.steps["sme-scheme"](ctx);
    expect(es.title).toContain("no disponible");
    expect(es.why).toContain("25.000");
    expect(es.why).toContain("100.000");
    expect(es.why).toContain("EX");
    expect(es.why).toContain("10.000");
    expect(es.deadline).toContain("08/12/2026");
    expect(roadmapEn.steps["sme-scheme"](ctx).title).toContain("not available");
    const fr = roadmapEs.steps["sme-scheme"](roadmapContext({ ...spanishSl, targets: ["FR"] }));
    expect(fr.why).not.toContain("25.000");
  });
  it("con la bandera encendida cambia el texto (las dos ramas están cubiertas)", () => {
    const on = { ...roadmapContext(spanishSl), flags: { ...ROADMAP_FLAGS, spainSmeCrossBorder: { ...ROADMAP_FLAGS.spainSmeCrossBorder, available: true as never } } };
    expect(roadmapEs.steps["sme-scheme"](on).title).not.toContain("no disponible");
    expect(roadmapEn.steps["sme-scheme"](on).title).not.toContain("not available");
  });
  it("solo sale para empresas españolas con ventas B2C a otros países", () => {
    expect(ids({ ...spanishSl, establishment: "EU" })).not.toContain("sme-scheme");
    expect(ids({ ...spanishSl, channels: ["b2b_eu"] })).not.toContain("sme-scheme");
    expect(ids({ ...spanishSl, targets: ["ES"] })).not.toContain("sme-scheme");
  });
});

describe("hoja de ruta: umbral de 10.000 € y régimen de IVA de las ventas a distancia", () => {
  const regime = (o: Partial<RoadmapInput>) => roadmapContext({ ...spanishSl, ...o }).regime;
  it("por debajo del umbral y con stock solo en España, IVA español y sin OSS", () => {
    for (const distance of ["none", "lt10k"] as const) {
      expect(regime({ distance })).toBe("home");
      expect(ids({ ...spanishSl, distance })).not.toContain("oss-register");
      expect(ids({ ...spanishSl, distance })).not.toContain("oss-return");
    }
    const t = roadmapEs.steps["vat-b2c-regime"](roadmapContext({ ...spanishSl, distance: "lt10k" }));
    expect(t.why).toContain("10.000");
    expect(t.why).toContain("21 %");
    expect(t.why).toContain("dos años");
  });
  it("por encima, IVA de destino, alta en la OSS (modelo 035) y declaración trimestral (369)", () => {
    expect(regime({ distance: "gt10k" })).toBe("destination");
    expect(step({ ...spanishSl, distance: "gt10k" }, "oss-register")?.level).toBe("identified");
    expect(step({ ...spanishSl, distance: "gt10k" }, "oss-return")?.phase).toBe("recurring");
    const ctx = roadmapContext({ ...spanishSl, distance: "gt10k" });
    expect(roadmapEs.steps["oss-register"](ctx).form).toContain("035");
    expect(roadmapEs.steps["oss-register"](ctx).deadline).toContain("por confirmar en la AEAT");
    expect(roadmapEs.steps["oss-return"](ctx).form).toContain("369");
  });
  it("con stock en otro Estado el umbral no vale, aunque se haya marcado «hasta 10.000 €»", () => {
    expect(regime({ distance: "lt10k", stock: ["ES", "DE"] })).toBe("stock");
    const got = ids({ ...spanishSl, distance: "lt10k", stock: ["ES", "DE"] });
    for (const id of ["vat-foreign-registration", "oss-register", "oss-return", "form-349"]) expect(got, id).toContain(id);
    expect(regime({ channels: ["amazon_paneu"], distance: "none" })).toBe("stock");
  });
  it("sin ventas B2C a otros países no hay régimen B2C", () => {
    expect(regime({ channels: ["b2b_eu"] })).toBe("none");
    expect(regime({ targets: ["ES"] })).toBe("none");
  });
});

describe("hoja de ruta: envases en Alemania, B2C frente a B2B", () => {
  it("el envío directo a consumidores alemanes hace al vendedor productor: LUCID, sistema dual, informe anual y representante", () => {
    const i = { ...spanishSl, channels: ["own_b2c"] as RoadmapInput["channels"] };
    const got = ids(i);
    expect(got).toContain("pack-de-b2c");
    expect(got).toContain("pack-de-rep");
    expect(got).not.toContain("pack-de-b2b");
    const t = roadmapEs.steps["pack-de-b2c"](roadmapContext(i));
    expect(t.why).toContain("productor");
    expect(t.deadline).toContain("1 de junio");
    expect(t.cost).toContain("gratuito");
  });
  it("la venta solo B2B a un revendedor alemán no obliga a registrarse: el productor suele ser el cliente", () => {
    const i = { ...spanishSl, channels: ["b2b_eu"] as RoadmapInput["channels"] };
    const got = ids(i);
    expect(got).toContain("pack-de-b2b");
    expect(got).not.toContain("pack-de-b2c");
    expect(got).not.toContain("pack-de-rep");
    expect(roadmapEs.steps["pack-de-b2b"](roadmapContext(i)).why).toContain("revendedor");
  });
  it("para una empresa de fuera de la UE el representante es obligatorio y sin bandera de pendiente", () => {
    const i = { ...tiktok, channels: ["own_b2c"] as RoadmapInput["channels"], targets: ["DE"] as RoadmapInput["targets"], stock: ["DE"] as RoadmapInput["stock"] };
    const s = step(i, "pack-de-rep")!;
    expect(s.level).toBe("identified");
    expect(s.flags).not.toContain("pending-publication");
  });
  it("España: solo envases puestos en el mercado español; si no vendes en España, no aplica", () => {
    expect(step(spanishSl, "pack-es-na")?.level).toBe("not_applicable");
    const spain = { ...spanishSl, targets: ["ES", "DE"] as RoadmapInput["targets"] };
    expect(ids(spain)).toContain("pack-es");
    expect(ids(spain)).not.toContain("pack-es-na");
    expect(roadmapEs.steps["pack-es"](roadmapContext(spain)).form).toContain("15 t");
    expect(roadmapEs.steps["pack-es"](roadmapContext(spain)).form).toContain("31 de marzo");
  });
  it("otros países de destino van agrupados y en revisión", () => {
    const i = { ...spanishSl, targets: ["DE", "FR", "IT"] as RoadmapInput["targets"] };
    expect(step(i, "pack-other")?.level).toBe("review");
    expect(roadmapEs.steps["pack-other"](roadmapContext(i)).title).toContain("Francia, Italia");
  });
});

describe("hoja de ruta: parámetros que cambian con la norma", () => {
  it("Intrastat: 400.000 € por flujo en 2026 y 800.000 € en 2027 como proyecto pendiente", () => {
    const ctx = roadmapContext(spanishSl);
    expect(ctx.intrastat.find((x) => x.year === 2026)).toMatchObject({ amount: 400000, status: "in-force" });
    expect(ctx.intrastat.find((x) => x.year === 2027)).toMatchObject({ amount: 800000, status: "draft" });
    const note = roadmapEs.steps.intrastat(ctx).note!;
    expect(note).toContain("400.000");
    expect(note).toContain("800.000");
    expect(note).toContain("pendiente de aprobación");
    expect(step(spanishSl, "intrastat")?.flags).toContain("draft");
  });
  it("modelo 349: trimestral hasta 50.000 € (día 20, 30 de enero el último trimestre) y mensual si no", () => {
    const d = roadmapEs.steps["form-349"](roadmapContext(spanishSl)).deadline!;
    expect(d).toContain("50.000");
    expect(d).toContain("día 20");
    expect(d).toContain("30 de enero");
    expect(d).toContain("mensual");
  });
  it("FNMT: 24 € + IVA y 2 años", () => {
    const t = roadmapEs.steps.fnmt(roadmapContext(spanishSl));
    expect(t.cost).toContain("24 € + IVA");
    expect(t.cost).toContain("2 años");
  });
  it("EUDR: capítulo 49 fuera, capítulo 48 dentro y las dos fechas", () => {
    const i = { ...spanishSl, eudr: true };
    expect(ids(i)).toContain("eudr");
    const t = roadmapEs.steps.eudr(roadmapContext(i));
    expect(t.why).toContain("capítulo 49");
    expect(t.why).toContain("capítulo 48");
    expect(t.why).toContain("HS");
    expect(t.deadline).toContain("30/12/2026");
    expect(t.deadline).toContain("30/06/2027");
  });
});

describe("hoja de ruta: plazos con fecha", () => {
  const r = evaluateRoadmap(spanishSl, TODAY);
  it("el 349 sale del calendario fiscal (el último trimestre pasa al siguiente día hábil)", () => {
    const d = r.deadlines.find((x) => x.key === "349-2026-4")!;
    expect(d.date).toBe(buildCalendar(2027, { esVatNonResident: false, oss: false, ioss: false, intraEu: true, intrastat: false }).find((x) => x.key === "349-2026-4")!.date);
    expect(d.date).toBe("2027-02-01");
  });
  it("el informe anual de LUCID es el siguiente 1 de junio y no hay plazos de OSS mientras el régimen sea «unknown»", () => {
    expect(r.deadlines.find((x) => x.model === "LUCID")?.date).toBe("2027-06-01");
    expect(r.deadlines.some((x) => x.model === "369")).toBe(false);
  });
  it("con IVA de destino el 369 trimestral no se traslada (31/01 es domingo)", () => {
    const d = evaluateRoadmap({ ...spanishSl, distance: "gt10k" }, TODAY).deadlines.find((x) => x.key === "oss-2026-4")!;
    expect(d.date).toBe("2027-01-31");
  });
  it("EUDR y declaración simplificada de envases en España añaden sus fechas", () => {
    const x = evaluateRoadmap({ ...spanishSl, eudr: true, targets: ["ES"], channels: ["own_b2c"] }, TODAY).deadlines;
    expect(x.find((d) => d.key === "rm-eudr-large")?.date).toBe("2026-12-30");
    expect(x.find((d) => d.key === "rm-eudr-small")?.date).toBe("2027-06-30");
    expect(x.find((d) => d.model === "RPP")?.date).toBe("2027-03-31");
  });
  it("no devuelve plazos ya pasados ni a más de un año, y se exportan a .ics", () => {
    for (const d of r.deadlines) {
      expect(d.date >= TODAY).toBe(true);
      expect(d.date <= "2027-12-08").toBe(true);
    }
    const ics = toIcs(r.deadlines, "2026-12-08T00:00:00.000Z");
    expect(ics.match(/BEGIN:VEVENT/g)?.length).toBe(r.deadlines.length);
    expect(new Set(r.deadlines.map((d) => d.key)).size).toBe(r.deadlines.length);
  });
});

describe("hoja de ruta: textos, enlaces y registro de la herramienta", () => {
  const inputs: RoadmapInput[] = [];
  for (const establishment of ["ES", "EU", "NON_EU"] as const)
    for (const product of ["general", "electronics", "batteries", "textiles", "specialist"] as const)
      for (const supply of ["own-eu", "import", "resell"] as const)
        for (const channels of [["own_b2c"], ["b2b_eu"], ["marketplace"], ["own_b2c", "b2b_eu", "amazon_paneu"], []] as RoadmapInput["channels"][])
          for (const targets of [["ES"], ["DE"], ["ES", "DE", "FR"], ["IT", "OTHER_EU"], []] as RoadmapInput["targets"][])
            for (const distance of ["none", "lt10k", "gt10k", "unknown"] as const)
              for (const stock of [["ES"], ["DE"], ["ES", "DE"], ["OUTSIDE_EU"], []] as RoadmapInput["stock"][])
                inputs.push({ establishment, product, supply, eudr: product === "textiles", channels, targets, distance, stock });

  it("la matriz completa produce pasos con texto en los dos idiomas, sin excepciones y sin duplicados", () => {
    expect(inputs.length).toBeGreaterThan(5000);
    for (const input of inputs) {
      const r = evaluateRoadmap(input, TODAY);
      expect(new Set(r.steps.map((s) => s.id)).size, JSON.stringify(input)).toBe(r.steps.length);
      for (const s of r.steps) {
        for (const T of [roadmapEs, roadmapEn]) {
          const t = T.steps[s.id](r.ctx);
          if (!t.title || !t.why) throw new Error(`${T.lang} ${s.id} sin título o motivo`);
          if (/undefined|NaN|\[object/.test(JSON.stringify(t))) throw new Error(`${T.lang} ${s.id}: ${JSON.stringify(t)}`);
        }
      }
    }
  }, 120_000);

  it("todo paso, aviso, fase, fuente y servicio tiene texto y el inglés no lleva español", () => {
    const ctx = roadmapContext(spanishSl);
    for (const id of stepIds) {
      expect(roadmapEs.steps[id], id).toBeTypeOf("function");
      expect(roadmapEn.steps[id], id).toBeTypeOf("function");
    }
    for (const id of laterIds) {
      const es = roadmapEs.later[id](ctx);
      const e = roadmapEn.later[id](ctx);
      expect(es.title && es.text && e.title && e.text, id).toBeTruthy();
      expect(`${e.title} ${e.text}`, id).not.toMatch(SPANISH);
    }
    for (const input of [spanishSl, tiktok, { ...spanishSl, establishment: "EU" as const, eudr: true, product: "electronics" as const, stock: ["ES", "DE"] as RoadmapInput["stock"] }]) {
      const r = evaluateRoadmap(input, TODAY);
      for (const s of r.steps) {
        const e = roadmapEn.steps[s.id](r.ctx);
        // Los nombres propios de los modelos y registros españoles llevan acentos solo en la derivación; los pasos no.
        expect(Object.values(e).join(" "), `${s.id} en inglés`).not.toMatch(SPANISH);
      }
    }
    for (const T of [roadmapEs, roadmapEn]) {
      for (const k of Object.keys(ROADMAP_SOURCES)) expect((T.sources as Record<string, string>)[k], k).toBeTruthy();
      for (const k of Object.keys(ROADMAP_SERVICES)) expect((T.services as Record<string, string>)[k], k).toBeTruthy();
      for (const p of phaseOrder) expect(T.phases[p]).toBeTruthy();
    }
    expect(Object.values(roadmapEn.options).flat().map((o) => o.label).join(" ")).not.toMatch(SPANISH);
    const { referral: _referral, ...uiRest } = roadmapEn.ui;
    void _referral;
    expect(JSON.stringify(uiRest)).not.toMatch(SPANISH);
  });

  it("el estado de revisión jurídica no aparece en lo que lee el visitante", () => {
    const ctx = roadmapContext(spanishSl);
    for (const id of stepIds) for (const T of [roadmapEs, roadmapEn]) expect(JSON.stringify(T.steps[id](ctx)), id).not.toMatch(/\b(pending|approved)\b|pendiente de revisi|reviewed by/i);
  });

  it("los enlaces a servicios existen: español en el registro, inglés entre las páginas inglesas", () => {
    const enPaths = new Set([...intlPages.filter((p) => p.locale === "en").map((p) => `/en/${p.slug}/`), ...enPages.map(enPathOf)]);
    for (const [k, v] of Object.entries(ROADMAP_SERVICES)) {
      expect(pageByPath(v.es), `${k} es ${v.es}`).toBeDefined();
      const eng = (v as { en?: string }).en;
      if (eng) expect(enPaths.has(eng), `${k} en ${eng}`).toBe(true);
    }
  });

  it("la herramienta está en el catálogo con su gemela inglesa y todas sus fuentes se traducen", () => {
    const t = getTool("hoja-ruta-vender-europa")!;
    expect(t.kind).toBe("roadmap");
    expect(evalKindForTool(t.kind)).toBe("integral");
    expect(t.metaDescription.length).toBeLessThanOrEqual(160);
    for (const f of [t.metaTitle, t.h1, t.metaDescription, t.slug]) expect(f.toLowerCase(), f).not.toMatch(/aut[oó]nomo|franquicia/);
    expect(t.sources.map((s) => s.url).sort()).toEqual(Object.values(ROADMAP_SOURCES).sort());
    for (const s of t.sources) expect(en.source(s.url), s.url).toBeDefined();
    const twin = toolEnForEsSlug(t.slug)!;
    expect(twin.slug).toBe("eu-ecommerce-launch-roadmap");
    expect(twin.metaDescription.length).toBeLessThanOrEqual(160);
    expect(twin.h1).not.toMatch(/self-employed|franchise/i);
  });

  it("los pasos citan solo fuentes registradas y los de España no inventan importes de honorarios", () => {
    const r = evaluateRoadmap({ ...spanishSl, eudr: true, product: "electronics", targets: ["ES", "DE", "FR"], stock: ["ES", "DE"], channels: ["own_b2c", "b2b_eu"] }, TODAY);
    for (const s of r.steps) for (const id of s.sources) expect(ROADMAP_SOURCES[id], id).toBeDefined();
    const costs = r.steps.map((s) => roadmapEs.steps[s.id](r.ctx).cost).filter(Boolean);
    expect(costs).toHaveLength(2);
    expect(emptyRoadmapInput.establishment).toBe("ES");
  });
});
