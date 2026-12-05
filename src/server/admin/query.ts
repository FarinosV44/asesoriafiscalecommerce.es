/**
 * Utilidades PURAS del backoffice: lectura segura de los parámetros de la URL y cursores de paginación por clave.
 * Sin Next ni Supabase (se prueban con vitest). Las listas cerradas son las de las funciones SQL (migraciones
 * 20261203220000 y 20261205120000): lo que no esté en ellas se descarta antes de llegar a la base.
 */
export const PLAN_IDS = ["free", "control", "empresa"] as const;
export type PlanId = (typeof PLAN_IDS)[number];
export const SUBSCRIPTION_STATUSES = ["active", "trialing", "past_due", "canceled", "incomplete", "unpaid"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const PLAN_LABEL: Record<string, string> = { free: "Gratis", control: "Control", empresa: "Empresa" };

export const STATUS_LABEL: Record<SubscriptionStatus | "none", string> = {
  active: "Activa",
  trialing: "En prueba",
  past_due: "Pago pendiente",
  canceled: "Cancelada",
  incomplete: "Incompleta",
  unpaid: "Impagada",
  none: "Sin suscripción",
};

type Raw = string | string[] | undefined | null;
const first = (v: Raw) => (Array.isArray(v) ? v[0] : (v ?? undefined));

export const MAX_SEARCH = 100;

export function parseSearch(v: Raw): string {
  return (first(v) ?? "").trim().slice(0, MAX_SEARCH);
}

export function parsePlan(v: Raw): PlanId | null {
  const s = first(v);
  return (PLAN_IDS as readonly string[]).includes(s ?? "") ? (s as PlanId) : null;
}

export function parseStatus(v: Raw): SubscriptionStatus | null {
  const s = first(v);
  return (SUBSCRIPTION_STATUSES as readonly string[]).includes(s ?? "") ? (s as SubscriptionStatus) : null;
}

const TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (v: string) => UUID.test(v);

export interface KeyCursor {
  ts: string;
  id: string;
}

/** Cursor «<timestamp>|<uuid>». La marca de tiempo se conserva tal cual (microsegundos): no se pasa por Date. */
export function parseCursor(v: Raw): KeyCursor | null {
  const s = first(v);
  if (!s) return null;
  const [ts, id, ...rest] = s.split("|");
  if (rest.length > 0 || !ts || !id || !TS.test(ts) || !UUID.test(id)) return null;
  return { ts, id: id.toLowerCase() };
}

export function encodeCursor(c: KeyCursor): string {
  return `${c.ts}|${c.id}`;
}

/** Parámetros del listado, ya validados, para volver a montar una URL con ellos. */
export function listHref(base: string, params: Record<string, string | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const qs = sp.toString();
  return qs ? `${base}?${qs}` : base;
}
