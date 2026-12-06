import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Textos del calendario del área privada (unidad D6, docs/APP-DESIGN.md §1.2): pantalla, marcas, plazos propios, recordatorios por
 * correo, enlace .ics y los textos del archivo .ics y del correo de recordatorio. Inglés (primer idioma, D-066) y español de España.
 * Solo datos y funciones puras, sin imports de servidor: los componentes de cliente lo importan directamente.
 *
 * Las notas legales («último día orientativo», «solo calculamos modelos españoles», «no genera ni presenta declaraciones») NO se
 * repiten aquí: salen de `statusCatalog` (D2, `src/rules/status-text.ts`) para que todas las pantallas digan lo mismo.
 */
export type ReminderTopicLabels = { "303": string; "349": string; oss: string; ioss: string; intrastat: string; "390": string; custom: string };

export interface CalendarCopy {
  page: { title: string; lead: (company: string) => string; skipToTools: string; notesTitle: string };
  invalid: { title: string; custom: (n: number) => string; due: (date: string) => string; remove: string; removeLabel: (label: string) => string; unnamed: (n: number) => string; registrations: (n: number) => string; viewerOnly: string };
  toolbar: { viewLabel: string; list: string; month: string; countryLabel: string; allCountries: string; showClosed: string; resultsLabel: (n: number) => string };
  state: { open: string; due_soon: string; overdue: string; filed: string; not_applicable: string; done: string };
  rel: { today: string; tomorrow: string; inDays: (n: number) => string; overdueDays: (n: number) => string };
  item: { own: string; ownByYou: string; ownByMember: string; ownBy: (name: string) => string; noCountry: string; modelLine: (model: string, period: string) => string; form: string };
  actions: { markFiled: string; markNotApplicable: string; markDone: string; undo: string; reopen: string; delete: string; busy: string; markedFiled: string; markedNotApplicable: string; markedDone: string; markedOpen: string; deleted: string; failed: string; deleteConfirm: string; deleteCancel: string; deleteLabel: (title: string) => string };
  empty: { title: string; text: string; filtered: string; viewerAdd: string };
  month: { prev: string; next: string; weekdays: readonly string[]; gridLabel: (monthName: string) => string; dayLabel: (day: number, n: number) => string; clearDay: string; listFor: (monthName: string) => string; countIn: (n: number, monthName: string) => string; legend: string; legendToday: string; none: string; rangeNote: string };
  add: {
    title: string;
    lead: string;
    titleLabel: string;
    titleHint: string;
    date: string;
    dateHint: string;
    country: string;
    countryNone: string;
    submit: string;
    saving: string;
    added: string;
    viewerOnly: string;
    errors: { title: string; titleLong: string; date: string; country: string; limit: string };
  };
  reminders: {
    title: string;
    lead: string;
    topics: ReminderTopicLabels;
    topicsLegend: string;
    daysLabel: string;
    daysOption: (n: number) => string;
    langLine: (langName: string) => string;
    emailLine: (email: string) => string;
    save: string;
    saving: string;
    saved: string;
    switchOff: string;
    noTopics: string;
    planTitle: string;
    planText: string;
    planCta: string;
  };
  feed: {
    title: string;
    lead: string;
    create: string;
    creating: string;
    rotate: string;
    revoke: string;
    revoking: string;
    copy: string;
    copied: string;
    urlLabel: string;
    onceNote: string;
    howTo: string;
    hasLink: string;
    createdOn: (date: string) => string;
    lastUsed: (date: string) => string;
    neverUsed: string;
    rotateWarn: string;
    revokeWarn: string;
    confirmRotate: string;
    confirmRevoke: string;
    cancel: string;
    revoked: string;
    privacy: string;
    openFeed: string;
  };
  server: { staffMark: string; forbidden: string; invalid: string; unavailable: string; limited: string; notFound: string; plan: string };
  ics: { calendarName: (company: string) => string; form: string; estimate: string; own: string; link: string };
  email: {
    subject: (n: number, company: string) => string;
    preheader: (n: number) => string;
    heading: string;
    intro: (company: string) => string;
    forms: string;
    dueIn: (n: number) => string;
    dueToday: string;
    cta: string;
    note: string;
    reason: string;
    manage: string;
  };
}

const en: CalendarCopy = {
  page: {
    title: "Calendar",
    notesTitle: "How these dates are calculated",
    lead: (c) => `Deadlines for the Spanish tax forms that apply to ${c}, plus the custom ones added for this company. They are estimates based on the data you entered, not filings.`,
    skipToTools: "Go to reminders and calendar feed",
  },
  invalid: {
    title: "Some deadlines are not shown",
    custom: (n) => `${n === 1 ? "1 custom deadline has" : `${n} custom deadlines have`} data we cannot read, so ${n === 1 ? "it is" : "they are"} hidden. Delete ${n === 1 ? "it" : "them"} and add ${n === 1 ? "it" : "them"} again if you still need ${n === 1 ? "it" : "them"}.`,
    due: (d) => `Due ${d}`,
    remove: "Delete",
    removeLabel: (l) => `Delete the hidden deadline ${l}`,
    unnamed: (n) => `${n === 1 ? "1 more custom deadline" : `${n} more custom deadlines`} could not be identified. Contact us if this keeps showing.`,
    registrations: (n) => `${n === 1 ? "1 registration has" : `${n} registrations have`} data we cannot read (for example a date outside 2000 to 2100), so the deadlines ${n === 1 ? "it" : "they"} imply may be missing. Review ${n === 1 ? "it" : "them"} in Countries.`,
    viewerOnly: "Ask an editor of this company to delete them.",
  },
  toolbar: { viewLabel: "View", list: "List", month: "Month", countryLabel: "Country", allCountries: "All countries", showClosed: "Show filed, not applicable and done", resultsLabel: (n) => (n === 1 ? "1 deadline" : `${n} deadlines`) },
  state: { open: "Upcoming", due_soon: "Due soon", overdue: "Not confirmed", filed: "Filed", not_applicable: "Not applicable", done: "Done" },
  rel: { today: "Today", tomorrow: "Tomorrow", inDays: (n) => `In ${n} days`, overdueDays: (n) => (n === 1 ? "1 day ago" : `${n} days ago`) },
  item: { own: "Custom deadline", ownByYou: "Added by you", ownByMember: "Added by a member", ownBy: (name) => `Added by ${name}`, noCountry: "No country", modelLine: (model, period) => `${/^\d/.test(model) ? "Form\u00A0" : ""}${model} · ${period}`, form: "Form" },
  actions: {
    markFiled: "Mark as filed",
    markNotApplicable: "Not applicable",
    markDone: "Mark as done",
    undo: "Undo",
    reopen: "Reopen",
    delete: "Delete",
    busy: "Saving…",
    markedFiled: "Marked as filed.",
    markedNotApplicable: "Marked as not applicable.",
    markedDone: "Marked as done.",
    markedOpen: "Deadline reopened.",
    deleted: "Deadline deleted.",
    failed: "We could not save that change. Try again in a moment.",
    deleteConfirm: "Yes, delete",
    deleteCancel: "Keep it",
    deleteLabel: (t) => `Delete ${t}`,
  },
  empty: {
    title: "No deadlines to show",
    text: "We calculate deadlines for the Spanish tax forms that apply to your registrations. Add your registrations in Countries, or add your own deadlines below.",
    filtered: "No deadlines match this filter.",
    viewerAdd: "Ask an owner, administrator or member to add deadlines.",
  },
  month: {
    prev: "Previous month",
    next: "Next month",
    weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    gridLabel: (m) => `Calendar for ${m}`,
    dayLabel: (d, n) => `${d}: ${n === 1 ? "1 deadline" : `${n} deadlines`}`,
    clearDay: "Show the whole month",
    listFor: (m) => `Deadlines in ${m}`,
    countIn: (n, m) => `${n === 1 ? "1 deadline" : `${n} deadlines`} in ${m}`,
    legend: "Key",
    legendToday: "Today",
    none: "No deadlines this month.",
    rangeNote: "Showing the previous, current and next year.",
  },
  add: {
    title: "Add your own deadline",
    lead: "For anything we do not calculate: a registration renewal, a filing in another country, an internal date.",
    titleLabel: "What is it?",
    titleHint: "Up to 120 characters.",
    date: "Date",
    dateHint: "The last day, as you know it.",
    country: "Country",
    countryNone: "No country",
    submit: "Add deadline",
    saving: "Adding…",
    added: "Deadline added.",
    viewerOnly: "Viewers can see the calendar but cannot add deadlines.",
    errors: { title: "Write a short title (1 to 120 characters).", titleLong: "Use 120 characters or fewer.", date: "Choose a valid date.", country: "Choose a country from the list.", limit: "You have reached the maximum number of your own deadlines for this company." },
  },
  reminders: {
    title: "Email reminders",
    lead: "We email you before a deadline falls due. It is a reminder of the date we show here, not a notice from any tax authority.",
    topics: { "303": "VAT return (Form\u00A0303)", "349": "Intra-EU operations (Form\u00A0349)", oss: "OSS return (Form\u00A0369)", ioss: "IOSS monthly return", intrastat: "Intrastat", "390": "Annual VAT summary (Form\u00A0390)", custom: "My own deadlines" },
    topicsLegend: "Remind me about",
    daysLabel: "How many days before",
    daysOption: (n) => (n === 0 ? "On the day" : n === 1 ? "1 day before" : `${n} days before`),
    langLine: (l) => `Reminders are written in ${l}.`,
    emailLine: (e) => `Sent to ${e}.`,
    save: "Save reminders",
    saving: "Saving…",
    saved: "Reminders saved.",
    switchOff: "Untick every topic and save to stop the reminders.",
    noTopics: "Reminders are off.",
    planTitle: "Reminders are part of Control",
    planText: "Email reminders are included in the Control plan. The calendar, the marks and the calendar feed stay free.",
    planCta: "See plans",
  },
  feed: {
    title: "Calendar feed (.ics)",
    lead: "Subscribe from Google Calendar, Apple Calendar or Outlook and your open deadlines show up next to everything else. It is a private link for this company: anyone who has it can read the deadlines.",
    create: "Create my link",
    creating: "Creating…",
    rotate: "Replace link",
    revoke: "Turn off",
    revoking: "Turning off…",
    copy: "Copy link",
    copied: "Link copied.",
    urlLabel: "Your private calendar link",
    onceNote: "Copy it now. For your security we only keep a fingerprint of the link, so we cannot show it again; to get a new one, replace it.",
    howTo: "In your calendar app, choose “Add calendar from URL” (Google) or “Subscribe to calendar” (Apple, Outlook) and paste the link.",
    hasLink: "You have an active link.",
    createdOn: (d) => `Created ${d}`,
    lastUsed: (d) => `Last used ${d}`,
    neverUsed: "Not used yet",
    rotateWarn: "The current link stops working at once; you will need to subscribe again with the new one.",
    revokeWarn: "The current link stops working at once and your calendar apps will stop updating.",
    confirmRotate: "Yes, replace it",
    confirmRevoke: "Yes, turn it off",
    cancel: "Cancel",
    revoked: "Link turned off.",
    privacy: "The file lists only this company's open deadlines, with no personal data. Filed, not applicable and done deadlines are removed from it.",
    openFeed: "Link to your feed",
  },
  server: {
    staffMark: "ECC staff marked this deadline, so only they can change it. Contact us if it is wrong.",
    forbidden: "You do not have permission to do that for this company.",
    invalid: "Check the details and try again.",
    unavailable: "This is not available right now. Try again in a moment.",
    limited: "Too many requests. Wait a moment and try again.",
    notFound: "That deadline no longer exists.",
    plan: "This is part of the Control plan.",
  },
  ics: {
    calendarName: (c) => `ECC · ${c}`,
    form: "Form ",
    estimate: "Estimate based on the data you entered in ECC; it is not legal or tax advice.",
    own: "A custom deadline added in ECC. ECC did not calculate it.",
    link: "Open it in ECC",
  },
  email: {
    subject: (n, c) => (n === 1 ? `Deadline reminder for ${c}` : `${n} deadline reminders for ${c}`),
    preheader: (n) => (n === 1 ? "A deadline is coming up." : `${n} deadlines are coming up.`),
    heading: "Upcoming deadlines",
    intro: (c) => `These deadlines for ${c} are coming up, according to the data in your ECC calendar:`,
    forms: "Deadlines",
    dueIn: (n) => (n === 1 ? "tomorrow" : `in ${n} days`),
    dueToday: "today",
    cta: "Open the calendar",
    note: "Estimate based on the data you entered. The last day is indicative and this email is not legal or tax advice.",
    reason: "You are receiving this because you asked for deadline reminders in your ECC calendar. You can change or turn them off there.",
    manage: "Change your reminders",
  },
};

const es: CalendarCopy = {
  page: {
    title: "Calendario",
    notesTitle: "Cómo se calculan estas fechas",
    lead: (c) => `Plazos de los modelos tributarios españoles que corresponden a ${c}, más los plazos propios añadidos para esta empresa. Son estimaciones según los datos que has introducido, no presentaciones.`,
    skipToTools: "Ir a recordatorios y enlace del calendario",
  },
  invalid: {
    title: "Algunos plazos no se muestran",
    custom: (n) => `${n === 1 ? "1 plazo propio tiene" : `${n} plazos propios tienen`} datos que no podemos leer, así que ${n === 1 ? "queda oculto" : "quedan ocultos"}. Bórra${n === 1 ? "lo" : "los"} y vuelve a añadir${n === 1 ? "lo" : "los"} si aún ${n === 1 ? "lo necesitas" : "los necesitas"}.`,
    due: (d) => `Vence ${d}`,
    remove: "Borrar",
    removeLabel: (l) => `Borrar el plazo oculto ${l}`,
    unnamed: (n) => `${n === 1 ? "1 plazo propio más" : `${n} plazos propios más`} no se ha podido identificar. Escríbenos si sigue saliendo.`,
    registrations: (n) => `${n === 1 ? "1 registro tiene" : `${n} registros tienen`} datos que no podemos leer (por ejemplo una fecha fuera de 2000 a 2100), así que pueden faltar los plazos que implican. Revisa${n === 1 ? "lo" : "los"} en Países.`,
    viewerOnly: "Pide a quien pueda editar esta empresa que los borre.",
  },
  toolbar: { viewLabel: "Vista", list: "Lista", month: "Mes", countryLabel: "País", allCountries: "Todos los países", showClosed: "Mostrar presentados, no aplicables y hechos", resultsLabel: (n) => (n === 1 ? "1 plazo" : `${n} plazos`) },
  state: { open: "Próximo", due_soon: "Vence pronto", overdue: "Sin confirmar", filed: "Presentado", not_applicable: "No aplica", done: "Hecho" },
  rel: { today: "Hoy", tomorrow: "Mañana", inDays: (n) => `En ${n} días`, overdueDays: (n) => (n === 1 ? "Hace 1 día" : `Hace ${n} días`) },
  item: { own: "Plazo propio", ownByYou: "Añadido por ti", ownByMember: "Añadido por un miembro", ownBy: (name) => `Añadido por ${name}`, noCountry: "Sin país", modelLine: (model, period) => `${/^\d/.test(model) ? "Modelo\u00A0" : ""}${model} · ${period}`, form: "Modelo" },
  actions: {
    markFiled: "Marcar presentado",
    markNotApplicable: "No aplica",
    markDone: "Marcar como hecho",
    undo: "Deshacer",
    reopen: "Reabrir",
    delete: "Borrar",
    busy: "Guardando…",
    markedFiled: "Marcado como presentado.",
    markedNotApplicable: "Marcado como no aplicable.",
    markedDone: "Marcado como hecho.",
    markedOpen: "Plazo reabierto.",
    deleted: "Plazo borrado.",
    failed: "No hemos podido guardar el cambio. Inténtalo de nuevo en un momento.",
    deleteConfirm: "Sí, borrar",
    deleteCancel: "Conservarlo",
    deleteLabel: (t) => `Borrar ${t}`,
  },
  empty: {
    title: "No hay plazos que mostrar",
    text: "Calculamos los plazos de los modelos tributarios españoles que corresponden a tus registros. Añade tus registros en Países o añade abajo tus propios plazos.",
    filtered: "Ningún plazo coincide con este filtro.",
    viewerAdd: "Pide a un propietario, administrador o miembro que añada plazos.",
  },
  month: {
    prev: "Mes anterior",
    next: "Mes siguiente",
    weekdays: ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"],
    gridLabel: (m) => `Calendario de ${m}`,
    dayLabel: (d, n) => `${d}: ${n === 1 ? "1 plazo" : `${n} plazos`}`,
    clearDay: "Ver todo el mes",
    listFor: (m) => `Plazos de ${m}`,
    countIn: (n, m) => `${n === 1 ? "1 plazo" : `${n} plazos`} en ${m}`,
    legend: "Leyenda",
    legendToday: "Hoy",
    none: "No hay plazos este mes.",
    rangeNote: "Se muestran el año anterior, el actual y el siguiente.",
  },
  add: {
    title: "Añade un plazo propio",
    lead: "Para lo que no calculamos: la renovación de un registro, una presentación en otro país o una fecha interna.",
    titleLabel: "¿De qué se trata?",
    titleHint: "Hasta 120 caracteres.",
    date: "Fecha",
    dateHint: "El último día, tal como lo conoces.",
    country: "País",
    countryNone: "Sin país",
    submit: "Añadir plazo",
    saving: "Añadiendo…",
    added: "Plazo añadido.",
    viewerOnly: "Quien tiene el rol de visor puede ver el calendario, pero no añadir plazos.",
    errors: { title: "Escribe un título breve (de 1 a 120 caracteres).", titleLong: "Usa 120 caracteres o menos.", date: "Elige una fecha válida.", country: "Elige un país de la lista.", limit: "Has llegado al máximo de plazos propios de esta empresa." },
  },
  reminders: {
    title: "Recordatorios por correo",
    lead: "Te escribimos antes de que venza un plazo. Es un recordatorio de la fecha que ves aquí, no un aviso de ninguna Administración.",
    topics: { "303": "IVA trimestral (modelo\u00A0303)", "349": "Operaciones intracomunitarias (modelo\u00A0349)", oss: "Declaración OSS (modelo\u00A0369)", ioss: "Declaración mensual IOSS", intrastat: "Intrastat", "390": "Resumen anual del IVA (modelo\u00A0390)", custom: "Mis plazos propios" },
    topicsLegend: "Avísame de",
    daysLabel: "Cuántos días antes",
    daysOption: (n) => (n === 0 ? "El mismo día" : n === 1 ? "1 día antes" : `${n} días antes`),
    langLine: (l) => `Los recordatorios se escriben en ${l}.`,
    emailLine: (e) => `Se envían a ${e}.`,
    save: "Guardar recordatorios",
    saving: "Guardando…",
    saved: "Recordatorios guardados.",
    switchOff: "Desmarca todos los temas y guarda para dejar de recibirlos.",
    noTopics: "Los recordatorios están desactivados.",
    planTitle: "Los recordatorios son parte de Control",
    planText: "Los recordatorios por correo están incluidos en el plan Control. El calendario, las marcas y el enlace del calendario siguen siendo gratis.",
    planCta: "Ver planes",
  },
  feed: {
    title: "Enlace del calendario (.ics)",
    lead: "Suscríbete desde Google Calendar, Apple Calendar u Outlook y tus plazos abiertos aparecerán junto al resto de tu agenda. Es un enlace privado de esta empresa: quien lo tenga puede leer los plazos.",
    create: "Crear mi enlace",
    creating: "Creando…",
    rotate: "Sustituir enlace",
    revoke: "Desactivar",
    revoking: "Desactivando…",
    copy: "Copiar enlace",
    copied: "Enlace copiado.",
    urlLabel: "Tu enlace privado del calendario",
    onceNote: "Cópialo ahora. Por seguridad solo guardamos una huella del enlace y no podemos volver a mostrarlo; para tener uno nuevo, sustitúyelo.",
    howTo: "En tu aplicación de calendario, elige «Añadir calendario desde URL» (Google) o «Suscribirse a un calendario» (Apple, Outlook) y pega el enlace.",
    hasLink: "Tienes un enlace activo.",
    createdOn: (d) => `Creado el ${d}`,
    lastUsed: (d) => `Último uso el ${d}`,
    neverUsed: "Aún sin usar",
    rotateWarn: "El enlace actual deja de funcionar en el acto; tendrás que suscribirte de nuevo con el nuevo.",
    revokeWarn: "El enlace actual deja de funcionar en el acto y tus aplicaciones de calendario dejarán de actualizarse.",
    confirmRotate: "Sí, sustituirlo",
    confirmRevoke: "Sí, desactivarlo",
    cancel: "Cancelar",
    revoked: "Enlace desactivado.",
    privacy: "El archivo solo incluye los plazos abiertos de esta empresa, sin datos personales. Los presentados, no aplicables y hechos se quitan de él.",
    openFeed: "Enlace a tu calendario",
  },
  server: {
    staffMark: "El personal de ECC marcó este plazo, así que solo puede cambiarlo él. Escríbenos si es un error.",
    forbidden: "No tienes permiso para hacerlo en esta empresa.",
    invalid: "Revisa los datos e inténtalo de nuevo.",
    unavailable: "Ahora mismo no está disponible. Inténtalo de nuevo en un momento.",
    limited: "Demasiadas peticiones. Espera un momento e inténtalo de nuevo.",
    notFound: "Ese plazo ya no existe.",
    plan: "Esto forma parte del plan Control.",
  },
  ics: {
    calendarName: (c) => `ECC · ${c}`,
    form: "Modelo ",
    estimate: "Estimación según los datos que has introducido en ECC; no es asesoramiento jurídico ni fiscal.",
    own: "Plazo propio añadido en ECC. ECC no lo ha calculado.",
    link: "Ábrelo en ECC",
  },
  email: {
    subject: (n, c) => (n === 1 ? `Recordatorio de plazo de ${c}` : `${n} recordatorios de plazos de ${c}`),
    preheader: (n) => (n === 1 ? "Se acerca un plazo." : `Se acercan ${n} plazos.`),
    heading: "Próximos plazos",
    intro: (c) => `Estos plazos de ${c} se acercan, según los datos de tu calendario de ECC:`,
    forms: "Plazos",
    dueIn: (n) => (n === 1 ? "mañana" : `en ${n} días`),
    dueToday: "hoy",
    cta: "Abrir el calendario",
    note: "Estimación según los datos que has introducido. El último día es orientativo y este correo no es asesoramiento jurídico ni fiscal.",
    reason: "Recibes este correo porque pediste recordatorios de plazos en tu calendario de ECC. Puedes cambiarlos o desactivarlos allí.",
    manage: "Cambiar tus recordatorios",
  },
};

export const calendarCopy = (lang: PlatformLang): CalendarCopy => (lang === "es" ? es : en);

/** Días de antelación que se ofrecen en los recordatorios. */
/** Temas de aviso: el prefijo de la clave de cada plazo del calendario y «custom» para los propios (= `deadline_alert_prefs.topic`). */
export const ALERT_TOPICS = ["303", "349", "oss", "ioss", "intrastat", "390", "custom"] as const;
export type AlertTopic = (typeof ALERT_TOPICS)[number];

export const REMINDER_DAYS = [0, 1, 3, 7, 14, 30] as const;
