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
 * persona que ya no es miembro) responde el mismo 404 sin cuerpo informativo. Límites: por secreto (las descargas válidas de un
 * enlace conocido, que no se limitan por IP: Google Calendar descarga desde direcciones compartidas); por IP, los intentos fallidos con
 * secretos bien formados, las peticiones mal formadas (cubo aparte) y las búsquedas frías en vuelo; y un cupo global por proceso para
 * las búsquedas frías. Nunca se registra el secreto ni su resumen.
 *
 * Carga sobre la base de datos (auditoría H1 y M1): una IP con los fallos agotados NO llega a la base con un secreto que la base no
 * reconoció hace poco (`known`, 7 días): 429 sin consulta. Una búsqueda fría ocupa un hueco por IP ANTES de esperar a la base
 * (`acquireColdLookup`: sin él, una ráfaga concurrente pasaría entera antes de anotarse ningún fallo) y un cupo global por proceso
 * (`allowUnknownLookup`) acota las búsquedas de secretos desconocidos aunque vengan de muchas IP. Un secreto que la base reconoció hace
 * poco SIEMPRE se consulta de nuevo en la base (nunca se sirve el archivo desde la memoria), así que revocarlo o sustituirlo surte
 * efecto en la petición siguiente. Sin IP identificable no hay cubo de fallos para las bien formadas: las limita el cupo global.
 */
export interface FeedDeps {
  /** Resuelve el resumen del secreto a los datos de la empresa (o null). Lanza si la base de datos falla. */
  resolve(tokenHash: string): Promise<unknown>;
  now(): Date;
  baseUrl: string;
  /** Descarga válida: ¿cabe en el cupo de este secreto? */
  allowFetch(tokenHash: string): boolean;
  /** ¿Se agotó ya el cupo de intentos fallidos con secretos bien formados de esta IP? (solo se pregunta con IP identificable). */
  missesExhausted(ip: string | null): boolean;
  /** Anota un intento fallido con un secreto bien formado de esta IP (solo se llama con IP identificable). */
  recordMiss(ip: string | null): void;
  /** ¿Se agotó el cubo de peticiones mal formadas de esta IP (o el global sin IP)? Es un cubo aparte de los fallos bien formados. */
  malformedExhausted(ip: string | null): boolean;
  /** Anota una petición mal formada. */
  recordMalformed(ip: string | null): void;
  /** Ocupa un hueco de búsqueda fría en vuelo de esta IP (clave `ip ?? "no-ip"`); null si ya tiene el máximo. Se libera con la función devuelta. */
  acquireColdLookup(ip: string | null): (() => void) | null;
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
  // Mal formado: no llega a la base de datos; solo cuenta en su cubo propio (no bloquea a las bien formadas).
  if (!token) {
    if (deps.malformedExhausted(ip)) return limited();
    deps.recordMalformed(ip);
    return notFound();
  }
  // Bien formado. Un secreto que la base reconoció hace poco llega siempre a la base (Google Calendar y las redes compartidas descargan
  // desde la misma dirección, aunque otros hayan agotado los fallos de esa IP) y gasta su cupo de descargas ANTES de consultarla. Uno que
  // no se reconoce solo llega a la base si la IP aún tiene fallos disponibles, le queda un hueco en vuelo y cabe en el cupo global del
  // proceso: si no, 429 sin tocar la base (los fallos solo cuentan contra la IP; las descargas válidas, contra el cupo del secreto).
  // Sin IP identificable no hay cubo de fallos: esas búsquedas las limitan el hueco `no-ip` y el cupo global.
  const hash = hashFeedToken(token);
  const known = deps.known.has(hash);
  const counted = ip !== null;
  let release: (() => void) | null = null;
  if (known) {
    if (!deps.allowFetch(hash)) return limited();
  } else {
    if (counted && deps.missesExhausted(ip)) return limited();
    // El hueco se toma ANTES de esperar a la base: el fallo de la IP solo se anota después, y una ráfaga concurrente pasaría entera.
    release = deps.acquireColdLookup(ip);
    if (!release) return limited(10);
  }
  let raw: unknown;
  try {
    // El cupo global se comprueba DENTRO del try: si rechaza o lanza, el hueco en vuelo se libera igualmente en `finally`.
    if (!known && !deps.allowUnknownLookup()) return limited(60);
    raw = await deps.resolve(hash);
  } catch {
    deps.log?.("[calendar] feed resolve failed");
    return new Response("Service unavailable\n", { status: 503, headers: { ...BASE_HEADERS, "Content-Type": "text/plain; charset=utf-8", "Retry-After": "300" } });
  } finally {
    release?.();
  }
  if (raw === null || raw === undefined) {
    deps.known.remove(hash);
    if (counted) {
      if (deps.missesExhausted(ip)) return limited();
      deps.recordMiss(ip);
    }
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
