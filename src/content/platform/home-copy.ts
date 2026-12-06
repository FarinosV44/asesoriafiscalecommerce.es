import type { UncountedGroup } from "@/lib/app/sales-uncounted";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Textos de Inicio (`/app/`, unidad D5) y de la nota de estimación compartida (`EstimateNote`): inglés natural primero (D-066) y
 * español de España. Solo datos y funciones puras. Los textos del criterio (motivos del semáforo, estados del umbral, notas
 * obligatorias de §4.7) NO se repiten aquí: salen de `src/rules/status-text.ts`, que entra en la huella de `status.ts`.
 *
 * La marca de revisión jurídica no se muestra al usuario (D-005, docs/APP-DESIGN.md §4.7 y §6): la nota dice que es una estimación,
 * que no es una declaración ni asesoramiento, y lleva las versiones del criterio.
 */
export type LightKey = "green" | "amber" | "red" | "no_data" | "nothing_to_track" | "not_tracked";

export interface HomeCopy {
  profile: { title: string; text: string; cta: string; askAdmin: string };
  countries: {
    title: string;
    lead: string;
    light: Record<LightKey, string>;
    noReasons: Record<"nothing_to_track" | "not_tracked" | "green", string>;
    moreReasons: (n: number) => string;
    count: (n: number) => string;
    nextDeadline: (date: string, title: string) => string;
    registrations: (n: number) => string;
    viewLabel: (country: string) => string;
    manage: string;
    list: string;
  };
  upcoming: {
    title: string;
    lead: string;
    emptyTitle: string;
    emptyText: string;
    daysLeft: (n: number) => string;
    soon: string;
    custom: string;
    caption: string;
    cta: string;
  };
  threshold: {
    title: string;
    lead: string;
    thisYear: string;
    lastYear: string;
    ofThreshold: (amount: string, threshold: string) => string;
    meterLabel: string;
    percent: (n: number) => string;
    noSalesTitle: string;
    noSales: string;
    hasOss: string;
    salesCta: string;
    lastYearLine: (amount: string, year: number) => string;
    /** Aviso permanente de filas de archivos importados que no entraron en la cifra (auditoría de D7, M2). */
    uncountedTitle: string;
    uncounted: (total: number, reasons: string) => string;
    uncountedReasons: Record<UncountedGroup, string>;
  };
  estimate: { label: string; advice: string };
}

const en: HomeCopy = {
  profile: {
    title: "Tell us where and how you sell",
    text: "Your status by country is calculated from your answers: where you sell, where you hold stock, your channels and your products. It takes about two minutes.",
    cta: "Complete the profile",
    askAdmin: "An owner or admin of this company needs to complete the profile.",
  },
  countries: {
    title: "Status by country",
    lead: "Where each country stands, based on the data you have entered. Open a country to see the registrations behind it.",
    light: {
      green: "Nothing pending based on your data",
      amber: "Review",
      red: "Action needed",
      no_data: "No data",
      nothing_to_track: "Nothing to track here",
      not_tracked: "Not tracked here",
    },
    noReasons: {
      green: "Nothing to review for this country right now.",
      nothing_to_track: "Your answers do not point to any registration to follow in this country.",
      not_tracked: "We only track EU countries and the United Kingdom in the status.",
    },
    moreReasons: (n) => `And ${n} more`,
    count: (n) => `${n} ${n === 1 ? "country" : "countries"}`,
    nextDeadline: (date, title) => `Next deadline: ${title}, ${date}`,
    registrations: (n) => (n === 0 ? "No registrations yet" : `${n} ${n === 1 ? "registration" : "registrations"}`),
    viewLabel: (c) => `View ${c}`,
    manage: "Manage registrations",
    list: "Countries and registrations",
  },
  upcoming: {
    title: "Deadlines in the next 45 days",
    lead: "Spanish tax forms we can calculate from your registrations, plus your own reminders.",
    emptyTitle: "Nothing falls due in the next 45 days",
    emptyText: "We calculate deadlines for OSS, IOSS, form 349, Intrastat and Spanish VAT for companies not established in Spain, from the registrations you have entered. Deadlines in other countries depend on who handles your registrations there.",
    daysLeft: (n) => (n === 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`),
    soon: "Due soon",
    custom: "Your reminder",
    caption: "Deadlines in the next 45 days",
    cta: "Add your registrations",
  },
  threshold: {
    title: "EU distance-sales threshold",
    lead: "Your sales to consumers in other EU countries this year and last year, against the €10,000 threshold.",
    thisYear: "This year",
    lastYear: "Last year",
    ofThreshold: (a, t) => `${a} of ${t}`,
    meterLabel: "Share of the €10,000 threshold reached this year",
    percent: (n) => `${n}% of the threshold`,
    noSalesTitle: "No sales data yet",
    noSales: "We have no distance sales on record for you, so we cannot tell where you stand against the €10,000 threshold. That is not the same as being below it.",
    hasOss: "You have an OSS registration on record, so this is for your information.",
    salesCta: "Enter your sales",
    lastYearLine: (a, y) => `${y}: ${a}`,
    uncountedTitle: "Some rows in your files were not counted",
    uncounted: (n, r) => `${n} ${n === 1 ? "row" : "rows"} in your imported files ${n === 1 ? "was" : "were"} left out: ${r}. ${n === 1 ? "It is" : "They are"} not in this figure, so your real sales may be higher than shown. Fix the file and import it again to count them.`,
    uncountedReasons: {
      currency: "a currency other than euros, or none",
      amount: "an amount we could not read",
      date: "a date we could not read",
      country: "a destination we could not read",
      customer: "a customer type we did not recognise",
      negative: "months and countries with more refunds than sales",
    },
  },
  estimate: { label: "Estimate, not a tax return", advice: "It is not tax or legal advice." },
};

const es: HomeCopy = {
  profile: {
    title: "Cuéntanos dónde y cómo vendes",
    text: "El estado por país se calcula con tus respuestas: dónde vendes, dónde tienes stock, tus canales y tus productos. Son unos dos minutos.",
    cta: "Completar el perfil",
    askAdmin: "Un titular o administrador de esta empresa tiene que completar el perfil.",
  },
  countries: {
    title: "Estado por país",
    lead: "Cómo está cada país según los datos que has introducido. Abre un país para ver los registros que hay detrás.",
    light: {
      green: "Sin pendientes según tus datos",
      amber: "Revisar",
      red: "Acción necesaria",
      no_data: "Sin datos",
      nothing_to_track: "Nada que seguir aquí",
      not_tracked: "No lo seguimos aquí",
    },
    noReasons: {
      green: "Nada que revisar en este país por ahora.",
      nothing_to_track: "Tus respuestas no indican ningún registro que seguir en este país.",
      not_tracked: "En el estado solo seguimos los países de la UE y el Reino Unido.",
    },
    moreReasons: (n) => `Y ${n} más`,
    count: (n) => `${n} ${n === 1 ? "país" : "países"}`,
    nextDeadline: (date, title) => `Próximo plazo: ${title}, ${date}`,
    registrations: (n) => (n === 0 ? "Aún sin registros" : `${n} ${n === 1 ? "registro" : "registros"}`),
    viewLabel: (c) => `Ver ${c}`,
    manage: "Gestionar registros",
    list: "Países y registros",
  },
  upcoming: {
    title: "Plazos de los próximos 45 días",
    lead: "Modelos tributarios españoles que podemos calcular con tus registros, más tus propios recordatorios.",
    emptyTitle: "No vence nada en los próximos 45 días",
    emptyText: "Calculamos los plazos de la OSS, la IOSS, el modelo 349, Intrastat y el IVA español de empresas no establecidas en España, a partir de los registros que has introducido. Los plazos de otros países dependen de quien lleve allí tus registros.",
    daysLeft: (n) => (n === 0 ? "Hoy" : n === 1 ? "Mañana" : `En ${n} días`),
    soon: "Vence pronto",
    custom: "Tu recordatorio",
    caption: "Plazos de los próximos 45 días",
    cta: "Añade tus registros",
  },
  threshold: {
    title: "Umbral de ventas a distancia en la UE",
    lead: "Tus ventas a consumidores de otros países de la UE este año y el anterior, frente al umbral de 10.000 €.",
    thisYear: "Este año",
    lastYear: "El año pasado",
    ofThreshold: (a, t) => `${a} de ${t}`,
    meterLabel: "Parte del umbral de 10.000 € alcanzada este año",
    percent: (n) => `${n} % del umbral`,
    noSalesTitle: "Aún no hay datos de ventas",
    noSales: "No tenemos ventas a distancia tuyas, así que no podemos decir cómo estás frente al umbral de 10.000 €. Eso no es lo mismo que estar por debajo.",
    hasOss: "Ya tienes un registro OSS, así que esto es solo informativo.",
    salesCta: "Introducir tus ventas",
    lastYearLine: (a, y) => `${y}: ${a}`,
    uncountedTitle: "Hay filas de tus archivos sin contar",
    uncounted: (n, r) => `${n === 1 ? "Una fila" : `${n} filas`} de tus archivos importados ${n === 1 ? "se ha dejado fuera" : "se han dejado fuera"}: ${r}. No ${n === 1 ? "está" : "están"} en esta cifra, así que tus ventas reales pueden ser mayores que las que ves. Corrige el archivo e impórtalo de nuevo para que cuenten.`,
    uncountedReasons: {
      currency: "una moneda que no es el euro, o ninguna",
      amount: "un importe que no se ha podido leer",
      date: "una fecha que no se ha podido leer",
      country: "un destino que no se ha podido leer",
      customer: "un tipo de cliente que no se reconoce",
      negative: "meses y países con más devoluciones que ventas",
    },
  },
  estimate: { label: "Estimación, no una declaración", advice: "No es asesoramiento fiscal ni jurídico." },
};

const CATALOGUE: Record<PlatformLang, HomeCopy> = { en, es };
export const homeCopy = (lang: PlatformLang): HomeCopy => CATALOGUE[lang];
