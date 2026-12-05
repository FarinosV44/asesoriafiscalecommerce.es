/**
 * Errores de base de datos de los servicios del área privada (EPR, productos…) traducidos a un conjunto cerrado de resultados.
 * El mensaje original de la base nunca sale hacia el cliente ni se registra: puede llevar nombres de columnas, valores o
 * identificadores. Solo se guarda el tipo y el código SQLSTATE.
 *
 * Códigos de Postgres: 42501 (privilegio o RLS), 23505 (único), 23514 (check), 23502/23503 (not null, clave foránea), clase 22
 * (datos no válidos), P0001 (excepción de los disparadores de las migraciones: `hard_limit:<tabla>`, `epr_period_overlap`,
 * `cross_entity_reference:<columna>`, `product_registration_kind`).
 */
export type DomainErrorKind = "forbidden" | "not_found" | "conflict" | "invalid" | "limit" | "unavailable";

export type DomainFailure = { ok: false; error: DomainErrorKind; /** Pista estable y sin datos del usuario. */ detail?: string; /** Campos no válidos (solo nombres). */ fields?: string[] };
export type DomainResult<T> = { ok: true; data: T } | DomainFailure;

/** Lo que lanza un repositorio cuando la base devuelve un error. */
export class DbError extends Error {
  readonly code: string | undefined;
  constructor(code: string | undefined, message: string) {
    super(message);
    this.name = "DbError";
    this.code = code;
  }
}

export type DbErrorLike = { code?: string; message?: string } | null | undefined;

/** Convierte el error de PostgREST o de un repositorio en un resultado cerrado. */
export function classifyDbError(e: unknown): { error: DomainErrorKind; detail?: string; code?: string } {
  const code = typeof (e as DbErrorLike)?.code === "string" ? (e as { code: string }).code : undefined;
  const message = typeof (e as DbErrorLike)?.message === "string" ? (e as { message: string }).message : "";
  if (code === "42501") return { error: "forbidden", code };
  if (code === "23505") return { error: "conflict", detail: "duplicate", code };
  if (code === "P0001" || code === undefined) {
    if (message.startsWith("hard_limit:")) return { error: "limit", detail: message.slice("hard_limit:".length).split(/\s/)[0], code };
    if (message.includes("epr_period_overlap")) return { error: "conflict", detail: "period_overlap", code };
    if (message.startsWith("cross_entity_reference:")) return { error: "invalid", detail: "cross_entity_reference", code };
    if (message.includes("product_registration_kind")) return { error: "invalid", detail: "registration_kind", code };
  }
  if (code === "23514" || code === "23502" || code === "23503" || (code !== undefined && code.startsWith("22"))) return { error: "invalid", code };
  return { error: "unavailable", ...(code ? { code } : {}) };
}

/** Registro sin datos personales: operación, resultado y código. Nunca el cuerpo de la petición. */
export type DomainLog = (event: { op: string; error: DomainErrorKind; code?: string }) => void;

export function failure(op: string, e: unknown, log?: DomainLog): DomainFailure {
  const c = classifyDbError(e);
  log?.({ op, error: c.error, ...(c.code ? { code: c.code } : {}) });
  return { ok: false, error: c.error, ...(c.detail ? { detail: c.detail } : {}) };
}
