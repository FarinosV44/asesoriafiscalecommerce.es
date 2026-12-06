import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Textos de la vista de grupo `/app/grupo/` (D-081, plan Empresa; D-066: inglés primero). Sin reglas nuevas: resume por empresa lo que ya
 * calculan los módulos de Países y registros (D5), Calendario (D6) y Ventas (D7). Todo es una estimación según los datos introducidos.
 */
export interface GroupCopy {
  meta: { title: string };
  title: string;
  lead: string;
  summary: (companies: number) => string;
  capped: (shown: number, total: number) => string;
  open: string;
  openFor: (name: string) => string;
  countriesTitle: string;
  noCountries: string;
  registrationsTitle: string;
  noRegistrations: string;
  status: { granted: string; requested: string; in_progress: string; planned: string; suspended: string; deregistered: string; not_required: string };
  deadlinesTitle: string;
  noDeadlines: (days: number) => string;
  deadlineMore: (n: number) => string;
  deadlineIn: (days: number) => string;
  thresholdTitle: string;
  thresholdOf: (current: string, limit: string, percent: number) => string;
  profileMissing: string;
  unavailable: string;
  empty: string;
  estimate: string;
  upsell: { title: string; text: string; cta: string };
  noOwner: string;
}

const en: GroupCopy = {
  meta: { title: "Group overview" },
  title: "Group overview",
  lead: "All your companies at a glance: where each one operates, how its registrations stand, what is due next and how close it is to the distance-selling threshold.",
  summary: (n) => (n === 1 ? "1 company" : `${n} companies`),
  capped: (shown, total) => `Showing the first ${shown} of ${total} companies. Open the others from the company list.`,
  open: "Open company",
  openFor: (name) => ` ${name}`,
  countriesTitle: "Countries",
  noCountries: "No countries to follow yet.",
  registrationsTitle: "Registrations",
  noRegistrations: "No registrations entered.",
  status: { granted: "Granted", requested: "Applied for", in_progress: "In progress", planned: "Planned", suspended: "Suspended", deregistered: "Deregistered", not_required: "Not required" },
  deadlinesTitle: "Next deadlines",
  noDeadlines: (days) => `Nothing due in the next ${days} days.`,
  deadlineMore: (n) => `and ${n} more`,
  deadlineIn: (d) => (d === 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`),
  thresholdTitle: "Distance-selling threshold",
  thresholdOf: (current, limit, percent) => `${current} of ${limit} (${percent}%)`,
  profileMissing: "Complete this company's compliance profile to see its countries and deadlines.",
  unavailable: "We could not load this company. Open it to check.",
  empty: "You are not the owner of any company yet.",
  estimate: "An estimate from the data you entered, not a filing or legal advice. The same figures, per company, are in Countries, Calendar and Sales.",
  upsell: {
    title: "The group overview is part of the Empresa plan",
    text: "See every company you own in one place. Your current plan does not include it.",
    cta: "See plans",
  },
  noOwner: "The group overview lists the companies you own.",
};

const es: GroupCopy = {
  meta: { title: "Vista de grupo" },
  title: "Vista de grupo",
  lead: "Todas tus empresas de un vistazo: dónde opera cada una, cómo van sus registros, qué vence antes y cuánto le falta para el umbral de ventas a distancia.",
  summary: (n) => (n === 1 ? "1 empresa" : `${n} empresas`),
  capped: (shown, total) => `Se muestran las primeras ${shown} de ${total} empresas. Abre las demás desde la lista de empresas.`,
  open: "Abrir empresa",
  openFor: (name) => ` ${name}`,
  countriesTitle: "Países",
  noCountries: "Aún no hay países que seguir.",
  registrationsTitle: "Registros",
  noRegistrations: "No hay registros anotados.",
  status: { granted: "Concedidos", requested: "Solicitados", in_progress: "En trámite", planned: "Previstos", suspended: "Suspendidos", deregistered: "De baja", not_required: "No exigidos" },
  deadlinesTitle: "Próximos plazos",
  noDeadlines: (days) => `Nada vence en los próximos ${days} días.`,
  deadlineMore: (n) => `y ${n} más`,
  deadlineIn: (d) => (d === 0 ? "hoy" : d === 1 ? "mañana" : `en ${d} días`),
  thresholdTitle: "Umbral de ventas a distancia",
  thresholdOf: (current, limit, percent) => `${current} de ${limit} (${percent} %)`,
  profileMissing: "Completa el perfil de cumplimiento de esta empresa para ver sus países y plazos.",
  unavailable: "No hemos podido cargar esta empresa. Ábrela para comprobarlo.",
  empty: "Todavía no eres propietario de ninguna empresa.",
  estimate: "Una estimación con los datos que has introducido, no una presentación ni asesoramiento jurídico. Las mismas cifras, por empresa, están en Países, Calendario y Ventas.",
  upsell: {
    title: "La vista de grupo forma parte del plan Empresa",
    text: "Ve todas tus empresas en un solo sitio. Tu plan actual no la incluye.",
    cta: "Ver planes",
  },
  noOwner: "La vista de grupo lista las empresas de las que eres propietario.",
};

const BY_LANG: Record<PlatformLang, GroupCopy> = { en, es };
export const groupCopy = (lang: PlatformLang): GroupCopy => BY_LANG[lang];
