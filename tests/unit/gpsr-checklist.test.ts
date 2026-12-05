import { describe, expect, it } from "vitest";
import { classifyFinding } from "@/rules/status";
import { langs } from "@/rules/i18n/core";
import {
  GPSR_ARTICLES,
  GPSR_CHECKLIST_REVIEW_STATUS,
  GPSR_CHECKLIST_VERSION,
  GPSR_ITEMS,
  GPSR_SOURCE,
  gpsrChecklist,
  gpsrChecklists,
  gpsrChecklistTexts,
  PRODUCT_CATEGORIES,
  type GpsrChecklistInput,
  type GpsrItemId,
  type ProductInput,
} from "@/rules/gpsr-checklist";
import { registrationStatusLabel } from "@/rules/registrations";

const product = (o: Partial<ProductInput> = {}): ProductInput => ({ id: "p1", name: "Lámpara", category: "electronics", countries_sold: ["ES", "FR"], ...o });
type RunOpts = Omit<Partial<GpsrChecklistInput>, "product"> & { product?: Partial<ProductInput> };
const run = (o: RunOpts = {}) =>
  gpsrChecklist({ lang: "en", ...o, product: product(o.product) });
const item = (c: ReturnType<typeof run>, id: GpsrItemId) => c.items.find((i) => i.id === id)!;
const ALL_PRESENT: Partial<ProductInput> = {
  manufacturer_in_eu: true,
  manufacturer_identified: true,
  safety_information: true,
  traceability: true,
  technical_documentation: true,
  listing_information: true,
};

/** Palabras que afirmarían conformidad, seguridad, certificación o aprobación del producto. Ni en inglés ni en español. */
const FORBIDDEN: Record<"es" | "en", RegExp> = {
  es: /\b(conforme|conformes|conformidad|cumple|cumples|cumplen|cumpl[ií]s|cumplimiento|seguro|segura|seguros|seguras|certificado|certificada|certificados|homologado|homologada|aprobado|aprobada|apto|apta|v[aá]lido|v[aá]lida|correcto|correcta)\b/i,
  en: /\b(compliant|compliance|complies|comply|complying|conform|conforms|conforming|conformity|conformant|safe|safely|certified|certificate|approved|approval|meets|meet|passes|passed|valid|correct|ok|okay)\b/i,
};

const flatten = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(flatten) : []);

describe("gpsr-checklist: versión y revisión", () => {
  it("lleva versión y revisión pendiente", () => {
    expect(GPSR_CHECKLIST_VERSION).toMatch(/^\d{4}\.\d{2}-g\d+$/);
    expect(GPSR_CHECKLIST_REVIEW_STATUS).toBe("pending");
    const c = run();
    expect(c.version).toBe(GPSR_CHECKLIST_VERSION);
    expect(c.reviewStatus).toBe("pending");
    expect(c.items.map((i) => i.id)).toEqual([...GPSR_ITEMS]);
  });
});

describe("gpsr-checklist: puntos presentes, ausentes y sin responder", () => {
  it("sin ninguna respuesta, todo queda sin responder y con un paso para cada punto", () => {
    const c = run();
    expect(c.counts).toEqual({ present: 0, missing: 0, unanswered: 6, notApplicable: 0 });
    for (const i of c.items) {
      expect(i.state).toBe("unanswered");
      expect(i.step, i.id).toBeTruthy();
    }
    expect(c.headline).toBe("6 of 6 points are not marked as in place yet.");
  });

  it("cada punto refleja el valor de la ficha (true, false, null)", () => {
    const c = run({ product: { manufacturer_identified: true, safety_information: false, traceability: null, technical_documentation: true, listing_information: false } });
    expect(item(c, "manufacturer_identified").state).toBe("present");
    expect(item(c, "safety_information").state).toBe("missing");
    expect(item(c, "traceability").state).toBe("unanswered");
    expect(item(c, "technical_documentation").state).toBe("present");
    expect(item(c, "listing_information").state).toBe("missing");
    expect(item(c, "safety_information").step).toContain("safety information");
    expect(item(c, "manufacturer_identified").step).toBeUndefined();
    expect(c.counts).toMatchObject({ present: 2, missing: 2, unanswered: 2 });
  });

  it("el operador económico en la UE: fabricante de la UE, persona responsable, ninguno o sin responder", () => {
    const cases: [Partial<ProductInput>, string, string | undefined][] = [
      [{ manufacturer_in_eu: true }, "present", "manufacturer"],
      [{ manufacturer_in_eu: true, has_eu_responsible_person: false }, "present", "manufacturer"],
      [{ has_eu_responsible_person: true }, "present", "responsible_person"],
      [{ manufacturer_in_eu: false, has_eu_responsible_person: true }, "present", "responsible_person"],
      [{ manufacturer_in_eu: false, has_eu_responsible_person: false }, "missing", undefined],
      [{ manufacturer_in_eu: false }, "unanswered", undefined],
      [{ has_eu_responsible_person: false }, "unanswered", undefined],
      [{}, "unanswered", undefined],
    ];
    for (const [o, state, via] of cases) {
      const i = item(run({ product: o }), "eu_operator");
      expect([i.state, i.via], JSON.stringify(o)).toEqual([state, via]);
    }
  });

  it("anota el estado del registro de persona responsable enlazado", () => {
    const c = run({
      product: { has_eu_responsible_person: true, responsible_person_registration_id: "reg-1" },
      registrations: [{ id: "reg-1", country: "DE", status: "planned" }],
    });
    expect(item(c, "eu_operator").note).toBe(`The linked responsible-person registration is marked as: ${registrationStatusLabel.en.planned}.`);
    expect(run({ product: { has_eu_responsible_person: true, responsible_person_registration_id: "x" }, registrations: [] }).items[0].note).toBeUndefined();
    expect(run({ lang: "es", product: { has_eu_responsible_person: true, responsible_person_registration_id: "reg-1" }, registrations: [{ id: "reg-1", country: "DE", status: "granted" }] }).items[0].note).toContain("Concedido");
  });

  it("con todos los puntos marcados lo dice como dato introducido y sin valorar el producto", () => {
    const c = run({ product: ALL_PRESENT });
    expect(c.counts).toEqual({ present: 6, missing: 0, unanswered: 0, notApplicable: 0 });
    expect(c.headline).toBe("You marked all 6 points as in place. This is not an assessment of the product.");
    for (const i of c.items) expect(i.step).toBeUndefined();
    const es = run({ lang: "es", product: ALL_PRESENT });
    expect(es.headline).toBe("Has marcado los 6 puntos como presentes. Esto no es una valoración del producto.");
  });
});

describe("gpsr-checklist: mercado de venta", () => {
  it("sin países: la lista se muestra, con la nota para indicarlos", () => {
    const c = run({ product: { countries_sold: [] } });
    expect(c.scope).toBe("unknown_market");
    expect(c.scopeNote).toContain("countries");
    expect(c.items.every((i) => i.state === "unanswered")).toBe(true);
  });

  it("solo países fuera de la UE: ningún punto aplica, sin pasos", () => {
    const c = run({ product: { countries_sold: ["GB", "US"], ...ALL_PRESENT } });
    expect(c.scope).toBe("no_eu_market");
    expect(c.items.every((i) => i.state === "not_applicable" && !i.step)).toBe(true);
    expect(c.counts.notApplicable).toBe(6);
    expect(c.headline).toBe("No point applies with the countries of sale you entered.");
    expect(c.relatedFindings).toEqual([]);
  });

  it("un país de la UE entre otros: aplica", () => {
    expect(run({ product: { countries_sold: ["US", "IE"] } }).scope).toBe("eu");
    expect(run({ product: { countries_sold: ["LU"] } }).scope).toBe("eu"); // UE sin ficha propia en el motor
  });

  it("ignora códigos con formato no válido y repetidos", () => {
    expect(run({ product: { countries_sold: ["es", "xx1", "ES", "ES"] } }).scope).toBe("eu");
    expect(run({ product: { countries_sold: ["es", "xx1"] } }).scope).toBe("unknown_market");
  });
});

describe("gpsr-checklist: hallazgos relacionados del motor (sin duplicar reglas)", () => {
  const ids = (o: Partial<ProductInput>) => run({ product: o }).relatedFindings.map((f) => f.id).sort();

  it("categoría, marca propia y fabricante fuera de la UE salen del motor", () => {
    expect(ids({ category: "electronics" })).toEqual(["ce-elec"]);
    expect(ids({ category: "toys" })).toEqual(["toys"]);
    expect(ids({ category: "cosmetics" })).toEqual(["cosm"]);
    expect(ids({ category: "food" })).toEqual(["food"]);
    expect(ids({ category: "general" })).toEqual([]);
    expect(ids({ category: "general", own_brand: true })).toEqual(["gpsr-manufacturer"]);
    expect(ids({ category: "general", manufacturer_in_eu: false })).toEqual(["gpsr-operator"]);
    expect(ids({ category: "toys", own_brand: true, manufacturer_in_eu: false })).toEqual(["gpsr-manufacturer", "gpsr-operator", "toys"]);
  });

  it("todos los ids que devuelve los conoce status.ts (no hay ids huérfanos)", () => {
    const all = PRODUCT_CATEGORIES.flatMap((category) => run({ product: { category, own_brand: true, manufacturer_in_eu: false } }).relatedFindings.map((f) => f.id));
    expect(new Set(all).size).toBeGreaterThan(3);
    for (const id of all) expect(classifyFinding(id), id).toBeDefined();
  });
});

describe("gpsr-checklist: NUNCA afirma conformidad, seguridad, certificación ni aprobación", () => {
  const outputs = (): { lang: "es" | "en"; text: string }[] => {
    const out: { lang: "es" | "en"; text: string }[] = [];
    const variants: Partial<ProductInput>[] = [
      {},
      ALL_PRESENT,
      { ...ALL_PRESENT, has_eu_responsible_person: true, responsible_person_registration_id: "r", manufacturer_in_eu: false },
      { manufacturer_in_eu: false, has_eu_responsible_person: false, safety_information: false, traceability: false, technical_documentation: false, listing_information: false, manufacturer_identified: false },
      { countries_sold: ["US"] },
      { countries_sold: [] },
      ...PRODUCT_CATEGORIES.map((category) => ({ category, own_brand: true })),
    ];
    for (const lang of langs) for (const v of variants) {
      const c = run({ lang, product: v, registrations: [{ id: "r", country: "DE", status: "suspended" }] });
      // Todo lo visible: etiquetas, estados, pasos, notas, resumen y aviso. (Los ids y las URL no son texto visible.)
      const visible = [c.headline, c.notice, c.scopeNote ?? "", ...c.items.flatMap((i) => [i.label, i.stateLabel, i.note ?? "", i.step ?? ""])];
      for (const t of visible) out.push({ lang, text: t });
    }
    return out;
  };

  it("ningún texto de salida contiene palabras prohibidas (inglés y español)", () => {
    for (const { lang, text } of outputs()) expect(text, text).not.toMatch(FORBIDDEN[lang]);
  });

  it("ningún texto del catálogo, en ningún idioma, contiene palabras prohibidas", () => {
    for (const text of flatten(gpsrChecklistTexts())) {
      expect(text, text).not.toMatch(FORBIDDEN.es);
      expect(text, text).not.toMatch(FORBIDDEN.en);
    }
  });

  it("el control positivo: la lista de palabras prohibidas sí detecta las frases que hay que evitar", () => {
    for (const bad of ["El producto es conforme", "Producto seguro", "Cumple el GPSR", "Compliant product", "The product conforms", "It is safe", "Certified", "Approved by ECC", "Producto homologado"]) {
      expect(FORBIDDEN.es.test(bad) || FORBIDDEN.en.test(bad), bad).toBe(true);
    }
  });

  it("no repite el nombre ni las notas de la ficha (un texto del cliente no se cuela en la salida)", () => {
    const c = run({ product: { name: "Safe and compliant lamp", sku: "CONFORME-1", ...ALL_PRESENT } });
    expect(JSON.stringify(c)).not.toMatch(/Safe and compliant|CONFORME-1/);
    expect(c.productId).toBe("p1");
  });

  it("el aviso dice que no es un dictamen ni una evaluación y que depende del papel de la empresa", () => {
    expect(run({ lang: "en" }).notice).toMatch(/not an opinion, a certification or an assessment/);
    expect(run({ lang: "es" }).notice).toMatch(/No es un dictamen, una certificación ni una evaluación/);
    expect(run({ lang: "en" }).notice).toMatch(/depends on your role/);
  });
});

describe("gpsr-checklist: idiomas y fuentes", () => {
  it("cada texto existe en inglés y en español, y el inglés es el idioma por defecto", () => {
    const t = gpsrChecklistTexts();
    for (const [group, entries] of Object.entries(t)) {
      const check = (key: string, v: Record<string, string>) => {
        for (const lang of langs) expect(v[lang]?.trim().length, `${group}.${key}.${lang}`).toBeGreaterThan(5);
      };
      if ("en" in entries) check(group, entries as Record<string, string>);
      else for (const [key, v] of Object.entries(entries)) check(key, v as Record<string, string>);
    }
    expect(gpsrChecklist({ product: product() }).lang).toBe("en");
  });

  it("los artículos citados son los verificados con EUR-Lex y la fuente es el texto oficial", () => {
    expect(GPSR_SOURCE.url).toMatch(/^https:\/\/eur-lex\.europa\.eu\/.*32023R0988$/);
    expect(GPSR_ARTICLES).toEqual({
      eu_operator: "16(1), 16(3)",
      manufacturer_identified: "9(6), 19(a)",
      safety_information: "9(7), 19(d)",
      traceability: "9(5), 19(c)",
      technical_documentation: "9(2)",
      listing_information: "19(a)-(d)",
    });
    const c = run();
    for (const i of c.items) expect(i.source).toEqual({ regulation: "Regulation (EU) 2023/988", articles: GPSR_ARTICLES[i.id], url: GPSR_SOURCE.url });
  });

  it("varios productos, en el orden recibido, y es determinista", () => {
    const list = gpsrChecklists([product({ id: "a" }), product({ id: "b", ...ALL_PRESENT })], { lang: "es" });
    expect(list.map((c) => c.productId)).toEqual(["a", "b"]);
    expect(list[0]).toEqual(gpsrChecklist({ product: product({ id: "a" }), lang: "es" }));
  });
});
