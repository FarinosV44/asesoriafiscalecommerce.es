import type { RegistrationErrorCode } from "@/lib/app/registration-input";
import type { RequirementStateKey } from "@/server/app/status-core";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Textos de «Países y registros» (`/app/paises/` y `/app/paises/[pais]/`, unidad D5): inglés natural primero (D-066) y español de
 * España. Solo datos y funciones puras, sin imports de servidor: los componentes de cliente (formulario) pueden importarlo. Las
 * etiquetas de tipos, flujos y estados de registro salen de `src/rules/registrations.ts`; las de países, de `src/rules/countries.ts`.
 */
export interface RegistrationsCopy {
  meta: { title: string; detailTitle: (country: string) => string };
  page: {
    title: string;
    lead: string;
    add: string;
    removed: string;
    readOnly: string;
    back: string;
    allCountries: string;
    filterLabel: string;
    filterAll: string;
    filterApply: string;
    filterClear: string;
    filterNone: (country: string) => string;
    pagination: { label: string; previous: string; next: string; range: (from: number, to: number, total: number) => string };
  };
  obligations: {
    title: string;
    lead: string;
    leadNoProfile: string;
    profileCta: string;
    none: string;
    level: { identified: string; possible: string; review: string; not_applicable: string };
    state: Record<RequirementStateKey, string>;
    addThis: string;
    representative: string;
    columns: { requirement: string; country: string; level: string; state: string; action: string };
    caption: string;
  };
  table: {
    caption: string;
    columns: { country: string; registration: string; identifier: string; status: string; dates: string; managedBy: string; representative: string; actions: string };
    noIdentifier: string;
    dates: { requested: string; granted: string; validUntil: string; deregistered: string };
    expired: string;
    managedBy: { client: string; third_party: (name: string) => string; ecc: string; ecc_collaborator: (name: string) => string };
    representative: { none: string; ecc: string; ecc_collaborator: (name: string) => string; third_party: (name: string) => string };
    editButton: string;
    edit: (label: string) => string;
    remove: (label: string) => string;
    locked: string;
    lockedHelp: string;
    notRequiredReason: (reason: string) => string;
  };
  empty: { title: string; text: string; filtered: string };
  form: {
    addTitle: string;
    editTitle: string;
    lead: string;
    country: string;
    countryPlaceholder: string;
    kind: string;
    kindPlaceholder: string;
    stream: string;
    streamPlaceholder: string;
    identifier: string;
    identifierHint: string;
    status: string;
    notRequiredReason: string;
    notRequiredReasonHint: string;
    requestedOn: string;
    grantedOn: string;
    validUntil: string;
    deregisteredOn: string;
    datesHint: string;
    managedBy: string;
    managedByOptions: { client: string; third_party: string };
    managedByName: string;
    representative: string;
    representativeOptions: { none: string; third_party: string };
    representativeName: string;
    eccNote: string;
    notes: string;
    notesHint: string;
    save: string;
    saving: string;
    saved: string;
    cancel: string;
    euOnlyHint: string;
  };
  remove: { button: string; ask: string; confirm: string; cancel: string; removing: string };
  errors: Record<RegistrationErrorCode, string>;
  server: { notFound: string; forbidden: string; notEditable: string; duplicate: string; limit: string; hasDocuments: string };
  detail: {
    status: string;
    reasons: string;
    noReasons: string;
    requirements: string;
    registrations: string;
    noRegistrations: string;
    deadlines: string;
    noDeadlines: string;
    notTracked: string;
    daysLeft: (n: number) => string;
    registrationsLead: string;
    manage: string;
  };
}

const en: RegistrationsCopy = {
  meta: { title: "Countries and registrations", detailTitle: (c) => `${c}: status and registrations` },
  page: {
    title: "Countries and registrations",
    lead: "Your VAT numbers, OSS and IOSS, EORI, EPR numbers and EU responsible persons, country by country: their status and who handles them.",
    add: "Add a registration",
    removed: "Registration deleted.",
    readOnly: "You can view this company's registrations but not change them. Ask an owner or admin if something needs updating.",
    back: "All countries",
    allCountries: "Countries and registrations",
    filterLabel: "Country",
    filterAll: "All countries",
    filterApply: "Filter",
    filterClear: "Clear filter",
    filterNone: (c) => `No registrations in ${c}.`,
    pagination: { label: "Registrations pages", previous: "Previous", next: "Next", range: (a, b, t) => `${a} to ${b} of ${t}` },
  },
  obligations: {
    title: "What your answers point to",
    lead: "Registrations your answers suggest you may need, with where each one stands. It is an estimate based on the data you entered, not a legal opinion. Add the ones you have or plan to apply for: the form comes pre-filled.",
    leadNoProfile: "Complete your company profile and we will show the registrations your answers point to, country by country.",
    profileCta: "Complete the profile",
    none: "Your answers do not point to any registration to track here.",
    level: { identified: "Applies according to your data", possible: "May apply", review: "Needs professional review", not_applicable: "Does not apply" },
    state: {
      covered: "Covered",
      covered_by_vat: "Covered by the VAT number on your company record",
      not_required: "Marked by you as not required",
      missing: "No registration yet",
      planned: "Planned, not applied for yet",
      pending: "Applied for or in progress",
      suspended: "Registration suspended",
      deregistered: "Registration deregistered",
      expired: "The registration validity has expired",
      representative_missing: "Registered, but no representative",
    },
    addThis: "Add",
    representative: "Needs a representative",
    columns: { requirement: "Registration", country: "Country", level: "According to your data", state: "Where it stands", action: "Action" },
    caption: "Registrations your answers point to",
  },
  table: {
    caption: "Your registrations",
    columns: { country: "Country", registration: "Registration", identifier: "Number", status: "Status", dates: "Dates", managedBy: "Handled by", representative: "Representative", actions: "Actions" },
    noIdentifier: "Not entered",
    dates: { requested: "Applied", granted: "Granted", validUntil: "Valid until", deregistered: "Deregistered" },
    expired: "Validity expired",
    managedBy: { client: "You", third_party: (n) => n, ecc: "ECC", ecc_collaborator: (n) => (n ? `ECC, through ${n}` : "ECC, through a named collaborator") },
    representative: { none: "None", ecc: "ECC", ecc_collaborator: (n) => (n ? `ECC, through ${n}` : "ECC, through a named collaborator"), third_party: (n) => n },
    editButton: "Edit",
    edit: (l) => `Edit ${l}`,
    remove: (l) => `Delete ${l}`,
    locked: "Handled by ECC",
    lockedHelp: "You can see this registration but not change it: ECC keeps it up to date under your engagement.",
    notRequiredReason: (r) => `Your reason: ${r}`,
  },
  empty: {
    title: "No registrations yet",
    text: "Add the registrations you already have, or the ones you plan to apply for. The status by country on Home is calculated from them.",
    filtered: "No registrations match this filter.",
  },
  form: {
    addTitle: "Add a registration",
    editTitle: "Edit registration",
    lead: "Only what you know today is needed: country, type and where it stands. You can complete the rest later.",
    country: "Country",
    countryPlaceholder: "Choose a country",
    kind: "Type of registration",
    kindPlaceholder: "Choose a type",
    stream: "Product stream (EPR)",
    streamPlaceholder: "Choose a stream",
    identifier: "Number or identifier",
    identifierHint: "As issued by the authority or scheme: VAT number, OSS or IOSS number, EORI, producer number. Optional.",
    status: "Status",
    notRequiredReason: "Why it is not required",
    notRequiredReasonHint: "A short note for your own records. It does not change any calculation by itself.",
    requestedOn: "Applied on",
    grantedOn: "Granted on",
    validUntil: "Valid until",
    deregisteredOn: "Deregistered on",
    datesHint: "Optional. Dates are used for the status and the deadlines we can calculate.",
    managedBy: "Who handles it",
    managedByOptions: { client: "You or your team", third_party: "Another provider" },
    managedByName: "Provider name",
    representative: "Representative",
    representativeOptions: { none: "None", third_party: "Another provider" },
    representativeName: "Representative name",
    eccNote: "Registrations that ECC handles or represents are created by us under an engagement, so they cannot be added here.",
    notes: "Notes",
    notesHint: "For you and your team. Do not include passwords, identity documents or your customers' personal data.",
    save: "Save registration",
    saving: "Saving…",
    saved: "Registration saved.",
    cancel: "Cancel",
    euOnlyHint: "OSS and IOSS are identified in an EU Member State, so only EU countries are listed.",
  },
  remove: { button: "Delete", ask: "Delete this registration?", confirm: "Yes, delete", cancel: "Keep it", removing: "Deleting…" },
  errors: {
    country_invalid: "Choose a country from the list.",
    country_eu_only: "OSS and IOSS are identified in an EU Member State. Choose an EU country.",
    kind_invalid: "Choose a type of registration.",
    stream_invalid: "Choose a product stream from the list.",
    stream_required: "Choose the product stream for an EPR registration.",
    identifier_length: "The number is too long: 64 characters at most.",
    identifier_characters: "The number has characters that are not allowed. Use letters, digits, spaces and common separators on one line.",
    status_invalid: "Choose a status from the list.",
    reason_required: "Say briefly why this registration is not required.",
    reason_length: "The reason is too long: 300 characters at most.",
    text_characters: "The text has characters that are not allowed. Use plain text.",
    date_invalid: "Enter a valid date.",
    dates_order: "The grant date cannot be earlier than the application date.",
    managed_by_invalid: "Choose who handles this registration.",
    managed_name_required: "Enter the name of the provider that handles it.",
    managed_name_length: "The provider name is too long: 120 characters at most.",
    name_reserved: "That name belongs to our firm. Registrations we handle or represent are created by us under an engagement.",
    name_characters: "The name has characters that are not allowed. Use plain text on one line.",
    representative_invalid: "Choose a representative option.",
    representative_name_required: "Enter the name of the representative.",
    representative_name_length: "The representative name is too long: 160 characters at most.",
    notes_length: "The notes are too long: 1,000 characters at most.",
  },
  server: {
    notFound: "We could not find that company or registration.",
    forbidden: "You do not have permission to change this company's registrations.",
    notEditable: "This registration is handled by ECC, or it no longer exists, so it cannot be changed here.",
    duplicate: "You already have this registration for that country. Edit the existing one instead.",
    limit: "This company has reached the maximum number of registrations (200).",
    hasDocuments: "This registration has documents that ECC uploaded or that are kept as evidence, so it cannot be deleted here. Contact us if it must be removed.",
  },
  detail: {
    status: "Status",
    reasons: "Why",
    noReasons: "Nothing to flag in this country according to your data.",
    requirements: "Registrations your answers point to",
    registrations: "Registrations in this country",
    noRegistrations: "No registrations in this country yet.",
    deadlines: "Deadlines in the next 45 days",
    noDeadlines: "No deadlines in the next 45 days.",
    notTracked: "We do not track this country in the status. You can still keep your registrations here.",
    daysLeft: (n) => (n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`),
    registrationsLead: "Edit or delete them here. New ones are added from the main screen.",
    manage: "Manage registrations",
  },
};

const es: RegistrationsCopy = {
  meta: { title: "Países y registros", detailTitle: (c) => `${c}: estado y registros` },
  page: {
    title: "Países y registros",
    lead: "Tus números de IVA, la OSS y la IOSS, el EORI, los números EPR y las personas responsables en la UE, país por país: su estado y quién los lleva.",
    add: "Añadir un registro",
    removed: "Registro borrado.",
    readOnly: "Puedes ver los registros de esta empresa, pero no cambiarlos. Pide a un titular o administrador que los actualice.",
    back: "Todos los países",
    allCountries: "Países y registros",
    filterLabel: "País",
    filterAll: "Todos los países",
    filterApply: "Filtrar",
    filterClear: "Quitar el filtro",
    filterNone: (c) => `No hay registros en ${c}.`,
    pagination: { label: "Páginas de registros", previous: "Anterior", next: "Siguiente", range: (a, b, t) => `${a} a ${b} de ${t}` },
  },
  obligations: {
    title: "Lo que indican tus respuestas",
    lead: "Registros que, según tus respuestas, puede que necesites, con la situación de cada uno. Es una estimación con los datos que has introducido, no un dictamen. Añade los que tengas o vayas a solicitar: el formulario sale rellenado.",
    leadNoProfile: "Completa el perfil de la empresa y te mostraremos, país por país, los registros que indican tus respuestas.",
    profileCta: "Completar el perfil",
    none: "Tus respuestas no indican ningún registro que seguir aquí.",
    level: { identified: "Aplica según tus datos", possible: "Puede aplicar", review: "Requiere revisión profesional", not_applicable: "No aplica" },
    state: {
      covered: "Cubierto",
      covered_by_vat: "Cubierto por el NIF-IVA de la ficha de la empresa",
      not_required: "Marcado por ti como no necesario",
      missing: "Aún sin registro",
      planned: "Previsto, aún sin solicitar",
      pending: "Solicitado o en trámite",
      suspended: "Registro suspendido",
      deregistered: "Registro dado de baja",
      expired: "La validez del registro ha vencido",
      representative_missing: "Registrado, pero sin representante",
    },
    addThis: "Añadir",
    representative: "Necesita representante",
    columns: { requirement: "Registro", country: "País", level: "Según tus datos", state: "Situación", action: "Acción" },
    caption: "Registros que indican tus respuestas",
  },
  table: {
    caption: "Tus registros",
    columns: { country: "País", registration: "Registro", identifier: "Número", status: "Estado", dates: "Fechas", managedBy: "Quién lo lleva", representative: "Representante", actions: "Acciones" },
    noIdentifier: "Sin introducir",
    dates: { requested: "Solicitado", granted: "Concedido", validUntil: "Válido hasta", deregistered: "Baja" },
    expired: "Validez vencida",
    managedBy: { client: "Tú", third_party: (n) => n, ecc: "ECC", ecc_collaborator: (n) => (n ? `ECC, con ${n}` : "ECC, con un colaborador nombrado") },
    representative: { none: "Ninguno", ecc: "ECC", ecc_collaborator: (n) => (n ? `ECC, con ${n}` : "ECC, con un colaborador nombrado"), third_party: (n) => n },
    editButton: "Editar",
    edit: (l) => `Editar ${l}`,
    remove: (l) => `Borrar ${l}`,
    locked: "Lo gestiona ECC",
    lockedHelp: "Puedes ver este registro, pero no cambiarlo: ECC lo mantiene al día dentro de tu encargo.",
    notRequiredReason: (r) => `Tu motivo: ${r}`,
  },
  empty: {
    title: "Aún no hay registros",
    text: "Añade los registros que ya tienes o los que vas a solicitar. El estado por país de Inicio se calcula a partir de ellos.",
    filtered: "Ningún registro coincide con este filtro.",
  },
  form: {
    addTitle: "Añadir un registro",
    editTitle: "Editar el registro",
    lead: "Solo hace falta lo que sepas hoy: país, tipo y situación. El resto puedes completarlo más tarde.",
    country: "País",
    countryPlaceholder: "Elige un país",
    kind: "Tipo de registro",
    kindPlaceholder: "Elige un tipo",
    stream: "Flujo de producto (EPR)",
    streamPlaceholder: "Elige un flujo",
    identifier: "Número o identificador",
    identifierHint: "Tal como lo emite la Administración o el sistema: NIF-IVA, número de OSS o IOSS, EORI, número de productor. Opcional.",
    status: "Estado",
    notRequiredReason: "Por qué no es necesario",
    notRequiredReasonHint: "Una nota breve para tus registros. Por sí sola no cambia ningún cálculo.",
    requestedOn: "Solicitado el",
    grantedOn: "Concedido el",
    validUntil: "Válido hasta",
    deregisteredOn: "Baja el",
    datesHint: "Opcional. Las fechas sirven para el estado y para los plazos que podemos calcular.",
    managedBy: "Quién lo lleva",
    managedByOptions: { client: "Tú o tu equipo", third_party: "Otro proveedor" },
    managedByName: "Nombre del proveedor",
    representative: "Representante",
    representativeOptions: { none: "Ninguno", third_party: "Otro proveedor" },
    representativeName: "Nombre del representante",
    eccNote: "Los registros que lleva o representa ECC los damos de alta nosotros dentro de un encargo, así que no se pueden añadir aquí.",
    notes: "Notas",
    notesHint: "Para ti y tu equipo. No incluyas contraseñas, documentos de identidad ni datos personales de tus clientes.",
    save: "Guardar el registro",
    saving: "Guardando…",
    saved: "Registro guardado.",
    cancel: "Cancelar",
    euOnlyHint: "La OSS y la IOSS se identifican en un Estado miembro de la UE, por eso solo salen países de la UE.",
  },
  remove: { button: "Borrar", ask: "¿Borrar este registro?", confirm: "Sí, borrar", cancel: "Conservarlo", removing: "Borrando…" },
  errors: {
    country_invalid: "Elige un país de la lista.",
    country_eu_only: "La OSS y la IOSS se identifican en un Estado miembro de la UE. Elige un país de la UE.",
    kind_invalid: "Elige un tipo de registro.",
    stream_invalid: "Elige un flujo de producto de la lista.",
    stream_required: "Elige el flujo de producto de un registro EPR.",
    identifier_length: "El número es demasiado largo: 64 caracteres como máximo.",
    identifier_characters: "El número tiene caracteres que no se admiten. Usa letras, cifras, espacios y separadores habituales en una sola línea.",
    status_invalid: "Elige un estado de la lista.",
    reason_required: "Explica brevemente por qué este registro no es necesario.",
    reason_length: "El motivo es demasiado largo: 300 caracteres como máximo.",
    text_characters: "El texto tiene caracteres que no se admiten. Usa texto sencillo.",
    date_invalid: "Introduce una fecha válida.",
    dates_order: "La fecha de concesión no puede ser anterior a la de solicitud.",
    managed_by_invalid: "Elige quién lleva este registro.",
    managed_name_required: "Escribe el nombre del proveedor que lo lleva.",
    managed_name_length: "El nombre del proveedor es demasiado largo: 120 caracteres como máximo.",
    name_reserved: "Ese nombre es el de nuestro despacho. Los registros que llevamos o representamos los damos de alta nosotros dentro de un encargo.",
    name_characters: "El nombre tiene caracteres que no se admiten. Usa texto sencillo en una sola línea.",
    representative_invalid: "Elige una opción de representante.",
    representative_name_required: "Escribe el nombre del representante.",
    representative_name_length: "El nombre del representante es demasiado largo: 160 caracteres como máximo.",
    notes_length: "Las notas son demasiado largas: 1.000 caracteres como máximo.",
  },
  server: {
    notFound: "No hemos encontrado esa empresa o ese registro.",
    forbidden: "No tienes permiso para cambiar los registros de esta empresa.",
    notEditable: "Este registro lo gestiona ECC o ya no existe, así que no se puede cambiar desde aquí.",
    duplicate: "Ya tienes este registro para ese país. Edita el que existe.",
    limit: "Esta empresa ha llegado al máximo de registros (200).",
    hasDocuments: "Este registro tiene documentos que subió ECC o que se conservan como prueba, así que no se puede borrar desde aquí. Escríbenos si hay que eliminarlo.",
  },
  detail: {
    status: "Estado",
    reasons: "Por qué",
    noReasons: "Nada que señalar en este país según tus datos.",
    requirements: "Registros que indican tus respuestas",
    registrations: "Registros en este país",
    noRegistrations: "Aún no hay registros en este país.",
    deadlines: "Plazos de los próximos 45 días",
    noDeadlines: "No hay plazos en los próximos 45 días.",
    notTracked: "Este país no lo seguimos en el estado. Aun así, puedes guardar aquí tus registros.",
    daysLeft: (n) => (n === 0 ? "hoy" : n === 1 ? "mañana" : `en ${n} días`),
    registrationsLead: "Edítalos o bórralos aquí. Los nuevos se añaden desde la pantalla principal.",
    manage: "Gestionar registros",
  },
};

const CATALOGUE: Record<PlatformLang, RegistrationsCopy> = { en, es };
export const registrationsCopy = (lang: PlatformLang): RegistrationsCopy => CATALOGUE[lang];
