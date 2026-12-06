/**
 * Enlace .ics: la carga sobre la base de datos (auditoría D6, H1). El cupo de fallos por IP no puede dejar pasar mil secretos
 * aleatorios bien formados a `calendar_feed_resolve`: sin la base, 429. La memoria de resúmenes vistos hace poco solo decide si se
 * deja pasar a la base; el archivo nunca se sirve sin consultarla (revocar o sustituir el enlace sigue funcionando al momento).
 */
import { describe, expect, it } from "vitest";
import { respondFeed, type FeedDeps } from "@/server/calendar/feed";
import { createKnownHashes, FEED_KNOWN_MAX, FEED_KNOWN_TTL_MS } from "@/server/calendar/feed-cache";
import { generateFeedToken, hashFeedToken } from "@/server/calendar/feed-token";
import { acquireCalendarFeedColdLookup, allowCalendarFeedMalformed, calendarFeedMalformedExhausted, allowCalendarFeedFetch, allowCalendarFeedMiss, allowCalendarFeedUnknownLookup, calendarFeedMissesExhausted, CALENDAR_FEED_UNKNOWN_LOOKUPS_PER_MINUTE } from "@/server/auth/limiters";

const E = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const bundle = () => ({
  entity: { id: E, legal_name: "Acme GmbH", country_of_establishment: "DE", intra_eu_operations: true, intrastat_obliged: false, created_at: "2026-12-01T10:00:00Z" },
  registrations: [],
  marks: [],
  custom: [],
});
const req = () => new Request("https://x.test/api/calendar/t.ics");

/** Dependencias con los límites REALES sobre un reloj propio (cada prueba, una época distinta: el limitador es global del proceso). */
function live(epoch: number, resolve: FeedDeps["resolve"]) {
  const clock = { t: epoch };
  const calls = { db: 0 };
  const deps: FeedDeps = {
    resolve: async (h) => (calls.db++, resolve(h)),
    now: () => new Date("2027-01-20T10:00:00Z"),
    baseUrl: "https://asesoriafiscalecommerce.es",
    allowFetch: (h) => allowCalendarFeedFetch(h, clock.t),
    missesExhausted: (ip) => calendarFeedMissesExhausted(ip, clock.t),
    recordMiss: (ip) => void allowCalendarFeedMiss(ip, clock.t),
    known: createKnownHashes({ now: () => clock.t }),
    allowUnknownLookup: () => allowCalendarFeedUnknownLookup(clock.t),
    malformedExhausted: (ip) => calendarFeedMalformedExhausted(ip, clock.t),
    recordMalformed: (ip) => void allowCalendarFeedMalformed(ip, clock.t),
    acquireColdLookup: (ip) => acquireCalendarFeedColdLookup(ip),
  };
  return { deps, calls, clock };
}

describe("enlace .ics: la base de datos no se amplifica", () => {
  it("1000 peticiones desde UNA IP con secretos aleatorios bien formados llegan como mucho 30 veces a la base; el resto, 429 sin consultarla", async () => {
    const { deps, calls } = live(Date.UTC(2040, 0, 1), async () => null);
    const codes: Record<number, number> = {};
    for (let i = 0; i < 1000; i++) {
      const r = await respondFeed(req(), `${generateFeedToken()}.ics`, "198.51.100.77", deps);
      codes[r.status] = (codes[r.status] ?? 0) + 1;
    }
    expect(codes).toEqual({ 404: 30, 429: 970 });
    expect(calls.db).toBe(30);
  });

  it("muchas IP distintas (cada una dentro de su cupo) tampoco superan el cupo global por proceso de búsquedas desconocidas", async () => {
    const { deps, calls } = live(Date.UTC(2041, 0, 1), async () => null);
    const codes: Record<number, number> = {};
    for (let i = 0; i < 2000; i++) {
      const r = await respondFeed(req(), `${generateFeedToken()}.ics`, `203.0.${Math.floor(i / 250)}.${i % 250}`, deps);
      codes[r.status] = (codes[r.status] ?? 0) + 1;
      if (r.status === 429 && calls.db >= CALENDAR_FEED_UNKNOWN_LOOKUPS_PER_MINUTE) expect(r.headers.get("retry-after")).toBe("60");
    }
    expect(calls.db).toBe(CALENDAR_FEED_UNKNOWN_LOOKUPS_PER_MINUTE);
    expect(codes[404]).toBe(CALENDAR_FEED_UNKNOWN_LOOKUPS_PER_MINUTE);
    expect(codes[429]).toBe(2000 - CALENDAR_FEED_UNKNOWN_LOOKUPS_PER_MINUTE);
  });

  it("un secreto visto hace poco sigue llegando a la base aunque la IP haya agotado sus fallos; un secreto desconocido de esa IP, no", async () => {
    const token = generateFeedToken();
    const { deps, calls } = live(Date.UTC(2042, 0, 1), async (h) => (h === hashFeedToken(token) ? bundle() : null));
    expect((await respondFeed(req(), `${token}.ics`, "192.0.2.9", deps)).status).toBe(200);
    for (let i = 0; i < 30; i++) await respondFeed(req(), `${generateFeedToken()}.ics`, "192.0.2.9", deps); // agota los fallos de la IP
    const before = calls.db;
    expect((await respondFeed(req(), `${generateFeedToken()}.ics`, "192.0.2.9", deps)).status).toBe(429);
    expect(calls.db).toBe(before); // sin tocar la base
    expect((await respondFeed(req(), `${token}.ics`, "192.0.2.9", deps)).status).toBe(200);
    expect(calls.db).toBe(before + 1); // el conocido SÍ se consulta (la memoria no sirve el archivo)
  });

  it("la memoria nunca sirve el archivo: un enlace revocado deja de servirse en la petición siguiente y sale de la memoria", async () => {
    const token = generateFeedToken();
    let revoked = false;
    const { deps, calls } = live(Date.UTC(2043, 0, 1), async (h) => (!revoked && h === hashFeedToken(token) ? bundle() : null));
    expect((await respondFeed(req(), `${token}.ics`, "192.0.2.10", deps)).status).toBe(200);
    expect(deps.known.has(hashFeedToken(token))).toBe(true);
    revoked = true;
    expect((await respondFeed(req(), `${token}.ics`, "192.0.2.10", deps)).status).toBe(404);
    expect(deps.known.has(hashFeedToken(token))).toBe(false);
    expect(calls.db).toBe(2); // cada petición consultó la base
  });

  it("un fallo de la base no mete nada en la memoria ni cuenta como fallo de la IP", async () => {
    const token = generateFeedToken();
    const { deps } = live(Date.UTC(2044, 0, 1), async () => { throw new Error("down"); });
    expect((await respondFeed(req(), `${token}.ics`, "192.0.2.11", deps)).status).toBe(503);
    expect(deps.known.has(hashFeedToken(token))).toBe(false);
    expect(calendarFeedMissesExhausted("192.0.2.11", Date.UTC(2044, 0, 1))).toBe(false);
  });

  it("el cupo de descargas de un secreto conocido se aplica antes de la base (120 por hora)", async () => {
    const token = generateFeedToken();
    const { deps, calls } = live(Date.UTC(2045, 0, 1), async (h) => (h === hashFeedToken(token) ? bundle() : null));
    let ok = 0;
    for (let i = 0; i < 150; i++) if ((await respondFeed(req(), `${token}.ics`, "192.0.2.12", deps)).status === 200) ok++;
    expect(ok).toBe(120);
    expect(calls.db).toBe(120); // las 30 de más: 429 sin consultar
  });
});

describe("memoria de resúmenes vistos (LRU con caducidad y tamaño acotado)", () => {
  const h = (n: number) => n.toString(16).padStart(64, "0");
  it("caduca al pasar el TTL y no se renueva al consultarla", () => {
    let now = 1_000;
    const k = createKnownHashes({ now: () => now });
    k.add(h(1));
    now += FEED_KNOWN_TTL_MS - 1;
    expect(k.has(h(1))).toBe(true);
    now += 2;
    expect(k.has(h(1))).toBe(false);
  });
  it("tamaño acotado: al pasar el tope desaloja el menos reciente, y consultarla lo mantiene vivo", () => {
    const k = createKnownHashes({ max: 3, now: () => 1 });
    k.add(h(1)); k.add(h(2)); k.add(h(3));
    expect(k.has(h(1))).toBe(true); // 1 pasa a ser el más reciente
    k.add(h(4)); // desaloja el 2
    expect([k.has(h(1)), k.has(h(2)), k.has(h(3)), k.has(h(4))]).toEqual([true, false, true, true]);
    expect(k.size()).toBe(3);
  });
  it("por defecto está acotada y remove la vacía", () => {
    expect(FEED_KNOWN_MAX).toBeGreaterThan(0);
    expect(FEED_KNOWN_MAX).toBeLessThanOrEqual(10_000);
    const k = createKnownHashes();
    k.add(h(7));
    k.remove(h(7));
    expect(k.has(h(7))).toBe(false);
  });
});
