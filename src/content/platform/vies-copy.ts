import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Textos de `/app/vies/` (Vigilancia VIES, D-097): inglés natural primero (D-066) y español de España. Solo datos y funciones puras, sin
 * imports de servidor (los componentes de cliente pueden importarlo).
 *
 * Reglas de redacción: el VIES es un sistema de la Comisión Europea y lo que contesta no es una resolución de ninguna administración
 * tributaria; el texto nunca dice que la empresa «cumple» ni que el número «es válido» a efectos fiscales, solo cómo figura en el VIES en el
 * momento de la comprobación (y «el VIES rechaza el formato» es un estado propio, no un «inválido»). «No disponible» no es un estado: no se guarda ni se muestra como cambio. Sin importes.
 */
const EN = {
  meta: { title: "VIES monitoring" },
  page: {
    title: "VIES monitoring",
    lead: "Save VAT numbers and we check them in VIES, the European Commission system for validating VAT numbers, once a day. If the status of one changes, we email the owners and administrators of the company.",
    readOnly: "You can read this page. Only owners and administrators of the company can add or remove numbers.",
    howItWorks: "How it works",
    how: [
      "We check each number once a day. The first check only records the starting status.",
      "We write to you only when VIES gives a clear answer that differs from the previous one. If VIES or the member state is unavailable, nothing changes and we try again later.",
      "We keep the status and the date of each change, nothing else. If you remove a number that was already checked, we keep its history for 30 days and then delete it. If you delete the company or your account, we delete the numbers and their history with it.",
    ],
    team: "When the status of a number changes, the ECC team also receives the notice, with the number masked, so that it can help you if you need it.",
    caveat: "VIES shows what each member state has registered for intra-EU transactions. It is not an opinion on your tax position. If a number shows as not active, confirm it with the tax authority of that country before invoicing without VAT.",
    checkerLink: "Check a number once without saving it",
  },
  upsell: {
    title: "VIES monitoring",
    text: "Control checks your saved VAT numbers every day and emails you when the VIES status of one changes: for example, when a registration lapses or an intra-EU registration is finally processed.",
    plans: "See plans",
    note: "The one-off VIES checker on our website is free for everyone.",
  },
  list: {
    title: "Monitored numbers",
    count: (n: number, max: number) => `${n} of ${max}`,
    empty: "No numbers yet",
    emptyText: "Add a VAT number of your company to start monitoring it.",
    columns: { number: "VAT number", status: "Status in VIES", checked: "Last clear answer", changed: "Changed", actions: "Actions" },
    never: "Not checked yet",
    notYet: "Waiting for the first check",
    previous: (s: string) => `Before: ${s}`,
    status: { active: "Active in VIES", not_active: "Not active in VIES", rejected: "VIES rejected the number format" },
    rejectedNote: "VIES does not accept this number as written, so we stopped checking it. Remove it and add it again if you correct it.",
    historyTitle: "Status history",
  },
  add: {
    title: "Add a number",
    lead: "Choose the country and enter the number, with or without the country prefix. Spaces and dots are ignored.",
    legit: "You can monitor your own VAT numbers and those of your customers and suppliers, as long as you have a legitimate reason to do so. We process them on your behalf under the data processing agreement.",
    country: "Country",
    number: "VAT number",
    numberHint: "For example B12345678 or ESB12345678",
    submit: "Start monitoring",
    submitting: "Adding…",
    done: "Number added. The first check runs in the next daily check.",
    full: (max: number) => `You can monitor up to ${max} numbers per company. Remove one to add another.`,
    xi: "XI is Northern Ireland, for goods.",
  },
  remove: {
    button: "Remove",
    aria: (n: string) => `Remove ${n} from monitoring`,
    ask: "Stop monitoring this number?",
    confirm: "Yes, remove",
    removing: "Removing…",
    cancel: "Keep it",
    note: "If the number was already checked, we keep its status history for 30 days and then delete it.",
  },
  errors: {
    invalid: "Check the number: it does not match the format of the country you chose.",
    empty: "Enter a VAT number.",
    wrongPrefix: "The prefix of the number does not match the country you chose.",
    duplicate: "You are already monitoring this number.",
    limit: (max: number) => `You can monitor up to ${max} numbers per company. Remove one to add another.`,
    dailyLimit: "You have added many numbers today. Try again tomorrow.",
    plan: "VIES monitoring is part of the Control plan. Change plan to add numbers.",
    planRemove: "Your plan no longer includes VIES monitoring, but you can still remove numbers.",
    forbidden: "Only owners and administrators of the company can do this.",
    notFound: "We could not find that number.",
    tooMany: "Too many attempts. Wait a minute and try again.",
    failed: "We could not save that. Try again in a moment.",
  },
};

type Copy = typeof EN;

const ES: Copy = {
  meta: { title: "Vigilancia VIES" },
  page: {
    title: "Vigilancia VIES",
    lead: "Guarda números de IVA y los comprobamos una vez al día en el VIES, el sistema de la Comisión Europea para validar números de IVA. Si cambia el estado de uno, avisamos por correo a los propietarios y administradores de la empresa.",
    readOnly: "Puedes leer esta página. Solo los propietarios y administradores de la empresa pueden añadir o quitar números.",
    howItWorks: "Cómo funciona",
    how: [
      "Comprobamos cada número una vez al día. La primera comprobación solo anota el estado de partida.",
      "Solo te escribimos cuando el VIES da una respuesta clara distinta de la anterior. Si el VIES o el Estado miembro no están disponibles, no cambia nada y volvemos a intentarlo más tarde.",
      "Guardamos el estado y la fecha de cada cambio, nada más. Si quitas un número que ya se había comprobado, conservamos su historial 30 días y después lo borramos. Si borras la empresa o tu cuenta, borramos con ella los números y su historial.",
    ],
    team: "Cuando cambia el estado de un número, el equipo de ECC recibe también el aviso, con el número enmascarado, para poder ayudarte si lo necesitas.",
    caveat: "El VIES muestra lo que cada Estado miembro tiene registrado para operaciones intracomunitarias. No es una opinión sobre tu situación fiscal. Si un número figura como no activo, confírmalo con la administración tributaria de ese país antes de facturar sin IVA.",
    checkerLink: "Comprobar un número una vez, sin guardarlo",
  },
  upsell: {
    title: "Vigilancia VIES",
    text: "Control comprueba cada día tus números de IVA guardados y te avisa por correo cuando cambia el estado de uno en el VIES: por ejemplo, cuando caduca un alta o se tramita por fin la inscripción intracomunitaria.",
    plans: "Ver planes",
    note: "El comprobador puntual de VIES de nuestra web es gratuito para todo el mundo.",
  },
  list: {
    title: "Números vigilados",
    count: (n, max) => `${n} de ${max}`,
    empty: "Todavía no hay números",
    emptyText: "Añade un número de IVA de tu empresa para empezar a vigilarlo.",
    columns: { number: "Número de IVA", status: "Estado en el VIES", checked: "Última respuesta clara", changed: "Cambio", actions: "Acciones" },
    never: "Sin comprobar",
    notYet: "A la espera de la primera comprobación",
    previous: (s) => `Antes: ${s}`,
    status: { active: "Activo en el VIES", not_active: "No activo en el VIES", rejected: "El VIES rechaza el formato del número" },
    rejectedNote: "El VIES no acepta este número tal como está escrito, así que hemos dejado de comprobarlo. Quítalo y vuelve a añadirlo si lo corriges.",
    historyTitle: "Historial de estados",
  },
  add: {
    title: "Añadir un número",
    lead: "Elige el país y escribe el número, con o sin el prefijo del país. Los espacios y los puntos se ignoran.",
    legit: "Puedes vigilar tus propios números de IVA y los de tus clientes y proveedores, siempre que tengas un motivo legítimo para hacerlo. Los tratamos por tu cuenta, según el contrato de encargo del tratamiento.",
    country: "País",
    number: "Número de IVA",
    numberHint: "Por ejemplo B12345678 o ESB12345678",
    submit: "Empezar a vigilar",
    submitting: "Añadiendo…",
    done: "Número añadido. La primera comprobación se hace en la siguiente pasada diaria.",
    full: (max) => `Puedes vigilar hasta ${max} números por empresa. Quita uno para añadir otro.`,
    xi: "XI es Irlanda del Norte, para bienes.",
  },
  remove: {
    button: "Quitar",
    aria: (n) => `Quitar ${n} de la vigilancia`,
    ask: "¿Dejar de vigilar este número?",
    confirm: "Sí, quitar",
    removing: "Quitando…",
    cancel: "Conservar",
    note: "Si el número ya se había comprobado, conservamos su historial de estados 30 días y después lo borramos.",
  },
  errors: {
    invalid: "Revisa el número: no tiene el formato del país que has elegido.",
    empty: "Escribe un número de IVA.",
    wrongPrefix: "El prefijo del número no coincide con el país que has elegido.",
    duplicate: "Ya estás vigilando este número.",
    limit: (max) => `Puedes vigilar hasta ${max} números por empresa. Quita uno para añadir otro.`,
    dailyLimit: "Hoy has añadido muchos números. Inténtalo de nuevo mañana.",
    plan: "La vigilancia VIES es una función del plan Control. Cambia de plan para añadir números.",
    planRemove: "Tu plan ya no incluye la vigilancia VIES, pero puedes seguir quitando números.",
    forbidden: "Solo los propietarios y administradores de la empresa pueden hacerlo.",
    notFound: "No hemos encontrado ese número.",
    tooMany: "Demasiados intentos. Espera un minuto e inténtalo de nuevo.",
    failed: "No hemos podido guardarlo. Inténtalo de nuevo en un momento.",
  },
};

export const viesCopy = (lang: PlatformLang): Copy => (lang === "es" ? ES : EN);

/** Máximo de números vigilados por empresa (el mismo tope que impone la base de datos: `hard_limit:vies_watches`). */
export const VIES_WATCH_MAX = 5;
