import "server-only";
import type { DocumentCategory } from "@/lib/documents/rules";

/**
 * Lista de documentos para el alta de una empresa de comercio electrónico, por tipo de empresa (D-093), en español de España e inglés natural
 * (D-066). SOLO servidor: el contenido es nuestro trabajo jurídico (qué pedimos y por qué) y no viaja en ningún JavaScript del navegador; lo leen
 * el área privada (`/app/servicios/encargos/[id]/`) y el panel (`/admin/gestion/[id]/`) desde componentes de servidor.
 *
 * Reglas de redacción (CLAUDE.md, docs/LEGAL-REVIEW.md):
 *  - «Obligatorio» solo donde una fuente oficial LEÍDA lo dice (la AEAT, 08/12/2026: ver `SOURCES`). Todo lo demás es «según el caso», con la razón.
 *  - Cada documento lleva por qué se pide, quién lo emite, si es obligatorio o según el caso y su fuente. Una prueba exige las cuatro cosas en los
 *    dos idiomas y que ES y EN tengan los mismos ids, en el mismo orden (tests/unit/registration-checklist.test.ts).
 *  - Pendiente de revisión jurídica: `REVIEW.status = "pending"`. Nada se presenta como revisado; aprobar exige revisor real (D-039).
 *  - No contesta casos particulares (direcciones que no coinciden, firmas electrónicas eIDAS…): `REVIEW_LINE` remite al expediente.
 *  - Identidad (pasaporte, NIE): D-065 deja la verificación de identidad (KYC) fuera de la app; esos documentos NO se suben al área privada
 *    (`upload: null`). El equipo indica por qué canal los entrega cada cliente.
 */

export type Lang = "es" | "en";
export type Bilingual = Record<Lang, string>;

export const COMPANY_TYPES = ["non_eu", "eu", "eu_with_nif"] as const;
export type CompanyType = (typeof COMPANY_TYPES)[number];
export const isCompanyType = (v: unknown): v is CompanyType => typeof v === "string" && (COMPANY_TYPES as readonly string[]).includes(v);

export const COMPANY_TYPE_LABEL: Record<CompanyType, Bilingual> = {
  non_eu: { es: "Empresa de fuera de la UE (por ejemplo, una sociedad de EE. UU.)", en: "Company outside the EU (for example, a US corporation)" },
  eu: { es: "Empresa de otro Estado de la UE, sin NIF español", en: "Company in another EU Member State, without a Spanish tax ID" },
  eu_with_nif: { es: "Empresa de la UE que ya tiene NIF español", en: "EU company that already has a Spanish tax ID" },
};

export const REVIEW = { status: "pending", reviewer: null, lastReviewed: null, readOn: "2026-12-08" } as const;

/** Línea fija bajo la lista: ni se contesta aquí un caso particular ni se promete nada sobre él. */
export const REVIEW_LINE: Bilingual = {
  es: "Si tu caso tiene particularidades (una dirección que no coincide entre documentos, una firma electrónica eIDAS, documentos en otro idioma…), lo revisamos en tu expediente. Esta lista es orientativa y está pendiente de revisión jurídica.",
  en: "If your case has particularities (an address that does not match between documents, an eIDAS electronic signature, documents in another language…), we review it in your file. This list is a guide and is pending legal review.",
};

/** Qué comprobación hay detrás de cada fuente: `read` = el texto oficial se leyó el 08/12/2026; `to_verify` = pendiente de contrastar. */
export type SourceCheck = "read" | "to_verify";
export interface Source {
  label: Bilingual;
  url: string | null;
  check: SourceCheck;
}

const AEAT_036 = "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/anexos/anexo-01-solicitud-nif-documentacion-aportar";

export const SOURCES = {
  aeatExistence: {
    label: { es: "AEAT, guía del modelo 036: documentación a aportar por personas jurídicas y entidades", en: "AEAT (Spanish tax agency), form 036 guide: documents to provide for legal entities" },
    url: `${AEAT_036}/modelos-utilizar-documentacion-aportar/personas-juridicas-entidades-sin-personalidad/documentacion-aportar.html`,
    check: "read",
  },
  aeatForeign: {
    label: { es: "AEAT, guía del modelo 036: entidades extranjeras (legalización o apostilla y traducción)", en: "AEAT form 036 guide: foreign entities (legalisation or apostille, and translation)" },
    url: `${AEAT_036}/documentacion-solicitud-nif-personas-juridicas-entidades/entidades-extranjeras-sucursales-establecimientos-permanentes-espana.html`,
    check: "read",
  },
  aeatNifLegal: {
    label: { es: "AEAT, sede: NIF de personas jurídicas (modelo 036, NIF N de entidad extranjera)", en: "AEAT: tax ID for legal entities (form 036, N-type ID for foreign entities)" },
    url: "https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal/solicitar-nif/nif-juridica.html",
    check: "read",
  },
  aeatPersons: {
    label: { es: "AEAT, sede: NIF de personas físicas extranjeras (NIE o NIF tipo M); a verificar", en: "AEAT: tax ID for foreign individuals (NIE or M-type ID); to be verified" },
    url: null,
    check: "to_verify",
  },
  aeatRepresentation: {
    label: { es: "AEAT, sede: representación y apoderamiento ante la Agencia Tributaria; a verificar los medios admitidos", en: "AEAT: representation and powers of attorney before the tax agency; accepted means to be verified" },
    url: null,
    check: "to_verify",
  },
  aeatRoi: {
    label: { es: "AEAT, sede: Registro de operadores intracomunitarios (ROI) y modelo 036; a verificar la prueba de actividad que se pide", en: "AEAT: register of intra-EU operators (ROI) and form 036; the activity proof requested is to be verified" },
    url: null,
    check: "to_verify",
  },
  irs6166: {
    label: { es: "IRS, formulario 6166 (certificado de residencia fiscal en EE. UU.); su uso en cada caso, a verificar con la AEAT", en: "IRS Form 6166 (US tax residency certificate); its use in each case is to be verified with the AEAT" },
    url: null,
    check: "to_verify",
  },
  eu2016: {
    label: { es: "Reglamento (UE) 2016/1191 (simplificación de la circulación de documentos públicos); a verificar su alcance en cada caso", en: "Regulation (EU) 2016/1191 (free movement of public documents); scope in each case to be verified" },
    url: null,
    check: "to_verify",
  },
} as const satisfies Record<string, Source>;

export type Requirement = "mandatory" | "case";

export interface ChecklistItem {
  /** Contrato con la base de datos (registration_checklist.item): minúsculas, cifras y guion bajo, 2 a 40 caracteres. No se renombra. */
  id: string;
  requirement: Requirement;
  title: Bilingual;
  why: Bilingual;
  issuer: Bilingual;
  source: Source;
  /**
   * Categoría de documentos del área privada con la que se sube (`/app/documentos/`), o null si NO se sube ahí (identidad: D-065). Los
   * documentos de identidad se entregan por el canal que indique el equipo.
   */
  upload: DocumentCategory | null;
}

const INCORPORATION: ChecklistItem = {
  id: "incorporation",
  requirement: "mandatory",
  title: { es: "Documento que acredite la existencia de la sociedad (escritura o certificado de constitución y estatutos)", en: "Document proving the company exists (articles or certificate of incorporation, and statutes)" },
  why: {
    es: "La AEAT pide un documento que acredite la existencia de la entidad para darle el NIF: la escritura y los estatutos inscritos en su país, o un certificado de un notario o de la autoridad fiscal.",
    en: "The AEAT asks for a document proving the entity exists before it assigns a tax ID: the deed and statutes registered in your country, or a certificate from a notary or the tax authority.",
  },
  issuer: { es: "El registro mercantil o la autoridad de constitución de tu país (en EE. UU., normalmente la Secretaría de Estado del estado de constitución); o un notario.", en: "The company registry or incorporation authority in your country (in the US, usually the Secretary of State of the state of incorporation); or a notary." },
  source: SOURCES.aeatExistence,
  upload: "registration_certificate",
};

const GOOD_STANDING: ChecklistItem = {
  id: "good_standing",
  requirement: "case",
  title: { es: "Certificado de vigencia (good standing) o extracto del registro", en: "Certificate of good standing or registry extract" },
  why: {
    es: "Acredita que la sociedad sigue existiendo y está al día en su registro. Lo pedimos según el caso, cuando el documento de constitución es antiguo o no recoge a quién representa a la sociedad hoy.",
    en: "It shows the company still exists and is up to date in its registry. We ask for it depending on the case, when the incorporation document is old or does not show who represents the company today.",
  },
  issuer: { es: "El registro mercantil o la autoridad de constitución de tu país.", en: "The company registry or incorporation authority in your country." },
  source: SOURCES.aeatExistence,
  upload: "registration_certificate",
};

const TAX_RESIDENCE: ChecklistItem = {
  id: "tax_residence",
  requirement: "case",
  title: { es: "Certificado de residencia fiscal (en EE. UU., el formulario 6166 del IRS, si procede)", en: "Tax residence certificate (for the US, IRS Form 6166, where relevant)" },
  why: {
    es: "Acredita en qué país tributa la sociedad. No lo pedimos siempre: depende del trámite y de si hace falta para otro país. No damos por obligatorio el formulario 6166 mientras no lo confirmemos para tu caso.",
    en: "It shows in which country the company is tax resident. We do not always ask for it: it depends on the procedure and on whether another country needs it. We do not treat Form 6166 as mandatory until we confirm it for your case.",
  },
  issuer: { es: "La administración tributaria de tu país (en EE. UU., el IRS, a solicitud de la sociedad).", en: "The tax authority of your country (in the US, the IRS, on the company's request)." },
  source: SOURCES.irs6166,
  upload: "tax_residence_certificate",
};

const APOSTILLE: ChecklistItem = {
  id: "apostille",
  requirement: "mandatory",
  title: { es: "Apostilla de La Haya o legalización de los documentos de la sociedad", en: "Hague apostille or legalisation of the company documents" },
  why: {
    es: "La AEAT exige que los documentos que no se han emitido en España se aporten en copia legalizada: con apostilla de La Haya o, si el país no es parte del Convenio, con legalización diplomática o consular.",
    en: "The AEAT requires documents not issued in Spain to be provided as a legalised copy: with a Hague apostille or, if your country is not party to the Convention, with diplomatic or consular legalisation.",
  },
  issuer: { es: "La autoridad que designe tu país para apostillar (en EE. UU., la Secretaría de Estado del estado que emitió el documento).", en: "The authority your country designates to issue apostilles (in the US, the Secretary of State of the state that issued the document)." },
  source: SOURCES.aeatForeign,
  upload: "other",
};

const TRANSLATION: ChecklistItem = {
  id: "sworn_translation",
  requirement: "case",
  title: { es: "Traducción jurada al español de los documentos de la sociedad", en: "Sworn translation into Spanish of the company documents" },
  why: {
    es: "Los documentos que no están en castellano u otra lengua oficial en España deben traducirse; la AEAT puede pedir una traducción oficial hecha por un traductor jurado. Te diremos qué documentos la necesitan.",
    en: "Documents that are not in Spanish or another official language in Spain must be translated; the AEAT may ask for an official translation by a sworn translator. We will tell you which documents need it.",
  },
  issuer: { es: "Un traductor jurado (o la vía consular o diplomática).", en: "A sworn translator (or the consular or diplomatic route)." },
  source: SOURCES.aeatForeign,
  upload: "other",
};

const REP_PASSPORT: ChecklistItem = {
  id: "rep_passport",
  requirement: "mandatory",
  title: { es: "Pasaporte (o documento de identidad) del representante legal", en: "Passport (or identity document) of the legal representative" },
  why: {
    es: "Quien firma la solicitud ante la AEAT debe identificarse y acreditar que tiene poder suficiente para firmar por la sociedad.",
    en: "The person who signs the application before the AEAT must identify themselves and show they have sufficient authority to sign for the company.",
  },
  issuer: { es: "La autoridad que emitió el documento de identidad.", en: "The authority that issued the identity document." },
  source: SOURCES.aeatExistence,
  // Verificación de identidad fuera de la app (D-065): no se sube al área privada.
  upload: null,
};

const REP_NIE: ChecklistItem = {
  id: "rep_nie",
  requirement: "case",
  title: { es: "NIE o NIF tipo M del representante, si va a firmar él", en: "Representative's NIE or M-type tax ID, if they will sign" },
  why: {
    es: "Si el representante firma él mismo ante la AEAT y no tiene número de identificación español, hay que pedírselo antes o a la vez. Si firma otra persona con poder, no hace falta.",
    en: "If the representative signs in person before the AEAT and has no Spanish identification number, one has to be requested first or at the same time. If someone else signs under a power of attorney, it is not needed.",
  },
  issuer: { es: "La AEAT o la Policía Nacional, según el tipo de número.", en: "The AEAT or the National Police, depending on the type of number." },
  source: SOURCES.aeatPersons,
  upload: null,
};

const POWER_OF_ATTORNEY: ChecklistItem = {
  id: "power_of_attorney",
  requirement: "case",
  title: { es: "Poder a favor de ECC (notarial o registrado ante la AEAT)", en: "Power of attorney in favour of ECC (notarial or registered with the AEAT)" },
  why: {
    es: "Solo si ECC va a presentar y firmar por la sociedad: la AEAT exige acreditar que quien firma tiene poder suficiente. Qué formas admite la AEAT y si ECC puede aceptar el encargo se confirma antes de firmar nada, en tu expediente.",
    en: "Only if ECC will file and sign for the company: the AEAT requires proof that the signatory has sufficient authority. Which forms the AEAT accepts, and whether ECC can take the engagement, is confirmed before anything is signed, in your file.",
  },
  issuer: { es: "Un notario, o se otorga y registra ante la AEAT, según la vía que se acuerde.", en: "A notary, or granted and registered with the AEAT, depending on the route agreed." },
  source: SOURCES.aeatRepresentation,
  upload: "power_of_attorney",
};

const ACTIVITY_PROOF: ChecklistItem = {
  id: "activity_proof",
  requirement: "case",
  title: { es: "Prueba de la actividad económica (cuenta de marketplace, contratos, facturas)", en: "Proof of the economic activity (marketplace account, contracts, invoices)" },
  why: {
    es: "Para describir bien la actividad en la declaración censal y, en el ROI, mostrar que hay operaciones con otros países de la UE. Lo que se acepta como prueba lo confirmamos con la AEAT en cada caso.",
    en: "To describe the activity correctly in the census declaration and, for the ROI, to show there are transactions with other EU countries. What counts as proof is confirmed with the AEAT in each case.",
  },
  issuer: { es: "Tú: la plataforma de venta, tus clientes o proveedores.", en: "You: the selling platform, your customers or suppliers." },
  source: SOURCES.aeatRoi,
  upload: "contract",
};

const SPANISH_NIF: ChecklistItem = {
  id: "spanish_nif",
  requirement: "case",
  title: { es: "Prueba del NIF español que ya tiene la empresa", en: "Proof of the Spanish tax ID the company already has" },
  why: {
    es: "Para pedir solo el alta en el ROI con el modelo 036 hace falta partir del NIF que ya existe. Lo pedimos para comprobar que los datos coinciden con los de la AEAT.",
    en: "To request only the ROI registration with form 036 we start from the tax ID that already exists. We ask for it to check that the details match the AEAT's records.",
  },
  issuer: { es: "La AEAT (tarjeta o certificado del NIF).", en: "The AEAT (tax ID card or certificate)." },
  source: SOURCES.aeatNifLegal,
  upload: "vat_certificate",
};

const APOSTILLE_EU_NOTE: Bilingual = {
  es: "Los documentos públicos de otro Estado de la UE suelen circular sin apostilla; si hace falta alguna formalidad, te lo diremos.",
  en: "Public documents from another EU Member State usually circulate without an apostille; if any formality is needed, we will tell you.",
};

export interface TypeChecklist {
  type: CompanyType;
  items: readonly ChecklistItem[];
  /** Nota fija de la lista (p. ej. por qué una empresa de la UE no lleva apostilla). */
  note: Bilingual | null;
}

const CHECKLISTS: Record<CompanyType, TypeChecklist> = {
  non_eu: {
    type: "non_eu",
    items: [INCORPORATION, GOOD_STANDING, TAX_RESIDENCE, APOSTILLE, TRANSLATION, REP_PASSPORT, REP_NIE, POWER_OF_ATTORNEY, ACTIVITY_PROOF],
    note: null,
  },
  // Igual que la de fuera de la UE menos la apostilla; la traducción de los documentos societarios sigue haciendo falta cuando se exige.
  eu: {
    type: "eu",
    items: [INCORPORATION, GOOD_STANDING, TAX_RESIDENCE, TRANSLATION, REP_PASSPORT, REP_NIE, POWER_OF_ATTORNEY, ACTIVITY_PROOF],
    note: APOSTILLE_EU_NOTE,
  },
  // Solo el alta en el ROI (036) y la prueba de la actividad intracomunitaria.
  eu_with_nif: {
    type: "eu_with_nif",
    items: [SPANISH_NIF, REP_PASSPORT, POWER_OF_ATTORNEY, { ...ACTIVITY_PROOF, id: "intra_eu_activity", title: { es: "Prueba de la actividad intracomunitaria (ventas o compras con otros Estados de la UE)", en: "Proof of the intra-EU activity (sales or purchases with other EU Member States)" } }],
    note: null,
  },
};

export function checklistFor(type: CompanyType): TypeChecklist {
  return CHECKLISTS[type];
}

/** Todos los ids de documento posibles (los acepta la acción del panel). */
export const ALL_ITEM_IDS: readonly string[] = [...new Set(COMPANY_TYPES.flatMap((t) => CHECKLISTS[t].items.map((i) => i.id)))];

export type ItemStatus = "pending" | "received" | "not_applicable";
export const ITEM_STATUSES: readonly ItemStatus[] = ["pending", "received", "not_applicable"];
export const isItemStatus = (v: unknown): v is ItemStatus => typeof v === "string" && (ITEM_STATUSES as readonly string[]).includes(v);
