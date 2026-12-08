import { describe, expect, it } from "vitest";
import { roadmapEs } from "@/content/roadmap-es";
import { roadmapEn } from "@/content/intl/roadmap-en";
import { enPages, enPathOf } from "@/content/intl/en-content";
import { intlPages } from "@/content/intl";
import { pageByPath } from "@/content/registry";
import { getTool } from "@/content/tools";
import { toolEnForEsSlug } from "@/content/intl/tools-en";
import { needOfFinding } from "@/content/intl/tool-links";
import { en } from "@/rules/i18n/en";
import { buildCalendar, toIcs } from "@/rules/calendar";
import { evalKindForTool } from "@/rules/dispatch";
import {
  deadlineNoteKind,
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
  homeCountry: "DE",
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
  homeCountry: "DE",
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
    for (const id of ["vat-es-registration", "import-goods", "nonEu-marketplace", "vat-foreign-registration", "pack-es", "amazon-paneu", "weee", "eudr"]) expect(ids(spanishSl), id).not.toContain(id);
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
    expect(evaluateRoadmap({ ...spanishSl, distance: "lt10k" }, TODAY).domesticReferral).toBe(true);
    expect(evaluateRoadmap(tiktok, TODAY).domesticReferral).toBe(false);
    expect(evaluateRoadmap({ ...spanishSl, establishment: "EU" }, TODAY).domesticReferral).toBe(false);
  });
  it("y solo si encaja con `needsDomesticReferral`: no con más de 10.000 €, con importe sin saber ni con Amazon paneuropeo", () => {
    const base = { ...spanishSl, channels: ["own_b2c"] as RoadmapInput["channels"] };
    expect(evaluateRoadmap({ ...base, distance: "lt10k" }, TODAY).domesticReferral).toBe(true);
    expect(evaluateRoadmap({ ...base, distance: "none" }, TODAY).domesticReferral).toBe(true);
    expect(evaluateRoadmap({ ...base, distance: "gt10k" }, TODAY).domesticReferral).toBe(false);
    expect(evaluateRoadmap({ ...base, distance: "unknown" }, TODAY).domesticReferral).toBe(false);
    expect(evaluateRoadmap({ ...base, distance: "lt10k", channels: ["own_b2c", "amazon_paneu"] }, TODAY).domesticReferral).toBe(false);
    expect(evaluateRoadmap({ ...base, targets: ["ES"], distance: "unknown" }, TODAY).domesticReferral).toBe(true);
  });
  it("lleva el aviso de qué hay que añadir si llega Amazon y no lo repite con Pan-EU", () => {
    expect(r.later).toEqual([...laterIds]);
    expect(evaluateRoadmap({ ...spanishSl, channels: ["own_b2c", "amazon_paneu"] }, TODAY).later).toEqual([]);
  });
});

describe("hoja de ruta: empresa de fuera de la UE que entra en España con TikTok Shop y stock en un 3PL español", () => {
  it("pide alta de IVA con representante, importación, rol del marketplace y envases en España", () => {
    const got = ids(tiktok);
    for (const id of ["vat-es-registration", "import-goods", "nonEu-marketplace", "pack-es", "gpsr"]) expect(got, id).toContain(id);
    for (const id of ["fnmt", "roi-vies", "sme-scheme", "vat-b2c-regime", "oss-register", "pack-es-na", "pack-de-b2c"]) expect(got, id).not.toContain(id);
    expect(step(tiktok, "vat-es-registration")?.level).toBe("identified");
    expect(step(tiktok, "vat-es-registration")?.services).toContain("fiscal-rep");
    expect(step(tiktok, "nonEu-marketplace")?.level).toBe("review");
  });
  it("si además vende a otros países desde ese stock, aparece la OSS de la Unión sin el umbral de 10.000 €", () => {
    const i = { ...tiktok, channels: ["own_b2c"] as RoadmapInput["channels"], targets: ["ES", "FR"] as RoadmapInput["targets"] };
    expect(step(i, "oss-register")?.level).toBe("review");
    expect(roadmapEs.steps["oss-register"](roadmapContext(i)).why).toContain("no tienen el umbral");
    expect(step(i, "oss-return")?.level).toBe("review");
  });
  it("sin stock en la UE y con stock fuera, la importación queda en revisión", () => {
    expect(step({ ...tiktok, stock: ["OUTSIDE_EU"], targets: ["DE"] }, "import-goods")?.level).toBe("review");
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
  // El país de establecimiento rota entre las combinaciones para no multiplicar la matriz.
  const homes: RoadmapInput["homeCountry"][] = ["DE", "FR", "OTHER_EU", "ES", "PL"];
  for (const establishment of ["ES", "EU", "NON_EU"] as const)
    for (const product of ["general", "electronics", "batteries", "textiles", "specialist"] as const)
      for (const supply of ["own-eu", "import", "resell"] as const)
        for (const channels of [["own_b2c"], ["b2b_eu"], ["marketplace"], ["own_b2c", "b2b_eu", "amazon_paneu"], []] as RoadmapInput["channels"][])
          for (const targets of [["ES"], ["DE"], ["ES", "DE", "FR"], ["IT", "OTHER_EU"], []] as RoadmapInput["targets"][])
            for (const distance of ["none", "lt10k", "gt10k", "unknown"] as const)
              for (const stock of [["ES"], ["DE"], ["ES", "DE"], ["OUTSIDE_EU"], []] as RoadmapInput["stock"][])
                inputs.push({ establishment, homeCountry: homes[Math.floor(inputs.length / 5) % homes.length], product, supply, eudr: product === "textiles", channels, targets, distance, stock });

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

/* ---------- correcciones de la revisión independiente (H1-H3, M1-M4, L1-L7) ---------- */

/** Empresa alemana con stock en Alemania que vende a consumidores de España. */
const german: RoadmapInput = {
  establishment: "EU",
  homeCountry: "DE",
  product: "general",
  supply: "own-eu",
  eudr: false,
  channels: ["own_b2c"],
  targets: ["ES"],
  distance: "lt10k",
  stock: ["DE"],
};
/** Empresa de fuera de la UE con tienda propia y stock en un almacén alemán. */
const usSeller: RoadmapInput = {
  establishment: "NON_EU",
  homeCountry: "DE",
  product: "general",
  supply: "import",
  eudr: false,
  channels: ["own_b2c"],
  targets: ["DE", "FR"],
  distance: "none",
  stock: ["DE"],
};

describe("hoja de ruta (H1): el país de establecimiento de una empresa de la UE no es «el extranjero»", () => {
  it("alemana, stock en Alemania, vende a España por debajo de 10.000 €: régimen de su país, sin alta de IVA alemana ni OSS ni representante alemán", () => {
    const r = evaluateRoadmap(german, TODAY);
    expect(r.ctx.homeCode).toBe("DE");
    expect(r.ctx.stockAbroad).toEqual([]);
    expect(r.ctx.foreignTargets).toEqual(["ES"]);
    expect(r.ctx.regime).toBe("home");
    const got = r.steps.map((s) => s.id);
    for (const id of ["vat-foreign-registration", "oss-register", "oss-return", "pack-de-rep", "pack-de-b2c", "form-349", "sme-scheme", "fnmt"]) expect(got, id).not.toContain(id);
    for (const id of ["vat-b2c-regime", "pack-es", "gpsr"]) expect(got, id).toContain(id);
  });
  it("con Alemania también entre los destinos sigue sin haber representante alemán, porque es su país", () => {
    const got = ids({ ...german, targets: ["ES", "DE"] });
    expect(got).not.toContain("pack-de-rep");
    expect(got).toContain("pack-de-b2c");
  });
  it("con stock en España sí necesita alta de IVA española y el régimen del stock", () => {
    const i = { ...german, stock: ["DE", "ES"] as RoadmapInput["stock"] };
    const r = evaluateRoadmap(i, TODAY);
    expect(r.ctx.stockAbroad).toEqual(["ES"]);
    expect(r.steps.map((s) => s.id)).toContain("vat-foreign-registration");
    expect(roadmapEs.steps["vat-foreign-registration"](r.ctx).title).toContain("España");
    expect(r.ctx.regime).toBe("stock");
  });
  it("el país elegido manda: un destino igual al de establecimiento no es una venta a otro Estado, y «España» no vale como país de otra empresa de la UE", () => {
    expect(roadmapContext({ ...german, targets: ["DE"] }).foreignTargets).toEqual([]);
    expect(roadmapContext({ ...german, homeCountry: "ES" }).homeCode).toBe("OTHER_EU");
    expect(roadmapContext(spanishSl).homeCode).toBe("ES");
    expect(roadmapContext(usSeller).homeCode).toBeNull();
  });
  it("el aviso de representante autorizado de envases en España llega a las empresas de otro Estado de la UE (M1)", () => {
    const r = evaluateRoadmap(german, TODAY);
    expect(step(german, "pack-es")?.services).toContain("epr-rep");
    expect(roadmapEs.steps["pack-es"](r.ctx).note).toMatch(/representante autorizado/);
    expect(roadmapEn.steps["pack-es"](r.ctx).note).toMatch(/authorised representative/);
    expect(step(spanishSl, "pack-es")).toBeUndefined();
    const home = { ...spanishSl, targets: ["ES"] as RoadmapInput["targets"] };
    expect(step(home, "pack-es")?.services).not.toContain("epr-rep");
    expect(roadmapEs.steps["pack-es"](roadmapContext(home)).note).toBeUndefined();
  });
});

describe("hoja de ruta (H2): vendedor de fuera de la UE con stock en un Estado que no es España", () => {
  it("necesita alta de IVA donde está el stock y no el alta española con representante", () => {
    const got = ids(usSeller);
    expect(got).toContain("vat-foreign-registration");
    expect(got).toContain("import-goods");
    expect(got).not.toContain("vat-es-registration");
    const ctx = roadmapContext(usSeller);
    expect(ctx.vatStock).toEqual(["DE"]);
    expect(roadmapEs.steps["vat-foreign-registration"](ctx).title).toContain("Alemania");
    expect(roadmapEn.steps["vat-foreign-registration"](ctx).title).toContain("Germany");
  });
  it("con stock en España y en Alemania salen las dos altas, y la española lleva representante", () => {
    const i = { ...usSeller, stock: ["ES", "DE"] as RoadmapInput["stock"] };
    expect(ids(i)).toEqual(expect.arrayContaining(["vat-es-registration", "vat-foreign-registration"]));
    expect(roadmapContext(i).vatStock).toEqual(["DE"]);
  });
  it("la OSS se redacta con el Estado desde el que salen los bienes, no con España", () => {
    const de = roadmapContext(usSeller);
    expect(step(usSeller, "oss-register")?.level).toBe("review");
    const es = roadmapEs.steps["oss-register"](de);
    expect(es.title).toContain("Alemania");
    expect(es.form).not.toContain("035");
    expect(roadmapEn.steps["oss-register"](de).title).toContain("Germany");
    expect(roadmapEs.steps["oss-return"](de).form).not.toContain("369");
    const spain = roadmapContext({ ...usSeller, stock: ["ES"] });
    expect(roadmapEs.steps["oss-register"](spain).form).toContain("035");
    expect(roadmapEs.steps["oss-return"](spain).form).toContain("369");
  });
  it("si el único canal de venta a consumidores es un marketplace, no hay alta en la OSS: la plataforma figura como proveedora", () => {
    const m = { ...usSeller, channels: ["marketplace"] as RoadmapInput["channels"] };
    const got = ids(m);
    expect(got).not.toContain("oss-register");
    expect(got).not.toContain("oss-return");
    expect(got).toContain("nonEu-marketplace");
    expect(ids({ ...m, channels: ["marketplace", "own_b2c"] })).toContain("oss-register");
  });
  it("el papel del marketplace (art. 14 bis) vale para cualquier stock de la UE y su texto no está atado a España", () => {
    const ctx = roadmapContext({ ...usSeller, channels: ["marketplace"] });
    expect(roadmapEs.steps["nonEu-marketplace"](ctx).why).toContain("Alemania");
    expect(roadmapEn.steps["nonEu-marketplace"](ctx).why).toContain("Germany");
    expect(ids({ ...usSeller, channels: ["amazon_paneu"], stock: ["FR"] })).toContain("nonEu-marketplace");
    expect(ids({ ...usSeller, channels: ["marketplace"], stock: ["OUTSIDE_EU"] })).not.toContain("nonEu-marketplace");
  });
});

describe("hoja de ruta (H3): régimen de ventas a distancia solo con stock de la UE; importaciones e IOSS", () => {
  const imp = (o: Partial<RoadmapInput>): RoadmapInput => ({ ...spanishSl, channels: ["own_b2c"], stock: ["OUTSIDE_EU"], distance: "lt10k", ...o });
  it("mercancía solo fuera de la UE: es importación, no hay umbral de 10.000 € ni OSS de ventas a distancia", () => {
    for (const i of [imp({}), imp({ establishment: "EU", homeCountry: "DE", targets: ["ES"] }), imp({ distance: "gt10k" })]) {
      const r = evaluateRoadmap(i, TODAY);
      expect(r.ctx.regime, JSON.stringify(i)).toBe("import");
      const got = r.steps.map((s) => s.id);
      expect(got).toContain("import-goods");
      for (const id of ["vat-b2c-regime", "oss-register", "oss-return", "sme-scheme", "vat-foreign-registration"]) expect(got, id).not.toContain(id);
    }
  });
  it("el paso de importación habla de IVA de importación, IOSS (hasta 150 €), EORI y aduana, también para quien está establecido en la UE", () => {
    const ctx = roadmapContext(imp({}));
    for (const T of [roadmapEs, roadmapEn]) {
      const t = T.steps["import-goods"](ctx);
      expect(`${t.title} ${t.why} ${t.form}`, T.lang).toContain("IOSS");
      expect(t.why, T.lang).toContain("150");
      expect(t.form, T.lang).toContain("EORI");
    }
    const eu = roadmapEs.steps["import-goods"](roadmapContext(imp({ establishment: "EU", homeCountry: "DE" })));
    expect(eu.why).not.toMatch(/intermediario/);
    const non = roadmapEs.steps["import-goods"](roadmapContext({ ...usSeller, stock: ["OUTSIDE_EU"] }));
    expect(non.why).toMatch(/intermediario/);
    expect(step(imp({}), "import-goods")?.level).toBe("identified");
  });
  it("con stock en la UE además del de fuera, el régimen sale solo del stock de la UE", () => {
    expect(roadmapContext(imp({ stock: ["ES", "OUTSIDE_EU"] })).regime).toBe("home");
    expect(roadmapContext(imp({ stock: ["ES", "OUTSIDE_EU"], distance: "gt10k" })).regime).toBe("destination");
    expect(ids(imp({ stock: ["ES", "OUTSIDE_EU"] }))).toContain("import-goods");
  });
  it("sin stock indicado no se inventa una importación", () => {
    expect(ids(imp({ stock: [] }))).not.toContain("import-goods");
    expect(roadmapContext(imp({ stock: [] })).regime).toBe("home");
  });
  it("(b) el alta española con representante no es una obligación solo porque España sea destino", () => {
    expect(ids({ ...usSeller, targets: ["ES"], stock: ["DE"] })).not.toContain("vat-es-registration");
    expect(ids({ ...usSeller, targets: ["ES"], stock: ["OUTSIDE_EU"] })).not.toContain("vat-es-registration");
    expect(ids({ ...usSeller, targets: ["ES"], stock: ["OUTSIDE_EU"] })).toContain("import-goods");
    expect(ids({ ...usSeller, targets: ["ES"], stock: ["ES"] })).toContain("vat-es-registration");
    expect(ids(tiktok)).toContain("vat-es-registration");
  });
});

describe("hoja de ruta (M2): Amazon paneuropeo", () => {
  it("el modelo 349 y la vigilancia de Intrastat salen con Amazon paneuropeo aunque el stock marcado sea solo el de España", () => {
    const i = { ...spanishSl, channels: ["amazon_paneu"] as RoadmapInput["channels"], stock: ["ES"] as RoadmapInput["stock"] };
    expect(ids(i)).toEqual(expect.arrayContaining(["form-349", "intrastat"]));
    expect(ids({ ...i, channels: ["own_b2c"] })).not.toContain("form-349");
    expect(ids({ ...german, channels: ["amazon_paneu"] })).toContain("form-349");
    expect(ids({ ...german, channels: ["amazon_paneu"] })).not.toContain("intrastat");
  });
});

describe("hoja de ruta (M3): plazos sin fuente verificada", () => {
  const r = evaluateRoadmap({ ...spanishSl, eudr: true, targets: ["ES", "DE"], channels: ["own_b2c"] }, TODAY);
  const by = (k: string) => r.deadlines.find((d) => d.key.startsWith(k))!;
  it("1 de junio de LUCID, 31 de marzo del registro de envases y el 30/06/2027 de la EUDR salen «por confirmar»", () => {
    for (const k of ["rm-lucid", "rm-rpp", "rm-eudr-small"]) expect(by(k).confirmed, k).toBe(false);
    expect(by("rm-eudr-large").confirmed).toBe(true);
  });
  it("las fechas de la EUDR son de inicio de aplicación, no un último día", () => {
    expect(by("rm-eudr-large").start).toBe(true);
    expect(by("rm-eudr-small").start).toBe(true);
    expect(by("rm-lucid").start).toBeUndefined();
  });
  it("solo los plazos del calendario fiscal llevan la nota de festivos de la AEAT", () => {
    const g = evaluateRoadmap({ ...spanishSl, distance: "gt10k" }, TODAY).deadlines;
    for (const d of g.filter((x) => !x.key.startsWith("rm-"))) expect(d.tax, d.key).toBe(true);
    for (const d of r.deadlines.filter((x) => x.key.startsWith("rm-"))) expect(d.tax, d.key).toBe(false);
    expect(deadlineNoteKind(by("rm-lucid"))).toBe("unconfirmed");
    expect(deadlineNoteKind(by("rm-eudr-large"))).toBe("start");
    expect(deadlineNoteKind(by("rm-eudr-small"))).toBe("unconfirmed");
    expect(deadlineNoteKind(g.find((x) => x.key === "oss-2026-4")!)).toBe("tax");
  });
  it("el .ics usa la nota de cada evento y, sin nota, la de la AEAT", () => {
    const fiscal = evaluateRoadmap(spanishSl, TODAY).deadlines.find((d) => d.key === "349-2026-4")!;
    const ics = toIcs([{ ...by("rm-lucid"), note: "FECHA POR CONFIRMAR" }, fiscal], "2026-12-08T00:00:00.000Z");
    expect(ics).toContain("DESCRIPTION:FECHA POR CONFIRMAR");
    expect(ics.match(/Último día orientativo/g)).toHaveLength(1);
  });
  it("los textos de cada nota existen en los dos idiomas y no repiten la de festivos", () => {
    for (const T of [roadmapEs, roadmapEn]) {
      expect(T.ui.icsNoteUnconfirmed).toBeTruthy();
      expect(T.ui.icsNoteStart).toBeTruthy();
      expect(T.ui.toConfirm).toBeTruthy();
      expect(T.ui.icsNoteUnconfirmed).not.toBe(T.ui.icsNote);
      expect(T.deadline("rm-eudr-large").title).toMatch(/EUDR/);
    }
    expect(roadmapEs.ui.icsNoteStart).toMatch(/inicio/);
    expect(roadmapEn.ui.icsNoteStart).toMatch(/start/i);
  });
});

describe("hoja de ruta (M4): fuentes de cada paso", () => {
  const all = evaluateRoadmap({ ...spanishSl, product: "electronics", eudr: true, targets: ["ES", "DE"], stock: ["ES"] }, TODAY);
  const src = (id: string) => all.steps.find((s) => s.id === id)!.sources.map((s) => ROADMAP_SOURCES[s]);
  it("RAEE cita la Directiva 2012/19/UE y no el reglamento de envases", () => {
    expect(src("weee").join(" ")).toContain("CELEX:32012L0019");
    expect(src("weee").join(" ")).not.toContain("32025R0040");
  });
  it("las baterías citan el Reglamento (UE) 2023/1542", () => {
    expect(src("batt").join(" ")).toContain("CELEX:32023R1542");
  });
  it("el marcado CE cita las directivas de armonización (baja tensión, CEM, radio, RoHS) y no el GPSR", () => {
    const urls = src("ce-electronics").join(" ");
    for (const c of ["32014L0035", "32014L0030", "32014L0053", "32011L0065"]) expect(urls, c).toContain(`CELEX:${c}`);
    expect(urls).not.toContain("32023R0988");
  });
  it("el alta en el ROI cita la página de la Agencia Tributaria sobre el ROI", () => {
    expect(src("roi-vies").join(" ")).toContain("identificacion-realizar-operaciones-otros-empresarios-ue");
    expect(src("b2b-supply").join(" ")).toContain("identificacion-realizar-operaciones-otros-empresarios-ue");
  });
  it("cada fuente nueva tiene etiqueta en español y en inglés y se traduce con el catálogo inglés", () => {
    for (const k of ["aeatRoi", "weeeDirective", "batteriesReg", "ceLvd", "ceEmc", "ceRed", "ceRohs"] as const) {
      expect(roadmapEs.sources[k], k).toBeTruthy();
      expect(roadmapEn.sources[k], k).toBeTruthy();
      expect(en.source(ROADMAP_SOURCES[k]), k).toBeDefined();
    }
  });
});

describe("hoja de ruta (L3-L7): versión, textos y enlaces", () => {
  it("L3: inglés claro sobre los administradores y sin «census registration»", () => {
    const fnmt = JSON.stringify(roadmapEn.steps.fnmt(roadmapContext(spanishSl)));
    expect(fnmt).toContain("a sole director or directors who can each act alone");
    expect(JSON.stringify(roadmapEn)).not.toMatch(/census registration|census declaration/i);
    expect(JSON.stringify(roadmapEn.steps["vat-es-registration"](roadmapContext(tiktok)))).toContain("form 036");
  });
  it("L4: «Amazon paneuropeo» y «Stiftung EAR» en español", () => {
    expect(roadmapEs.services.amazon).toContain("paneuropeo");
    expect(roadmapEs.options.channels.find((o) => o.code === "amazon_paneu")!.label).toContain("paneuropeo");
    expect(roadmapEs.steps["amazon-paneu"](roadmapContext(spanishSl)).title).toContain("paneuropeo");
    expect(roadmapEs.steps.weee(roadmapContext(spanishSl)).form).toContain("Stiftung EAR");
    expect(JSON.stringify(roadmapEs)).not.toMatch(/stiftung ear/);
  });
  it("L5: la descripción no promete costes que no siempre están confirmados", () => {
    const t = getTool("hoja-ruta-vender-europa")!;
    expect(t.metaDescription).toContain("costes de terceros cuando están confirmados");
    expect(t.metaDescription.length).toBeLessThanOrEqual(160);
    expect(toolEnForEsSlug(t.slug)!.metaDescription).toContain("where confirmed");
    expect(toolEnForEsSlug(t.slug)!.metaDescription.length).toBeLessThanOrEqual(160);
  });
  it("L7: el alta del IVA español con representante enlaza con el representante fiscal en el presupuesto inglés, y los pasos de otros países no enlazan", () => {
    expect(needOfFinding({ id: "vat-es-registration", service: "rep" })).toBe("fiscal-rep");
    expect(needOfFinding({ id: "vat-foreign-registration", service: "vat" })).toBeUndefined();
    expect(needOfFinding({ id: "vat-b2c-regime", service: "oss" })).toBeUndefined();
    expect(needOfFinding({ id: "vat-ES", service: "vat" })).toBe("vat");
    expect(needOfFinding({ id: "vat-es-registration", service: "rep" }, { spain: false })).toBeUndefined();
  });
  it("el motor ya no usa el id «nonEu-import» y todos los ids tienen texto en los dos idiomas", () => {
    for (const id of stepIds) for (const T of [roadmapEs, roadmapEn]) expect(T.steps[id], `${T.lang} ${id}`).toBeTypeOf("function");
    expect(stepIds).not.toContain("nonEu-import");
  });
});

/* ---------- segunda ronda de la revisión (versión 2026.12-l3) ---------- */

describe("hoja de ruta (ronda 2, 1): B2B con todo el stock fuera de la UE no es una entrega intracomunitaria", () => {
  const b2bOut: RoadmapInput = { ...spanishSl, channels: ["b2b_eu"], targets: ["FR"], stock: ["OUTSIDE_EU"], distance: "none" };
  it("sin stock en la UE no salen ROI, entrega exenta, modelo 349 ni Intrastat, y sí un paso de revisión sobre la importación", () => {
    const got = ids(b2bOut);
    for (const id of ["roi-vies", "b2b-supply", "form-349", "intrastat"]) expect(got, id).not.toContain(id);
    expect(step(b2bOut, "b2b-import")?.level).toBe("review");
    expect(step(b2bOut, "b2b-import")?.phase).toBe("first");
    expect(evaluateRoadmap(b2bOut, TODAY).deadlines.some((d) => d.model === "349")).toBe(false);
  });
  it("el texto dice quién importa: el cliente B2B o el vendedor si envía con derechos e impuestos pagados", () => {
    const ctx = roadmapContext(b2bOut);
    const es = roadmapEs.steps["b2b-import"](ctx);
    const en = roadmapEn.steps["b2b-import"](ctx);
    expect(`${es.title} ${es.why}`).toMatch(/importa/);
    expect(es.why).toMatch(/derechos e impuestos pagados/);
    expect(es.why).toMatch(/no es una entrega intracomunitaria/);
    expect(en.why).toMatch(/duty-paid/);
    expect(en.why).toMatch(/not an exempt intra-EU supply/);
    expect(Object.values(en).join(" ")).not.toMatch(SPANISH);
  });
  it("con algo de stock en la UE, o sin stock indicado, todo sigue como antes y no sale el paso de importación", () => {
    for (const stock of [["ES", "OUTSIDE_EU"], ["ES"], []] as RoadmapInput["stock"][]) {
      const got = ids({ ...b2bOut, stock });
      expect(got, JSON.stringify(stock)).toEqual(expect.arrayContaining(["roi-vies", "b2b-supply", "form-349"]));
      expect(got).not.toContain("b2b-import");
    }
  });
  it("lo mismo para una empresa de otro Estado de la UE", () => {
    const i: RoadmapInput = { ...b2bOut, establishment: "EU", homeCountry: "DE" };
    const got = ids(i);
    expect(got).toContain("b2b-import");
    for (const id of ["b2b-supply", "form-349"]) expect(got, id).not.toContain(id);
  });
});

describe("hoja de ruta (ronda 2, 2): «otro país de la UE» como país de establecimiento y de stock", () => {
  const same: RoadmapInput = { ...german, homeCountry: "OTHER_EU", stock: ["OTHER_EU"], targets: ["ES"] };
  it("no se da por hecho que son el mismo Estado: el régimen y el alta de IVA por el stock quedan en revisión", () => {
    const r = evaluateRoadmap(same, TODAY);
    expect(r.ctx.uncertainStock).toBe(true);
    expect(r.steps.find((s) => s.id === "vat-b2c-regime")?.level).toBe("review");
    const reg = r.steps.find((s) => s.id === "vat-foreign-registration");
    expect(reg?.level).toBe("review");
    expect(roadmapEs.steps["vat-foreign-registration"](r.ctx).title).toContain("otros países de la UE");
    expect(roadmapEn.steps["vat-foreign-registration"](r.ctx).title).toContain("other EU countries");
  });
  it("con un país concreto, o con otro país de la UE solo como establecimiento, no hay incertidumbre", () => {
    expect(roadmapContext({ ...german, stock: ["DE"] }).uncertainStock).toBe(false);
    expect(roadmapContext({ ...same, stock: ["DE"] }).uncertainStock).toBe(false);
    expect(roadmapContext({ ...same, homeCountry: "DE" }).uncertainStock).toBe(false);
    expect(roadmapContext({ ...spanishSl, stock: ["OTHER_EU"] }).uncertainStock).toBe(false);
    expect(ids({ ...same, homeCountry: "DE", stock: ["DE"] })).not.toContain("vat-foreign-registration");
  });
});

describe("hoja de ruta (ronda 2, 3-6): redacción", () => {
  it("3: concordancia en el paso del marketplace; el plural solo cuando se añade el representante", () => {
    const de = roadmapContext({ ...usSeller, channels: ["marketplace"] });
    const es = roadmapContext({ ...usSeller, channels: ["marketplace"], stock: ["ES"] });
    expect(roadmapEs.steps["nonEu-marketplace"](de).why).toContain("sigue haciendo falta");
    expect(roadmapEs.steps["nonEu-marketplace"](de).why).not.toContain("siguen");
    expect(roadmapEs.steps["nonEu-marketplace"](es).why).toContain("siguen haciendo falta");
    expect(roadmapEn.steps["nonEu-marketplace"](de).why).toContain("is still needed");
    expect(roadmapEn.steps["nonEu-marketplace"](es).why).toContain("are still needed");
  });
  it("4: «modelo 349 en España» solo para quien se establece en España", () => {
    const home = roadmapContext({ ...spanishSl, channels: ["amazon_paneu"] });
    const eu = roadmapContext({ ...german, channels: ["amazon_paneu"] });
    const non = roadmapContext({ ...usSeller, channels: ["amazon_paneu"] });
    expect(roadmapEs.steps["amazon-paneu"](home).form).toContain("modelo 349 en España");
    expect(roadmapEn.steps["amazon-paneu"](home).form).toContain("Form 349 in Spain");
    for (const c of [eu, non]) {
      expect(roadmapEs.steps["amazon-paneu"](c).form).not.toContain("349");
      expect(roadmapEs.steps["amazon-paneu"](c).form).toContain("declaración recapitulativa de cada Estado de salida");
      expect(roadmapEn.steps["amazon-paneu"](c).form).not.toContain("349");
      expect(roadmapEn.steps["amazon-paneu"](c).form).toContain("recapitulative statement of each State of dispatch");
    }
    expect(roadmapEs.later["later-transfers"](eu).text).not.toContain("349");
    expect(roadmapEs.later["later-transfers"](home).text).toContain("349");
    expect(roadmapEn.later["later-transfers"](eu).text).not.toContain("349");
  });
  it("5: un vendedor de fuera de la UE que importa directamente al Estado del stock hace una importación, no una transferencia", () => {
    const non = roadmapContext(usSeller);
    for (const [T, imp, tr] of [[roadmapEs, /importación/, /transferencia de stock/], [roadmapEn, /import/, /stock transfer/]] as const) {
      const f = T.steps["vat-foreign-registration"](non).form!;
      expect(f, T.lang).toMatch(imp);
      expect(f, T.lang).toMatch(/no (es )?(una )?transferencia|not a stock transfer/);
    }
    expect(roadmapEs.steps["vat-foreign-registration"](roadmapContext({ ...german, stock: ["DE", "FR"] })).form).toContain("transferencia de stock");
  });
  it("6: la OSS de la Unión no exige intermediario; el IOSS sí, y el texto lo dice con cautela", () => {
    const ctx = roadmapContext(usSeller);
    for (const T of [roadmapEs, roadmapEn]) {
      const note = T.steps["oss-register"](ctx).note!;
      expect(note, T.lang).not.toMatch(/suele hacerse con representante|usually done through a representative/);
      expect(note, T.lang).toContain("IOSS");
    }
  });
});
