import { classifyDbError, DbError, failure, type DomainLog, type DomainResult } from "../db-errors";
import { summariseEpr, type EprExpectation, type EprQuantityInput, type EprRegistrationInput, type EprSummary } from "@/rules/epr-summary";
import { planForEntity } from "@/rules/status";
import { deleteQuantitySchema, failedFields, listQuantitiesSchema, parseSaveQuantity, summarySchema } from "./validate";

/**
 * Operaciones de EPR del área privada (cantidades y resumen), sin Next ni Supabase: todo lo externo entra por `EprDeps`.
 *
 * Autorización: el repositorio de producción (`supabase-repo.ts`) usa el cliente de SESIÓN del usuario, así que la RLS de
 * `epr_quantities` decide (lectura para miembros y profesional asignado; escritura solo owner y admin; segundo factor). El
 * servicio no vuelve a calcular permisos con datos del cliente: traduce el resultado de la base (denegado, sin filas, tope).
 * Una escritura denegada por la RLS es `forbidden`; un cambio o borrado sin fila visible es `not_found` (no se distingue «no
 * existe» de «no es tuya»).
 *
 * Reintentos: `saveEprQuantity` es idempotente por clave (empresa, país, flujo, categoría, año, periodo): repetirla con los
 * mismos datos deja la misma fila; si dos reintentos chocan en el alta, el perdedor actualiza la fila ganadora. `deleteEprQuantity`
 * repetida devuelve `deleted: false` sin error.
 *
 * La fecha de hoy viene de `deps.today()` (reloj inyectable; en producción, `todayInMadrid(new Date())`).
 */
export type EprQuantityRow = EprQuantityInput & { id: string; entity_id: string };

export interface EprRepo {
  /** Fila de la clave, si el usuario la ve. */
  findQuantity(key: QuantityKey): Promise<{ id: string } | null>;
  insertQuantity(row: QuantityKey & { unit: string; quantity: number }): Promise<{ id: string }>;
  /** `null` si no hay fila visible con ese id en esa empresa. */
  updateQuantity(entityId: string, id: string, patch: { unit: string; quantity: number }): Promise<{ id: string } | null>;
  /** `true` si borró una fila. */
  deleteQuantity(entityId: string, id: string): Promise<boolean>;
  listQuantities(entityId: string, filter?: { year?: number }): Promise<EprQuantityRow[]>;
  /** Registros `kind = 'epr'` de la empresa. */
  listEprRegistrations(entityId: string): Promise<EprRegistrationInput[]>;
  getEntityProfile(entityId: string): Promise<{ country_of_establishment: string; compliance_profile: unknown } | null>;
}

export type QuantityKey = { entity_id: string; country: string; stream: string; category: string; year: number; period: string };

export interface EprDeps {
  repo: EprRepo;
  /** Hoy en hora de Madrid, AAAA-MM-DD. */
  today(): string;
  log?: DomainLog;
}

const invalid = (fields: string[]): DomainResult<never> => ({ ok: false, error: "invalid", fields });

/** Alta o cambio de la cantidad de una clave (idempotente). */
export async function saveEprQuantity(deps: EprDeps, raw: unknown): Promise<DomainResult<{ id: string; created: boolean }>> {
  const parsed = parseSaveQuantity(raw);
  if (!parsed.ok) return { ok: false, error: "invalid", fields: parsed.fields, ...(parsed.detail ? { detail: parsed.detail } : {}) };
  const v = parsed.value;
  const key: QuantityKey = { entity_id: v.entityId, country: v.country, stream: v.stream, category: v.category, year: v.year, period: v.period };
  const values = { unit: v.unit, quantity: v.quantity };
  try {
    const existing = await deps.repo.findQuantity(key);
    if (existing) {
      const updated = await deps.repo.updateQuantity(v.entityId, existing.id, values);
      return updated ? { ok: true, data: { id: updated.id, created: false } } : { ok: false, error: "not_found" };
    }
    try {
      const row = await deps.repo.insertQuantity({ ...key, ...values });
      return { ok: true, data: { id: row.id, created: true } };
    } catch (e) {
      // Carrera entre reintentos: otra petición dio de alta la misma clave. La segunda actualiza esa fila.
      if (classifyDbError(e).detail !== "duplicate") throw e;
      const winner = await deps.repo.findQuantity(key);
      if (!winner) throw e;
      const updated = await deps.repo.updateQuantity(v.entityId, winner.id, values);
      return updated ? { ok: true, data: { id: updated.id, created: false } } : { ok: false, error: "not_found" };
    }
  } catch (e) {
    return failure("epr.save", e, deps.log);
  }
}

/** Borra una cantidad. Repetirlo no falla. */
export async function deleteEprQuantity(deps: EprDeps, raw: unknown): Promise<DomainResult<{ deleted: boolean }>> {
  const parsed = deleteQuantitySchema.safeParse(raw);
  if (!parsed.success) return invalid(failedFields(parsed.error));
  try {
    return { ok: true, data: { deleted: await deps.repo.deleteQuantity(parsed.data.entityId, parsed.data.id) } };
  } catch (e) {
    return failure("epr.delete", e, deps.log);
  }
}

export async function listEprQuantities(deps: EprDeps, raw: unknown): Promise<DomainResult<EprQuantityRow[]>> {
  const parsed = listQuantitiesSchema.safeParse(raw);
  if (!parsed.success) return invalid(failedFields(parsed.error));
  try {
    return { ok: true, data: await deps.repo.listQuantities(parsed.data.entityId, parsed.data.year ? { year: parsed.data.year } : undefined) };
  } catch (e) {
    return failure("epr.list", e, deps.log);
  }
}

/**
 * Requisitos EPR que `status.ts` calcula para el perfil de la empresa (`planForEntity`): país y flujo con su nivel. Solo
 * «identificado» y «posible»; «revisión profesional» no se convierte en un registro que falta. `null` = perfil incompleto.
 */
export function eprExpectations(entity: { country_of_establishment: string; compliance_profile: unknown }): EprExpectation[] | null {
  const plan = planForEntity(entity);
  if (!plan) return null;
  return plan.requirements
    .filter((r) => r.kind === "epr" && r.stream && (r.level === "identified" || r.level === "possible"))
    .map((r) => ({ country: r.country, stream: r.stream!, level: r.level as "identified" | "possible" }));
}

export type EprSummaryResult = { summary: EprSummary; profileComplete: boolean };

/**
 * Resumen por país y flujo de una empresa. Sin la empresa visible (no existe o no es del usuario) devuelve `not_found`.
 * Con el perfil de cumplimiento incompleto, el resumen sale sin requisitos (`profileComplete: false`).
 */
export async function getEprSummary(deps: EprDeps, raw: unknown): Promise<DomainResult<EprSummaryResult>> {
  const parsed = summarySchema.safeParse(raw);
  if (!parsed.success) return invalid(failedFields(parsed.error));
  const { entityId, lang, years, periodicity } = parsed.data;
  try {
    const entity = await deps.repo.getEntityProfile(entityId);
    if (!entity) return { ok: false, error: "not_found" };
    const [registrations, quantities] = await Promise.all([deps.repo.listEprRegistrations(entityId), deps.repo.listQuantities(entityId)]);
    const expectations = eprExpectations(entity);
    const summary = summariseEpr({
      registrations,
      quantities,
      ...(expectations ? { expectations } : {}),
      ...(periodicity ? { periodicity } : {}),
      ...(years ? { years } : {}),
      today: deps.today(),
      ...(lang ? { lang } : {}),
    });
    return { ok: true, data: { summary, profileComplete: expectations !== null } };
  } catch (e) {
    if (e instanceof RangeError) return invalid(["years"]);
    return failure("epr.summary", e, deps.log);
  }
}

export { DbError };
