import type { Fee } from "./fees";
import type { PriceRef } from "./service-catalog";
import { ROADMAP_FLAGS } from "@/rules/roadmap";
import { FNMT_REPRESENTATIVE_CERTIFICATE_CENTS } from "./third-party-costs";

/**
 * Definición del «Presupuesto al instante» público (D-096). NO guarda ningún honorario: cada partida apunta con un `PriceRef` a la fuente
 * única (`fees.ts`, `prices.ts`, D-037, D-040, D-047) y el motor (`src/lib/instant-quote/engine.ts`) lee el importe vigente en cada cálculo.
 * Una partida sin `price` es «a medida»: nunca se enseña una cifra inventada.
 *
 * Es la proyección PÚBLICA de las plantillas del superadmin (D-092, `src/server/offers/templates.ts`, solo servidor): las mismas partidas y los
 * mismos importes (una prueba lo comprueba contra el catálogo de ofertas), pero sin notas internas ni avisos del personal. Este módulo no
 * importa nada de `src/server/` y puede llegar al navegador.
 */

export type QuoteLang = "es" | "en";
export type QuoteText = Record<QuoteLang, string>;

export type QuoteCompany = "non-eu" | "eu" | "eu-nif";
export type QuoteChannel = "amazon" | "own-shop";
export type QuoteNeed = "vat-registration" | "roi-vies" | "fiscal-rep" | "vat-management" | "oss" | "epr-packaging" | "lucid";
export type Requirement = "mandatory" | "conditional" | "optional";

export const QUOTE_COMPANIES: readonly QuoteCompany[] = ["non-eu", "eu", "eu-nif"];
export const QUOTE_CHANNELS: readonly QuoteChannel[] = ["amazon", "own-shop"];
export const QUOTE_NEEDS: readonly QuoteNeed[] = ["vat-registration", "roi-vies", "fiscal-rep", "vat-management", "oss", "epr-packaging", "lucid"];

export interface QuoteInput {
  company: QuoteCompany;
  channel: QuoteChannel;
  needs: readonly QuoteNeed[];
}

/** Lo que se marca de entrada al elegir el tipo de empresa: lo habitual en cada caso, editable. */
export const DEFAULT_NEEDS: Record<QuoteCompany, readonly QuoteNeed[]> = {
  "non-eu": ["vat-registration", "fiscal-rep", "roi-vies"],
  eu: ["vat-registration", "roi-vies"],
  "eu-nif": ["roi-vies"],
};

/** Una empresa que ya tiene NIF español no necesita el alta en IVA. */
export const needAvailable = (need: QuoteNeed, company: QuoteCompany): boolean => !(need === "vat-registration" && company === "eu-nif");

export interface LineDef {
  id: string;
  need: QuoteNeed;
  /** `setup`: pago único. `recurring`: se repite cada año (primer año y renovación). */
  phase: "setup" | "recurring";
  /** Honorario publicado al que apunta; `null` = a medida (sin cifra). */
  price: PriceRef | null;
  /** Solo en `recurring`: cuántas veces se factura al año (4 declaraciones, 12 meses…). */
  qty?: { n: number; text: QuoteText };
  label: QuoteText | ((i: QuoteInput) => QuoteText);
  /** Otra forma publicada de pagar lo mismo (no suma al total). */
  alt?: { price: PriceRef; text: QuoteText };
  note?: QuoteText;
  /** Sujeto a la aceptación previa del encargo (docs/LEGAL-MATRIX.md, columna A): estudio del caso, identificación, mandato escrito y seguro. */
  prior?: boolean;
  when?: (i: QuoteInput) => boolean;
  requirement: (i: QuoteInput) => Requirement;
  why: (i: QuoteInput) => QuoteText;
}

const has = (i: QuoteInput, n: QuoteNeed) => i.needs.includes(n);

const REP_ALTA: PriceRef = { source: "fees-es", key: "representacion-fiscal", index: 0 };
const REP_ANNUAL: PriceRef = { source: "fees-es", key: "representacion-fiscal", index: 1 };
const REP_RETURN: PriceRef = { source: "fees-es", key: "representacion-fiscal", index: 2 };

export const LINE_DEFS: readonly LineDef[] = [
  // --- Alta de IVA en España ---
  {
    id: "vat-nif-alta",
    need: "vat-registration",
    phase: "setup",
    price: REP_ALTA,
    prior: true,
    when: (i) => i.company === "non-eu" || (i.company === "eu" && has(i, "fiscal-rep")),
    label: { es: "NIF de la sociedad y alta en IVA y en el censo de empresarios (modelo 036)", en: "Tax number for the company and VAT and tax census registration (form 036)" },
    requirement: (i) => (i.channel === "amazon" ? "mandatory" : "conditional"),
    why: (i) =>
      i.channel === "amazon"
        ? { es: "Con stock en España (Amazon FBA o Pan-EU) tienes operaciones sujetas a IVA en España.", en: "With stock in Spain (Amazon FBA or Pan-EU) you have transactions subject to Spanish VAT." }
        : { es: "Hace falta si tienes operaciones sujetas a IVA en España, por ejemplo stock o importaciones.", en: "You need it if you have transactions subject to Spanish VAT, for example stock or imports." },
  },
  {
    id: "vat-nif-alta-eu",
    need: "vat-registration",
    phase: "setup",
    price: null,
    when: (i) => i.company === "eu" && !has(i, "fiscal-rep"),
    label: { es: "NIF de la sociedad de la UE y alta en IVA en España (modelo 036), sin representante", en: "Tax number for the EU company and Spanish VAT registration (form 036), without a representative" },
    note: {
      es: "Una empresa de otro país de la UE no está obligada a nombrar representante fiscal para el IVA: presentamos el alta en su nombre, con su apoderamiento.",
      en: "A company established in another EU country is not required to appoint a fiscal representative for VAT: we file the registration on its behalf, under its power of attorney.",
    },
    requirement: (i) => (i.channel === "amazon" ? "mandatory" : "conditional"),
    why: (i) =>
      i.channel === "amazon"
        ? { es: "Con stock en España (Amazon FBA o Pan-EU) tienes operaciones sujetas a IVA en España.", en: "With stock in Spain (Amazon FBA or Pan-EU) you have transactions subject to Spanish VAT." }
        : { es: "Hace falta si tienes operaciones sujetas a IVA en España, por ejemplo stock o importaciones.", en: "You need it if you have transactions subject to Spanish VAT, for example stock or imports." },
  },
  {
    id: "vat-nif-m",
    need: "vat-registration",
    phase: "setup",
    price: null,
    when: (i) => i.company === "non-eu",
    label: { es: "NIF-M del representante legal (si no tiene NIE)", en: "NIF-M for the legal representative (if they have no NIE)" },
    requirement: () => "conditional",
    why: () => ({ es: "Solo si la persona que firma por la empresa no tiene NIE.", en: "Only if the person who signs for the company has no NIE." }),
  },
  {
    id: "vat-fnmt-help",
    need: "vat-registration",
    phase: "setup",
    price: null,
    when: (i) => i.company === "non-eu",
    label: { es: "Ayuda con el certificado electrónico de representante de la FNMT", en: "Help obtaining the FNMT representative electronic certificate" },
    requirement: () => "optional",
    why: () => ({ es: "Te acompañamos en la solicitud. La tarifa del certificado va aparte, en los costes de terceros.", en: "We guide you through the application. The certificate fee is listed apart, under third-party costs." }),
  },

  // --- ROI y VIES ---
  {
    id: "roi-census-check",
    need: "roi-vies",
    phase: "setup",
    price: null,
    when: (i) => i.company === "eu-nif",
    label: { es: "Comprobación de la situación censal de la empresa", en: "Check of the company's tax registration status" },
    note: { es: "Se hace antes de presentar el alta.", en: "Done before the registration is filed." },
    // Es un paso nuestro, no un requisito legal.
    requirement: () => "optional",
    why: () => ({ es: "Es un paso nuestro antes de presentar el alta: comprobamos que tu situación censal permite pedirla.", en: "It is a step on our side before filing the registration: we check that your tax registration status allows it." }),
  },
  {
    id: "roi-alta",
    need: "roi-vies",
    phase: "setup",
    price: { source: "prices", key: "intrastat-roi-vies", index: 0 },
    label: { es: "Alta en el ROI y en el VIES (operador intracomunitario)", en: "ROI and VIES registration (intra-EU operator)" },
    requirement: () => "conditional",
    why: (i) => roiWhy(i),
  },

  // --- Representación fiscal ---
  {
    id: "rep-annual",
    need: "fiscal-rep",
    phase: "recurring",
    price: REP_ANNUAL,
    qty: { n: 1, text: { es: "1 año", en: "1 year" } },
    prior: true,
    label: { es: "Representación fiscal en España (representación anual)", en: "Fiscal representation in Spain (annual representation)" },
    // Obligatoria solo si hay obligaciones de IVA en España: stock en Amazon o alta de IVA elegida (docs/LEGAL-MATRIX.md, 1b).
    requirement: (i) => (i.company !== "non-eu" ? "optional" : i.channel === "amazon" || has(i, "vat-registration") ? "mandatory" : "conditional"),
    why: (i) =>
      i.company === "non-eu"
        ? {
            es: "Si tienes obligaciones de IVA en España, una empresa de fuera de la UE debe nombrar representante (art. 164.Uno.7.º LIVA), salvo que esté establecida en Canarias, Ceuta o Melilla o en un Estado con asistencia mutua análoga: hoy, según la Agencia Tributaria, solo Noruega.",
            en: "If you have VAT obligations in Spain, a company established outside the EU must appoint a representative (art. 164.Uno.7.º of the Spanish VAT Act), unless it is established in the Canary Islands, Ceuta or Melilla, or in a State with analogous mutual assistance: today, according to the Tax Agency, only Norway.",
          }
        : { es: "Una empresa de la UE puede actuar por sí misma o nombrar un representante de forma voluntaria.", en: "An EU company can act on its own or appoint a representative voluntarily." },
  },

  // --- Gestión del IVA español ---
  {
    id: "vat-mgmt",
    need: "vat-management",
    phase: "recurring",
    price: { source: "prices", key: "iva-internacional", index: 2 },
    qty: { n: 12, text: { es: "12 meses", en: "12 months" } },
    alt: { price: REP_RETURN, text: { es: "Si prefieres pagar por declaración:", en: "If you prefer to pay per return:" } },
    label: (i) =>
      i.channel === "amazon"
        ? { es: "Gestión del IVA español: modelos 303, 349 y 390 y traspasos de stock intracomunitarios", en: "Spanish VAT management: forms 303, 349 and 390 and intra-EU stock transfers" }
        : { es: "Gestión del IVA español: modelos 303, 349 y 390", en: "Spanish VAT management: forms 303, 349 and 390" },
    requirement: () => "optional",
    why: () => ({ es: "La obligación de presentar las declaraciones existe en cualquier caso: puedes hacerlas tú o encargárnoslas.", en: "The duty to file the returns applies either way: you can file them yourself or hand them to us." }),
  },
  {
    id: "vat-mgmt-nil",
    need: "vat-management",
    phase: "recurring",
    price: null,
    label: { es: "Declaración a cero (periodo sin operaciones)", en: "Nil return (period with no transactions)" },
    requirement: () => "optional",
    why: () => ({ es: "Solo si algún periodo no tiene operaciones.", en: "Only if a period has no transactions." }),
  },

  // --- OSS ---
  {
    id: "oss-alta",
    need: "oss",
    phase: "setup",
    price: { source: "prices", key: "oss-ioss", index: 0 },
    when: (i) => i.company === "non-eu",
    label: { es: "Alta en la ventanilla única (OSS)", en: "One-Stop Shop (OSS) registration" },
    note: { es: "Para empresas de fuera de la UE que expiden desde España.", en: "For companies outside the EU that ship from Spain." },
    requirement: () => "optional",
    why: () => ossWhy,
  },
  {
    id: "oss-returns",
    need: "oss",
    phase: "recurring",
    price: { source: "prices", key: "oss-ioss", index: 1 },
    qty: { n: 4, text: { es: "4 declaraciones trimestrales", en: "4 quarterly returns" } },
    when: (i) => i.company === "non-eu",
    label: { es: "Declaración OSS trimestral (modelo 369)", en: "Quarterly OSS return (form 369)" },
    requirement: () => "optional",
    why: () => ossWhy,
  },
  {
    id: "oss-eu",
    need: "oss",
    phase: "setup",
    price: null,
    when: (i) => i.company !== "non-eu",
    label: { es: "Ventanilla única (OSS) en tu país de establecimiento", en: "One-Stop Shop (OSS) in your country of establishment" },
    note: {
      es: "Se presenta en el Estado miembro donde estás establecido. Si no es España, lo presupuestamos a medida.",
      en: "It is filed in the Member State where you are established. If that is not Spain, we quote it separately.",
    },
    requirement: () => "optional",
    why: () => ossWhy,
  },

  // --- Envases en España ---
  {
    id: "epr-rep-registration",
    need: "epr-packaging",
    phase: "setup",
    price: { source: "fees-intent", key: "epr-rep", index: 0 },
    prior: true,
    label: { es: "Representante autorizado de envases (EPR): alta y registro como productor", en: "Authorised representative for packaging EPR: registration as a producer" },
    requirement: () => "conditional",
    why: () => eprWhy,
  },
  {
    id: "epr-rep-annual",
    need: "epr-packaging",
    phase: "recurring",
    price: { source: "fees-intent", key: "epr-rep", index: 1 },
    qty: { n: 1, text: { es: "1 año", en: "1 year" } },
    prior: true,
    label: { es: "Representante autorizado de envases (EPR): representación anual", en: "Authorised representative for packaging EPR: annual representation" },
    requirement: () => "conditional",
    why: () => eprWhy,
  },
  {
    id: "epr-returns",
    need: "epr-packaging",
    phase: "recurring",
    price: { source: "prices", key: "epr-registro-envases", index: 2 },
    qty: { n: 1, text: { es: "1 declaración anual", en: "1 annual return" } },
    prior: true,
    label: { es: "Declaración de envases", en: "Packaging return" },
    requirement: () => "conditional",
    why: () => eprWhy,
  },

  // --- LUCID Alemania ---
  {
    id: "lucid-prep",
    need: "lucid",
    phase: "setup",
    price: { source: "prices", key: "registro-lucid-alemania", index: 0 },
    label: { es: "Preparación del registro en LUCID (Alemania) y coordinación del sistema dual", en: "Preparing the LUCID registration (Germany) and dual system coordination" },
    note: { es: "El registro lo presenta la propia empresa; nosotros lo preparamos.", en: "The company files the registration itself; we prepare it." },
    requirement: () => "conditional",
    why: () => lucidWhy,
  },
  {
    id: "lucid-annual",
    need: "lucid",
    phase: "recurring",
    price: { source: "prices", key: "registro-lucid-alemania", index: 1 },
    qty: { n: 1, text: { es: "1 comunicación anual", en: "1 annual report" } },
    label: { es: "LUCID Alemania: comunicación anual de cantidades", en: "LUCID Germany: annual quantities report" },
    requirement: () => "conditional",
    why: () => lucidWhy,
  },
  {
    id: "lucid-de-rep",
    need: "lucid",
    phase: "recurring",
    price: null,
    prior: true,
    label: { es: "Alemania: representante autorizado de envases", en: "Germany: authorised representative for packaging" },
    note: { es: "El registro en LUCID no se puede delegar: lo presenta la propia empresa.", en: "The LUCID registration cannot be delegated: the company files it itself." },
    requirement: () => "conditional",
    why: (i) => deRepWhy(i),
  },
];

/**
 * Representante autorizado de envases en Alemania, con el texto de la hoja de ruta (`pack-de-rep`, src/content/roadmap-es.ts). El acuerdo
 * provisional del 01/12/2026 no es derecho vigente (`ROADMAP_FLAGS.ppwrRepSuspension.inForce`): una prueba falla si cambia, para revisar el texto.
 */
function deRepWhy(i: QuoteInput): QuoteText {
  const t = ROADMAP_FLAGS.ppwrRepSuspension.thresholdTonnes;
  return i.company === "non-eu"
    ? {
        es: "Desde el 12/08/2026 (Reglamento (UE) 2025/40) un productor de fuera de la UE que vende directamente a usuarios finales en Alemania debe nombrar un representante autorizado allí. El registro en LUCID no se puede delegar; el resto de obligaciones, sí.",
        en: "Since 12 August 2026 (Regulation (EU) 2025/40) a producer outside the EU that sells directly to end users in Germany must appoint an authorised representative there. The LUCID registration cannot be delegated; the other obligations can.",
      }
    : {
        es: `Desde el 12/08/2026 el Reglamento (UE) 2025/40 exige representante autorizado a quien vende directamente a usuarios finales de otro Estado sin estar establecido en él. El 01/12/2026 el Consejo y el Parlamento acordaron provisionalmente suspender esa obligación hasta 2032 para productores establecidos en la UE que colocan menos de ${t} t de envases al año en ese Estado. Falta la publicación en el Diario Oficial de la UE: hasta entonces, la obligación sigue siendo aplicable. Aunque se suspenda, sigues obligado a registrarte en LUCID y a participar en un sistema dual.`,
        en: `Since 12 August 2026 Regulation (EU) 2025/40 requires an authorised representative from anyone who sells directly to end users in another State without being established there. On 1 December 2026 the Council and the Parliament provisionally agreed to suspend that obligation until 2032 for producers established in the EU that place less than ${t} t of packaging a year in that State. It still has to be published in the Official Journal of the EU: until then the obligation remains applicable. Even if it is suspended, you still have to register in LUCID and join a dual system.`,
      };
}

function roiWhy(i: QuoteInput): QuoteText {
  return i.channel === "amazon"
    ? { es: "Hace falta si trasladas stock entre países de la UE o vendes a empresas de la UE sin IVA, como ocurre con Pan-EU.", en: "You need it if you move stock between EU countries or sell to EU businesses without VAT, as happens with Pan-EU." }
    : { es: "Hace falta si compras o vendes a empresas de otros países de la UE.", en: "You need it if you buy from or sell to businesses in other EU countries." };
}

const ossWhy: QuoteText = {
  es: "Es voluntaria: sin ella, el IVA de las ventas a consumidores de otros países de la UE se declara país por país.",
  en: "It is optional: without it, VAT on sales to consumers in other EU countries is declared country by country.",
};
const eprWhy: QuoteText = {
  es: "Si vendes productos envasados en España desde otro país, el Real Decreto 1055/2022 prevé que designes un representante autorizado en España. Lo confirmamos al estudiar el caso.",
  en: "If you sell packaged products in Spain from another country, Royal Decree 1055/2022 provides for appointing an authorised representative in Spain. We confirm it when we review your case.",
};
const lucidWhy: QuoteText = {
  es: "Obligatorio si vendes productos envasados a consumidores en Alemania.",
  en: "Required if you sell packaged products to consumers in Germany.",
};

/** Costes de terceros: suplidos que se facturan al coste. Solo el certificado de la FNMT tiene tarifa pública; el resto, «según presupuesto del tercero». */
export interface ThirdPartyDef {
  id: string;
  /** `disbursement`: suplido que pagamos por ti y facturamos al coste. `direct`: lo contratas y lo pagas tú directamente al tercero. */
  kind: "disbursement" | "direct";
  label: QuoteText;
  /** Tarifa pública, si la hay: honorario «único» sin «desde» (se enseña como «24 € + IVA»). */
  fee?: Fee;
  when: (i: QuoteInput) => boolean;
  note?: QuoteText;
}

const needsDocs = (i: QuoteInput) => i.company !== "eu-nif" && (has(i, "vat-registration") || has(i, "fiscal-rep"));

export const THIRD_PARTY_DEFS: readonly ThirdPartyDef[] = [
  {
    id: "fnmt-certificate",
    kind: "disbursement",
    label: { es: "Certificado de representante de la FNMT (administrador único o solidario)", en: "FNMT representative certificate (sole or joint and several director)" },
    fee: { from: FNMT_REPRESENTATIVE_CERTIFICATE_CENTS / 100, unit: "once" },
    when: (i) => i.company === "non-eu" && has(i, "vat-registration"),
    note: { es: "Tarifa de la FNMT. Con otro tipo de representante, la tarifa puede ser distinta.", en: "FNMT's published rate. With another type of representative, the rate may differ." },
  },
  { id: "translations", kind: "disbursement", label: { es: "Traducciones juradas de la documentación societaria", en: "Sworn translations of the corporate documents" }, when: needsDocs },
  { id: "notary", kind: "disbursement", label: { es: "Notaría (poderes y documentos)", en: "Notary fees (powers of attorney and documents)" }, when: needsDocs },
  { id: "apostille", kind: "disbursement", label: { es: "Apostilla de La Haya", en: "Hague apostille" }, when: (i) => i.company === "non-eu" && needsDocs(i), note: { es: "Según el país donde se firmen los documentos.", en: "Depends on the country where the documents are signed." } },
  {
    id: "scrap",
    kind: "direct",
    label: { es: "Sistema colectivo de envases (SCRAP): adhesión y contribución, según material y toneladas", en: "Packaging collective scheme (SCRAP): joining fee and contribution, by material and tonnage" },
    when: (i) => has(i, "epr-packaging"),
  },
  { id: "dual-system", kind: "direct", label: { es: "Sistema dual alemán: contribución, según el sistema elegido", en: "German dual system: contribution, depending on the system you choose" }, when: (i) => has(i, "lucid"), note: { es: "El registro en LUCID es gratuito.", en: "Registering with LUCID is free." } },
];

/** Textos de la página y del componente. Español de España e inglés natural; las dos versiones tienen las mismas claves (una prueba lo comprueba). */
export interface InstantQuoteCopy {
  nav: { home: string; section: string; page: string; homePath: string; sectionPath: string; breadcrumbLabel: string };
  meta: { title: string; description: string };
  hero: { eyebrow: string; h1: string; intro: string };
  form: {
    company: { legend: string; options: Record<QuoteCompany, string> };
    channel: { legend: string; options: Record<QuoteChannel, string> };
    needs: { legend: string; hint: string; options: Record<QuoteNeed, string> };
  };
  quote: {
    heading: string;
    forConfig: (company: string, channel: string) => string;
    empty: string;
    sections: { setup: { title: string; intro: string }; year1: { title: string; intro: string }; year2: { title: string; intro: string } };
    noSetup: string;
    noRecurring: string;
    columns: { item: string; quantity: string; price: string; amount: string };
    requirement: Record<Requirement, string>;
    prior: string;
    priorNote: string;
    custom: string;
    customHint: string;
    total: string;
    summary: { setup: string; noSetup: string; firstYear: string; secondYear: string; fromNote: string; none: string };
    customCount: (n: number) => string;
    thirdParty: { title: string; intro: string; none: string; quote: string; amountHeading: string; directTitle: string; directIntro: string };
    vatNote: string;
    disclaimer: string;
    legend: { title: string; mandatory: string; conditional: string; optional: string };
  };
  actions: { email: string; emailHint: string; print: string; printHint: string };
  print: { title: string; date: string; source: string };
  faq: { heading: string; items: { q: string; a: string }[] };
}

export const INSTANT_QUOTE_COPY: Record<QuoteLang, InstantQuoteCopy> = {
  es: {
    nav: { home: "Inicio", section: "Presupuesto", page: "Presupuesto al instante", homePath: "/", sectionPath: "/presupuesto/", breadcrumbLabel: "Migas de pan" },
    meta: {
      title: "Presupuesto al instante: IVA y representación fiscal",
      description: "Presupuesto desglosado de alta de IVA, representación fiscal, declaraciones, OSS y EPR: alta, primer año y renovación, con honorarios publicados.",
    },
    hero: {
      eyebrow: "Presupuesto al instante",
      h1: "Cuánto cuesta vender legalmente en España: presupuesto desglosado",
      intro:
        "Elige el tipo de empresa, el canal y lo que necesitas. Te enseñamos al momento una tabla con el alta, el primer año y la renovación, qué es obligatorio y qué opcional, y los costes de terceros por separado. Los importes son nuestros honorarios tal como los publicamos, y los costes de terceros se enseñan aparte; lo que no tiene precio publicado sale «a medida».",
    },
    form: {
      company: {
        legend: "Tipo de empresa",
        options: { "non-eu": "Empresa de fuera de la UE", eu: "Empresa de otro país de la UE", "eu-nif": "Empresa de la UE con NIF español" },
      },
      channel: { legend: "Canal de venta", options: { amazon: "Amazon FBA o Pan-EU (con stock en España)", "own-shop": "Tienda propia (Shopify, WooCommerce u otra)" } },
      needs: {
        legend: "Qué necesitas",
        hint: "· puedes marcar varias",
        options: {
          "vat-registration": "Alta de IVA en España (NIF y modelo 036)",
          "roi-vies": "Alta en el ROI y el VIES",
          "fiscal-rep": "Representación fiscal",
          "vat-management": "Gestión trimestral del IVA español",
          oss: "Ventanilla única (OSS)",
          "epr-packaging": "Envases: EPR en España",
          lucid: "Envases: LUCID Alemania",
        },
      },
    },
    quote: {
      heading: "Tu presupuesto desglosado",
      forConfig: (company, channel) => `${company} · ${channel}`,
      empty: "Marca al menos una necesidad para ver el presupuesto.",
      sections: {
        setup: { title: "Alta (pago único)", intro: "Trámites iniciales. Se pagan una sola vez." },
        year1: { title: "Primer año: cuotas recurrentes", intro: "Lo que se repite cada año y empieza en el primer año." },
        year2: { title: "Segundo año: renovación", intro: "Las mismas partidas recurrentes, sin los trámites de alta." },
      },
      noSetup: "Este presupuesto no tiene trámites de alta.",
      noRecurring: "Este presupuesto no tiene partidas recurrentes.",
      columns: { item: "Concepto", quantity: "Cantidad", price: "Honorario publicado", amount: "Importe" },
      requirement: { mandatory: "Obligatorio", conditional: "Obligatorio según tu caso", optional: "Opcional" },
      prior: "Sujeto a aceptación previa del encargo",
      priorNote:
        "Sujeto a aceptación previa del encargo: antes de aceptar la representación estudiamos tu caso, te identificamos, firmamos un mandato por escrito y comprobamos que tenemos el seguro que cubre esa actividad. Si no la aceptamos, te devolvemos íntegro lo que hayas pagado por ella.",
      custom: "A medida",
      customHint: "Sin precio publicado: pídenos presupuesto.",
      total: "Total",
      summary: {
        setup: "Alta (pago único)",
        noSetup: "Sin partidas de alta",
        firstYear: "Total primer año",
        secondYear: "Segundo año (renovación)",
        fromNote: "«Desde» es el importe mínimo: el final depende del caso.",
        none: "Sin partidas con precio publicado",
      },
      customCount: (n) => (n === 1 ? "Sin contar 1 partida a medida" : `Sin contar ${n} partidas a medida`),
      thirdParty: {
        title: "Costes de terceros: suplidos estimados, se facturan al coste",
        intro: "Son gastos de terceros que no cobramos nosotros y que no suman a los honorarios. Se facturan aparte, al coste y con justificante.",
        none: "Con esta selección no hay costes de terceros previstos.",
        quote: "Según presupuesto del tercero",
        amountHeading: "Importe",
        directTitle: "Costes que contratas y pagas directamente",
        directIntro: "No pasan por nosotros: los contratas y los pagas tú al tercero. No suman a los honorarios ni se facturan como suplidos.",
      },
      vatNote: "Los importes no incluyen IVA. El IVA que corresponde lo calcula Stripe Tax al pagar, según tu país y tu NIF-IVA. Tampoco incluyen tasas ni impuestos oficiales.",
      disclaimer:
        "Presupuesto orientativo y sin compromiso, calculado con los honorarios publicados en esta web. El presupuesto cerrado, por escrito, lo confirmamos tras estudiar tu caso.",
      legend: { title: "Cómo leer las etiquetas", mandatory: "Lo exige la norma en tu situación.", conditional: "Depende de lo que hagas; lo confirmamos al estudiarlo.", optional: "No lo exige la norma o puedes hacerlo tú." },
    },
    actions: {
      email: "Recibir este presupuesto por correo",
      emailHint: "Abre el formulario de presupuesto con esta selección ya rellenada. Solo tienes que añadir tus datos.",
      print: "Imprimir / PDF",
      printHint: "Se abre el diálogo de impresión; elige «Guardar como PDF».",
    },
    print: { title: "Presupuesto orientativo", date: "Calculado el", source: "Fuente: honorarios publicados en asesoriafiscalecommerce.es" },
    faq: {
      heading: "Preguntas frecuentes",
      items: [
        { q: "¿Es un presupuesto cerrado?", a: "No. Es una estimación con los honorarios publicados. Donde pone «desde» o un rango, el importe final depende de tu caso. El presupuesto cerrado y por escrito lo confirmamos antes de empezar." },
        { q: "¿Por qué hay partidas «a medida»?", a: "Porque no tienen un precio publicado: depende del país, de los documentos o de lo que haya que hacer. No ponemos una cifra inventada: pídenos presupuesto y te la damos por escrito." },
        { q: "¿Qué son los costes de terceros?", a: "Gastos que paga un tercero y que no son honorarios nuestros: el certificado de la FNMT, las traducciones juradas, la notaría o la apostilla. Los pagamos por ti y te los facturamos aparte, al coste y con justificante." },
        { q: "¿Llevan IVA los importes?", a: "No: todos van sin IVA. El IVA lo calcula Stripe Tax al pagar, con tu país y tu NIF-IVA; una empresa de la UE con NIF-IVA válido no suele pagar IVA español en honorarios." },
      ],
    },
  },
  en: {
    nav: { home: "Home", section: "Quote", page: "Instant quote", homePath: "/en/", sectionPath: "/en/quote/", breadcrumbLabel: "Breadcrumb" },
    meta: {
      title: "Instant quote: Spanish VAT and fiscal representation",
      description: "Itemised quote for Spanish VAT registration, fiscal representation, filings, OSS and EPR: set-up, first year and renewal, from published fees.",
    },
    hero: {
      eyebrow: "Instant quote",
      h1: "What it costs to sell legally in Spain: an itemised quote",
      intro:
        "Pick your company type, your sales channel and what you need. You get a table straight away with the set-up, the first year and the renewal, what is mandatory and what is optional, and third-party costs listed apart. The amounts are our fees as published, with third-party costs listed apart; anything without a published price shows as tailored.",
    },
    form: {
      company: {
        legend: "Company type",
        options: { "non-eu": "Company outside the EU", eu: "Company in another EU country", "eu-nif": "EU company with a Spanish tax number" },
      },
      channel: { legend: "Sales channel", options: { amazon: "Amazon FBA or Pan-EU (stock in Spain)", "own-shop": "Own online shop (Shopify, WooCommerce or other)" } },
      needs: {
        legend: "What you need",
        hint: "· tick as many as you need",
        options: {
          "vat-registration": "Spanish VAT registration (tax number and form 036)",
          "roi-vies": "ROI and VIES registration",
          "fiscal-rep": "Fiscal representation",
          "vat-management": "Quarterly Spanish VAT management",
          oss: "One-Stop Shop (OSS)",
          "epr-packaging": "Packaging: EPR in Spain",
          lucid: "Packaging: LUCID Germany",
        },
      },
    },
    quote: {
      heading: "Your itemised quote",
      forConfig: (company, channel) => `${company} · ${channel}`,
      empty: "Tick at least one need to see the quote.",
      sections: {
        setup: { title: "Set-up (one-off)", intro: "Initial filings. You pay them once." },
        year1: { title: "First year: recurring fees", intro: "What repeats every year and starts in year one." },
        year2: { title: "Second year: renewal", intro: "The same recurring items, without the set-up filings." },
      },
      noSetup: "This quote has no set-up items.",
      noRecurring: "This quote has no recurring items.",
      columns: { item: "Item", quantity: "Quantity", price: "Published fee", amount: "Amount" },
      requirement: { mandatory: "Mandatory", conditional: "Mandatory in some cases", optional: "Optional" },
      prior: "Subject to prior acceptance of the engagement",
      priorNote:
        "Subject to prior acceptance of the engagement: before we accept a representation we review your case, identify you, sign a written mandate and check that our insurance covers the activity. If we do not accept it, we refund in full anything you paid for it.",
      custom: "Tailored",
      customHint: "No published price: ask us for a quote.",
      total: "Total",
      summary: {
        setup: "Set-up (one-off)",
        noSetup: "No set-up items",
        firstYear: "First-year total",
        secondYear: "Second year (renewal)",
        fromNote: "“From” is the minimum: the final amount depends on your case.",
        none: "No items with a published price",
      },
      customCount: (n) => (n === 1 ? "Not counting 1 tailored item" : `Not counting ${n} tailored items`),
      thirdParty: {
        title: "Third-party costs: estimated disbursements, invoiced at cost",
        intro: "These are costs paid to third parties, not our fees, and they are not added to the fee totals. They are invoiced separately, at cost and with proof of payment.",
        none: "No third-party costs are expected with this selection.",
        quote: "According to the third party's quote",
        amountHeading: "Amount",
        directTitle: "Costs you contract and pay directly",
        directIntro: "They do not go through us: you contract and pay the third party yourself. They are not added to our fees or invoiced as disbursements.",
      },
      vatNote: "Amounts exclude VAT. The VAT that applies is calculated by Stripe Tax at payment, based on your country and VAT number. They also exclude official fees and taxes.",
      disclaimer:
        "A non-binding estimate built from the fees published on this website. We confirm the final written quote after reviewing your case.",
      legend: { title: "How to read the labels", mandatory: "The rules require it in your situation.", conditional: "It depends on what you do; we confirm it when we review your case.", optional: "The rules do not require it, or you can do it yourself." },
    },
    actions: {
      email: "Get this quote by email",
      emailHint: "Opens the quote form with this selection already filled in. You only add your details.",
      print: "Print / PDF",
      printHint: "The print dialog opens; choose “Save as PDF”.",
    },
    print: { title: "Estimated quote", date: "Calculated on", source: "Source: fees published at asesoriafiscalecommerce.es" },
    faq: {
      heading: "Frequently asked questions",
      items: [
        { q: "Is this a fixed quote?", a: "No. It is an estimate built from our published fees. Where it says “from” or shows a range, the final amount depends on your case. We confirm a fixed written quote before we start." },
        { q: "Why are some items tailored?", a: "Because they have no published price: it depends on the country, the documents or what needs to be done. We do not make up a figure: ask us for a quote and we will give it to you in writing." },
        { q: "What are third-party costs?", a: "Costs paid to a third party that are not our fees: the FNMT certificate, sworn translations, the notary or the apostille. We pay them for you and invoice them separately, at cost and with proof of payment." },
        { q: "Do the amounts include VAT?", a: "No: all amounts exclude VAT. Stripe Tax calculates the VAT at payment from your country and VAT number; an EU company with a valid VAT number does not normally pay Spanish VAT on our fees." },
      ],
    },
  },
};
