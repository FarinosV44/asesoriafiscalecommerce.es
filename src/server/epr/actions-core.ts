import { planLimitText } from "@/content/plan-limits";
import { authCopy } from "@/content/platform/auth-copy";
import { eprCopy } from "@/content/platform/epr-copy";
import { isMaterial, SPAIN } from "@/lib/app/epr-input";
import type { PlatformLang } from "@/lib/platform-lang";
import { periodMonths, type EprPeriod } from "@/rules/epr-summary";
import { roleAtLeast, UUID_RE, type EntityRole } from "@/server/app/entity-core";
import { deleteEprQuantity, saveEprQuantity, type EprDeps, type EprQuantityRow } from "./service";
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

/** Texto del derecho de plan según lo que se intenta: guardar enseña «cambia de plan para añadir»; quitar no (I11). */
type Intent = "save" | "remove";
const planFailure = (deps: EprActionDeps, intent: Intent, saved = 0): EprActionFailure =>
  fail("plan", intent === "remove" ? eprCopy(deps.lang).errors.planRemove : planLimitText("epr", deps.lang), { saved });

/** Comprobaciones comunes. Devuelve el id de la empresa o el fallo. */
async function guard(deps: EprActionDeps, raw: Record<string, unknown>, intent: Intent): Promise<{ entityId: string } | EprActionFailure> {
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
    if (!(await deps.planAllowsEpr(entityId))) return planFailure(deps, intent);
  } catch {
    // Sin poder leer el plan se aplica Gratis: falla cerrado respecto a lo de pago.
    return planFailure(deps, intent);
  }
  return { entityId };
}

/**
 * Un error de dominio de los servicios → fallo de la pantalla. `field` es el material de la línea que falló (para enfocarlo). Si ya
 * se guardaron líneas (`saved > 0`), el mensaje dice cuántas de cuántas y la causa: guardar es una escritura por línea, no una
 * transacción (el todo o nada real exige una RPC transaccional, pendiente en docs/APP-DESIGN.md).
 */
function serviceFailure(lang: PlatformLang, intent: Intent, r: { error: string; detail?: string }, ctx: { saved: number; total: number; field?: string }): EprActionFailure {
  const c = eprCopy(lang);
  const server = authCopy(lang).server;
  let code: EprActionCode;
  let cause: string;
  switch (r.error) {
    case "forbidden":
      [code, cause] = ["forbidden", c.errors.forbidden];
      break;
    case "not_found":
      [code, cause] = ["not_found", c.errors.notFound];
      break;
    case "plan_limit":
      [code, cause] = ["plan", intent === "remove" ? c.errors.planRemove : planLimitText("epr", lang)];
      break;
    case "limit":
      [code, cause] = ["limit", c.errors.limit];
      break;
    case "conflict":
      [code, cause] = r.detail === "period_overlap" ? ["overlap", c.errors.overlap] : ["failed", server.failed];
      break;
    case "invalid":
      [code, cause] = ["invalid", c.errors.invalid];
      break;
    default:
      [code, cause] = ["failed", server.failed];
  }
  const message = ctx.saved > 0 ? c.errors.partial(ctx.saved, ctx.total, cause, code === "failed") : cause;
  return fail(code, message, { saved: ctx.saved, ...(ctx.field ? { field: ctx.field } : {}) });
}

/**
 * Guarda los kilos por material de España (envases, siempre en kilos) de un año y un periodo. Antes de escribir nada
 * valida TODAS las líneas y comprueba que ninguna solape con un periodo ya guardado (misma regla por meses que el disparador de la
 * base de datos): si algo falla, se rechaza el lote entero sin escribir. Después escribe línea a línea (idempotente por clave, repetir
 * es seguro); un fallo a mitad (tope de filas, carrera con otro solape, plan) se detiene, señala el material y dice cuántas guardó.
 * No es una transacción: el todo o nada real exige una RPC (pendiente).
 */
export async function saveMaterialsCore(deps: EprActionDeps, raw: unknown): Promise<EprSaveResult> {
  const input = asRecord(raw);
  const g = await guard(deps, input, "save");
  if ("ok" in g) return g;
  const c = eprCopy(deps.lang);
  const items = Array.isArray(input.items) ? input.items : [];
  if (items.length === 0 || items.length > 6) return fail("invalid", c.spain.nothing);

  const seen = new Set<string>();
  const rows: Array<Record<string, unknown>> = [];
  let year = 0;
  let period: EprPeriod = "Y";
  for (const it of items) {
    const item = asRecord(it);
    if (!isMaterial(item.category) || seen.has(item.category)) return fail("invalid", c.errors.invalid, { field: typeof item.category === "string" ? item.category : undefined });
    seen.add(item.category);
    const row = { entityId: g.entityId, country: SPAIN, stream: "packaging", category: item.category, year: input.year, period: input.period, unit: "kg", quantity: item.quantity };
    const checked = parseSaveQuantity(row);
    if (!checked.ok) return fail("invalid", c.errors.invalid, { field: checked.fields.includes("quantity") ? item.category : checked.fields[0], ambiguous: checked.detail === "ambiguous_separator" });
    rows.push(row);
    year = checked.value.year;
    period = checked.value.period as EprPeriod;
  }

  // Solapes con lo ya guardado de ese año, antes de escribir ninguna línea (M1 de la auditoría).
  let existing: EprQuantityRow[];
  try {
    existing = await deps.epr().repo.listQuantities(g.entityId, { year });
  } catch {
    return fail("failed", authCopy(deps.lang).server.failed);
  }
  const [from, to] = periodMonths(period);
  for (const row of rows) {
    const clash = existing.some((q) => {
      if (q.country !== SPAIN || q.stream !== "packaging" || q.category !== row.category || q.year !== year || q.period === period) return false;
      const [qf, qt] = periodMonths(q.period as EprPeriod);
      return qf <= to && from <= qt;
    });
    if (clash) return fail("overlap", c.errors.overlap, { field: row.category as string });
  }

  let saved = 0;
  for (const row of rows) {
    const r = await saveEprQuantity(deps.epr(), row);
    if (!r.ok) return serviceFailure(deps.lang, "save", r, { saved, total: rows.length, field: row.category as string });
    saved += 1;
  }
  return { ok: true, saved };
}

/** Quita una cantidad de la empresa. Repetirlo no falla. */
export async function removeQuantityCore(deps: EprActionDeps, raw: unknown): Promise<EprRemoveResult> {
  const input = asRecord(raw);
  const g = await guard(deps, input, "remove");
  if ("ok" in g) return g;
  // Un id mal formado no se distingue de uno que no existe (I1): nada que ver con el formato de las cantidades.
  if (typeof input.id !== "string" || !UUID_RE.test(input.id)) return fail("not_found", eprCopy(deps.lang).errors.notFound);
  const r = await deleteEprQuantity(deps.epr(), { entityId: g.entityId, id: input.id });
  return r.ok ? { ok: true } : serviceFailure(deps.lang, "remove", r, { saved: 0, total: 0 });
}
