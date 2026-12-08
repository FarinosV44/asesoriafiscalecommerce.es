import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Textos de `/app/servicios/` (unidad D9): encargos, solicitudes de servicio, conversaciones y los bloques de Inicio. Inglés (primer
 * idioma, D-066) y español de España. Solo datos, sin imports de servidor: los componentes de cliente lo importan directamente.
 *
 * Reglas de redacción (docs/LEGAL-MATRIX.md, CLAUDE.md): no se presenta nada como aceptado hasta que lo acepta el equipo; enviar una
 * solicitud no empieza el servicio ni cobra; nunca se promete representar sin mandato escrito; los importes van sin IVA. Sin
 * marcas de estado futuro, sin guiones largos, sin cifras ni clientes inventados.
 */
export type CaseStatus = "requested" | "quoted" | "accepted" | "in_progress" | "waiting_client" | "closed" | "cancelled";
export type EngagementStatus = "sent" | "accepted" | "active" | "suspended" | "ended" | "declined" | "cancelled";
export type CopyMode = "direct" | "collaborator" | "mixed";
export type CopyArea = "vat" | "oss" | "customs" | "epr" | "product" | "legal" | "refund";
export type FeeUnit = "month" | "quarter" | "year";

export interface ServicesCopy {
  metaTitle: string;
  overview: {
    title: string;
    lead: string;
    requestCta: string;
    notice: { paid: string; cancelled: string; error: string };
    engagements: {
      title: string;
      lead: string;
      empty: string;
      emptyHint: string;
      restricted: string;
      reference: string;
      status: Record<EngagementStatus, string>;
      statusHint: Record<EngagementStatus, string>;
      scope: string;
      countries: string;
      noCountries: string;
      how: string;
      mode: (mode: CopyMode, names: readonly string[]) => string;
      period: string;
      periodOpen: string;
      from: (d: string) => string;
      until: (d: string) => string;
      fee: string;
      feeValue: (amount: string, unit: FeeUnit) => string;
      payLink: string;
      trackerLink: string;
      appIncluded: string;
      letterSigned: (d: string) => string;
      letterPending: string;
    };
    requests: {
      title: string;
      lead: string;
      empty: string;
      emptyHint: string;
      status: Record<CaseStatus, string>;
      opened: (d: string) => string;
      updated: (d: string) => string;
      open: string;
      colleague: string;
      page: (n: number, total: number) => string;
      prev: string;
      next: string;
      pagination: string;
    };
    contact: { title: string; lead: string; empty: string; credential: string };
    /** Plan Empresa: el gestor de cuenta dedicado que asigna el equipo (D-081). */
    accountManager: { title: string; lead: string; pendingTitle: string; pending: string; credential: string; write: string; home: string };
  };
  request: {
    title: string;
    lead: string;
    back: string;
    noteLabel: string;
    noteHint: (max: number) => string;
    noteHintGeneral: string;
    submit: string;
    submitting: string;
    legend: string;
    legendHint: string;
    area: Record<CopyArea, string>;
    mode: Record<CopyMode, string>;
    prior: string;
    priceFixed: string;
    priceQuote: string;
    priceNote: string;
    general: { title: string; text: string };
    notEligible: string;
    viewerNotice: string;
    afterSubmit: string;
    selectFirst: string;
    errors: Record<"invalid" | "ineligible" | "forbidden" | "terms" | "rate" | "daily_limit" | "unavailable" | "bodyInvalid" | "bodyRequired", string>;
  };
  thread: {
    back: string;
    titleFallback: string;
    status: string;
    opened: (d: string) => string;
    messages: string;
    empty: string;
    you: string;
    team: string;
    /** Quien abrió la solicitud cuando ya no eres tú (expediente traspasado al owner). */
    requester: string;
    notice: string;
    /** Aviso de traspaso (CASE_TRANSFER_NOTE), en el idioma de la persona. */
    transferred: string;
    at: (d: string) => string;
    older: (n: number) => string;
    replyLabel: string;
    replyHint: (max: number) => string;
    send: string;
    sending: string;
    sent: string;
    created: string;
    closed: string;
    waiting: string;
    errors: Record<"invalid" | "forbidden" | "not_found" | "closed" | "terms" | "rate" | "unavailable", string>;
  };
  home: {
    tasksTitle: string;
    tasksEmpty: string;
    tasksEmptyHint: string;
    engagementsTitle: string;
    engagementsEmpty: string;
    engagementsEmptyHint: string;
    engagementsRestricted: string;
    viewServices: string;
    requestService: string;
    openTask: string;
    taskWaiting: (title: string) => string;
    taskWaitingHint: string;
    taskProposed: (ref: string) => string;
    taskProposedHint: string;
    taskEnding: (ref: string, date: string) => string;
    taskEndingHint: string;
    taskProfile: string;
    taskProfileHint: string;
    moreEngagements: (n: number) => string;
    unavailable: string;
  };
  scopes: Record<string, string>;
}

const SCOPES_EN: Record<string, string> = {
  "vat-registration": "VAT registration",
  "vat-returns": "VAT returns",
  "fiscal-representation": "Tax representation",
  "oss-registration": "OSS registration",
  "oss-returns": "OSS returns",
  "ioss-registration": "IOSS registration",
  "ioss-returns": "IOSS returns",
  "roi-registration": "Intra-EU operator registration (ROI)",
  "ec-sales-list": "Recapitulative statement",
  intrastat: "Intrastat",
  eori: "EORI",
  "epr-packaging": "Packaging EPR",
  "epr-authorised-rep": "EPR authorised representative",
  "epr-returns": "EPR returns",
  "weee-registration": "Electrical equipment registration",
  "batteries-registration": "Battery registration",
  "textiles-registration": "Textile registration",
  "lucid-assistance": "LUCID assistance",
  "gpsr-advice": "Product safety advice",
  "gpsr-responsible-person": "Product safety responsible person",
  "labelling-review": "Labelling review",
  legal: "Legal advice",
  "tax-audit-defence": "Tax inspection defence",
  "refund-360": "Foreign VAT refund",
  "marketplace-dispute": "Marketplace dispute",
  other: "Other",
};
const SCOPES_ES: Record<string, string> = {
  "vat-registration": "Alta en IVA",
  "vat-returns": "Declaraciones de IVA",
  "fiscal-representation": "Representación fiscal",
  "oss-registration": "Alta en OSS",
  "oss-returns": "Declaraciones OSS",
  "ioss-registration": "Alta en IOSS",
  "ioss-returns": "Declaraciones IOSS",
  "roi-registration": "Alta en el ROI",
  "ec-sales-list": "Modelo 349",
  intrastat: "Intrastat",
  eori: "EORI",
  "epr-packaging": "EPR de envases",
  "epr-authorised-rep": "Representante autorizado EPR",
  "epr-returns": "Declaraciones EPR",
  "weee-registration": "Registro de aparatos eléctricos",
  "batteries-registration": "Registro de pilas y baterías",
  "textiles-registration": "Registro textil",
  "lucid-assistance": "Asistencia con LUCID",
  "gpsr-advice": "Asesoramiento de seguridad de productos",
  "gpsr-responsible-person": "Persona responsable de seguridad de productos",
  "labelling-review": "Revisión de etiquetado",
  legal: "Asesoramiento jurídico",
  "tax-audit-defence": "Defensa en una inspección",
  "refund-360": "Devolución de IVA extranjero",
  "marketplace-dispute": "Reclamación con un marketplace",
  other: "Otro",
};

const en: ServicesCopy = {
  metaTitle: "Services and engagements",
  overview: {
    title: "Services and engagements",
    lead: "What you have asked ECC for, your engagements with us and the conversation on each request.",
    requestCta: "Request a service",
    notice: {
      paid: "If your payment went through, it appears here once we have confirmed it. Paying does not start the service: it is subject to us accepting the engagement, and if we do not accept it you are refunded in full.",
      cancelled: "The payment was cancelled and nothing was charged.",
      error: "We could not start that payment. Nothing was charged. Please try again or write to us in the conversation of your request.",
    },
    engagements: {
      title: "Your engagements",
      lead: "Engagements are the agreed scope of our work for this company. An engagement is only in force once we have accepted it and the requirements for its scope are met.",
      empty: "You have no engagements with ECC yet.",
      emptyHint: "When we agree a scope of work with you it appears here, with its status and what it includes.",
      restricted: "Engagements are visible to the owners and admins of the company.",
      reference: "Reference",
      status: { sent: "Proposed", accepted: "Accepted", active: "Active", suspended: "Suspended", ended: "Ended", declined: "Declined", cancelled: "Cancelled" },
      statusHint: {
        sent: "Proposed by us. It is not in force yet.",
        accepted: "Accepted. It starts on the date shown.",
        active: "In force.",
        suspended: "Paused. Ask us in a conversation if you are unsure why.",
        ended: "Finished.",
        declined: "We did not take this engagement on.",
        cancelled: "Withdrawn before it started.",
      },
      scope: "Scope",
      countries: "Countries",
      noCountries: "Not limited to specific countries",
      how: "Provided",
      mode: (mode, names) =>
        mode === "direct"
          ? "Directly by ECC"
          : mode === "collaborator"
            ? `With ${names.join(", ")}`
            : `By ECC and with ${names.join(", ")}`,
      period: "Period",
      periodOpen: "No end date set",
      from: (d) => `From ${d}`,
      until: (d) => `until ${d}`,
      fee: "Recurring fee",
      feeValue: (amount, unit) => `${amount} per ${unit === "month" ? "month" : unit === "quarter" ? "quarter" : "year"}, excluding VAT`,
      payLink: "Open payment link",
      trackerLink: "Registration progress and documents",
      appIncluded: "Includes the Control plan while the engagement is active.",
      letterSigned: (d) => `Engagement letter signed on ${d}`,
      letterPending: "Engagement letter not signed yet",
    },
    requests: {
      title: "Your requests",
      lead: "Each request is a conversation with our team. We reply here and by email.",
      empty: "You have not requested anything yet.",
      emptyHint: "Pick a service and tell us about your case. Sending a request is free and does not commit you to anything.",
      status: { requested: "Received", quoted: "Quote sent", accepted: "Accepted", in_progress: "In progress", waiting_client: "Waiting for you", closed: "Closed", cancelled: "Cancelled" },
      opened: (d) => `Opened ${d}`,
      updated: (d) => `Updated ${d}`,
      open: "Open conversation",
      colleague: "Opened by a colleague. Only the person who opened a request can read its messages.",
      page: (n, total) => `Page ${n} of ${total}`,
      prev: "Newer",
      next: "Older",
      pagination: "Requests pages",
    },
    contact: {
      title: "Your contact",
      lead: "The professional assigned to your open requests.",
      empty: "No professional is assigned yet. We will tell you in your request when someone is.",
      credential: "Verified credential",
    },
    accountManager: {
      title: "Your account manager",
      lead: "Your dedicated contact at European Commerce Compliance, included in the Empresa plan.",
      pendingTitle: "Your account manager will be assigned within one business day",
      pending: "We will show you here who it is. In the meantime you can send us a request and we will answer it.",
      credential: "Verified credential",
      write: "Send a request",
      home: "Account manager",
    },
  },
  request: {
    title: "Request a service",
    lead: "Choose what you need for this company and tell us about your case. We review every request before anything starts.",
    back: "Services and engagements",
    noteLabel: "Tell us about your case",
    noteHint: (max) => `Optional for a listed service. No identity documents or your customers' data. Up to ${max} characters.`,
    noteHintGeneral: "Required for a general request: say what you need.",
    submit: "Send request",
    submitting: "Sending…",
    legend: "Service",
    legendHint: "Prices exclude VAT, official fees, collective scheme contributions and third-party costs.",
    area: { vat: "VAT", oss: "OSS and IOSS", customs: "Intra-EU and imports", epr: "EPR registrations", product: "Product compliance", legal: "Legal", refund: "VAT refunds" },
    mode: { direct: "Provided directly by ECC", collaborator: "Provided with a collaborator we name in the quote", mixed: "Provided by ECC, with a named collaborator where the case needs one" },
    prior: "Subject to acceptance of the engagement: we study your case, check identity and conflicts and agree a written mandate before starting. We do not act in your name before then.",
    priceFixed: "Fixed price",
    priceQuote: "Quote after review",
    priceNote: "Published fee",
    general: { title: "Something else or not sure", text: "Tell us what you need and we will say whether and how we can help." },
    notEligible: "Not available for this company",
    viewerNotice: "You can read this company's requests but only members, admins and owners can send one.",
    afterSubmit: "Sending a request costs nothing and does not start any service. We tell you in the conversation whether we can take it on and how. If we can, we send you an offer to review: nothing is accepted until we confirm it.",
    selectFirst: "Choose a service to continue.",
    errors: {
      invalid: "We could not read that service. Choose one from the list.",
      ineligible: "That service is not available for this company.",
      forbidden: "Your role in this company cannot send requests.",
      terms: "You need to accept the current terms before sending a request.",
      rate: "Too many requests in a short time. Please wait a moment.",
      daily_limit: "You have reached today's limit of requests. Please write in an existing conversation or try again tomorrow.",
      unavailable: "We could not send your request. Nothing was saved. Please try again.",
      bodyInvalid: "Remove special characters from the text, or shorten it.",
      bodyRequired: "Tell us what you need.",
    },
  },
  thread: {
    back: "Services and engagements",
    titleFallback: "Request",
    status: "Status",
    opened: (d) => `Opened ${d}`,
    messages: "Messages",
    empty: "There are no messages yet.",
    you: "You",
    team: "ECC team",
    requester: "Original requester",
    notice: "Notice",
    transferred: "This request was moved to the company owner because the person who opened it is no longer part of the company.",
    at: (d) => d,
    older: (n) => `${n} older messages are not shown.`,
    replyLabel: "Your message",
    replyHint: (max) => `Plain text, up to ${max} characters. Do not send identity documents here.`,
    send: "Send message",
    sending: "Sending…",
    sent: "Message sent.",
    created: "Your request has been sent. We reply here and by email. Nothing starts until we confirm it.",
    closed: "This request is closed. If you need something else, open a new request.",
    waiting: "We are waiting for your reply.",
    errors: {
      invalid: "Write a message of up to the allowed length, without special characters.",
      forbidden: "You cannot write in this conversation.",
      not_found: "We could not find that request.",
      closed: "This request is closed.",
      terms: "You need to accept the current terms before writing.",
      rate: "Too many messages in a short time. Please wait a moment.",
      unavailable: "We could not send your message. Please try again.",
    },
  },
  home: {
    tasksTitle: "Tasks",
    tasksEmpty: "Nothing needs your attention.",
    tasksEmptyHint: "Anything we are waiting for from you appears here.",
    engagementsTitle: "Your engagements",
    engagementsEmpty: "No engagements with ECC yet.",
    engagementsEmptyHint: "Request a service and, if we take it on, the engagement appears here.",
    engagementsRestricted: "Engagements are visible to the owners and admins of the company.",
    viewServices: "See all services",
    requestService: "Request a service",
    openTask: "Open",
    taskWaiting: (title) => `Reply to ECC in your request “${title}”`,
    taskWaitingHint: "We are waiting for your answer in this request.",
    taskProposed: (ref) => `Review the proposed engagement ${ref}`,
    taskProposedHint: "It is not in force until it is accepted.",
    taskEnding: (ref, date) => `Engagement ${ref} ends on ${date}`,
    taskEndingHint: "Talk to us if you want to continue.",
    taskProfile: "Tell us where and how you sell",
    taskProfileHint: "Your compliance profile is empty, so we cannot show what applies to you.",
    moreEngagements: (n) => `and ${n} more`,
    unavailable: "We could not load your tasks and engagements. Reload the page to try again.",
  },
  scopes: SCOPES_EN,
};

const es: ServicesCopy = {
  metaTitle: "Servicios y encargos",
  overview: {
    title: "Servicios y encargos",
    lead: "Lo que has pedido a ECC, tus encargos con nosotros y la conversación de cada solicitud.",
    requestCta: "Pedir un servicio",
    notice: {
      paid: "Si el pago se ha completado, aparecerá aquí cuando lo confirmemos. Pagar no empieza el servicio: queda sujeto a la aceptación del encargo y, si no lo aceptamos, te devolvemos el importe íntegro.",
      cancelled: "El pago se ha cancelado y no se ha cobrado nada.",
      error: "No hemos podido iniciar ese pago. No se ha cobrado nada. Vuelve a intentarlo o escríbenos en la conversación de tu solicitud.",
    },
    engagements: {
      title: "Tus encargos",
      lead: "Los encargos son el alcance acordado de nuestro trabajo para esta empresa. Un encargo solo está en vigor cuando lo hemos aceptado y se cumplen los requisitos de su alcance.",
      empty: "Todavía no tienes encargos con ECC.",
      emptyHint: "Cuando acordemos contigo un alcance de trabajo aparecerá aquí, con su estado y lo que incluye.",
      restricted: "Los encargos los ven los propietarios y administradores de la empresa.",
      reference: "Referencia",
      status: { sent: "Propuesto", accepted: "Aceptado", active: "En vigor", suspended: "Suspendido", ended: "Terminado", declined: "Rechazado", cancelled: "Cancelado" },
      statusHint: {
        sent: "Propuesto por nosotros. Todavía no está en vigor.",
        accepted: "Aceptado. Empieza en la fecha indicada.",
        active: "En vigor.",
        suspended: "En pausa. Pregúntanos en una conversación si no sabes el motivo.",
        ended: "Terminado.",
        declined: "No hemos asumido este encargo.",
        cancelled: "Retirado antes de empezar.",
      },
      scope: "Alcance",
      countries: "Países",
      noCountries: "Sin limitar a países concretos",
      how: "Cómo se presta",
      mode: (mode, names) =>
        mode === "direct" ? "Directamente por ECC" : mode === "collaborator" ? `Con ${names.join(", ")}` : `Por ECC y con ${names.join(", ")}`,
      period: "Periodo",
      periodOpen: "Sin fecha de fin",
      from: (d) => `Desde el ${d}`,
      until: (d) => `hasta el ${d}`,
      fee: "Cuota recurrente",
      feeValue: (amount, unit) => `${amount} al ${unit === "month" ? "mes" : unit === "quarter" ? "trimestre" : "año"}, sin IVA`,
      payLink: "Abrir enlace de pago",
      trackerLink: "Seguimiento del alta y documentos",
      appIncluded: "Incluye el plan Control mientras el encargo esté en vigor.",
      letterSigned: (d) => `Hoja de encargo firmada el ${d}`,
      letterPending: "Hoja de encargo sin firmar todavía",
    },
    requests: {
      title: "Tus solicitudes",
      lead: "Cada solicitud es una conversación con nuestro equipo. Respondemos aquí y por correo.",
      empty: "Todavía no has pedido nada.",
      emptyHint: "Elige un servicio y cuéntanos tu caso. Enviar una solicitud es gratis y no te compromete a nada.",
      status: { requested: "Recibida", quoted: "Presupuesto enviado", accepted: "Aceptada", in_progress: "En curso", waiting_client: "Esperando tu respuesta", closed: "Cerrada", cancelled: "Cancelada" },
      opened: (d) => `Abierta el ${d}`,
      updated: (d) => `Actualizada el ${d}`,
      open: "Abrir conversación",
      colleague: "La abrió un compañero. Solo quien abre una solicitud puede leer sus mensajes.",
      page: (n, total) => `Página ${n} de ${total}`,
      prev: "Más recientes",
      next: "Más antiguas",
      pagination: "Páginas de solicitudes",
    },
    contact: {
      title: "Tu contacto",
      lead: "El profesional asignado a tus solicitudes abiertas.",
      empty: "Todavía no hay ningún profesional asignado. Te lo diremos en tu solicitud cuando lo haya.",
      credential: "Credencial verificada",
    },
    accountManager: {
      title: "Tu gestor de cuenta",
      lead: "Tu interlocutor dedicado en European Commerce Compliance, incluido en el plan Empresa.",
      pendingTitle: "Te asignaremos tu gestor de cuenta en un día laborable",
      pending: "Te mostraremos aquí quién es. Mientras tanto, puedes enviarnos una solicitud y la atenderemos.",
      credential: "Credencial verificada",
      write: "Enviar una solicitud",
      home: "Gestor de cuenta",
    },
  },
  request: {
    title: "Pedir un servicio",
    lead: "Elige lo que necesitas para esta empresa y cuéntanos tu caso. Revisamos cada solicitud antes de empezar nada.",
    back: "Servicios y encargos",
    noteLabel: "Cuéntanos tu caso",
    noteHint: (max) => `Opcional si eliges un servicio de la lista. Sin documentos de identidad ni datos de tus clientes. Hasta ${max} caracteres.`,
    noteHintGeneral: "Obligatorio en una consulta general: cuéntanos qué necesitas.",
    submit: "Enviar solicitud",
    submitting: "Enviando…",
    legend: "Servicio",
    legendHint: "Los importes no incluyen IVA, tasas oficiales, contribuciones a sistemas colectivos ni costes de terceros.",
    area: { vat: "IVA", oss: "OSS e IOSS", customs: "Intracomunitario e importaciones", epr: "Registros EPR", product: "Cumplimiento de producto", legal: "Jurídico", refund: "Devoluciones de IVA" },
    mode: { direct: "Lo presta ECC directamente", collaborator: "Se presta con un colaborador que nombramos en el presupuesto", mixed: "Lo presta ECC, con un colaborador nombrado cuando el caso lo necesita" },
    prior: "Sujeto a la aceptación del encargo: estudiamos tu caso, comprobamos identidad y conflictos y acordamos un mandato por escrito antes de empezar. Hasta entonces no actuamos en tu nombre.",
    priceFixed: "Precio cerrado",
    priceQuote: "Presupuesto tras revisar",
    priceNote: "Honorario publicado",
    general: { title: "Otra cosa o no lo tengo claro", text: "Cuéntanos qué necesitas y te diremos si podemos ayudarte y cómo." },
    notEligible: "No disponible para esta empresa",
    viewerNotice: "Puedes leer las solicitudes de esta empresa, pero solo los miembros, administradores y propietarios pueden enviar una.",
    afterSubmit: "Enviar una solicitud no cuesta nada ni empieza ningún servicio. En la conversación te decimos si podemos asumirla y cómo. Si podemos, te enviamos una oferta para que la revises: nada queda aceptado hasta que lo confirmemos.",
    selectFirst: "Elige un servicio para continuar.",
    errors: {
      invalid: "No hemos entendido ese servicio. Elige uno de la lista.",
      ineligible: "Ese servicio no está disponible para esta empresa.",
      forbidden: "Tu rol en esta empresa no permite enviar solicitudes.",
      terms: "Tienes que aceptar las condiciones vigentes antes de enviar una solicitud.",
      rate: "Demasiadas solicitudes en poco tiempo. Espera un momento.",
      daily_limit: "Has llegado al límite de solicitudes de hoy. Escribe en una conversación abierta o vuelve a intentarlo mañana.",
      unavailable: "No hemos podido enviar tu solicitud. No se ha guardado nada. Vuelve a intentarlo.",
      bodyInvalid: "Quita los caracteres especiales del texto o acórtalo.",
      bodyRequired: "Cuéntanos qué necesitas.",
    },
  },
  thread: {
    back: "Servicios y encargos",
    titleFallback: "Solicitud",
    status: "Estado",
    opened: (d) => `Abierta el ${d}`,
    messages: "Mensajes",
    empty: "Todavía no hay mensajes.",
    you: "Tú",
    team: "Equipo de ECC",
    requester: "Quien abrió la solicitud",
    notice: "Aviso",
    transferred: "Este expediente ha pasado al propietario de la empresa porque quien lo abrió ya no forma parte de ella.",
    at: (d) => d,
    older: (n) => `No se muestran ${n} mensajes anteriores.`,
    replyLabel: "Tu mensaje",
    replyHint: (max) => `Texto sin formato, hasta ${max} caracteres. No envíes documentos de identidad por aquí.`,
    send: "Enviar mensaje",
    sending: "Enviando…",
    sent: "Mensaje enviado.",
    created: "Tu solicitud se ha enviado. Respondemos aquí y por correo. Nada empieza hasta que lo confirmemos.",
    closed: "Esta solicitud está cerrada. Si necesitas otra cosa, abre una solicitud nueva.",
    waiting: "Estamos esperando tu respuesta.",
    errors: {
      invalid: "Escribe un mensaje dentro del límite de longitud y sin caracteres especiales.",
      forbidden: "No puedes escribir en esta conversación.",
      not_found: "No hemos encontrado esa solicitud.",
      closed: "Esta solicitud está cerrada.",
      terms: "Tienes que aceptar las condiciones vigentes antes de escribir.",
      rate: "Demasiados mensajes en poco tiempo. Espera un momento.",
      unavailable: "No hemos podido enviar tu mensaje. Vuelve a intentarlo.",
    },
  },
  home: {
    tasksTitle: "Tareas",
    tasksEmpty: "Nada requiere tu atención.",
    tasksEmptyHint: "Aquí aparece lo que esperamos de ti.",
    engagementsTitle: "Tus encargos",
    engagementsEmpty: "Todavía no hay encargos con ECC.",
    engagementsEmptyHint: "Pide un servicio y, si lo asumimos, el encargo aparecerá aquí.",
    engagementsRestricted: "Los encargos los ven los propietarios y administradores de la empresa.",
    viewServices: "Ver los servicios",
    requestService: "Pedir un servicio",
    openTask: "Abrir",
    taskWaiting: (title) => `Responde a ECC en tu solicitud «${title}»`,
    taskWaitingHint: "Estamos esperando tu respuesta en esta solicitud.",
    taskProposed: (ref) => `Revisa el encargo propuesto ${ref}`,
    taskProposedHint: "No está en vigor hasta que se acepte.",
    taskEnding: (ref, date) => `El encargo ${ref} termina el ${date}`,
    taskEndingHint: "Habla con nosotros si quieres continuar.",
    taskProfile: "Cuéntanos dónde y cómo vendes",
    taskProfileHint: "Tu perfil de cumplimiento está vacío y no podemos mostrar lo que te aplica.",
    moreEngagements: (n) => `y ${n} más`,
    unavailable: "No hemos podido cargar tus tareas y encargos. Recarga la página para intentarlo de nuevo.",
  },
  scopes: SCOPES_ES,
};

const BY_LANG: Record<PlatformLang, ServicesCopy> = { en, es };
export const servicesCopy = (lang: PlatformLang): ServicesCopy => BY_LANG[lang];
