import "server-only";
import type { OfferCatalogEntry, OfferLang } from "@/lib/offers/catalog";
import { emptyOfferForm, type OfferFormItemValues, type OfferFormValues } from "@/lib/offers/form-values";
import { centsToInput, formatCents } from "@/lib/offers/money";
import { buildOfferCatalog } from "./catalog-data";

/**
 * Plantillas de presupuesto del superadmin (D-092): paquetes tipo de las consultas reales que recibe ECC, que precargan el formulario de
 * una oferta para que el personal los ajuste, los guarde y envíe el enlace. SOLO servidor y solo tras requireAdmin(): el texto interno
 * (alcance, avisos, partidas) no viaja en ningún JavaScript estático ni a quien no es administrador (D-084; una prueba fija quién importa
 * este módulo). Sin nombres de clientes.
 *
 * Los IMPORTES no se escriben aquí: cada partida apunta a un `id` de `buildOfferCatalog()` (que lee `fees.ts` y `prices.ts`, fuente única)
 * y el importe es el vigente en cada llamada. Un servicio sin precio publicado (NIF-N, NIF-M, asistencia con la FNMT, apoderamientos,
 * declaraciones a cero, comprobación censal, traducciones, notaría…) no lleva `catalogId`: sale con el importe VACÍO y con «{{precio}}» al
 * final de la descripción. El formulario y el servidor rechazan los huecos «{{…}}» sin rellenar y un importe vacío, de modo que el
 * personal tiene que completar o borrar esas partidas antes de guardar. Nunca se inventa un honorario.
 * La única cifra propia de este módulo es el certificado de representante de la FNMT, que no es un honorario de ECC sino un suplido de
 * terceros con tarifa pública (confirmada por el propietario, 08/12/2026).
 */

export type TemplateText = Record<OfferLang, string>;

/** Certificado electrónico de representante de persona jurídica de la FNMT (administrador único o solidario): 24 € más IVA, tarifa de la FNMT. */
export const FNMT_REPRESENTATIVE_CERTIFICATE_CENTS = 2400;

export interface TemplateItem {
  kind: "fee" | "suplido";
  /** Id de `buildOfferCatalog()`: de ahí salen el importe y, si no hay `text`, la descripción. Sin él, la partida no tiene precio publicado. */
  catalogId?: string;
  /** Sustituye a la etiqueta del catálogo o, sin `catalogId`, es la descripción. */
  text?: TemplateText;
  /** Importe fijo en céntimos de un suplido sin partida en el catálogo (solo el certificado de la FNMT). */
  fixedCents?: number;
  quantity?: number;
}

export interface OfferTemplateDef {
  /** Minúsculas, cifras y guiones (va en la URL: `?plantilla=`). */
  id: string;
  name: TemplateText;
  /** Qué incluye, para la lista del panel (solo español: la ve el personal). */
  summary: string;
  title: TemplateText;
  billingInterval: "one_off" | "month" | "quarter" | "year";
  validityDays: number;
  items: readonly TemplateItem[];
  /** Condiciones que verá el destinatario. `price` da el honorario publicado de una entrada del catálogo («desde 75 € por declaración + IVA»). */
  conditions: (price: (catalogId: string) => string, lang: OfferLang) => string;
  /** Avisos internos para el personal (español): se enseñan en el panel, nunca en la oferta. */
  staffNotes: readonly string[];
}

const FNMT_ES = formatCents(FNMT_REPRESENTATIVE_CERTIFICATE_CENTS, "es");
const FNMT_EN = formatCents(FNMT_REPRESENTATIVE_CERTIFICATE_CENTS, "en");

const CENSUS: TemplateText = { es: "Alta en IVA y en el censo de empresarios (modelo 036)", en: "VAT registration and tax census registration (form 036)" };
const ROI_VIES: TemplateText = { es: "Alta en el ROI y en el VIES (operador intracomunitario)", en: "ROI and VIES registration (intra-EU operator)" };
const NIF_N: TemplateText = { es: "NIF-N de la sociedad (número de identificación fiscal de no residente)", en: "NIF-N for the company (tax identification number for non-residents)" };

export const OFFER_TEMPLATE_DEFS: readonly OfferTemplateDef[] = [
  {
    id: "alta-iva-extracomunitaria",
    name: {
      es: "Alta de IVA en España para empresa de fuera de la UE (Amazon FBA / Pan-EU)",
      en: "Spanish VAT registration for a non-EU company (Amazon FBA / Pan-EU)",
    },
    summary: "NIF-N, NIF-M del representante, alta 036, ROI/VIES, representación fiscal el primer año y ayuda con el certificado de la FNMT. Suplidos: traducciones juradas, notaría, apostilla y certificado.",
    title: { es: "Alta de IVA en España y representación fiscal", en: "Spanish VAT registration and tax representation" },
    billingInterval: "one_off",
    validityDays: 30,
    items: [
      { kind: "fee", text: NIF_N },
      { kind: "fee", text: { es: "NIF-M del representante legal (si no tiene NIE)", en: "NIF-M for the legal representative (only if he or she has no NIE)" } },
      { kind: "fee", catalogId: "x-census-registration", text: CENSUS },
      { kind: "fee", catalogId: "roi-registration", text: ROI_VIES },
      { kind: "fee", catalogId: "x-fiscal-rep-annual", text: { es: "Representación fiscal en España, primer año", en: "Tax representation in Spain, first year" } },
      { kind: "fee", text: { es: "Ayuda con el certificado electrónico de representante de la FNMT", en: "Help obtaining the FNMT representative electronic certificate" } },
      { kind: "suplido", text: { es: "Traducciones juradas de la documentación societaria", en: "Sworn translations of the corporate documents" } },
      { kind: "suplido", text: { es: "Notaría (poderes y documentos)", en: "Notary fees (powers of attorney and documents)" } },
      { kind: "suplido", text: { es: "Apostilla de La Haya", en: "Hague apostille" } },
      {
        kind: "suplido",
        fixedCents: FNMT_REPRESENTATIVE_CERTIFICATE_CENTS,
        text: {
          es: `Certificado de representante de la FNMT (administrador único o solidario): ${FNMT_ES} más IVA, según la tarifa de la FNMT`,
          en: `FNMT representative certificate (sole or joint administrator): ${FNMT_EN} plus VAT, at the FNMT tariff`,
        },
      },
    ],
    conditions: (_price, lang) =>
      lang === "es"
        ? "Esta oferta cubre el alta inicial y la representación fiscal del primer año. El trabajo recurrente (declaraciones periódicas de IVA y demás obligaciones) no está incluido y se presupuesta aparte."
        : "This offer covers the initial registration and tax representation for the first year. Recurring work (periodic VAT returns and other ongoing obligations) is not included and is quoted separately.",
    staffNotes: [
      "Si el representante legal ya tiene NIE, borra la partida del NIF-M.",
      "La representación fiscal queda sujeta a la aceptación previa del encargo (docs/LEGAL-MATRIX.md): comprueba identificación, mandato escrito y seguro antes de enviar la oferta.",
      "«Representación fiscal, primer año» lleva el importe base del honorario publicado (es un rango): confírmalo según el caso.",
      "El certificado de la FNMT (24 € más IVA) es el del administrador único o solidario, según la tarifa de la FNMT comprobada por el propietario. Con otro tipo de representante, comprueba la tarifa.",
      "Traducciones juradas, notaría y apostilla dependen del país y de los documentos: pon una estimación o borra la partida.",
    ],
  },
  {
    id: "roi-vies-nif-espanol",
    name: {
      es: "Alta en ROI/VIES para empresa de la UE que ya tiene NIF español",
      en: "ROI/VIES registration for an EU company that already has a Spanish tax number",
    },
    summary: "Alta en el ROI y el VIES, con la comprobación de la situación censal de la empresa antes de presentarla.",
    title: { es: "Alta en el ROI y en el VIES", en: "ROI and VIES registration" },
    billingInterval: "one_off",
    validityDays: 30,
    items: [
      { kind: "fee", text: { es: "Comprobación de la situación censal de la empresa", en: "Check of the company's tax census status" } },
      { kind: "fee", catalogId: "roi-registration", text: ROI_VIES },
    ],
    conditions: (_price, lang) =>
      lang === "es"
        ? "Antes de presentar el alta se comprueba la situación censal de la empresa en la AEAT. Las declaraciones periódicas (modelo 349 y las demás) no están incluidas y se presupuestan aparte."
        : "Before filing, we check the company's tax census status with the Spanish tax authority (AEAT). Periodic returns (form 349 and others) are not included and are quoted separately.",
    staffNotes: ["La comprobación censal no tiene precio publicado: pon el importe o borra la partida."],
  },
  {
    id: "alta-iva-ue-stock-espana",
    name: {
      es: "Alta de IVA en España para empresa de la UE (stock en España / Pan-EU)",
      en: "Spanish VAT registration for an EU company (stock in Spain / Pan-EU)",
    },
    summary: "NIF-N, alta 036 y alta en el ROI/VIES. Sin representante fiscal.",
    title: { es: "Alta de IVA en España", en: "Spanish VAT registration" },
    billingInterval: "one_off",
    validityDays: 30,
    items: [
      { kind: "fee", text: NIF_N },
      { kind: "fee", catalogId: "x-census-registration", text: CENSUS },
      { kind: "fee", catalogId: "roi-registration", text: ROI_VIES },
    ],
    conditions: (_price, lang) =>
      lang === "es"
        ? "Una empresa establecida en otro país de la UE no necesita representante fiscal en España: el alta se presenta directamente. Las declaraciones periódicas de IVA y el resto del trabajo recurrente no están incluidos y se presupuestan aparte."
        : "A company established in another EU country does not need a tax representative in Spain: the registration is filed directly. Periodic VAT returns and other recurring work are not included and are quoted separately.",
    staffNotes: [],
  },
  {
    id: "gestion-iva-espana",
    name: { es: "Gestión trimestral de IVA español", en: "Quarterly Spanish VAT management" },
    summary: "Modelos 303, 349 y 390, traspasos de stock intracomunitarios y declaraciones a cero. Cuota mensual del catálogo.",
    title: { es: "Gestión de IVA en España", en: "Spanish VAT management" },
    billingInterval: "month",
    validityDays: 30,
    items: [
      {
        kind: "fee",
        catalogId: "x-vat-recurring",
        text: { es: "Gestión del IVA español: modelos 303, 349 y 390 y traspasos de stock intracomunitarios", en: "Spanish VAT management: forms 303, 349 and 390 and intra-EU stock transfers" },
      },
      { kind: "fee", text: { es: "Declaración a cero (periodo sin operaciones)", en: "Nil return (period with no transactions)" } },
    ],
    conditions: (_price, lang) =>
      lang === "es"
        ? "La cuota cubre la preparación y presentación de los modelos 303, 349 y 390 y el control de los traspasos de stock entre países de la UE."
        : "The fee covers preparing and filing forms 303, 349 and 390 and tracking stock transfers between EU countries.",
    staffNotes: [
      "La cuota del catálogo es mensual y «desde»: confirma el importe según el volumen. Para cobrar por trimestre, cambia el cobro a «Cuota trimestral» y ajusta el importe.",
      "Las cuotas recurrentes siguen cerradas hasta que el portal de Stripe impida cancelarlas al cliente (docs/OFFERS.md): mientras tanto, esta plantilla no se puede guardar salvo que cambies el cobro a «Pago único» y el importe.",
      "Si la declaración a cero ya entra en la cuota, borra esa partida.",
    ],
  },
  {
    id: "oss-alta-declaraciones",
    name: { es: "OSS (ventanilla única): alta y declaraciones trimestrales", en: "OSS (One-Stop Shop): registration and quarterly returns" },
    summary: "Alta en la ventanilla única y las cuatro declaraciones trimestrales (modelo 369) del primer año.",
    title: { es: "Alta en la ventanilla única (OSS) y declaraciones trimestrales", en: "One-Stop Shop (OSS) registration and quarterly returns" },
    billingInterval: "one_off",
    validityDays: 30,
    items: [
      { kind: "fee", catalogId: "oss-registration" },
      { kind: "fee", catalogId: "oss-returns", quantity: 4, text: { es: "Declaración OSS trimestral (modelo 369), primer año", en: "Quarterly OSS return (form 369), first year" } },
    ],
    conditions: (price, lang) =>
      lang === "es"
        ? `Las declaraciones de los trimestres posteriores al primer año se presupuestan aparte (tarifa publicada: ${price("oss-returns")}).`
        : `Returns for quarters after the first year are quoted separately (published rate: ${price("oss-returns")}).`,
    staffNotes: ["Cuatro declaraciones son los cuatro trimestres del primer año: ajusta la cantidad si el alta cae a mitad de año. El importe es el «desde» publicado."],
  },
  {
    id: "envases-epr-espana",
    name: { es: "Envases: EPR en España (y representante autorizado si procede)", en: "Packaging: EPR in Spain (and authorised representative where required)" },
    summary: "Registro de productor de envases y, si la empresa no está establecida en España, alta del representante autorizado.",
    title: { es: "Registro de productor de envases (EPR) en España", en: "Packaging producer registration (EPR) in Spain" },
    billingInterval: "one_off",
    validityDays: 30,
    items: [
      { kind: "fee", catalogId: "epr-packaging-registration" },
      { kind: "fee", catalogId: "epr-authorised-rep" },
    ],
    conditions: (price, lang) =>
      lang === "es"
        ? `No incluye la adhesión a un SCRAP ni su contribución, que dependen del material y de las toneladas. Las declaraciones de envases se presupuestan aparte (tarifa publicada: ${price("epr-packaging-returns")}).`
        : `It does not include joining a collective scheme (SCRAP) or its contribution, which depend on material and tonnage. Packaging returns are quoted separately (published rate: ${price("epr-packaging-returns")}).`,
    staffNotes: [
      "Si la empresa está establecida en España, borra la partida del representante autorizado.",
      "El representante autorizado está sujeto a la aceptación previa del encargo (docs/LEGAL-MATRIX.md): comprueba identificación, mandato escrito y seguro antes de enviar la oferta.",
    ],
  },
  {
    id: "envases-lucid-alemania",
    name: { es: "Envases: registro LUCID en Alemania", en: "Packaging: LUCID registration in Germany" },
    summary: "Registro en LUCID y coordinación del sistema dual.",
    title: { es: "Registro en LUCID (Alemania)", en: "LUCID registration (Germany)" },
    billingInterval: "one_off",
    validityDays: 30,
    items: [{ kind: "fee", catalogId: "x-lucid-registration" }],
    conditions: (price, lang) =>
      lang === "es"
        ? `No incluye las contribuciones al sistema dual, que son un coste de terceros. La comunicación anual de cantidades se presupuesta aparte (tarifa publicada: ${price("x-lucid-annual")}).`
        : `It does not include dual system contributions, which are a third-party cost. The annual quantities report is quoted separately (published rate: ${price("x-lucid-annual")}).`,
    staffNotes: [],
  },
];

export const OFFER_TEMPLATE_ID_RE = /^[a-z0-9-]{1,60}$/;

export const isOfferTemplateId = (v: unknown): v is string => typeof v === "string" && OFFER_TEMPLATE_DEFS.some((t) => t.id === v);

/** Marcador que deja una partida sin precio publicado; el formulario y el servidor no guardan una oferta que lo conserve. */
export const PRICE_PLACEHOLDER = "{{precio}}";

export interface BuiltOfferTemplate {
  id: string;
  name: TemplateText;
  values: OfferFormValues;
  staffNotes: readonly string[];
  /** Descripciones (en el idioma elegido) de las partidas que salen sin importe y con «{{precio}}». */
  pending: string[];
  /** Partidas cuyo precio publicado es «desde» o un rango: el importe es el de partida, a confirmar. */
  approximate: { label: string; priceText: string }[];
  /** Cuota recurrente: hoy cerrada (OFFER_RECURRING_PORTAL_READY). */
  recurring: boolean;
}

export interface OfferTemplateListEntry {
  id: string;
  name: TemplateText;
  summary: string;
  billingInterval: OfferTemplateDef["billingInterval"];
  /** Partidas sin precio publicado que el personal debe completar. */
  pendingCount: number;
}

const itemPending = (it: TemplateItem, catalog: readonly OfferCatalogEntry[]): boolean => {
  if (it.fixedCents !== undefined) return false;
  if (it.catalogId === undefined) return true;
  return catalog.find((c) => c.id === it.catalogId)?.cents === null;
};

/** Lista para el panel. La cuenta de partidas pendientes sale del catálogo vigente. */
export function listOfferTemplates(catalog: readonly OfferCatalogEntry[] = buildOfferCatalog()): OfferTemplateListEntry[] {
  return OFFER_TEMPLATE_DEFS.map((t) => ({
    id: t.id,
    name: t.name,
    summary: t.summary,
    billingInterval: t.billingInterval,
    pendingCount: t.items.filter((i) => itemPending(i, catalog)).length,
  }));
}

/**
 * Valores del formulario de una plantilla en un idioma, con los importes VIGENTES de la fuente única. `null` si el id no existe (nunca
 * lanza por una entrada del navegador). Cada llamada lee el catálogo de nuevo: un cambio en `fees.ts` o `prices.ts` llega a la plantilla.
 */
export function buildOfferTemplate(id: unknown, lang: OfferLang, catalog: readonly OfferCatalogEntry[] = buildOfferCatalog()): BuiltOfferTemplate | null {
  const def = OFFER_TEMPLATE_DEFS.find((t) => t.id === id);
  if (!def) return null;
  const pending: string[] = [];
  const approximate: BuiltOfferTemplate["approximate"] = [];
  const items: OfferFormItemValues[] = def.items.map((it) => {
    const entry = it.catalogId === undefined ? undefined : catalog.find((c) => c.id === it.catalogId);
    if (it.catalogId !== undefined && !entry) throw new Error(`Plantilla ${def.id}: el id de catálogo «${it.catalogId}» no existe`);
    const base = it.text?.[lang] ?? entry?.label[lang];
    if (!base) throw new Error(`Plantilla ${def.id}: una partida no tiene descripción`);
    const cents = it.fixedCents ?? entry?.cents ?? null;
    if (cents === null) {
      const description = `${base} ${PRICE_PLACEHOLDER}`;
      pending.push(description);
      return { description, quantity: String(it.quantity ?? 1), price: "", kind: it.kind };
    }
    if (entry?.approximate) approximate.push({ label: base, priceText: entry.priceText[lang] });
    return { description: base, quantity: String(it.quantity ?? 1), price: centsToInput(cents), kind: it.kind };
  });
  const price = (catalogId: string): string => {
    const e = catalog.find((c) => c.id === catalogId);
    if (!e) throw new Error(`Plantilla ${def.id}: el id de catálogo «${catalogId}» no existe`);
    return e.priceText[lang];
  };
  const values: OfferFormValues = {
    ...emptyOfferForm(),
    title: def.title[lang],
    billing_interval: def.billingInterval,
    validity_days: String(def.validityDays),
    conditions: def.conditions(price, lang),
    items,
    lang,
  };
  return { id: def.id, name: def.name, values, staffNotes: def.staffNotes, pending, approximate, recurring: def.billingInterval !== "one_off" };
}
