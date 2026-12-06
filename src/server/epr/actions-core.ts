import { planLimitText } from "@/content/plan-limits";
import { authCopy } from "@/content/platform/auth-copy";
import { eprCopy } from "@/content/platform/epr-copy";
import { isMaterial, SPAIN } from "@/lib/app/epr-input";
import type { PlatformLang } from "@/lib/platform-lang";
import { roleAtLeast, UUID_RE, type EntityRole } from "@/server/app/entity-core";
import { deleteEprQuantity, saveEprQuantity, type EprDeps } from "./service";
import { parseSaveQuantity } from "./validate";

/**
 * Acciones de `/app/epr/` sin Next ni Supabase (unidad EPR, interfaz): los efectos entran como parámetro y se prueban con dobles
 * (mismo patrón que `registrations-core.ts`). Las comprueba, por este orden y SIEMPRE antes de llamar a los servicios de EPR:
 *   1. sesión verificada con condiciones aceptadas y límite por titular;
 *   2. `entityId` explícito (nunca la cookie de empresa activa) y rol owner o admin en ESA empresa, como la RLS de `epr_quantities`;
 *   3. el derecho `epr` del plan de la empresa (APP-DESIGN §2.12, F6: ocultar el botón no es una comprobación; sin derecho no se toca
 *      el repositorio).
 * Los servicios validan la forma de cada campo y la base de datos lo repite (RLS, `check`, disparadores): esto es la primera capa.
 */
export type EprActionCode = "sign_in" | "too_many" | "not_found" | "forbidden" | "plan" | "invalid" | "overlap" | "limit" | "failed";
export type EprActionFailure = {
  ok: false;
  code: EprActionCode;
  message: string;
  /** Material (o `quantity`) de la línea que falla, para enfocarlo. */
  field?: string;
  /** El texto de la cantidad es ambiguo (`1,234`): la pantalla pregunta y reenvía. */
  ambiguous?: boolean;
  /** Líneas ya guardadas antes del fallo (guardar es idempotente: repetir es seguro). */
  saved: number;
};
export type EprSaveResult = { ok: true; saved: number } | EprActionFailure;
export type EprRemoveResult = { ok: true } | EprActionFailure;

export interface EprActionDeps {
  lang: PlatformLang;
  /** Hay sesión verificada (con el segundo factor superado si lo tiene) y condiciones aceptadas. */
  signedIn: boolean;
  /** Límite por titular: true si se permite. */
  allow(): boolean;
  /** Rol de la persona en ESA empresa, de `entity_members` con su propia sesión; null si no es miembro. */
  roleOf(entityId: string): Promise<EntityRole | null>;
  /** El plan de la empresa incluye la función `epr` (`featureAccess`, derechos de la base de datos). */
  planAllowsEpr(entityId: string): Promise<boolean>;
  /** Servicios de EPR con el cliente de sesión de la persona (se crean solo cuando las guardas ya pasaron). */
  epr(): EprDeps;
}

const fail = (code: EprActionCode, message: string, extra: Partial<Pick<EprActionFailure, "field" | "ambiguous" | "saved">> = {}): EprActionFailure => ({ ok: false, code, message, saved: 0, ...extra });

const asRecord = (raw: unknown): Record<string, unknown> => (raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {});

/** Comprobaciones comunes. Devuelve el id de la empresa o el fallo. */
async function guard(deps: EprActionDeps, raw: Record<string, unknown>): Promise<{ entityId: string } | EprActionFailure> {
  const c = eprCopy(deps.lang);
  const server = authCopy(deps.lang).server;
  if (!deps.signedIn) return fail("sign_in", server.signInAgain);
  if (!deps.allow()) return fail("too_many", server.tooMany);
  const entityId = typeof raw.entityId === "string" && UUID_RE.test(raw.entityId) ? raw.entityId.toLowerCase() : null;
  if (!entityId) return fail("not_found", c.errors.notFound);
  let role: EntityRole | null;
  try {
    role = await deps.roleOf(entityId);
  } catch {
    return fail("failed", server.failed);
  }
  if (!role) return fail("not_found", c.errors.notFound);
  if (!roleAtLeast(role, "admin")) return fail("forbidden", c.errors.forbidden);
  try {
    if (!(await deps.planAllowsEpr(entityId))) return fail("plan", planLimitText("epr", deps.lang));
  } catch {
    // Sin poder leer el plan se aplica Gratis: falla cerrado respecto a lo de pago.
    return fail("plan", planLimitText("epr", deps.lang));
  }
  return { entityId };
}

/** Un error de dominio de los servicios → mensaje de la pantalla. */
function serviceFailure(lang: PlatformLang, r: { error: string; detail?: string; fields?: string[] }, saved: number): EprActionFailure {
  const c = eprCopy(lang);
  const server = authCopy(lang).server;
  switch (r.error) {
    case "forbidden":
      return fail("forbidden", c.errors.forbidden, { saved });
    case "not_found":
      return fail("not_found", c.errors.notFound, { saved });
    case "plan_limit":
      return fail("plan", planLimitText("epr", lang), { saved });
    case "limit":
      return fail("limit", c.errors.limit, { saved });
    case "conflict":
      return r.detail === "period_overlap" ? fail("overlap", c.errors.overlap, { saved }) : fail("failed", server.failed, { saved });
    case "invalid":
      return fail("invalid", c.errors.invalid, { saved, ...(r.fields?.[0] ? { field: r.fields[0] } : {}) });
    default:
      return fail("failed", saved > 0 ? c.errors.partial(saved) : server.failed, { saved });
  }
}

/**
 * Guarda los kilos por material de España (envases, siempre en kilos) de un año y un periodo. Primero valida TODAS las líneas (una
 * mala no deja a medias a las demás) y después escribe una a una; cada una es idempotente por clave, así que repetir es seguro. Se
 * detiene en el primer fallo e informa de cuántas guardó.
 */
export async function saveMaterialsCore(deps: EprActionDeps, raw: unknown): Promise<EprSaveResult> {
  const input = asRecord(raw);
  const g = await guard(deps, input);
  if ("ok" in g) return g;
  const c = eprCopy(deps.lang);
  const items = Array.isArray(input.items) ? input.items : [];
  if (items.length === 0 || items.length > 6) return fail("invalid", c.spain.nothing);

  const seen = new Set<string>();
  const rows: Array<Record<string, unknown>> = [];
  for (const it of items) {
    const item = asRecord(it);
    if (!isMaterial(item.category) || seen.has(item.category)) return fail("invalid", c.errors.invalid, { field: typeof item.category === "string" ? item.category : undefined });
    seen.add(item.category);
    const row = { entityId: g.entityId, country: SPAIN, stream: "packaging", category: item.category, year: input.year, period: input.period, unit: "kg", quantity: item.quantity };
    const checked = parseSaveQuantity(row);
    if (!checked.ok) return fail("invalid", c.errors.invalid, { field: checked.fields.includes("quantity") ? item.category : checked.fields[0], ambiguous: checked.detail === "ambiguous_separator" });
    rows.push(row);
  }

  let saved = 0;
  for (const row of rows) {
    const r = await saveEprQuantity(deps.epr(), row);
    if (!r.ok) return serviceFailure(deps.lang, r, saved);
    saved += 1;
  }
  return { ok: true, saved };
}

/** Quita una cantidad de la empresa. Repetirlo no falla. */
export async function removeQuantityCore(deps: EprActionDeps, raw: unknown): Promise<EprRemoveResult> {
  const input = asRecord(raw);
  const g = await guard(deps, input);
  if ("ok" in g) return g;
  const r = await deleteEprQuantity(deps.epr(), { entityId: g.entityId, id: input.id });
  return r.ok ? { ok: true } : serviceFailure(deps.lang, r, 0);
}
