/**
 * Consulta al VIES (VAT Information Exchange System) de la Comisión Europea: interfaz REST pública y documentada,
 * `POST https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number` con `{ countryCode, vatNumber }` (esquema oficial:
 * https://ec.europa.eu/assets/taxud/vow-information/swagger_publicVAT.yaml, comprobado el 08/12/2026). Solo se ejecuta en el servidor
 * (ruta `/api/vies/` y tarea programada): el navegador nunca habla con la Comisión.
 *
 * El resultado es un conjunto CERRADO de estados. Lo que importa a quien lo usa:
 *  - `valid` / `invalid`: el VIES contestó y dijo sí o no. «Inválido» no es «mal escrito»: es que el VIES no lo tiene como activo.
 *  - `unavailable`: el VIES, o el Estado miembro que contesta por él, no ha podido responder (MS_UNAVAILABLE, TIMEOUT, saturación…).
 *    NUNCA se presenta como «inválido»: no se sabe nada. Se reintenta más tarde.
 *  - `bad_input`: el VIES rechazó la forma del número (INVALID_INPUT).
 *
 * El esquema oficial no enumera los códigos de error: los de abajo son los que devuelve el servicio en producción. Todo código que no
 * se reconoce cae en `unavailable` (falla hacia «no sé», nunca hacia «inválido»).
 *
 * Sin estado ni caché: el nombre y la dirección que devuelve el VIES son datos de la empresa consultada (y, si es un autónomo,
 * personales); no se guardan, ni se registran, ni se ponen en ninguna clave de caché. Módulo puro salvo `fetch` (inyectable).
 */
import { viesCode } from "./format";

export const VIES_ENDPOINT = "https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number";
/** Tope de espera de la consulta (el VIES tarda a veces varios segundos cuando un Estado miembro va lento). */
export const VIES_TIMEOUT_MS = 8_000;
/** Tope del cuerpo que se lee de la respuesta: la real cabe en 1 KB. */
const MAX_BODY_CHARS = 64 * 1024;

export type UnavailableReason = "member_state" | "timeout" | "busy" | "service" | "network" | "bad_response";

export type ViesResult =
  | { state: "valid" | "invalid"; requestDate: string; name?: string; address?: string; reference?: string }
  | { state: "unavailable"; reason: UnavailableReason; /** El VIES nos bloquea o se saturó globalmente (IP_BLOCKED, GLOBAL_MAX_*): hay que dejar de preguntar un rato (src/lib/vies/guard.ts). Nunca sale a la respuesta pública. */ blocked?: true }
  | { state: "bad_input" };

const MEMBER_STATE = new Set(["MS_UNAVAILABLE"]);
const TIMEOUT = new Set(["TIMEOUT"]);
const BUSY = new Set(["MS_MAX_CONCURRENT_REQ", "MS_MAX_CONCURRENT_REQ_TIME", "VAT_BLOCKED"]);
const BLOCKED = new Set(["GLOBAL_MAX_CONCURRENT_REQ", "GLOBAL_MAX_CONCURRENT_REQ_TIME", "IP_BLOCKED"]);

/** Clasifica un código de error del VIES. Los desconocidos son «servicio no disponible». */
function classifyError(code: string): ViesResult {
  if (code === "INVALID_INPUT") return { state: "bad_input" };
  if (MEMBER_STATE.has(code)) return { state: "unavailable", reason: "member_state" };
  if (TIMEOUT.has(code)) return { state: "unavailable", reason: "timeout" };
  if (BLOCKED.has(code)) return { state: "unavailable", reason: "busy", blocked: true };
  if (BUSY.has(code)) return { state: "unavailable", reason: "busy" };
  return { state: "unavailable", reason: "service" };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** El VIES escribe «---» (y a veces «N/A») cuando el Estado miembro no cede el dato. Controles y marcas de dirección fuera. */
function optionalText(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  // eslint-disable-next-line no-control-regex
  const t = v.replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F​-‏‪-‮⁦-⁩﻿]/g, "").replace(/\s*\n\s*/g, ", ").replace(/\s+/g, " ").trim();
  if (t === "" || /^(?:-+|n\/a|---)$/i.test(t)) return undefined;
  return t.slice(0, max);
}

const validDate = (v: unknown): string | undefined => {
  if (typeof v !== "string" || v.length > 40) return undefined;
  const t = Date.parse(v);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
};

/**
 * Interpreta la respuesta del VIES. `httpStatus` y `body` (ya decodificado como JSON; cualquier otra cosa es una respuesta rota) más
 * la hora de la consulta (`now`, del reloj inyectable) para cuando el VIES no ponga `requestDate`. No lanza nunca.
 */
export function parseViesResponse(httpStatus: number, body: unknown, request: { country: string; number: string }, now: Date): ViesResult {
  if (!isRecord(body)) return { state: "unavailable", reason: httpStatus >= 500 || httpStatus === 429 ? "service" : "bad_response" };

  // Errores: `{ actionSucceed: false, errorWrappers: [{ error }] }` (documentado).
  const wrappers = Array.isArray(body.errorWrappers) ? body.errorWrappers : null;
  if (wrappers && wrappers.length > 0) {
    const codes = wrappers.map((w) => (isRecord(w) && typeof w.error === "string" ? w.error.toUpperCase().slice(0, 64) : "UNKNOWN"));
    // Con varios, gana el que dice «no sé» antes que «forma incorrecta»: no se acusa al usuario de un fallo del servicio.
    const results = codes.map(classifyError);
    return results.find((r) => r.state === "unavailable") ?? results[0]!;
  }
  if (body.actionSucceed === false) return { state: "unavailable", reason: "service" };

  // Solo una respuesta de éxito HTTP puede dar un sí o un no.
  if (httpStatus < 200 || httpStatus >= 300) return { state: "unavailable", reason: httpStatus === 429 || httpStatus >= 500 ? "service" : "bad_response" };

  // La respuesta tiene que ser de lo que se preguntó (nunca se enseña el dato de otro número).
  if (typeof body.countryCode === "string" && body.countryCode.toUpperCase() !== viesCode(request.country)) return { state: "unavailable", reason: "bad_response" };
  if (typeof body.vatNumber === "string" && body.vatNumber.replace(/[\s.\-]/g, "").toUpperCase() !== request.number) return { state: "unavailable", reason: "bad_response" };

  // `userError` lo trae la variante GET (y, a veces, la POST): VALID, INVALID, INVALID_INPUT o un código de indisponibilidad.
  const userError = typeof body.userError === "string" ? body.userError.toUpperCase().slice(0, 64) : null;
  let verdict: boolean;
  if (userError === "VALID") verdict = true;
  else if (userError === "INVALID") verdict = false;
  else if (userError !== null && userError !== "") return classifyError(userError);
  else {
    const flag = typeof body.valid === "boolean" ? body.valid : typeof body.isValid === "boolean" ? body.isValid : null;
    if (flag === null) return { state: "unavailable", reason: "bad_response" };
    verdict = flag;
  }
  const requestDate = validDate(body.requestDate) ?? now.toISOString();
  if (!verdict) return { state: "invalid", requestDate };
  const reference = typeof body.requestIdentifier === "string" && /^[A-Za-z0-9_-]{4,64}$/.test(body.requestIdentifier) ? body.requestIdentifier : undefined;
  const name = optionalText(body.name, 200);
  const address = optionalText(body.address, 400);
  return { state: "valid", requestDate, ...(name ? { name } : {}), ...(address ? { address } : {}), ...(reference ? { reference } : {}) };
}

export interface ViesDeps {
  fetch?: typeof fetch;
  timeoutMs?: number;
  now?: () => Date;
}

/**
 * Pregunta al VIES por un número YA normalizado (`normaliseVat`). Nunca lanza: un fallo de red, un tiempo agotado o una respuesta
 * rota son `unavailable`. No registra nada (ni el número ni la respuesta).
 */
export async function checkVies(request: { country: string; number: string }, deps: ViesDeps = {}): Promise<ViesResult> {
  const doFetch = deps.fetch ?? fetch;
  const now = deps.now ?? (() => new Date());
  const timeoutMs = deps.timeoutMs ?? VIES_TIMEOUT_MS;
  try {
    const res = await doFetch(VIES_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ countryCode: viesCode(request.country), vatNumber: request.number }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    if (text.length > MAX_BODY_CHARS) return { state: "unavailable", reason: "bad_response" };
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    return parseViesResponse(res.status, body, request, now());
  } catch (e) {
    const name = e instanceof Error ? e.name : "";
    return { state: "unavailable", reason: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network" };
  }
}
