import { cleanCaseText, cleanCaseTitle } from "@/lib/app/case-text";
import { GENERAL_REQUEST_ID, eligibleFor, serviceById } from "@/content/service-catalog";
import { isEu27 } from "@/rules/countries";

/**
 * Núcleo de las acciones de `/app/servicios/` (unidad D9): validar, decidir y traducir errores de la base a un conjunto CERRADO de
 * códigos. Sin Next ni Supabase: recibe el repositorio (que usa la sesión de la persona, nunca el rol de servicio) y se prueba con
 * dobles. La autorización (sesión, condiciones, pertenencia y rol de `entityId`) la hace quien llama con `requireEntityAccessLimited`;
 * la base la repite con RLS, el límite diario y `terms_ok()`.
 */
export type ServiceErrorCode =
  | "invalid" // dato no válido (texto vacío, demasiado largo o con caracteres no permitidos; servicio desconocido)
  | "ineligible" // el servicio no se ofrece a una empresa de ese país
  | "forbidden" // sin sesión, empresa ajena, rol insuficiente o RLS
  | "not_found" // expediente que no existe o no es de la persona
  | "closed" // expediente cerrado o cancelado: no admite mensajes
  | "terms" // condiciones sin aceptar (la base lo exige)
  | "rate" // demasiadas peticiones o mensajes
  | "daily_limit" // tope diario de solicitudes
  | "unavailable";

export type FailureField = "serviceId" | "body";
export type ServiceResult<T> = { ok: true; data: T } | { ok: false; code: ServiceErrorCode; field?: FailureField };

/** Error de la base de datos tal como lo da PostgREST (o un repositorio de prueba). */
export type DbErrorLike = { code?: string; message?: string } | null | undefined;

/** Traduce el error de la base. El mensaje original no sale ni se registra; solo se usa para distinguir los límites propios. */
export function mapDbError(e: DbErrorLike): ServiceErrorCode {
  const code = typeof e?.code === "string" ? e.code : "";
  const msg = typeof e?.message === "string" ? e.message : "";
  if (msg.includes("case_daily_limit")) return "daily_limit";
  if (msg.includes("message_rate_limit")) return "rate";
  if (msg.includes("terms_not_accepted")) return "terms";
  // Espejo del catálogo en la base (migración 20261207160000_services.sql): servicio de un país que no se ofrece a esta empresa.
  if (msg.includes("case_service_ineligible")) return "ineligible";
  if (code === "42501") return "forbidden";
  if (code === "23514" || code === "23502" || code.startsWith("22")) return "invalid";
  return "unavailable";
}

export interface ServicesRepo {
  /** `open_client_case(p_entity, p_service_id, p_title, p_body)`: expediente y primer mensaje juntos o nada. */
  openCase(input: { entityId: string; serviceId: string; title: string; body: string }): Promise<{ id: string | null; error: DbErrorLike }>;
  /** Expediente de la persona en esa empresa (id, empresa y cliente), o null. Un error de lectura se propaga. */
  findOwnCase(input: { entityId: string; caseId: string; userId: string }): Promise<{ id: string; status: string } | null>;
  insertMessage(input: { caseId: string; userId: string; body: string }): Promise<{ error: DbErrorLike }>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isCaseId = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

/** Título del expediente: siempre en español (lo lee el equipo en el panel) y siempre del catálogo, nunca texto de la persona. */
export function caseTitleFor(serviceId: string): string {
  if (serviceId === GENERAL_REQUEST_ID) return "Consulta general";
  return serviceById(serviceId)?.title.es ?? "Solicitud";
}

export interface RequestInput {
  serviceId: unknown;
  note: unknown;
}

/** Primer mensaje cuando la persona no escribe nota: deja constancia de qué se pidió, sin inventar contenido. */
export function defaultNote(serviceId: string): string {
  return `Solicitud desde el área privada: ${caseTitleFor(serviceId)}.`;
}

export async function requestServiceCore(
  deps: { repo: ServicesRepo },
  args: { entityId: string; country: string; input: RequestInput },
): Promise<ServiceResult<{ caseId: string; serviceId: string }>> {
  const id = args.input.serviceId;
  const isGeneral = id === GENERAL_REQUEST_ID;
  const service = typeof id === "string" ? serviceById(id) : undefined;
  if (!isGeneral && !service) return { ok: false, code: "invalid", field: "serviceId" };
  if (service && !eligibleFor(service, args.country, isEu27(args.country))) return { ok: false, code: "ineligible", field: "serviceId" };
  const serviceId = id as string;

  const rawNote = typeof args.input.note === "string" ? args.input.note : "";
  let body: string;
  if (rawNote.trim() === "") {
    // La consulta general necesita contar qué se necesita; un servicio del catálogo ya dice lo que pide.
    if (isGeneral) return { ok: false, code: "invalid", field: "body" };
    body = defaultNote(serviceId);
  } else {
    const note = cleanCaseText(rawNote);
    if (!note.ok) return { ok: false, code: "invalid", field: "body" };
    body = note.value;
  }
  const title = cleanCaseTitle(caseTitleFor(serviceId));
  if (!title.ok) return { ok: false, code: "unavailable" };

  const r = await deps.repo.openCase({ entityId: args.entityId, serviceId, title: title.value, body }).catch(() => null);
  if (!r) return { ok: false, code: "unavailable" };
  if (r.error || !r.id) return { ok: false, code: r.error ? mapDbError(r.error) : "unavailable" };
  return { ok: true, data: { caseId: r.id, serviceId } };
}

export async function sendCaseMessageCore(
  deps: { repo: ServicesRepo },
  args: { entityId: string; userId: string; caseId: unknown; body: unknown },
): Promise<ServiceResult<{ caseId: string }>> {
  if (!isCaseId(args.caseId)) return { ok: false, code: "not_found" };
  const body = cleanCaseText(args.body);
  if (!body.ok) return { ok: false, code: "invalid", field: "body" };
  let found: { id: string; status: string } | null;
  try {
    found = await deps.repo.findOwnCase({ entityId: args.entityId, caseId: args.caseId.toLowerCase(), userId: args.userId });
  } catch {
    return { ok: false, code: "unavailable" };
  }
  if (!found) return { ok: false, code: "not_found" };
  if (found.status === "closed" || found.status === "cancelled") return { ok: false, code: "closed" };
  const r = await deps.repo.insertMessage({ caseId: found.id, userId: args.userId, body: body.value }).catch(() => ({ error: { code: "XX000" } as DbErrorLike }));
  if (r.error) return { ok: false, code: mapDbError(r.error) };
  return { ok: true, data: { caseId: found.id } };
}
