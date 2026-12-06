import { describe, expect, it, vi } from "vitest";
import { feedLang, respondFeed, type FeedDeps } from "@/server/calendar/feed";
import { createKnownHashes } from "@/server/calendar/feed-cache";
import { generateFeedToken, hashFeedToken } from "@/server/calendar/feed-token";
import { allowCalendarFeedChange, allowCalendarFeedFetch, allowCalendarFeedMalformed, allowCalendarFeedMiss, calendarFeedMalformedExhausted, calendarFeedChangeMax, calendarFeedMissesExhausted } from "@/server/auth/limiters";

const E = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const TOKEN = generateFeedToken();
const bundle = (over: Record<string, unknown> = {}) => ({
  entity: { id: E, legal_name: "Acme GmbH", country_of_establishment: "DE", intra_eu_operations: true, intrastat_obliged: false, created_at: "2026-12-01T10:00:00Z" },
  registrations: [],
  marks: [],
  custom: [{ id: "cccccccc-cccc-4ccc-8ccc-000000000001", title: "Renew power of attorney; sign, seal", due_on: "2027-02-01", country: null, done_at: null }],
  ...over,
});

function deps(over: Partial<FeedDeps> = {}) {
  const misses: Array<string | null> = [];
  const malformed: Array<string | null> = [];
  const d: FeedDeps = {
    resolve: vi.fn(async (h: string) => (h === hashFeedToken(TOKEN) ? bundle() : null)),
    now: () => new Date("2027-01-20T10:00:00Z"),
    baseUrl: "https://asesoriafiscalecommerce.es",
    allowFetch: () => true,
    missesExhausted: () => false,
    recordMiss: (ip) => void misses.push(ip),
    known: createKnownHashes(),
    allowUnknownLookup: () => true,
    malformedExhausted: () => false,
    recordMalformed: (ip) => void malformed.push(ip),
    acquireColdLookup: () => () => {},
    log: vi.fn(),
    ...over,
  };
  return { d, misses, malformed };
}
const req = (url = "https://x.test/api/calendar/t.ics", method = "GET") => new Request(url, { method });

describe("enlace .ics: respuesta", () => {
  it("con el secreto válido responde text/calendar con las cabeceras de privacidad y solo los datos de esa empresa", async () => {
    const { d } = deps();
    const r = await respondFeed(req(), `${TOKEN}.ics`, "1.2.3.4", d);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(r.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(r.headers.get("referrer-policy")).toBe("no-referrer");
    expect(r.headers.get("content-disposition")).toContain("inline");
    const body = await r.text();
    expect(body.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(body.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(body).toContain("Renew power of attorney\\; sign\\, seal");
    expect(body).not.toContain("DTSTART;VALUE=DATE:2027-01-1"); // sin plazos de otro periodo inventados
    expect(d.resolve).toHaveBeenCalledWith(hashFeedToken(TOKEN)); // a la base solo llega el resumen
    expect(JSON.stringify((d.resolve as ReturnType<typeof vi.fn>).mock.calls)).not.toContain(TOKEN);
  });

  it("acepta la ruta sin la extensión .ics y respeta ?lang=es", async () => {
    const { d } = deps();
    const r = await respondFeed(req("https://x.test/api/calendar/t.ics?lang=es"), TOKEN, null, d);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain("Plazo propio"); // textos en español
    expect(feedLang("https://x.test/a?lang=es")).toBe("es");
    expect(feedLang("https://x.test/a?lang=fr")).toBe("en");
    expect(feedLang("https://x.test/a")).toBe("en");
    expect(feedLang("not a url")).toBe("en");
  });

  it("HEAD no lleva cuerpo", async () => {
    const { d } = deps();
    const r = await respondFeed(req("https://x.test/a.ics", "HEAD"), TOKEN, null, d);
    expect(r.status).toBe(200);
    expect(await r.text()).toBe("");
  });

  it("un secreto desconocido, desactivado o mal formado responde el mismo 404 sin cuerpo informativo y anota el fallo en su cubo (bien formado: fallos; mal formado: cubo aparte)", async () => {
    const { d, misses, malformed: malformedLog } = deps();
    const unknown = await respondFeed(req(), `${generateFeedToken()}.ics`, "9.9.9.9", d);
    const malformed = await respondFeed(req(), "no-es-un-secreto.ics", "9.9.9.9", d);
    const empty = await respondFeed(req(), "", "9.9.9.9", d);
    for (const r of [unknown, malformed, empty]) {
      expect(r.status).toBe(404);
      expect(await r.text()).toBe("Not found\n");
    }
    expect(misses).toEqual(["9.9.9.9"]);
    expect(malformedLog).toEqual(["9.9.9.9", "9.9.9.9"]);
    expect(d.resolve).toHaveBeenCalledTimes(1); // el mal formado ni siquiera llega a la base
  });

  it("una IP con los fallos agotados sigue recibiendo un secreto VÁLIDO que la base reconoció hace poco; uno desconocido o mal formado recibe 429 SIN tocar la base", async () => {
    // Antes (d0d1661) esta prueba exigía 200 para cualquier secreto válido y 2 llamadas a la base: eso dejaba que una IP con los fallos
    // agotados siguiera consultando la base con secretos aleatorios (auditoría D6, H1). Ahora el secreto debe haberse resuelto con
    // éxito hace poco (memoria `known`); y aun así la base se consulta en cada descarga.
    let exhausted = false;
    const a = deps({ missesExhausted: () => exhausted });
    expect((await respondFeed(req(), `${TOKEN}.ics`, "9.9.9.9", a.d)).status).toBe(200); // lo reconoce la base
    exhausted = true;
    const ok = await respondFeed(req(), `${TOKEN}.ics`, "9.9.9.9", a.d);
    expect(ok.status).toBe(200); // Google Calendar y las redes compartidas no se quedan sin su calendario por los fallos de otros
    expect(a.misses).toEqual([]); // un acierto no cuenta como fallo
    expect(a.d.resolve).toHaveBeenCalledTimes(2); // la base se consultó de nuevo: la memoria no sirve el archivo
    const unknown = await respondFeed(req(), `${generateFeedToken()}.ics`, "9.9.9.9", a.d);
    expect(unknown.status).toBe(429);
    expect(unknown.headers.get("retry-after")).toBe("3600");
    // Mal formado: ni llega a la base y tiene su cubo aparte (L1): los fallos bien formados agotados no lo bloquean.
    expect((await respondFeed(req(), "no-es-un-secreto.ics", "9.9.9.9", a.d)).status).toBe(404);
    expect(a.d.resolve).toHaveBeenCalledTimes(2); // el desconocido no llegó a la base
  });

  it("una IP con los fallos agotados y un secreto válido que la memoria no conoce (arranque en frío) recibe 429 sin tocar la base", async () => {
    const a = deps({ missesExhausted: () => true });
    expect((await respondFeed(req(), `${TOKEN}.ics`, "9.9.9.9", a.d)).status).toBe(429);
    expect(a.d.resolve).not.toHaveBeenCalled();
  });

  it("el cupo del secreto solo se gasta en aciertos: los fallos no lo tocan y, agotado, un secreto válido recibe 429", async () => {
    const fetches: string[] = [];
    const a = deps({ allowFetch: (h) => (fetches.push(h), true) });
    await respondFeed(req(), `${generateFeedToken()}.ics`, "1.1.1.1", a.d);
    await respondFeed(req(), "x.ics", "1.1.1.1", a.d);
    expect(fetches).toEqual([]);
    await respondFeed(req(), `${TOKEN}.ics`, "1.1.1.1", a.d);
    expect(fetches).toEqual([hashFeedToken(TOKEN)]);
    const b = deps({ allowFetch: () => false });
    const r = await respondFeed(req(), `${TOKEN}.ics`, null, b.d);
    expect(r.status).toBe(429);
    expect(await r.text()).not.toContain("BEGIN:VCALENDAR");
  });

  it("sin IP identificable las bien formadas no usan el cubo de fallos (las limita el cupo global) y las mal formadas, un cubo global propio", async () => {
    const a = deps({ missesExhausted: () => true, malformedExhausted: (ip) => ip === null });
    expect((await respondFeed(req(), `${TOKEN}.ics`, null, a.d)).status).toBe(200); // la base lo reconoce
    expect((await respondFeed(req(), `${TOKEN}.ics`, null, a.d)).status).toBe(200);
    expect((await respondFeed(req(), `${generateFeedToken()}.ics`, null, a.d)).status).toBe(404); // desconocido: no se consulta el cubo de fallos
    expect(a.misses).toEqual([]);
    expect((await respondFeed(req(), "x.ics", null, a.d)).status).toBe(429); // mal formado: cubo global sin IP agotado
    const b = deps();
    await respondFeed(req(), `${generateFeedToken()}.ics`, null, b.d);
    expect(b.misses).toEqual([]);
    await respondFeed(req(), "x.ics", null, b.d);
    expect(b.malformed).toEqual([null]);
  });

  it("si la base de datos falla o devuelve algo con otra forma, 503 sin detalle y sin publicar nada", async () => {
    const a = deps({ resolve: async () => { throw new Error(`boom ${TOKEN}`); } });
    const r = await respondFeed(req(), TOKEN, null, a.d);
    expect(r.status).toBe(503);
    expect(await r.text()).toBe("Service unavailable\n");
    expect(JSON.stringify((a.d.log as ReturnType<typeof vi.fn>).mock.calls)).not.toContain(TOKEN);
    const b = deps({ resolve: async () => ({ entity: { id: "no" }, registrations: [], marks: [], custom: [] }) });
    expect((await respondFeed(req(), TOKEN, null, b.d)).status).toBe(503);
  });

  it("el archivo lleva la nota de estimación en cada plazo y no incluye plazos hechos", async () => {
    const done = { id: "cccccccc-cccc-4ccc-8ccc-000000000002", title: "Hecho ya", due_on: "2027-02-02", country: null, done_at: "2027-01-10T10:00:00Z" };
    const { d } = deps({ resolve: async () => bundle({ custom: [...bundle().custom, done] }) });
    const body = await (await respondFeed(req(), TOKEN, null, d)).text();
    expect(body).not.toContain("Hecho ya");
    expect((body.match(/BEGIN:VEVENT/g) ?? []).length).toBeGreaterThan(0);
  });
});

describe("enlace .ics: límites en memoria", () => {
  it("cambios del enlace: 10 por hora y titular; RATE_LIMIT_CALENDAR_FEED_PER_HOUR lo sube y un valor no válido vuelve a 10", () => {
    const now = Date.now();
    const user = `u-${Math.random()}`;
    for (let i = 0; i < 10; i++) expect(allowCalendarFeedChange(user, now, {} as NodeJS.ProcessEnv)).toBe(true);
    expect(allowCalendarFeedChange(user, now, {} as NodeJS.ProcessEnv)).toBe(false);
    const bad = `u-${Math.random()}`;
    for (let i = 0; i < 10; i++) expect(allowCalendarFeedChange(bad, now, { RATE_LIMIT_CALENDAR_FEED_PER_HOUR: "abc" } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(allowCalendarFeedChange(bad, now, { RATE_LIMIT_CALENDAR_FEED_PER_HOUR: "abc" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    const big = `u-${Math.random()}`;
    for (let i = 0; i < 25; i++) expect(allowCalendarFeedChange(big, now, { RATE_LIMIT_CALENDAR_FEED_PER_HOUR: "25" } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(allowCalendarFeedChange(big, now, { RATE_LIMIT_CALENDAR_FEED_PER_HOUR: "25" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(allowCalendarFeedChange(`u-${Math.random()}`, now, { RATE_LIMIT_CALENDAR_FEED_PER_HOUR: "0" } as unknown as NodeJS.ProcessEnv)).toBe(true);
  });

  it("la variable de pruebas se ignora en producción salvo bandera explícita y nunca pasa de 1000", () => {
    const env = (o: Record<string, string>) => o as unknown as NodeJS.ProcessEnv;
    expect(calendarFeedChangeMax(env({}))).toBe(10);
    expect(calendarFeedChangeMax(env({ RATE_LIMIT_CALENDAR_FEED_PER_HOUR: "500" }))).toBe(500);
    expect(calendarFeedChangeMax(env({ RATE_LIMIT_CALENDAR_FEED_PER_HOUR: "999999" }))).toBe(1000);
    expect(calendarFeedChangeMax(env({ RATE_LIMIT_CALENDAR_FEED_PER_HOUR: "500", SITE_ENV: "production" }))).toBe(10);
    expect(calendarFeedChangeMax(env({ RATE_LIMIT_CALENDAR_FEED_PER_HOUR: "500", SITE_ENV: "production", E2E_ALLOW_RATE_LIMIT_OVERRIDE: "true" }))).toBe(500);
    expect(calendarFeedChangeMax(env({ RATE_LIMIT_CALENDAR_FEED_PER_HOUR: "-3" }))).toBe(10);
  });

  it("sin IP las mal formadas comparten un cupo global de 20 por hora, aparte de los cupos por IP; los fallos bien formados no tienen cubo sin IP", () => {
    const now = Date.now() + 10 * 3_600_000; // ventana propia de esta prueba
    expect(calendarFeedMalformedExhausted(null, now)).toBe(false);
    for (let i = 0; i < 20; i++) allowCalendarFeedMalformed(null, now);
    expect(calendarFeedMalformedExhausted(null, now)).toBe(true);
    expect(calendarFeedMalformedExhausted("203.0.113.250", now)).toBe(false);
    for (let i = 0; i < 50; i++) allowCalendarFeedMiss(null, now);
    expect(calendarFeedMissesExhausted(null, now)).toBe(false);
  });

  it("las descargas se cuentan por resumen y los fallos por IP (30 por hora)", () => {
    const h = hashFeedToken(generateFeedToken());
    const now = Date.now();
    for (let i = 0; i < 120; i++) expect(allowCalendarFeedFetch(h, now)).toBe(true);
    expect(allowCalendarFeedFetch(h, now)).toBe(false);
    expect(allowCalendarFeedFetch(hashFeedToken(generateFeedToken()), now)).toBe(true);
    const ip = `203.0.113.${Math.floor(Math.random() * 200)}`;
    expect(calendarFeedMissesExhausted(ip, now)).toBe(false);
    for (let i = 0; i < 30; i++) allowCalendarFeedMiss(ip, now);
    expect(calendarFeedMissesExhausted(ip, now)).toBe(true);
    expect(calendarFeedMissesExhausted(ip, now + 61 * 60_000)).toBe(false);
  });
});
