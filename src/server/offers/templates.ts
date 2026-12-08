import "server-only";
import type { OfferCatalogEntry, OfferLang } from "@/lib/offers/catalog";
import { emptyOfferForm, type OfferFormItemValues, type OfferFormValues } from "@/lib/offers/form-values";
import { centsToInput, formatCents } from "@/lib/offers/money";
import { FNMT_REPRESENTATIVE_CERTIFICATE_CENTS } from "@/content/third-party-costs";
import { buildOfferCatalog } from "./catalog-data";
import { OFFER_RECURRING_PORTAL_READY } from "./checkout-params";

/**
 * Plantillas de presupuesto del superadmin (D-092): paquetes tipo de las consultas reales que recibe ECC, que precargan el formulario de
 * una oferta para que el personal los ajuste, los guarde y envíe el enlace. SOLO servidor y solo tras requireAdmin(): el texto interno
 * (alcance, avisos, partidas) no viaja en ningún JavaScript estático ni a quien no es administrador (D-084; una prueba fija quién importa
 * este módulo). Sin nombres de clientes.
 *
 * Los IMPORTES no se escriben aquí: cada partida apunta a un `id` de `buildOfferCatalog()` (que lee `fees.ts` y `prices.ts`, fuente única)
 * y el importe es el vigente en cada llamada. Un servicio sin precio publicado (NIF-M, NIF-N de una empresa de la UE, asistencia con la
 * FNMT, declaraciones a cero, comprobación censal, traducciones, notaría…) no lleva `catalogId`: sale con el importe VACÍO y con
 * «{{precio}}» al final de la descripción. El formulario y el servidor rechazan los huecos «{{…}}» sin rellenar y un importe vacío, de modo
 * que el personal tiene que completar o borrar esas partidas antes de guardar. Nunca se inventa un honorario.
 * La única cifra propia de este módulo es el certificado de representante de la FNMT, que no es un honorario de ECC sino un suplido de
 * terceros con tarifa pública (confirmada por el propietario, 08/12/2026).
 */

export type TemplateText = Record<OfferLang, string>;

/** Certificado electrónico de representante de persona jurídica de la FNMT (administrador único o solidario): 24 € más IVA, tarifa de la FNMT. */
export { FNMT_REPRESENTATIVE_CERTIFICATE_CENTS };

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
  /** Avisos internos que solo valen mientras las cuotas recurrentes siguen cerradas (OFFER_RECURRING_PORTAL_READY). */
  staffNotesWhileRecurringClosed?: readonly string[];
}

const FNMT_ES = formatCents(FNMT_REPRESENTATIVE_CERTIFICATE_CENTS, "es");
const FNMT_EN = formatCents(FNMT_REPRESENTATIVE_CERTIFICATE_CENTS, "en");

const ROI_VIES: TemplateText = { es: "Alta en el ROI y en el VIES (operador intracomunitario)", en: "ROI and VIES registration (intra-EU operator)" };
const TRANSLATIONS: TemplateText = { es: "Traducciones juradas de la documentación societaria", en: "Sworn translations of the corporate documents" };
const NOTARY: TemplateText = { es: "Notaría (poderes y documentos)", en: "Notary fees (powers of attorney and documents)" };

const SCRAP_ES = "No incluye la adhesión a un SCRAP ni su contribución, que dependen del material y de las toneladas.";
const SCRAP_EN = "It does not include joining a collective scheme (SCRAP) or its contribution, which depend on material and tonnage.";

export const OFFER_TEMPLATE_DEFS: readonly OfferTemplateDef[] = [
  {
    id: "alta-iva-extracomunitaria",
    name: {
      es: "Alta de IVA en España para empresa de fuera de la UE (Amazon FBA / Pan-EU)",
      en: "Spanish VAT registration for a non-EU company (Amazon FBA / Pan-EU)",
    },
    summary: "NIF y alta en IVA (precio publicado de la representación fiscal), NIF-M del representante, ROI/VIES, representación fiscal el primer año y ayuda con el certificado de la FNMT. Suplidos: traducciones juradas, notaría, apostilla y certificado.",
    title: { es: "Alta de IVA en España y representación fiscal", en: "Spanish VAT registration and fiscal representation" },
    billingInterval: "one_off",
    validityDays: 30,
    items: [
      {
        kind: "fee",
        catalogId: "fiscal-representation",
        text: {
          es: "Obtención del NIF (NIF-N, para entidades extranjeras) y alta en IVA y en el censo de empresarios (modelo 036)",
          en: "Obtaining the tax number (NIF-N, for foreign entities) and VAT and tax census registration (form 036)",
        },
      },
      { kind: "fee", text: { es: "NIF-M del representante legal (si no tiene NIE)", en: "NIF-M for the legal representative (if they have no NIE)" } },
      { kind: "fee", catalogId: "roi-registration", text: ROI_VIES },
      { kind: "fee", catalogId: "x-fiscal-rep-annual", text: { es: "Representación fiscal en España, primer año", en: "Fiscal representation in Spain, first year" } },
      { kind: "fee", text: { es: "Ayuda con el certificado electrónico de representante de la FNMT", en: "Help obtaining the FNMT representative electronic certificate" } },
      { kind: "suplido", text: TRANSLATIONS },
      { kind: "suplido", text: NOTARY },
      { kind: "suplido", text: { es: "Apostilla de La Haya", en: "Hague apostille" } },
      {
        kind: "suplido",
        fixedCents: FNMT_REPRESENTATIVE_CERTIFICATE_CENTS,
        text: {
          es: `Certificado de representante de la FNMT (administrador único o solidario): ${FNMT_ES} más IVA, según la tarifa de la FNMT`,
          en: `FNMT representative certificate (sole director or joint and several director): ${FNMT_EN} plus VAT, at FNMT's published rate`,
        },
      },
    ],
    conditions: (_price, lang) =>
      lang === "es"
        ? "Esta oferta cubre el alta inicial y la representación fiscal del primer año. El trabajo recurrente (declaraciones periódicas de IVA y demás obligaciones) no está incluido y se presupuesta aparte."
        : "This offer covers the initial registration and fiscal representation for the first year. Recurring work (periodic VAT returns and other ongoing obligations) is not included and is quoted separately.",
    staffNotes: [
      "Si el representante legal ya tiene NIE, borra la partida del NIF-M.",
      "La representación fiscal queda sujeta a la aceptación previa del encargo (docs/LEGAL-MATRIX.md): comprueba identificación, mandato escrito y seguro antes de enviar la oferta.",
      "Art. 164.Uno.7.º LIVA: la representación fiscal no es obligatoria si la empresa está establecida en Canarias, Ceuta o Melilla, o en un Estado con asistencia mutua en materia de recaudación (hoy la AEAT solo lista Noruega). Comprueba el país de establecimiento antes de ofrecerla.",
      "«Obtención del NIF y alta» y «Representación fiscal, primer año» llevan el importe base de un honorario publicado como «desde» o rango: confírmalos según el caso.",
      "El certificado de la FNMT (24 € más IVA) es el del administrador único o solidario, según la tarifa de la FNMT comprobada por el propietario. El total de suplidos que enseña la oferta no incluye el IVA del certificado de la FNMT. Con otro tipo de representante, comprueba la tarifa.",
      "Traducciones juradas, notaría y apostilla dependen del país y de los documentos: pon una estimación o borra la partida. Si el cliente paga directamente al notario o la apostilla, borra esas líneas.",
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
      { kind: "fee", text: { es: "Comprobación de la situación censal de la empresa", en: "Check of the company's tax registration status" } },
      { kind: "fee", catalogId: "roi-registration", text: ROI_VIES },
    ],
    conditions: (_price, lang) =>
      lang === "es"
        ? "Antes de presentar el alta se comprueba la situación censal de la empresa en la AEAT. Las declaraciones periódicas (modelo 349 y las demás) no están incluidas y se presupuestan aparte."
        : "Before filing, we check the company's tax registration status with the Spanish tax authority (AEAT). Periodic returns (form 349 and others) are not included and are quoted separately.",
    staffNotes: ["La comprobación censal no tiene precio publicado: pon el importe o borra la partida."],
  },
  {
    id: "alta-iva-ue-stock-espana",
    name: {
      es: "Alta de IVA en España para empresa de la UE (stock en España / Pan-EU)",
      en: "Spanish VAT registration for an EU company (stock in Spain / Pan-EU)",
    },
    summary: "NIF-N y alta en IVA (sin precio publicado: lo decide el propietario) y alta en el ROI/VIES. Sin representante fiscal.",
    title: { es: "Alta de IVA en España", en: "Spanish VAT registration" },
    billingInterval: "one_off",
    validityDays: 30,
    items: [
      {
        kind: "fee",
        text: {
          es: "NIF-N de la sociedad (para entidades extranjeras) y alta en IVA y en el censo de empresarios (modelo 036)",
          en: "NIF-N for the company (for foreign entities) and VAT and tax census registration (form 036)",
        },
      },
      { kind: "fee", catalogId: "roi-registration", text: ROI_VIES },
      { kind: "suplido", text: TRANSLATIONS },
      { kind: "suplido", text: NOTARY },
    ],
    conditions: (_price, lang) =>
      lang === "es"
        ? "Una empresa establecida en otro país de la UE no está obligada a nombrar representante fiscal a efectos del IVA; presentamos el alta en su nombre con su apoderamiento. Las declaraciones periódicas de IVA y el resto del trabajo recurrente no están incluidos y se presupuestan aparte."
        : "A company established in another EU country is not required to appoint a fiscal representative for VAT purposes; we file the registration on its behalf under its power of attorney. Periodic VAT returns and other recurring work are not included and are quoted separately.",
    staffNotes: [
      "Precio a decidir por el propietario: no hay honorario publicado para el NIF y el alta en IVA de una empresa de la UE en España (la primera partida sale vacía).",
      "Traducciones juradas y notaría dependen del país y de los documentos: pon una estimación o borra la partida. Si el cliente paga directamente al notario, borra esa línea.",
    ],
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
        ? "El servicio incluye la preparación y presentación de los modelos 303, 349 y 390 y el seguimiento de los traspasos de stock entre países de la UE."
        : "The service includes preparing and filing forms 303, 349 and 390 and tracking stock transfers between EU countries.",
    staffNotes: [
      "La cuota del catálogo es mensual y «desde»: confirma el importe según el volumen. Para cobrar por trimestre, cambia el cobro a «Cuota trimestral» y ajusta el importe.",
      "Si la declaración a cero ya entra en la cuota, borra esa partida.",
    ],
    staffNotesWhileRecurringClosed: [
      "Las cuotas recurrentes siguen cerradas hasta que el portal de Stripe impida cancelarlas al cliente (docs/OFFERS.md): mientras tanto, esta plantilla no se puede guardar salvo que cambies el cobro a «Pago único» y el importe.",
    ],
  },
  {
    id: "oss-alta-declaraciones",
    name: { es: "OSS (ventanilla única): alta y declaraciones trimestrales", en: "OSS (One-Stop Shop): registration and quarterly returns" },
    summary: "Alta en la ventanilla única y las cuatro declaraciones trimestrales (modelo 369) del primer año. Para empresas establecidas en España o de fuera de la UE que expiden desde España.",
    title: { es: "Alta en la ventanilla única (OSS) y declaraciones trimestrales", en: "One-Stop Shop (OSS) registration and quarterly returns" },
    billingInterval: "one_off",
    validityDays: 30,
    items: [
      { kind: "fee", catalogId: "oss-registration" },
      { kind: "fee", catalogId: "oss-returns", quantity: 4, text: { es: "Declaración OSS trimestral (modelo 369), primer año", en: "Quarterly OSS return (form 369), first year" } },
    ],
    conditions: (price, lang) =>
      lang === "es"
        ? `Esta oferta es para empresas establecidas en España o de fuera de la UE que expiden desde España. Las declaraciones de los trimestres posteriores al primer año se presupuestan aparte (tarifa publicada: ${price("oss-returns")}).`
        : `This offer is for companies established in Spain, or outside the EU and shipping from Spain. Returns for quarters after the first year are quoted separately (published rate: ${price("oss-returns")}).`,
    staffNotes: [
      "Esta oferta es para empresas establecidas en España o de fuera de la UE que expiden desde España: comprueba el caso antes de enviarla.",
      "Cuatro declaraciones son los cuatro trimestres del primer año: ajusta la cantidad si el alta cae a mitad de año. El importe es el «desde» publicado.",
    ],
  },
  {
    id: "envases-epr-espana-establecida",
    name: { es: "Envases: EPR en España (empresa establecida en España)", en: "Packaging: EPR in Spain (company established in Spain)" },
    summary: "Registro de productor de envases de una empresa establecida en España. Para una empresa no establecida, usa la plantilla con representante autorizado.",
    title: { es: "Registro de productor de envases (EPR) en España", en: "Packaging producer registration (EPR) in Spain" },
    billingInterval: "one_off",
    validityDays: 30,
    items: [{ kind: "fee", catalogId: "epr-packaging-registration" }],
    conditions: (price, lang) =>
      lang === "es"
        ? `${SCRAP_ES} Las declaraciones de envases se presupuestan aparte (tarifa publicada: ${price("epr-packaging-returns")}).`
        : `${SCRAP_EN} Packaging returns are quoted separately (published rate: ${price("epr-packaging-returns")}).`,
    staffNotes: ["Si la empresa no está establecida en España, usa «Envases: EPR en España (empresa no establecida)»: el registro lo hace el representante autorizado y no se cobra dos veces."],
  },
  {
    id: "envases-epr-espana-no-establecida",
    name: { es: "Envases: EPR en España (empresa no establecida: representante autorizado)", en: "Packaging: EPR in Spain (company not established in Spain: authorised representative)" },
    summary: "Alta y registro como representante autorizado EPR de envases y representación anual, para una empresa no establecida en España.",
    title: { es: "Representante autorizado EPR de envases en España", en: "Authorised representative for packaging EPR in Spain" },
    billingInterval: "one_off",
    validityDays: 30,
    items: [{ kind: "fee", catalogId: "epr-authorised-rep" }, { kind: "fee", catalogId: "x-epr-rep-annual" }],
    conditions: (price, lang) =>
      lang === "es"
        ? `Incluye el alta y el registro de la empresa como productora de envases a través del representante autorizado y su representación anual. ${SCRAP_ES} Las declaraciones de envases se presupuestan aparte (tarifa publicada: ${price("epr-packaging-returns")}).`
        : `It includes the registration of the company as a packaging producer through the authorised representative, and the annual representation. ${SCRAP_EN} Packaging returns are quoted separately (published rate: ${price("epr-packaging-returns")}).`,
    staffNotes: [
      "El representante autorizado está sujeto a la aceptación previa del encargo (docs/LEGAL-MATRIX.md): comprueba identificación, mandato escrito y seguro antes de enviar la oferta.",
      "La representación anual lleva el importe base de un honorario publicado como rango: confírmalo según el caso.",
      "El alta y registro del representante ya incluye el registro de productor: no añadas además el registro de una empresa establecida.",
    ],
  },
  {
    id: "envases-lucid-alemania",
    name: { es: "Envases: preparación del registro LUCID en Alemania", en: "Packaging: preparing the LUCID registration in Germany" },
    summary: "Preparación del registro en LUCID (lo presenta la propia empresa) y coordinación del sistema dual.",
    title: { es: "Preparación del registro en LUCID (Alemania)", en: "Preparing the LUCID registration (Germany)" },
    billingInterval: "one_off",
    validityDays: 30,
    items: [{ kind: "fee", catalogId: "x-lucid-registration" }],
    conditions: (price, lang) =>
      lang === "es"
        ? `El registro en LUCID lo presenta la propia empresa: nosotros lo preparamos y coordinamos el sistema dual. No incluye las contribuciones al sistema dual, que son un coste de terceros. La comunicación anual de cantidades se presupuesta aparte (tarifa publicada: ${price("x-lucid-annual")}).`
        : `The company files the LUCID registration itself: we prepare it and coordinate the dual system. It does not include dual system contributions, which are a third-party cost. The annual quantities report is quoted separately (published rate: ${price("x-lucid-annual")}).`,
    staffNotes: ["El productor tiene que registrarse personalmente en LUCID: ECC no presenta el registro en su nombre."],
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
  /** La plantilla es de cuota recurrente. */
  recurring: boolean;
  /** Es de cuota recurrente y las cuotas siguen cerradas (OFFER_RECURRING_PORTAL_READY): no se puede guardar como cuota. */
  recurringClosed: boolean;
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
 * `recurringOpen` (por defecto, la puerta de las cuotas) decide si se enseñan los avisos de «cuota cerrada».
 */
export function buildOfferTemplate(
  id: unknown,
  lang: OfferLang,
  catalog: readonly OfferCatalogEntry[] = buildOfferCatalog(),
  opts: { recurringOpen?: boolean } = {},
): BuiltOfferTemplate | null {
  const def = OFFER_TEMPLATE_DEFS.find((t) => t.id === id);
  if (!def) return null;
  const recurringOpen = opts.recurringOpen ?? OFFER_RECURRING_PORTAL_READY;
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
  const recurring = def.billingInterval !== "one_off";
  const recurringClosed = recurring && !recurringOpen;
  const staffNotes = recurringClosed ? [...def.staffNotes, ...(def.staffNotesWhileRecurringClosed ?? [])] : def.staffNotes;
  return { id: def.id, name: def.name, values, staffNotes, pending, approximate, recurring, recurringClosed };
}
