/**
 * Enlace .ics, ronda 3 de la auditoría D6 (M1, L1, L2): requisitos, no comportamiento observado.
 *  - Una IP no puede agotar el cupo global de búsquedas frías con una ráfaga concurrente (tope de búsquedas en vuelo por IP).
 *  - Un enlace legítimo y conocido se sigue sirviendo con la IP agotada y tras un ataque desde otras IP (TTL de 7 días).
 *  - Las peticiones mal formadas no bloquean las bien formadas; sin IP, el cubo sin IP no se aplica a las bien formadas.
 */
import { describe, expect, it } from "vitest";
import { respondFeed, type FeedDeps } from "@/server/calendar/feed";
import { createKnownHashes, FEED_KNOWN_TTL_MS } from "@/server/calendar/feed-cache";
import { generateFeedToken, hashFeedToken } from "@/server/calendar/feed-token";
import * as L from "@/server/auth/limiters";

const E = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const bundle = () => ({
  entity: { id: E, legal_name: "Acme GmbH", country_of_establishment: "DE", intra_eu_operations: true, intrastat_obliged: false, created_at: "2026-12-01T10:00:00Z" },
  registrations: [],
  marks: [],
  custom: [],
});
const req = () => new Request("https://x.test/api/calendar/t.ics");
const MIN = 60_000;
const HOUR = 60 * MIN;

/** Dependencias con los límites REALES sobre un reloj propio (cada prueba, una época distinta: el limitador es global del proceso). */
function live(epoch: number, valid: Set<string>, latencyMs = 0) {
  const clock = { t: epoch };
  const calls = { db: 0 };
  const deps = {
    resolve: async (h: string) => {
      calls.db++;
      if (latencyMs) await new Promise((r) => setTimeout(r, latencyMs));
      return valid.has(h) ? bundle() : null;
    },
    now: () => new Date("2027-01-20T10:00:00Z"),
    baseUrl: "https://asesoriafiscalecommerce.es",
    allowFetch: (h: string) => L.allowCalendarFeedFetch(h, clock.t),
    missesExhausted: (ip: string | null) => L.calendarFeedMissesExhausted(ip, clock.t),
    recordMiss: (ip: string | null) => void L.allowCalendarFeedMiss(ip, clock.t),
    known: createKnownHashes({ now: () => clock.t }),
    allowUnknownLookup: () => L.allowCalendarFeedUnknownLookup(clock.t),
    malformedExhausted: (ip: string | null) => L.calendarFeedMalformedExhausted(ip, clock.t),
    recordMalformed: (ip: string | null) => void L.allowCalendarFeedMalformed(ip, clock.t),
    acquireColdLookup: (ip: string | null) => L.acquireCalendarFeedColdLookup(ip),
  } satisfies FeedDeps;
  return { deps, calls, clock };
}
const tally = (rs: Response[]) => rs.reduce<Record<number, number>>((a, r) => ((a[r.status] = (a[r.status] ?? 0) + 1), a), {});

describe("M1: el cupo global de búsquedas frías no se agota barato", () => {
  it("1000 peticiones CONCURRENTES de una IP llegan como mucho 30 + tope veces a la base y no agotan el cupo global", async () => {
    const legit = generateFeedToken();
    const { deps, calls } = live(Date.UTC(2060, 0, 1), new Set([hashFeedToken(legit)]), 5);
    const rs = await Promise.all(Array.from({ length: 1000 }, () => respondFeed(req(), `${generateFeedToken()}.ics`, "198.51.100.77", deps)));
    console.log("ráfaga concurrente: estados", JSON.stringify(tally(rs)), "llamadas a la base", calls.db);
    expect(calls.db).toBeLessThanOrEqual(30 + 3);
    // Un usuario legítimo desde otra IP, con un enlace válido que este proceso aún no conoce: sigue sirviéndose.
    const r = await respondFeed(req(), `${legit}.ics`, "192.0.2.50", deps);
    expect(r.status).toBe(200);
  });

  it("sostenido: una IP nueva por minuto con 650 peticiones concurrentes cada una no deja sin servicio al enlace legítimo", async () => {
    const legit = generateFeedToken();
    const { deps, clock, calls } = live(Date.UTC(2061, 0, 1), new Set([hashFeedToken(legit)]), 2);
    const statuses: number[] = [];
    for (let m = 0; m < 5; m++) {
      clock.t = Date.UTC(2061, 0, 1) + m * MIN;
      await Promise.all(Array.from({ length: 650 }, () => respondFeed(req(), `${generateFeedToken()}.ics`, `198.51.100.${m + 1}`, deps)));
      clock.t += 30_000;
      statuses.push((await respondFeed(req(), `${legit}.ics`, "192.0.2.51", deps)).status);
    }
    console.log("estados del enlace legítimo por minuto", statuses.join(","), "llamadas a la base", calls.db);
    expect(statuses).toEqual([200, 200, 200, 200, 200]);
  });

  it("un enlace sondeado cada 6 h desde una IP con los fallos agotados sigue devolviendo 200 durante días", async () => {
    const legit = generateFeedToken();
    const { deps, clock } = live(Date.UTC(2062, 0, 1), new Set([hashFeedToken(legit)]));
    const G = "66.249.0.10"; // dirección compartida de un servicio de calendario
    expect((await respondFeed(req(), `${legit}.ics`, G, deps)).status).toBe(200);
    const seen: number[] = [];
    for (let i = 0; i < 12; i++) {
      clock.t += 6 * HOUR;
      // otros agotan los 30 fallos por hora de esa IP
      for (let j = 0; j < 31; j++) await respondFeed(req(), `${generateFeedToken()}.ics`, G, deps);
      seen.push((await respondFeed(req(), `${legit}.ics`, G, deps)).status);
    }
    expect(seen).toEqual(Array(12).fill(200));
  });

  it("tras un ataque concurrente desde otra IP, un enlace legítimo ya conocido sigue sirviéndose", async () => {
    const legit = generateFeedToken();
    const { deps } = live(Date.UTC(2063, 0, 1), new Set([hashFeedToken(legit)]), 3);
    expect((await respondFeed(req(), `${legit}.ics`, "192.0.2.70", deps)).status).toBe(200);
    await Promise.all(Array.from({ length: 1500 }, (_, i) => respondFeed(req(), `${generateFeedToken()}.ics`, `203.0.113.${(i % 200) + 1}`, deps)));
    expect((await respondFeed(req(), `${legit}.ics`, "192.0.2.70", deps)).status).toBe(200);
  });

  it("en oleadas de 10 peticiones concurrentes desde una IP, la base recibe como mucho 30 + 3 consultas en total", async () => {
    const { deps, calls } = live(Date.UTC(2068, 0, 1), new Set(), 2);
    for (let w = 0; w < 40; w++) await Promise.all(Array.from({ length: 10 }, () => respondFeed(req(), `${generateFeedToken()}.ics`, "198.51.100.90", deps)));
    console.log("oleadas: llamadas a la base", calls.db);
    expect(calls.db).toBeLessThanOrEqual(30 + L.CALENDAR_FEED_COLD_INFLIGHT_PER_IP);
    expect(calls.db).toBeGreaterThanOrEqual(30);
  });

  it("el hueco en vuelo se libera aunque la base falle o devuelva basura, y también se libera si el cupo global rechaza", async () => {
    const ip = "198.51.100.91";
    const failing = live(Date.UTC(2069, 0, 1), new Set());
    (failing.deps as { resolve: FeedDeps["resolve"] }).resolve = async () => { throw new Error("down"); };
    for (let i = 0; i < 10; i++) expect((await respondFeed(req(), `${generateFeedToken()}.ics`, ip, failing.deps)).status).toBe(503); // nunca 429: no se acumulan huecos
    const refused = live(Date.UTC(2070, 0, 1), new Set());
    (refused.deps as { allowUnknownLookup: FeedDeps["allowUnknownLookup"] }).allowUnknownLookup = () => false;
    for (let i = 0; i < 10; i++) expect((await respondFeed(req(), `${generateFeedToken()}.ics`, ip, refused.deps)).headers.get("retry-after")).toBe("60");
    const release = L.acquireCalendarFeedColdLookup(ip)!;
    release();
    release(); // idempotente: no libera huecos de otros
    const held = [1, 2, 3].map(() => L.acquireCalendarFeedColdLookup(ip));
    expect(held.every((h) => h !== null)).toBe(true);
    expect(L.acquireCalendarFeedColdLookup(ip)).toBeNull();
    held.forEach((h) => h!());
  });

  it("sin IP los huecos en vuelo comparten la clave no-ip", () => {
    const held = [1, 2, 3].map(() => L.acquireCalendarFeedColdLookup(null));
    expect(L.acquireCalendarFeedColdLookup(null)).toBeNull();
    held.forEach((h) => h!());
    const again = L.acquireCalendarFeedColdLookup(null);
    expect(again).not.toBeNull();
    again!();
  });

  it("la memoria de resúmenes conocidos dura 7 días", () => {
    expect(FEED_KNOWN_TTL_MS).toBe(7 * 24 * HOUR);
  });
});

describe("L1 y L2: las mal formadas no bloquean a las bien formadas; sin IP no se aplica el cubo sin IP a las bien formadas", () => {
  it("30 peticiones mal formadas de una IP no impiden una búsqueda bien formada y válida desde esa IP", async () => {
    const legit = generateFeedToken();
    const { deps } = live(Date.UTC(2064, 0, 1), new Set([hashFeedToken(legit)]));
    for (let i = 0; i < 40; i++) await respondFeed(req(), "basura.ics", "192.0.2.80", deps);
    expect((await respondFeed(req(), `${legit}.ics`, "192.0.2.80", deps)).status).toBe(200);
  });

  it("las mal formadas siguen limitadas entre sí (30 de 40 dan 404 y 10 dan 429, en un cubo propio) sin tocar la base", async () => {
    const { deps, calls } = live(Date.UTC(2065, 0, 1), new Set());
    const rs: Response[] = [];
    for (let i = 0; i < 40; i++) rs.push(await respondFeed(req(), "basura.ics", "192.0.2.81", deps));
    expect(rs.filter((r) => r.status === 404).length).toBe(30);
    expect(rs.filter((r) => r.status === 429).length).toBe(10);
    expect(calls.db).toBe(0);
  });

  it("sin IP identificable, 20 mal formadas por hora no dejan sin .ics frío a nadie", async () => {
    const legit = generateFeedToken();
    const { deps, calls } = live(Date.UTC(2066, 0, 1), new Set([hashFeedToken(legit)]));
    for (let i = 0; i < 40; i++) await respondFeed(req(), "x.ics", null, deps);
    expect(calls.db).toBe(0);
    expect((await respondFeed(req(), `${legit}.ics`, null, deps)).status).toBe(200);
  });

  it("sin IP, las búsquedas bien formadas desconocidas no gastan ningún cubo sin IP: solo las limita el cupo global", async () => {
    const { deps, calls } = live(Date.UTC(2090, 0, 1), new Set());
    const rs: Response[] = [];
    for (let i = 0; i < 100; i++) rs.push(await respondFeed(req(), `${generateFeedToken()}.ics`, null, deps));
    expect(rs.filter((r) => r.status === 404).length).toBe(100);
    expect(calls.db).toBe(100);
    // Cota del cupo global sin IP: el cupo por minuto (600) es lo único que frena; la búsqueda 601 del mismo minuto da 429 (Retry-After 60).
    expect(L.CALENDAR_FEED_UNKNOWN_LOOKUPS_PER_MINUTE).toBe(600);
    for (let i = 100; i < L.CALENDAR_FEED_UNKNOWN_LOOKUPS_PER_MINUTE; i++) expect((await respondFeed(req(), `${generateFeedToken()}.ics`, null, deps)).status).toBe(404);
    const over = await respondFeed(req(), `${generateFeedToken()}.ics`, null, deps);
    expect(over.status).toBe(429);
    expect(over.headers.get("Retry-After")).toBe("60");
    expect(calls.db).toBe(L.CALENDAR_FEED_UNKNOWN_LOOKUPS_PER_MINUTE);
  });

  it("sin IP, solo 3 búsquedas frías pueden estar en vuelo a la vez (clave no-ip)", async () => {
    const { deps, calls } = live(Date.UTC(2091, 0, 1), new Set(), 20);
    const rs = await Promise.all(Array.from({ length: 10 }, () => respondFeed(req(), `${generateFeedToken()}.ics`, null, deps)));
    expect(tally(rs)).toEqual({ 404: 3, 429: 7 });
    expect(calls.db).toBe(3);
    expect(L.CALENDAR_FEED_COLD_INFLIGHT_PER_IP).toBe(3);
    const held = Array.from({ length: 3 }, () => L.acquireCalendarFeedColdLookup(null));
    expect(held.every((h) => h !== null)).toBe(true);
    expect(L.acquireCalendarFeedColdLookup(null)).toBeNull();
    held.forEach((h) => h!());
  });
});

describe("el hueco en vuelo se libera aunque falle la comprobación del cupo global (auditoría D6 ronda 4)", () => {
  it("una excepción de allowUnknownLookup no deja huecos sin liberar", async () => {
    const { deps } = live(Date.UTC(2092, 0, 1), new Set());
    const boom = { ...deps, allowUnknownLookup: () => { throw new Error("boom"); } } satisfies FeedDeps;
    for (let i = 0; i < 6; i++) expect((await respondFeed(req(), `${generateFeedToken()}.ics`, "198.51.100.120", boom)).status).toBe(503);
    const held = Array.from({ length: 3 }, () => L.acquireCalendarFeedColdLookup("198.51.100.120"));
    expect(held.every((h) => h !== null)).toBe(true);
    held.forEach((h) => h!());
  });
});

describe("IPv6 agrupada por /56 en las claves del calendario (auditoría D6 ronda 4)", () => {
  const block = (n: number) => `2001:db8:aa:${n.toString(16)}::/64`;
  it("20 bloques /64 del mismo /56 comparten el cubo de fallos bien formados", async () => {
    const { deps, calls } = live(Date.UTC(2093, 0, 1), new Set());
    const rs: Response[] = [];
    for (let i = 0; i < 40; i++) rs.push(await respondFeed(req(), `${generateFeedToken()}.ics`, block(1 + (i % 20)), deps));
    expect(rs.filter((r) => r.status === 404).length).toBe(30);
    expect(rs.filter((r) => r.status === 429).length).toBe(10);
    expect(calls.db).toBe(30);
  });
  it("20 bloques /64 del mismo /56 comparten el cubo de mal formadas", async () => {
    const { deps } = live(Date.UTC(2094, 0, 1), new Set());
    const rs: Response[] = [];
    for (let i = 0; i < 40; i++) rs.push(await respondFeed(req(), "basura.ics", block(1 + (i % 20)), deps));
    expect(rs.filter((r) => r.status === 404).length).toBe(30);
    expect(rs.filter((r) => r.status === 429).length).toBe(10);
  });
  it("20 bloques /64 del mismo /56 comparten los 3 huecos en vuelo", () => {
    const held = Array.from({ length: 20 }, (_, i) => L.acquireCalendarFeedColdLookup(block(1 + i)));
    expect(held.filter((h) => h !== null).length).toBe(3);
    held.forEach((h) => h?.());
  });
  it("otro /56 no comparte cubo, y con IPv4 nada cambia", async () => {
    const a = L.acquireCalendarFeedColdLookup("2001:db8:aa:100::/64");
    const b = L.acquireCalendarFeedColdLookup("2001:db8:aa:200::/64");
    expect([a, b].every((h) => h !== null)).toBe(true);
    a!(); b!();
    const { deps } = live(Date.UTC(2095, 0, 1), new Set());
    for (let i = 0; i < 40; i++) await respondFeed(req(), `${generateFeedToken()}.ics`, "203.0.113.9", deps);
    expect(L.calendarFeedMissesExhausted("203.0.113.9", Date.UTC(2095, 0, 1))).toBe(true);
    expect(L.calendarFeedMissesExhausted("203.0.113.10", Date.UTC(2095, 0, 1))).toBe(false);
  });
});
