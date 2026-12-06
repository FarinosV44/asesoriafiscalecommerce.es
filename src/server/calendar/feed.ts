import { CALENDAR_VERSION } from "@/rules/calendar";
import { todayInMadrid } from "@/rules/today";
import { buildFeed } from "./ics";
import type { KnownHashes } from "./feed-cache";
import { hashFeedToken, parseFeedPathToken } from "./feed-token";
import { buildItems, parseBundle } from "./items";

/**
 * Respuesta del enlace .ics (unidad D6), sin Next ni Supabase: todo lo externo entra por `FeedDeps`.
 *
 * Seguridad: el secreto del enlace es lo único que identifica a la persona (los clientes de calendario no llevan sesión). Solo se
 * trabaja con su resumen SHA-256; la base de datos lo resuelve a UNA empresa y a UNA persona (`calendar_feed_resolve`, service_role) y
 * devuelve únicamente los datos de esa empresa. Todo lo que no es un enlace válido (forma incorrecta, desconocido, desactivado,
 * persona que ya no es miembro) responde el mismo 404 sin cuerpo informativo. Límites: por secreto (las descargas válidas) y por IP
 * solo para los intentos fallidos (Google Calendar descarga desde direcciones compartidas). Nunca se registra el secreto ni su resumen.
 *
 * Carga sobre la base de datos (auditoría H1): una IP con los fallos agotados NO llega a la base con un secreto que la base no
 * reconoció hace poco (`known`): 429 sin consulta. Aparte, un cupo global por proceso (`allowUnknownLookup`) acota las búsquedas de
 * secretos desconocidos aunque vengan de muchas IP. Un secreto que la base reconoció hace poco SIEMPRE se consulta de nuevo en la base
 * (nunca se sirve el archivo desde la memoria), así que revocarlo o sustituirlo surte efecto en la petición siguiente.
 */
export interface FeedDeps {
  /** Resuelve el resumen del secreto a los datos de la empresa (o null). Lanza si la base de datos falla. */
  resolve(tokenHash: string): Promise<unknown>;
  now(): Date;
  baseUrl: string;
  /** Descarga válida: ¿cabe en el cupo de este secreto? */
  allowFetch(tokenHash: string): boolean;
  /** ¿Se agotó ya el cupo de intentos fallidos de esta IP? (null: IP no identificable: un cupo global más estricto). */
  missesExhausted(ip: string | null): boolean;
  /** Anota un intento fallido de esta IP. */
  recordMiss(ip: string | null): void;
  /** Resúmenes que la base reconoció hace poco: solo deciden si se deja pasar a la base; no sirven el archivo. */
  known: KnownHashes;
  /** Cupo global por proceso de búsquedas en la base de resúmenes desconocidos (cualquier IP). */
  allowUnknownLookup(): boolean;
  log?(line: string): void;
}

const BASE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
} as const;

const notFound = () => new Response("Not found\n", { status: 404, headers: { ...BASE_HEADERS, "Content-Type": "text/plain; charset=utf-8" } });
const limited = (retryAfterSeconds = 3600) => new Response("Too many requests\n", { status: 429, headers: { ...BASE_HEADERS, "Content-Type": "text/plain; charset=utf-8", "Retry-After": String(retryAfterSeconds) } });

/** `?lang=en|es`; cualquier otra cosa, inglés (D-066). */
export function feedLang(url: string): "en" | "es" {
  try {
    return new URL(url).searchParams.get("lang") === "es" ? "es" : "en";
  } catch {
    return "en";
  }
}

export async function respondFeed(req: Request, segment: string, ip: string | null, deps: FeedDeps): Promise<Response> {
  const token = parseFeedPathToken(segment);
  // Mal formado: no llega a la base de datos; solo cuenta contra el cupo de fallos de la IP.
  if (!token) {
    if (deps.missesExhausted(ip)) return limited();
    deps.recordMiss(ip);
    return notFound();
  }
  // Bien formado. Un secreto que la base reconoció hace poco llega siempre a la base (Google Calendar y las redes compartidas descargan
  // desde la misma dirección, aunque otros hayan agotado los fallos de esa IP) y gasta su cupo de descargas ANTES de consultarla. Uno que
  // no se reconoce solo llega a la base si la IP aún tiene fallos disponibles y cabe en el cupo global del proceso: si no, 429 sin
  // tocar la base (los fallos solo cuentan contra la IP; las descargas válidas, contra el cupo del secreto).
  const hash = hashFeedToken(token);
  const known = deps.known.has(hash);
  if (known) {
    if (!deps.allowFetch(hash)) return limited();
  } else {
    if (deps.missesExhausted(ip)) return limited();
    if (!deps.allowUnknownLookup()) return limited(60);
  }
  let raw: unknown;
  try {
    raw = await deps.resolve(hash);
  } catch {
    deps.log?.("[calendar] feed resolve failed");
    return new Response("Service unavailable\n", { status: 503, headers: { ...BASE_HEADERS, "Content-Type": "text/plain; charset=utf-8", "Retry-After": "300" } });
  }
  if (raw === null || raw === undefined) {
    deps.known.remove(hash);
    if (deps.missesExhausted(ip)) return limited();
    deps.recordMiss(ip);
    return notFound();
  }
  if (!known && !deps.allowFetch(hash)) return limited();
  // La base de datos no es un límite de confianza: una forma inesperada no se publica.
  const bundle = parseBundle(raw);
  if (!bundle) {
    deps.log?.("[calendar] feed bundle invalid");
    return new Response("Service unavailable\n", { status: 503, headers: { ...BASE_HEADERS, "Content-Type": "text/plain; charset=utf-8", "Retry-After": "300" } });
  }
  deps.known.add(hash);
  const lang = feedLang(req.url);
  const now = deps.now();
  const body = buildFeed({
    calendarName: bundle.entity.legal_name,
    items: buildItems(bundle, todayInMadrid(now), lang),
    stamp: now,
    lang,
    entityId: bundle.entity.id,
    calendarVersion: CALENDAR_VERSION,
    baseUrl: deps.baseUrl,
  });
  return new Response(req.method === "HEAD" ? null : body, {
    status: 200,
    headers: { ...BASE_HEADERS, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="ecc-deadlines.ics"' },
  });
}
