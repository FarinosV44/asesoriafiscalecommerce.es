/**
 * Lógica de `POST /api/vies/` (comprobador público de NIF-IVA, D-097), separada de la ruta para probarla sin Next.
 *
 * Orden de las comprobaciones (cada una antes de gastar nada de lo siguiente):
 *  1. Origen: solo el propio sitio (la herramienta y su versión embebida). Otra web no usa esta ruta como pasarela al VIES.
 *  2. Tamaño y forma del cuerpo (JSON de menos de 1 KB con `country` y `number` de texto).
 *  3. Límites: por IP (20 consultas en 10 minutos; las IPv6 se agrupan en /56) y global (240 por minuto, para no saturar al VIES ni
 *     que el comprobador quede como fuente de tráfico). Sin IP identificable se aplica solo el global (como `/api/leads/`).
 *  4. Forma del número por país (src/lib/vies/format.ts): una consulta que el VIES rechazaría por forma no sale.
 *  5. Consulta al VIES desde el servidor, con tope de 8 s (src/lib/vies/client.ts).
 *
 * Privacidad: el número viaja del navegador a esta ruta y de ella al VIES, y nada más. No se guarda, no se registra, no se pone en una
 * clave de caché ni se manda a analítica. El registro lleva solo el resultado y el motivo (un recuento, no un dato): `vies_check`
 * con `state` y `reason`. La respuesta es `no-store`.
 */
import { groupIpKey } from "@/server/auth/ip-group";
import { limitIp } from "@/lib/client-ip";
import { allow } from "@/lib/leads/rate-limit";
import { sameOriginRequest } from "@/lib/security/same-origin";
import { checkVies, type ViesResult } from "./client";
import { normaliseVat, type VatIssue } from "./format";

export const MAX_BODY_BYTES = 1024;
export const IP_LIMIT = { max: 20, windowMs: 10 * 60_000 } as const;
export const GLOBAL_LIMIT = { max: 240, windowMs: 60_000 } as const;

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

  // Tamaño: la cabecera (si la hay) y, sobre todo, lo que se lee de verdad.
  const declared = Number(h.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return json({ ok: false, error: "too_large" }, 413);
  let text: string;
  try {
    text = await req.text();
  } catch {
    return json({ ok: false, error: "bad_request" }, 400);
  }
  if (text.length > MAX_BODY_BYTES) return json({ ok: false, error: "too_large" }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ ok: false, error: "bad_request" }, 400);
  }
  if (!isRecord(body) || typeof body.country !== "string" || typeof body.number !== "string") return json({ ok: false, error: "bad_request" }, 400);

  const t = now();
  const ip = limitIp(h, (deps.env ?? process.env) as NodeJS.ProcessEnv, t);
  const limited = (ip !== null && !allow(`vies-check:${groupIpKey(ip, 56)}`, IP_LIMIT.max, IP_LIMIT.windowMs, t)) || !allow("vies-global:all", GLOBAL_LIMIT.max, GLOBAL_LIMIT.windowMs, t);
  if (limited) return json({ ok: false, error: "rate_limited" }, 429, { "retry-after": "60" });

  const n = normaliseVat(body.country, body.number);
  if (!n.ok) return json({ ok: false, error: n.issue }, 422);

  const result = await (deps.check ?? ((r) => checkVies(r)))({ country: n.country, number: n.number });
  // Solo el desenlace: nunca el número, el país ni lo que devuelve el VIES.
  log(JSON.stringify({ event: "vies_check", state: result.state, ...(result.state === "unavailable" ? { reason: result.reason } : {}) }));
  return json({ ok: true, result }, 200);
}
