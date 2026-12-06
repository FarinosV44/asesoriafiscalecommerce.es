import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Textos de las empresas del área privada (unidad D4, docs/APP-DESIGN.md §1.2): alta, selector, lista de empresas y ajustes de la
 * empresa. Inglés (primer idioma, D-066) y español de España. Solo datos, sin imports de servidor: los componentes de cliente lo
 * importan directamente. Las preguntas y opciones del perfil de cumplimiento salen de las del evaluador (`toolLabels*` y
 * `localiseOption`), no se repiten aquí. Validación de nombre, país y NIF-IVA: `auth-copy.ts`.
 */
export interface EntityCopy {
  switcher: { label: string; placeholder: string; searchPlaceholder: string; noResults: string; manage: string; reloadHint: string };
  form: {
    legalName: string;
    legalNameHint: string;
    country: string;
    countryLocked: string;
    vat: string;
    vatHint: string;
    save: string;
    saving: string;
    cancel: string;
    continue: string;
  };
  profile: {
    title: string;
    lead: string;
    skipTitle: string;
    skipHint: string;
    marketsRequired: string;
    productsRequired: string;
    editIntro: string;
    savedYes: string;
    savedNone: string;
  };
  intra: {
    title: string;
    lead: string;
    intraLegend: string;
    intrastatLegend: string;
    yes: string;
    no: string;
    unknown: string;
    intrastatHint: string;
  };
  onboarding: { title: string; lead: string; leadAdd: string; submit: string; submitAdd: string; withProfile: string };
  list: {
    title: string;
    lead: string;
    add: string;
    active: string;
    activeCardLabel: string;
    country: string;
    vat: string;
    vatNone: string;
    role: Record<"owner" | "admin" | "member" | "viewer", string>;
    use: string;
    edit: string;
    switched: string;
    switchFailed: string;
    countLabel: (n: number) => string;
  };
  add: { title: string; lead: string; back: string; limitTitle: string; limitText: string; limitCta: string; hardLimit: string };
  settings: {
    title: string;
    lead: string;
    cardTitle: string;
    profileCardTitle: string;
    intraCardTitle: string;
    viewerTitle: string;
    viewerText: string;
    switchHint: string;
    saved: string;
    summaryTitle: string;
    summaryLead: string;
    summaryCta: string;
    summaryEmpty: string;
    billingTitle: string;
    billingLead: string;
    back: string;
  };
  server: { forbidden: string; notFound: string; invalid: string; profileInvalid: string; created: string; profileNotSaved: string; limitReached: string; hardLimit: string };
}

const en: EntityCopy = {
  switcher: { label: "Company", placeholder: "Choose a company", searchPlaceholder: "Search companies", noResults: "No companies found", manage: "All companies", reloadHint: "Switching company reloads the page." },
  form: {
    legalName: "Legal name",
    legalNameHint: "As it appears on your invoices and tax registrations.",
    country: "Country of establishment",
    countryLocked: "The country of establishment decides which rules apply, so it is locked once the company is created. If it is wrong, write to us and we will correct it.",
    vat: "VAT number",
    vatHint: "If you have one, with its country prefix. Declared by you; we do not check it against VIES at this stage.",
    save: "Save changes",
    saving: "Saving…",
    cancel: "Cancel",
    continue: "Continue",
  },
  profile: {
    title: "Where and how you sell",
    lead: "Six short questions. They drive the country-by-country status and the deadlines in your workspace. You can skip them now and answer later in the company settings.",
    skipTitle: "Skip for now",
    skipHint: "Your home page will show no country status until you answer.",
    marketsRequired: "Choose at least one country.",
    productsRequired: "Choose at least one product type.",
    editIntro: "Changing these answers changes the countries, registrations and deadlines we show for this company.",
    savedYes: "Answered",
    savedNone: "Not answered yet",
  },
  intra: {
    title: "Intra-EU operations",
    lead: "Optional. These are declared by you and only used to show the right reminders.",
    intraLegend: "Do you move goods or sell between EU countries?",
    intrastatLegend: "Are you obliged to file Intrastat declarations?",
    yes: "Yes",
    no: "No",
    unknown: "I don't know yet",
    intrastatHint: "Intrastat applies above national thresholds that change every year. If you are not sure, leave it as unknown.",
  },
  onboarding: {
    title: "Tell us about your company",
    lead: "We set up your workspace around one company. You can add more companies later and change these details in Settings.",
    leadAdd: "Add another company to follow its VAT, OSS and registrations separately.",
    submit: "Create company and continue",
    submitAdd: "Create company",
    withProfile: "Answer the questions about how you sell",
  },
  list: {
    title: "Companies",
    lead: "The companies whose compliance you follow here. Pick the one you want to work on from the company menu.",
    add: "Add a company",
    active: "Active",
    activeCardLabel: "Company you are working on",
    country: "Country of establishment",
    vat: "VAT number",
    vatNone: "Not provided",
    role: { owner: "Owner", admin: "Administrator", member: "Member", viewer: "Viewer" },
    use: "Work on this company",
    edit: "Company details",
    switched: "Company changed.",
    switchFailed: "We could not switch to that company.",
    countLabel: (n) => (n === 1 ? "1 company" : `${n} companies`),
  },
  add: {
    title: "Add a company",
    lead: "Each company has its own countries, registrations, deadlines, sales and documents.",
    back: "Back to companies",
    limitTitle: "You have reached the companies your plan includes",
    limitText: "To follow another company, move to a plan with more companies. Your existing companies are not affected.",
    limitCta: "See plans",
    hardLimit: "An account can hold up to 50 companies. Write to us if you need more.",
  },
  settings: {
    title: "Company settings",
    lead: "The details of the company you are working on. They decide which countries, registrations and deadlines we show.",
    cardTitle: "Company details",
    profileCardTitle: "Where and how you sell",
    intraCardTitle: "Intra-EU operations",
    viewerTitle: "Only owners and administrators can edit",
    viewerText: "You have read-only access to this company. Ask an owner or administrator to change its details.",
    switchHint: "You are editing the company shown in the company menu.",
    saved: "Changes saved.",
    summaryTitle: "Company",
    summaryLead: "The company you are working on, with its country, VAT number and the answers about how it sells.",
    summaryCta: "Company settings",
    summaryEmpty: "You have no company yet.",
    billingTitle: "Account holder",
    billingLead: "The company that holds your account and receives the invoices. It can be different from the companies you follow.",
    back: "Back to settings",
  },
  server: {
    forbidden: "Only owners and administrators can change this company.",
    notFound: "We could not find that company.",
    invalid: "Check the company details and try again.",
    profileInvalid: "Check the answers about how you sell and try again.",
    created: "Company created.",
    profileNotSaved: "The company was created, but we could not save your answers about how you sell. You can add them in the company settings.",
    limitReached: "You have reached the number of companies your plan includes.",
    hardLimit: "An account can hold up to 50 companies.",
  },
};

const es: EntityCopy = {
  switcher: { label: "Empresa", placeholder: "Elige una empresa", searchPlaceholder: "Buscar empresas", noResults: "No hay empresas con ese nombre", manage: "Todas las empresas", reloadHint: "Al cambiar de empresa se recarga la página." },
  form: {
    legalName: "Razón social",
    legalNameHint: "Tal como figura en tus facturas y en tus registros fiscales.",
    country: "País de establecimiento",
    countryLocked: "El país de establecimiento decide qué normas se aplican, por eso no se puede cambiar una vez creada la empresa. Si es incorrecto, escríbenos y lo corregimos.",
    vat: "NIF-IVA",
    vatHint: "Si lo tienes, con el prefijo del país. Lo declaras tú; de momento no lo comprobamos en el VIES.",
    save: "Guardar cambios",
    saving: "Guardando…",
    cancel: "Cancelar",
    continue: "Continuar",
  },
  profile: {
    title: "Dónde y cómo vendes",
    lead: "Seis preguntas breves. De ellas salen el estado por país y los plazos de tu espacio. Puedes saltarlas ahora y contestarlas luego en los ajustes de la empresa.",
    skipTitle: "Saltar por ahora",
    skipHint: "Inicio no mostrará el estado por país hasta que contestes.",
    marketsRequired: "Elige al menos un país.",
    productsRequired: "Elige al menos un tipo de producto.",
    editIntro: "Si cambias estas respuestas, cambian los países, registros y plazos que mostramos para esta empresa.",
    savedYes: "Contestado",
    savedNone: "Sin contestar",
  },
  intra: {
    title: "Operaciones intracomunitarias",
    lead: "Opcional. Lo declaras tú y solo sirve para mostrarte los avisos que corresponden.",
    intraLegend: "¿Mueves mercancías o vendes entre países de la UE?",
    intrastatLegend: "¿Estás obligado a presentar Intrastat?",
    yes: "Sí",
    no: "No",
    unknown: "Todavía no lo sé",
    intrastatHint: "Intrastat depende de umbrales nacionales que cambian cada año. Si no estás seguro, déjalo en «no lo sé».",
  },
  onboarding: {
    title: "Háblanos de tu empresa",
    lead: "Preparamos tu espacio en torno a una empresa. Podrás añadir más y cambiar estos datos en Ajustes.",
    leadAdd: "Añade otra empresa para seguir por separado su IVA, su OSS y sus registros.",
    submit: "Crear la empresa y continuar",
    submitAdd: "Crear la empresa",
    withProfile: "Contestar las preguntas sobre cómo vendes",
  },
  list: {
    title: "Empresas",
    lead: "Las empresas cuyo cumplimiento sigues aquí. Elige en el menú de empresa en cuál quieres trabajar.",
    add: "Añadir una empresa",
    active: "Activa",
    activeCardLabel: "Empresa en la que trabajas",
    country: "País de establecimiento",
    vat: "NIF-IVA",
    vatNone: "Sin indicar",
    role: { owner: "Titular", admin: "Administración", member: "Miembro", viewer: "Solo lectura" },
    use: "Trabajar con esta empresa",
    edit: "Datos de la empresa",
    switched: "Empresa cambiada.",
    switchFailed: "No hemos podido cambiar a esa empresa.",
    countLabel: (n) => (n === 1 ? "1 empresa" : `${n} empresas`),
  },
  add: {
    title: "Añadir una empresa",
    lead: "Cada empresa tiene sus propios países, registros, plazos, ventas y documentos.",
    back: "Volver a empresas",
    limitTitle: "Has llegado al número de empresas que incluye tu plan",
    limitText: "Para seguir otra empresa, pasa a un plan con más empresas. Las que ya tienes no se ven afectadas.",
    limitCta: "Ver planes",
    hardLimit: "Una cuenta admite hasta 50 empresas. Escríbenos si necesitas más.",
  },
  settings: {
    title: "Ajustes de la empresa",
    lead: "Los datos de la empresa en la que trabajas. Deciden qué países, registros y plazos mostramos.",
    cardTitle: "Datos de la empresa",
    profileCardTitle: "Dónde y cómo vendes",
    intraCardTitle: "Operaciones intracomunitarias",
    viewerTitle: "Solo el titular y la administración pueden editar",
    viewerText: "Tienes acceso de solo lectura a esta empresa. Pide al titular o a la administración que cambie sus datos.",
    switchHint: "Estás editando la empresa que aparece en el menú de empresa.",
    saved: "Cambios guardados.",
    summaryTitle: "Empresa",
    summaryLead: "La empresa en la que trabajas, con su país, su NIF-IVA y las respuestas sobre cómo vende.",
    summaryCta: "Ajustes de la empresa",
    summaryEmpty: "Todavía no tienes ninguna empresa.",
    billingTitle: "Titular de la cuenta",
    billingLead: "La empresa que tiene la cuenta y recibe las facturas. Puede ser distinta de las empresas que sigues.",
    back: "Volver a Ajustes",
  },
  server: {
    forbidden: "Solo el titular y la administración pueden cambiar esta empresa.",
    notFound: "No hemos encontrado esa empresa.",
    invalid: "Revisa los datos de la empresa e inténtalo de nuevo.",
    profileInvalid: "Revisa las respuestas sobre cómo vendes e inténtalo de nuevo.",
    created: "Empresa creada.",
    profileNotSaved: "La empresa se ha creado, pero no hemos podido guardar tus respuestas sobre cómo vendes. Puedes añadirlas en los ajustes de la empresa.",
    limitReached: "Has llegado al número de empresas que incluye tu plan.",
    hardLimit: "Una cuenta admite hasta 50 empresas.",
  },
};

export const entityCopy = (lang: PlatformLang): EntityCopy => (lang === "es" ? es : en);
