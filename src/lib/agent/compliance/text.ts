/**
 * Textos fijos de las herramientas MCP de cumplimiento, en español e inglés. Lo que viene de las reglas (hallazgos,
 * plazos, fuentes, aviso) sale de `src/rules/i18n`; aquí solo está lo que añade el servidor MCP. Las frases de
 * condiciones repiten lo que ya publican las páginas de representación (D-023, D-029, D-035): no prometen más.
 */
import type { Lang } from "@/rules/i18n";

export type Bi = Record<Lang, string>;

export const nextStepNote: Bi = {
  en: "Nothing has been sent. The person must open the link, check the details, accept the privacy notice and send the request themselves.",
  es: "No se ha enviado nada. La persona debe abrir el enlace, revisar los datos, aceptar el aviso de privacidad y enviar la solicitud ella misma.",
};

export const personMustDo: Record<Lang, string[]> = {
  en: [
    "Open the link in a browser.",
    "Check the pre-filled choices and correct them if needed.",
    "Enter their own contact details in the form (this server never receives them).",
    "Read and accept the privacy notice.",
    "Press send. Until then nothing has been requested.",
  ],
  es: [
    "Abrir el enlace en un navegador.",
    "Revisar las opciones ya marcadas y corregirlas si hace falta.",
    "Escribir en el formulario sus propios datos de contacto (este servidor nunca los recibe).",
    "Leer y aceptar el aviso de privacidad.",
    "Pulsar enviar. Hasta entonces no se ha pedido nada.",
  ],
};

/** El aviso de las reglas en inglés mientras no exista el catálogo `en.ts` (U2). Con catálogo se usa el suyo. */
export const disclaimerEnFallback = (version: string): string =>
  `Automated guidance from general rules (version ${version}). It is not legal or tax advice, does not create a client relationship and does not replace a professional review of your case.`;

export const linkDisclaimer: Bi = {
  en: "Fees are indicative, before VAT, and exclude official fees, collective-scheme contributions and third-party costs. This is general information, not legal or tax advice, and not an offer: the firm accepts each engagement after reviewing the case.",
  es: "Los honorarios son orientativos, sin IVA, y no incluyen tasas oficiales, contribuciones a sistemas colectivos ni costes de terceros. Es información general, no asesoramiento jurídico ni fiscal, y no es una oferta: el despacho acepta cada encargo tras revisar el caso.",
};

export const notOffered: Bi = {
  en: "Acting as authorised representative for WEEE (electrical and electronic equipment) and for batteries is not offered today. Producer registration and declarations for these regimes are quoted separately: the link leads to the general quote form, where the person can describe the case so it can be studied individually.",
  es: "Actuar como representante autorizado de RAEE (aparatos eléctricos y electrónicos) y de pilas no se ofrece hoy. La inscripción como productor y las declaraciones de estos regímenes se presupuestan aparte: el enlace lleva al formulario general de presupuesto, donde la persona puede describir el caso para estudiarlo de forma individual.",
};

export const notOfferedNotice: Bi = {
  en: "Acting as authorised representative for WEEE and batteries is not offered today. Producer registration for them is quoted separately (see the published fees); the findings on them are information only.",
  es: "Actuar como representante autorizado de RAEE y de pilas no se ofrece hoy. La inscripción como productor se presupuesta aparte (véanse los honorarios publicados); los hallazgos sobre ellas son solo información.",
};

export const gpsrConditions: Bi = {
  en: "Acting as the EU responsible person for product safety is accepted only after an individual assessment of the technical documentation, the risk, the firm's capacity and insurance, and a signed mandate. Where a product needs testing or sector expertise, technical partners may be involved.",
  es: "Actuar como persona responsable en la UE de la seguridad de producto solo se acepta tras una evaluación individual de la documentación técnica, el riesgo, la capacidad y el seguro del despacho, y con un mandato firmado. Si el producto necesita ensayos o experiencia sectorial, pueden intervenir colaboradores técnicos.",
};

export const fiscalConditions: Bi = {
  en: "A fiscal representative is not an IOSS intermediary, a customs representative or the importer of record; those roles are not offered at this stage. The company remains the taxpayer and the written mandate sets out what each side does.",
  es: "Un representante fiscal no es intermediario IOSS, representante aduanero ni importador de registro; esos papeles no se ofrecen por ahora. La empresa sigue siendo la contribuyente y el mandato escrito fija qué hace cada parte.",
};

export const calendarScope: Bi = {
  en: "Deadlines follow the Spanish Tax Agency (AEAT) calendar: a deadline that falls on a weekend or a Spanish national holiday moves to the next business day, except the OSS/IOSS return (modelo 369), which is due that day even if it is non-working; regional and local holidays are not applied. The calendar covers OSS, IOSS, form 349, Intrastat and, for companies not established in Spain that hold a Spanish VAT number, forms 303 and 390. It does not cover the domestic deadlines of companies selling from Spain.",
  es: "Los plazos siguen el calendario de la Agencia Tributaria: si el último día cae en fin de semana o en festivo nacional, pasa al siguiente día hábil, salvo la declaración OSS/IOSS (modelo 369), que vence ese día aunque sea inhábil; no se aplican festivos autonómicos ni locales. Cubre OSS, IOSS, modelo 349, Intrastat y, para empresas no establecidas en España con número de IVA español, los modelos 303 y 390. No cubre los plazos nacionales de quien vende desde España.",
};

export const icsNotice: Bi = {
  en: "The calendar file (iCalendar) has its event texts in Spanish.",
  es: "El archivo de calendario (iCalendar) lleva los textos de los eventos en español.",
};

export const labellingMapNotice: Bi = {
  en: "No labelling categories were given, so they were inferred from the product types (electronics, batteries, textiles, toys, cosmetics). Radio equipment, protective equipment and machinery are only considered if you list them in labellingCategories.",
  es: "No se indicaron categorías de etiquetado: se han deducido de los tipos de producto (electrónica, pilas, textil, juguetes, cosmética). Los equipos radio, de protección y las máquinas solo se consideran si los indicas en labellingCategories.",
};

export const expansionNotice: Bi = {
  en: "The market-entry plan lists set-up steps and recurring filings per country without amounts; fees are quoted on request.",
  es: "El plan de entrada lista altas y declaraciones por país sin importes; los honorarios se presupuestan a petición.",
};

/** Nombres de mercado en inglés cuando no hay catálogo `en.ts`. Al integrar U2: borrar y usar `catalog.option("markets", code)` (ya se prefiere si existe). */
export const marketNameEn: Record<string, string> = {
  ES: "Spain",
  DE: "Germany",
  FR: "France",
  IT: "Italy",
  PT: "Portugal",
  NL: "Netherlands",
  BE: "Belgium",
  PL: "Poland",
  AT: "Austria",
  SE: "Sweden",
  IE: "Ireland",
  GB: "United Kingdom",
  OTHER_EU: "Other EU countries",
  NON_EU: "Outside the EU",
};

/** Al integrar U2: mover estos textos al catálogo inglés (o a `expansion-result`) y borrar este mapa. Textos del plan de expansión (los emite `expansionPlan` en español, fuera del catálogo de hallazgos). Una prueba comprueba que no falta ninguno. */
export const expansionEn: Record<string, string> = {
  "Alta de IVA": "VAT registration",
  "Registro de IVA en HMRC": "VAT registration with HMRC",
  "LUCID y contrato con sistema dual": "LUCID registration and contract with a dual system",
  "Adhesión a eco-organismo e IDU de envases": "Eco-organisation membership and packaging IDU",
  "Registro EPR de envases (según país)": "Packaging EPR registration (country-specific)",
  "EORI británico y operativa aduanera": "UK EORI and customs procedures",
  "Declaraciones de IVA (mensuales o trimestrales)": "VAT returns (monthly or quarterly)",
  "Resumen o declaración anual de IVA": "Annual VAT summary or return",
  "Declaración de envases": "Packaging declaration",
};
