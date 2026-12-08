import type { PhaseId, PhaseStatus } from "@/lib/registration/phases";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Textos del seguimiento del alta de un encargo (D-093): fases, estados y avisos legales, en inglés (primer idioma, D-066) y español de
 * España. Solo datos, sin imports de servidor. Los textos de la LISTA de documentos están aparte (`src/server/registration/checklist-content.ts`,
 * solo servidor). El panel (en español) y el correo al cliente usan estos mismos nombres de fase.
 *
 * «Plazo legal»: solo donde una fuente oficial leída lo dice. Hoy, solo el ROI (art. 25.1 del Real Decreto 1065/2007: tres meses; sin
 * resolución, la asignación del número solicitado puede considerarse denegada). Pendiente de contrastar con el BOE consolidado
 * (docs/LEGAL-REVIEW.md). Para las demás fases NO se afirma ningún plazo: la AEAT no fija uno que hayamos podido verificar.
 */
export interface PhaseCopy {
  label: string;
  hint: string;
}

export interface TrackerCopy {
  metaTitle: string;
  back: string;
  title: (reference: string) => string;
  lead: string;
  notStarted: string;
  closed: string;
  phasesTitle: string;
  phasesLead: string;
  phases: Record<PhaseId, PhaseCopy>;
  status: Record<PhaseStatus, string>;
  current: string;
  onDate: (date: string) => string;
  noDate: string;
  teamNote: string;
  legalLabel: string;
  legalNotes: Partial<Record<PhaseId, { text: string; cite: string }>>;
  checklist: {
    title: string;
    lead: string;
    pickType: string;
    typeLabel: string;
    requirement: { mandatory: string; case: string };
    why: string;
    issuer: string;
    source: string;
    sourceToVerify: string;
    itemStatus: { pending: string; received: string; not_applicable: string };
    uploadVia: (category: string) => string;
    uploadLink: string;
    noUpload: string;
    pendingReview: string;
    summary: (received: number, total: number) => string;
  };
}

const EN: TrackerCopy = {
  metaTitle: "Registration progress",
  back: "Back to services",
  title: (r) => `Registration progress · ${r}`,
  lead: "Where your registration stands, step by step, and the documents we need. We update it as each step is completed and email you when a step changes.",
  notStarted: "We have not started tracking this engagement yet. When we do, each step will appear here.",
  closed: "This engagement is closed. The progress below is the last recorded state.",
  phasesTitle: "Progress",
  phasesLead: "Steps are completed in order. Some do not apply to every company.",
  phases: {
    documents_received: { label: "Documents received", hint: "We have the documents listed below that your case needs." },
    nif_provisional: { label: "Provisional tax ID", hint: "A provisional Spanish tax ID (NIF), while some documentation is still pending." },
    nif_definitive: { label: "Definitive tax ID", hint: "The definitive Spanish tax ID (NIF), once the documentation is complete." },
    vat_registration: { label: "VAT registration (form 036)", hint: "The census declaration (form 036) that registers the company for VAT in Spain." },
    roi_requested: { label: "ROI requested", hint: "Registration in the register of intra-EU operators (ROI) has been requested from the tax agency." },
    vies_active: { label: "Active in VIES", hint: "The Spanish VAT number validates in the EU VIES system. This update may not be immediate." },
    ready_for_stock: { label: "Ready to receive stock", hint: "The registrations needed to send stock to Spain are in place. We confirm it with you before you ship." },
  },
  status: { pending: "Pending", done: "Done", not_applicable: "Not applicable" },
  current: "Current step",
  onDate: (d) => `on ${d}`,
  noDate: "No date yet",
  teamNote: "Note from our team",
  legalLabel: "Legal deadline",
  legalNotes: {
    roi_requested: {
      text: "The tax agency has three months to resolve a request for the VAT number in the ROI. If it has not resolved within that time, the request may be treated as refused. We follow it up with you if that happens.",
      cite: "Article 25.1 of Royal Decree 1065/2007",
    },
  },
  checklist: {
    title: "Documents we need",
    lead: "The list depends on the type of company. “Mandatory” means the tax agency asks for it; “Depends on the case” means we ask for it in some situations and tell you if it applies to you.",
    pickType: "We will show your list of documents as soon as we confirm your type of company.",
    typeLabel: "Type of company",
    requirement: { mandatory: "Mandatory", case: "Depends on the case" },
    why: "Why we ask",
    issuer: "Who issues it",
    source: "Source",
    sourceToVerify: "being verified",
    itemStatus: { pending: "Pending", received: "Received", not_applicable: "Does not apply" },
    uploadVia: (c) => `Upload it in Documents, with the category “${c}”.`,
    uploadLink: "Go to Documents",
    noUpload: "Identity documents are not uploaded here. We tell you how to send them to us.",
    pendingReview: "Pending legal review",
    summary: (r, t) => `${r} of ${t} received`,
  },
};

const ES: TrackerCopy = {
  metaTitle: "Seguimiento del alta",
  back: "Volver a servicios",
  title: (r) => `Seguimiento del alta · ${r}`,
  lead: "En qué punto está tu alta, paso a paso, y los documentos que necesitamos. Lo actualizamos al completar cada paso y te escribimos cuando cambia.",
  notStarted: "Todavía no hemos empezado el seguimiento de este encargo. Cuando lo hagamos, cada paso aparecerá aquí.",
  closed: "Este encargo está cerrado. El avance de abajo es el último estado registrado.",
  phasesTitle: "Avance",
  phasesLead: "Los pasos se completan por orden. Algunos no aplican a todas las empresas.",
  phases: {
    documents_received: { label: "Documentos recibidos", hint: "Tenemos los documentos de la lista que tu caso necesita." },
    nif_provisional: { label: "NIF provisional", hint: "Un NIF español provisional, mientras falta alguna documentación." },
    nif_definitive: { label: "NIF definitivo", hint: "El NIF español definitivo, cuando la documentación está completa." },
    vat_registration: { label: "Alta en IVA (modelo 036)", hint: "La declaración censal (modelo 036) que da de alta a la empresa en el IVA en España." },
    roi_requested: { label: "ROI solicitado", hint: "Se ha pedido a la AEAT el alta en el Registro de operadores intracomunitarios (ROI)." },
    vies_active: { label: "Activo en VIES", hint: "El número de IVA español se valida en el sistema VIES de la UE. Esta actualización puede no ser inmediata." },
    ready_for_stock: { label: "Listo para recibir stock", hint: "Están hechos los registros necesarios para enviar stock a España. Lo confirmamos contigo antes de que envíes nada." },
  },
  status: { pending: "Pendiente", done: "Hecho", not_applicable: "No aplica" },
  current: "Paso actual",
  onDate: (d) => `el ${d}`,
  noDate: "Sin fecha todavía",
  teamNote: "Nota del equipo",
  legalLabel: "Plazo legal",
  legalNotes: {
    roi_requested: {
      text: "La AEAT tiene tres meses para resolver la solicitud del número de IVA en el ROI. Si pasa ese plazo sin resolución, la solicitud puede considerarse denegada. Si ocurre, lo vemos contigo.",
      cite: "Artículo 25.1 del Real Decreto 1065/2007",
    },
  },
  checklist: {
    title: "Documentos que necesitamos",
    lead: "La lista depende del tipo de empresa. «Obligatorio» significa que la AEAT lo pide; «Según el caso» significa que lo pedimos en algunas situaciones y te decimos si te toca.",
    pickType: "Te enseñaremos tu lista de documentos en cuanto confirmemos el tipo de empresa.",
    typeLabel: "Tipo de empresa",
    requirement: { mandatory: "Obligatorio", case: "Según el caso" },
    why: "Por qué lo pedimos",
    issuer: "Quién lo emite",
    source: "Fuente",
    sourceToVerify: "en comprobación",
    itemStatus: { pending: "Pendiente", received: "Recibido", not_applicable: "No aplica" },
    uploadVia: (c) => `Súbelo en Documentos, con la categoría «${c}».`,
    uploadLink: "Ir a Documentos",
    noUpload: "Los documentos de identidad no se suben aquí. Te decimos cómo enviárnoslos.",
    pendingReview: "Pendiente de revisión jurídica",
    summary: (r, t) => `${r} de ${t} recibidos`,
  },
};

export const trackerCopy = (lang: PlatformLang): TrackerCopy => (lang === "es" ? ES : EN);
/** Nombres de fase en español, para el panel (que está en español). */
export const PHASE_LABEL_ES: Record<PhaseId, string> = Object.fromEntries(Object.entries(ES.phases).map(([k, v]) => [k, v.label])) as Record<PhaseId, string>;
