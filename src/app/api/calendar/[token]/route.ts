import { site } from "@/content/site";
import { limitIp } from "@/lib/client-ip";
import { createServiceClient } from "@/lib/supabase/server";
import {
  acquireCalendarFeedColdLookup,
  allowCalendarFeedFetch,
  allowCalendarFeedMalformed,
  allowCalendarFeedMiss,
  allowCalendarFeedUnknownLookup,
  calendarFeedMalformedExhausted,
  calendarFeedMissesExhausted,
} from "@/server/auth/limiters";
import { createKnownHashes } from "@/server/calendar/feed-cache";
import { respondFeed, type FeedDeps } from "@/server/calendar/feed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Memoria por proceso de los resúmenes que la base reconoció hace poco (decide el paso a la base, nunca sirve el archivo). */
const KNOWN = createKnownHashes();
const RESOLVE_TIMEOUT_MS = 8000;

/**
 * Enlace de calendario personal (.ics) de la unidad D6: `/api/calendar/<secreto>.ics?lang=en|es`. Ruta de SERVIDOR sin sesión: la
 * autorización es el secreto (256 bits, solo se guarda su resumen; se puede sustituir o desactivar desde el calendario). Usa
 * service_role solo para una función de la base de datos (`calendar_feed_resolve`) que devuelve los datos de la empresa de ESE
 * secreto y nada más. La lógica y sus límites están en `src/server/calendar/feed.ts`.
 */
function deps(): FeedDeps {
  return {
    async resolve(tokenHash) {
      const db = createServiceClient();
      if (!db) throw new Error("not_configured");
      // Con tiempo máximo: un hueco de búsqueda fría en vuelo se libera al terminar la espera, y una base lenta no lo retiene.
      const { data, error } = await db.rpc("calendar_feed_resolve", { p_hash: tokenHash }).abortSignal(AbortSignal.timeout(RESOLVE_TIMEOUT_MS));
      if (error) throw new Error("db_error");
      return data;
    },
    now: () => new Date(),
    baseUrl: site.url,
    allowFetch: allowCalendarFeedFetch,
    // Sin IP identificable (`limitIp` devuelve null) las bien formadas no tienen cubo de fallos (las limitan el cupo global y el hueco
    // `no-ip`); las mal formadas, un cubo global propio (src/server/auth/limiters.ts).
    missesExhausted: (ip) => calendarFeedMissesExhausted(ip),
    recordMiss: (ip) => void allowCalendarFeedMiss(ip),
    malformedExhausted: (ip) => calendarFeedMalformedExhausted(ip),
    recordMalformed: (ip) => void allowCalendarFeedMalformed(ip),
    acquireColdLookup: (ip) => acquireCalendarFeedColdLookup(ip),
    known: KNOWN,
    allowUnknownLookup: () => allowCalendarFeedUnknownLookup(),
    log: (line) => console.error(line),
  };
}

type Ctx = { params: Promise<{ token: string }> };

async function handle(req: Request, ctx: Ctx) {
  const { token } = await ctx.params;
  return respondFeed(req, typeof token === "string" ? token : "", limitIp(req.headers), deps());
}

export const GET = handle;
export const HEAD = handle;
