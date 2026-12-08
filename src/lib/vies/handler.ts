/**
 * Lógica de `POST /api/vies/` (comprobador público de NIF-IVA, D-097), separada de la ruta para probarla sin Next.
 *
 * Orden de las comprobaciones (cada una antes de gastar nada de lo siguiente):
 *  1. Origen: solo el propio sitio (la herramienta y su versión embebida). Otra web no usa esta ruta como pasarela al VIES.
 *  2. Tamaño y forma del cuerpo (JSON de menos de 1 KB con `country` y `number` de texto).
 *  3. Límite por IP (20 consultas en 10 minutos; las IPv6 se agrupan en /56). Sin IP identificable se aplica solo lo global (como `/api/leads/`).
 *  4. Forma del número por país (src/lib/vies/format.ts): una consulta que el VIES rechazaría por forma no sale y NO gasta cupo global.
 *  5. Protección del VIES y de la tarea diaria: cortacircuitos (10 minutos de pausa tras un bloqueo del VIES), cupo global (60 por minuto y
 *     2.000 al día) y tope de 3 consultas simultáneas (src/lib/vies/guard.ts); por encima, «ocupado» SIN llamar al VIES.
 *  6. Consulta al VIES desde el servidor, con tope de 8 s (src/lib/vies/client.ts).
 *
 * Privacidad: el número viaja del navegador a esta ruta y de ella al VIES, y nada más. No se guarda, no se registra, no se pone en una
 * clave de caché ni se manda a analítica. El registro lleva solo el resultado y el motivo (un recuento, no un dato): `vies_check`
 * con `state` y `reason`. La respuesta es `no-store`.
 */
import { groupIpKey } from "@/server/auth/ip-group";
import { limitIp } from "@/lib/client-ip";
import { allow } from "@/lib/leads/rate-limit";
import { sameOriginRequest } from "@/lib/security/same-origin";
import { readBodyCapped } from "@/server/billing/body";
import { checkVies, type ViesResult } from "./client";
import { breakerOpen, breakerSecondsLeft, enter, leave, tripBreaker } from "./guard";
import { normaliseVat, type VatIssue } from "./format";

export const MAX_BODY_BYTES = 1024;
export const IP_LIMIT = { max: 20, windowMs: 10 * 60_000 } as const;
/** Cupo global por minuto y por día: el comprobador es gratuito y público, y la IP de salida es la misma que usa la Vigilancia VIES. */
export const GLOBAL_LIMIT = { max: 60, windowMs: 60_000 } as const;
export const DAILY_LIMIT = { max: 2000, windowMs: 24 * 60 * 60_000 } as const;
/** Segundos de `retry-after` de cada límite (la ventana; el diario, una hora: cuando se agota se vuelve a mirar cada hora). */
const RETRY_AFTER = { ip: String(IP_LIMIT.windowMs / 1000), global: String(GLOBAL_LIMIT.windowMs / 1000), daily: "3600" } as const;

export type ViesApiBody =
  | { ok: true; result: ViesResult }
  | { ok: false; error: "forbidden" | "bad_request" | "too_large" | "rate_limited" | VatIssue };

export interface ViesHandlerDeps {
  check?: (r: { country: string; number: string }) => Promise<ViesResult>;
  now?: () => number;
  env?: Record<string, string | undefined>;
  log?: (line: string) => void;
}

const HEADERS = { "cache-control": "no-store", "content-type": "application/json; charset=utf-8" } as const;
const json = (body: ViesApiBody, status: number, extra: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...extra } });

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export async function handleViesCheck(req: Request, deps: ViesHandlerDeps = {}): Promise<Response> {
  const log = deps.log ?? ((l: string) => console.info(l));
  const now = deps.now ?? Date.now;
  const h = req.headers;
  if (!sameOriginRequest(h.get("origin"), h.get("host"), h.get("x-forwarded-host"))) return json({ ok: false, error: "forbidden" }, 403);

  // Tamaño: la cabecera (si la hay) y, sobre todo, lo que se lee de verdad (flujo con tope, aunque no haya Content-Length).
  const raw = await readBodyCapped(req, MAX_BODY_BYTES);
  if (!raw.ok) return raw.reason === "too_large" ? json({ ok: false, error: "too_large" }, 413) : json({ ok: false, error: "bad_request" }, 400);
  let body: unknown;
  try {
    body = JSON.parse(raw.text);
  } catch {
    return json({ ok: false, error: "bad_request" }, 400);
  }
  if (!isRecord(body) || typeof body.country !== "string" || typeof body.number !== "string") return json({ ok: false, error: "bad_request" }, 400);

  const t = now();
  const ip = limitIp(h, (deps.env ?? process.env) as NodeJS.ProcessEnv, t);
  if (ip !== null && !allow(`vies-check:${groupIpKey(ip, 56)}`, IP_LIMIT.max, IP_LIMIT.windowMs, t)) return json({ ok: false, error: "rate_limited" }, 429, { "retry-after": RETRY_AFTER.ip });

  const n = normaliseVat(body.country, body.number);
  if (!n.ok) return json({ ok: false, error: n.issue }, 422);

  // Solo una consulta que va a salir al VIES gasta cupo global.
  const busy: ViesApiBody = { ok: true, result: { state: "unavailable", reason: "busy" } };
  if (breakerOpen(t)) {
    log(JSON.stringify({ event: "vies_check", state: "unavailable", reason: "paused" }));
    return json(busy, 200, { "retry-after": String(breakerSecondsLeft(t)) });
  }
  if (!allow("vies-global:all", GLOBAL_LIMIT.max, GLOBAL_LIMIT.windowMs, t)) return json({ ok: false, error: "rate_limited" }, 429, { "retry-after": RETRY_AFTER.global });
  if (!allow("vies-global-day:all", DAILY_LIMIT.max, DAILY_LIMIT.windowMs, t)) return json({ ok: false, error: "rate_limited" }, 429, { "retry-after": RETRY_AFTER.daily });
  if (!enter()) {
    log(JSON.stringify({ event: "vies_check", state: "unavailable", reason: "concurrency" }));
    return json(busy, 200, { "retry-after": "5" });
  }
  let result: ViesResult;
  try {
    result = await (deps.check ?? ((r) => checkVies(r)))({ country: n.country, number: n.number });
  } finally {
    leave();
  }
  if (result.state === "unavailable" && result.blocked) {
    tripBreaker(now());
    result = { state: "unavailable", reason: result.reason }; // el motivo interno no sale a la respuesta
  }
  // Solo el desenlace: nunca el número, el país ni lo que devuelve el VIES.
  log(JSON.stringify({ event: "vies_check", state: result.state, ...(result.state === "unavailable" ? { reason: result.reason } : {}) }));
  return json({ ok: true, result }, 200);
}
