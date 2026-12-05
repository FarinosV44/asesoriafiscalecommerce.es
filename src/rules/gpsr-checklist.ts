/**
 * Lista de comprobación GPSR por producto del área privada (unidad GPSR, docs/APP-DESIGN.md §2.8 y §6). Para cada producto
 * dice qué puntos de información del Reglamento (UE) 2023/988 ha marcado la empresa como presentes, cuáles como ausentes y
 * cuáles no ha respondido.
 *
 * LÍMITE LEGAL (§6, LEGAL-MATRIX 7-8): este módulo NUNCA afirma que un producto es conforme, seguro, certificado o que cumple
 * una norma. Solo refleja lo que la empresa indica («indicado como presente»). Ni siquiera con todos los puntos marcados dice
 * que el producto esté bien: dice que la empresa los ha marcado y que eso no es una valoración. La prueba
 * `gpsr-checklist.test.ts` recorre todos los textos en inglés y español con una lista de palabras prohibidas.
 *
 * Reglas del módulo:
 * - Puro y determinista: sin React, Next, Supabase ni E/S. No lee el reloj. Lo comprueba tests/unit/gpsr-checklist-graph.test.ts.
 * - Reutiliza `evaluateProduct` de `engine.ts` para los hallazgos relacionados (electrónica, juguetes, cosmética, alimentación,
 *   marca propia, fabricante fuera de la UE): no duplica reglas. Devuelve los ids; la pantalla muestra sus textos.
 * - Los números de artículo salen del texto oficial del Reglamento (EUR-Lex, CELEX 32023R0988, comprobado el 05/12/2026):
 *   art. 9 apartados 2, 5, 6 y 7 (obligaciones del fabricante), art. 16 apartados 1 y 3 (operador económico establecido en la
 *   Unión) y art. 19 letras a) a d) (ventas a distancia). No se cita ningún plazo de conservación ni otro apartado sin
 *   comprobar. Revisión jurídica pendiente (GPSR_CHECKLIST_REVIEW_STATUS); no se muestra (D-005).
 * - Qué operador (fabricante, importador, distribuidor, mercado en línea) debe dar cada paso depende del papel de la empresa:
 *   la lista solo recoge lo que ella indica y lo dice en el aviso.
 * - Todo texto visible sale del catálogo de este fichero (inglés por defecto, español de España). Cualquier cambio de criterio o
 *   de textos sube GPSR_CHECKLIST_VERSION y se anota en docs/LEGAL-REVIEW.md; una prueba de huella lo vigila
 *   (tests/unit/gpsr-checklist-fingerprint.test.ts).
 */
import { emptyAnswers, evaluateProduct, type Level } from "./engine";
import { isEu27 } from "./countries";
import type { Lang } from "./i18n/core";
import { registrationStatusLabel, type RegistrationStatus } from "./registrations";
import { markets as catalogMarkets, type MarketCode } from "@/content/catalog";

export const GPSR_CHECKLIST_VERSION = "2026.12-g1";
export const GPSR_CHECKLIST_REVIEW_STATUS: "pending" | "approved" = "pending";
export const DEFAULT_LANG: Lang = "en";

/** Categorías de `products.category` (códigos de `productTypes` sin «digital»). */
export const PRODUCT_CATEGORIES = ["general", "electronics", "batteries", "textiles", "toys", "cosmetics", "food"] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const GPSR_ITEMS = ["eu_operator", "manufacturer_identified", "safety_information", "traceability", "technical_documentation", "listing_information"] as const;
export type GpsrItemId = (typeof GPSR_ITEMS)[number];

/** Texto oficial: EUR-Lex, Reglamento (UE) 2023/988. */
export const GPSR_SOURCE = {
  regulation: "Regulation (EU) 2023/988",
  url: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32023R0988",
} as const;

/** Artículos verificados con el texto oficial (ver la cabecera). */
export const GPSR_ARTICLES: Record<GpsrItemId, string> = {
  eu_operator: "16(1), 16(3)",
  manufacturer_identified: "9(6), 19(a)",
  safety_information: "9(7), 19(d)",
  traceability: "9(5), 19(c)",
  technical_documentation: "9(2)",
  listing_information: "19(a)-(d)",
};

/* ---------- Entradas ---------- */

/** Subconjunto de `public.products` (mismos nombres de columna). `null` = sin responder. */
export type ProductInput = {
  id: string;
  name: string;
  sku?: string | null;
  category: ProductCategory;
  countries_sold: readonly string[];
  own_brand?: boolean | null;
  manufacturer_in_eu?: boolean | null;
  has_eu_responsible_person?: boolean | null;
  responsible_person_registration_id?: string | null;
  manufacturer_identified?: boolean | null;
  safety_information?: boolean | null;
  traceability?: boolean | null;
  technical_documentation?: boolean | null;
  listing_information?: boolean | null;
};

/** Registro `gpsr_rp` de la empresa, para anotar el estado del que enlaza el producto. */
export type RpRegistrationInput = { id: string; country: string; status: RegistrationStatus };

export type GpsrChecklistInput = {
  product: ProductInput;
  registrations?: readonly RpRegistrationInput[];
  lang?: Lang;
};

/* ---------- Salida ---------- */

export type GpsrItemState = "present" | "missing" | "unanswered" | "not_applicable";
/** `eu`: algún país de venta es de la UE; `no_eu_market`: hay países y ninguno es de la UE; `unknown_market`: no hay países. */
export type GpsrScope = "eu" | "no_eu_market" | "unknown_market";

export type GpsrItem = {
  id: GpsrItemId;
  label: string;
  state: GpsrItemState;
  stateLabel: string;
  /** Solo en `eu_operator` cuando consta: por quién. */
  via?: "manufacturer" | "responsible_person";
  /** Nota sobre el registro enlazado (solo en `eu_operator`). */
  note?: string;
  /** Reglamento y artículos verificados con el texto oficial. */
  source: { regulation: string; articles: string; url: string };
  /** Paso genérico si el punto no consta; ausente si consta o no aplica. */
  step?: string;
};

export type GpsrChecklist = {
  version: string;
  reviewStatus: "pending" | "approved";
  lang: Lang;
  productId: string;
  scope: GpsrScope;
  scopeNote?: string;
  items: GpsrItem[];
  counts: { present: number; missing: number; unanswered: number; notApplicable: number };
  /** Frase de resumen, neutra. */
  headline: string;
  /** Hallazgos de `engine.ts` relacionados con el producto (ids y nivel), sin la propia lista. */
  relatedFindings: { id: string; level: Level }[];
  notice: string;
};

/* ---------- Textos ---------- */

type Text = Record<Lang, string>;

const itemLabel: Record<GpsrItemId, Text> = {
  eu_operator: {
    en: "An economic operator established in the EU is identified for the product (the manufacturer or a responsible person)",
    es: "Hay identificado un operador económico establecido en la UE para el producto (el fabricante o una persona responsable)",
  },
  manufacturer_identified: {
    en: "The manufacturer's name, trade name or trade mark and its postal and electronic address appear on the product, its packaging or an accompanying document",
    es: "El nombre del fabricante, su denominación comercial o marca y su dirección postal y electrónica constan en el producto, su envase o un documento que lo acompaña",
  },
  safety_information: {
    en: "Instructions and safety information accompany the product in a language consumers can easily understand",
    es: "El producto va acompañado de instrucciones e información de seguridad en una lengua que los consumidores entiendan fácilmente",
  },
  traceability: {
    en: "The product carries a type, batch or serial number, or another element that identifies it",
    es: "El producto lleva un número de tipo, lote o serie, u otro elemento que lo identifique",
  },
  technical_documentation: {
    en: "Technical documentation has been drawn up and is kept",
    es: "Se ha elaborado la documentación técnica y se conserva",
  },
  listing_information: {
    en: "The online offer shows the manufacturer's details, the responsible person's details when the manufacturer is not established in the EU, the product identification with an image, and any warnings or safety information",
    es: "La oferta en línea muestra los datos del fabricante, los de la persona responsable cuando el fabricante no está establecido en la UE, la identificación del producto con una imagen y las advertencias o la información de seguridad",
  },
};

const itemShort: Record<GpsrItemId, Text> = {
  eu_operator: { en: "economic operator in the EU", es: "operador económico en la UE" },
  manufacturer_identified: { en: "manufacturer identification", es: "identificación del fabricante" },
  safety_information: { en: "instructions and safety information", es: "instrucciones e información de seguridad" },
  traceability: { en: "product identification (type, batch or serial number)", es: "identificación del producto (tipo, lote o serie)" },
  technical_documentation: { en: "technical documentation", es: "documentación técnica" },
  listing_information: { en: "information in the online offer", es: "información en la oferta en línea" },
};

const itemAction: Record<GpsrItemId, Text> = {
  eu_operator: {
    en: "Identify the economic operator established in the EU for this product and record it.",
    es: "Identifica el operador económico establecido en la UE para este producto y anótalo.",
  },
  manufacturer_identified: {
    en: "Add the manufacturer's name, trade name or trade mark and its addresses to the product, its packaging or an accompanying document.",
    es: "Añade el nombre del fabricante, su denominación comercial o marca y sus direcciones al producto, su envase o un documento que lo acompañe.",
  },
  safety_information: {
    en: "Prepare instructions and safety information in a language consumers can easily understand.",
    es: "Prepara instrucciones e información de seguridad en una lengua que los consumidores entiendan fácilmente.",
  },
  traceability: {
    en: "Add a type, batch or serial number, or another element that identifies the product.",
    es: "Añade un número de tipo, lote o serie, u otro elemento que identifique el producto.",
  },
  technical_documentation: {
    en: "Draw up the technical documentation and keep it.",
    es: "Elabora la documentación técnica y consérvala.",
  },
  listing_information: {
    en: "Add the missing details to the online offer: manufacturer, responsible person where it applies, product identification with an image, and any warnings.",
    es: "Añade los datos que faltan en la oferta en línea: fabricante, persona responsable si procede, identificación del producto con una imagen y las advertencias.",
  },
};

const unansweredStep: Text = {
  en: "Say in the product record whether this is in place: {item}.",
  es: "Indica en la ficha del producto si consta: {item}.",
};

const stateLabel: Record<GpsrItemState, Text> = {
  present: { en: "Marked by you as in place", es: "Marcado por ti como presente" },
  missing: { en: "Marked by you as missing", es: "Marcado por ti como ausente" },
  unanswered: { en: "Not answered yet", es: "Sin responder" },
  not_applicable: { en: "Not applicable with your answers", es: "No aplica con tus respuestas" },
};

const headline: Record<"all" | "some" | "none_applicable", Text> = {
  all: {
    en: "You marked all {total} points as in place. This is not an assessment of the product.",
    es: "Has marcado los {total} puntos como presentes. Esto no es una valoración del producto.",
  },
  some: {
    en: "{n} of {total} points are not marked as in place yet.",
    es: "{n} de {total} puntos aún no constan como presentes.",
  },
  none_applicable: {
    en: "No point applies with the countries of sale you entered.",
    es: "Ningún punto aplica con los países de venta que has indicado.",
  },
};

const scopeNote: Record<Exclude<GpsrScope, "eu">, Text> = {
  no_eu_market: {
    en: "None of the countries of sale you entered is an EU country, so the checklist is not shown for this product.",
    es: "Ninguno de los países de venta que has indicado es de la UE, así que la lista no se muestra para este producto.",
  },
  unknown_market: {
    en: "Enter the countries where you sell the product to know whether the checklist applies.",
    es: "Indica los países donde vendes el producto para saber si la lista aplica.",
  },
};

const viaNote: Record<"rp_registration_status", Text> = {
  rp_registration_status: {
    en: "The linked responsible-person registration is marked as: {status}.",
    es: "El registro de persona responsable enlazado figura como: {status}.",
  },
};

const noticeText: Text = {
  en: "Checklist based on the information you entered for this product. It is not an opinion, a certification or an assessment of the product, and it records nothing beyond what you indicate. Which operator (manufacturer, importer, distributor or online seller) must take each step depends on your role.",
  es: "Lista según la información que has introducido sobre este producto. No es un dictamen, una certificación ni una evaluación del producto, y no recoge nada más que lo que indicas. Qué operador (fabricante, importador, distribuidor o vendedor en línea) debe dar cada paso depende de tu papel.",
};

/** Todos los textos de este módulo, para las pruebas de palabras prohibidas y de cobertura de idiomas. */
export const gpsrChecklistTexts = () => ({ itemLabel, itemShort, itemAction, unansweredStep, stateLabel, headline, scopeNote, viaNote, noticeText });

/* ---------- Cálculo ---------- */

const fill = (t: string, vars: Record<string, string | number>) => t.replace(/\{(\w+)\}/g, (_m, k: string) => String(vars[k] ?? ""));

const known = new Set<string>(catalogMarkets.map((m) => m.code));
/** País ISO → código de mercado del motor (los 27 sin ficha propia son «Otros países de la UE»). */
function marketOf(country: string): MarketCode {
  if (known.has(country) && country !== "OTHER_EU" && country !== "NON_EU") return country as MarketCode;
  return isEu27(country) ? "OTHER_EU" : "NON_EU";
}

const flag = (v: boolean | null | undefined): GpsrItemState => (v === true ? "present" : v === false ? "missing" : "unanswered");

function euOperator(p: ProductInput): { state: GpsrItemState; via?: "manufacturer" | "responsible_person" } {
  if (p.has_eu_responsible_person === true) return { state: "present", via: "responsible_person" };
  if (p.manufacturer_in_eu === true) return { state: "present", via: "manufacturer" };
  if (p.manufacturer_in_eu === false && p.has_eu_responsible_person === false) return { state: "missing" };
  return { state: "unanswered" };
}

export function gpsrChecklist(input: GpsrChecklistInput): GpsrChecklist {
  const lang = input.lang ?? DEFAULT_LANG;
  const p = input.product;
  const countries = [...new Set(p.countries_sold.filter((c) => /^[A-Z]{2}$/.test(c)))];
  const scope: GpsrScope = countries.length === 0 ? "unknown_market" : countries.some(isEu27) ? "eu" : "no_eu_market";

  const items: GpsrItem[] = GPSR_ITEMS.map((id) => {
    let state: GpsrItemState;
    let via: GpsrItem["via"];
    if (scope === "no_eu_market") state = "not_applicable";
    else if (id === "eu_operator") ({ state, via } = euOperator(p));
    else state = flag(p[id]);

    let note: string | undefined;
    if (id === "eu_operator" && via === "responsible_person" && p.responsible_person_registration_id) {
      const r = input.registrations?.find((x) => x.id === p.responsible_person_registration_id);
      if (r) note = fill(viaNote.rp_registration_status[lang], { status: registrationStatusLabel[lang][r.status] });
    }
    let step: string | undefined;
    if (state === "missing") step = itemAction[id][lang];
    else if (state === "unanswered") step = fill(unansweredStep[lang], { item: itemShort[id][lang] });

    return {
      id,
      label: itemLabel[id][lang],
      state,
      stateLabel: stateLabel[state][lang],
      ...(via ? { via } : {}),
      ...(note ? { note } : {}),
      source: { regulation: GPSR_SOURCE.regulation, articles: GPSR_ARTICLES[id], url: GPSR_SOURCE.url },
      ...(step ? { step } : {}),
    };
  });

  const count = (s: GpsrItemState) => items.filter((i) => i.state === s).length;
  const counts = { present: count("present"), missing: count("missing"), unanswered: count("unanswered"), notApplicable: count("not_applicable") };
  const applicable = items.length - counts.notApplicable;
  const head =
    applicable === 0
      ? headline.none_applicable[lang]
      : counts.present === applicable
        ? fill(headline.all[lang], { total: applicable })
        : fill(headline.some[lang], { n: applicable - counts.present, total: applicable });

  // Hallazgos del motor para este producto y estos mercados (no se duplican las reglas).
  const related =
    scope === "no_eu_market"
      ? []
      : evaluateProduct({
          ...emptyAnswers,
          markets: scope === "eu" ? [...new Set(countries.filter(isEu27).map(marketOf))] : ["OTHER_EU"],
          products: [p.category],
          ownBrand: p.own_brand === true,
          manufacturerOutsideEU: p.manufacturer_in_eu === false,
        })
          .filter((f) => f.level !== "not_applicable" && f.id !== "gpsr-listing")
          .map((f) => ({ id: f.id, level: f.level }));

  return {
    version: GPSR_CHECKLIST_VERSION,
    reviewStatus: GPSR_CHECKLIST_REVIEW_STATUS,
    lang,
    productId: p.id,
    scope,
    ...(scope !== "eu" ? { scopeNote: scopeNote[scope][lang] } : {}),
    items,
    counts,
    headline: head,
    relatedFindings: related,
    notice: noticeText[lang],
  };
}

/** Lista de varios productos, en el orden recibido. */
export function gpsrChecklists(products: readonly ProductInput[], opts: { registrations?: readonly RpRegistrationInput[]; lang?: Lang } = {}): GpsrChecklist[] {
  return products.map((product) => gpsrChecklist({ product, ...opts }));
}
