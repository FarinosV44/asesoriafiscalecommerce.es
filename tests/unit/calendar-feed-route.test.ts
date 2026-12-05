import { describe, expect, it, vi } from "vitest";
import { feedLang, respondFeed, type FeedDeps } from "@/server/calendar/feed";
import { generateFeedToken, hashFeedToken } from "@/server/calendar/feed-token";
import { allowCalendarFeedChange, allowCalendarFeedFetch, allowCalendarFeedMiss, calendarFeedMissesExhausted } from "@/server/auth/limiters";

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
  const d: FeedDeps = {
    resolve: vi.fn(async (h: string) => (h === hashFeedToken(TOKEN) ? bundle() : null)),
    now: () => new Date("2027-01-20T10:00:00Z"),
    baseUrl: "https://asesoriafiscalecommerce.es",
    allowFetch: () => true,
    missesExhausted: () => false,
    recordMiss: (ip) => void misses.push(ip),
    log: vi.fn(),
    ...over,
  };
  return { d, misses };
}
const req = (url = "https://x.test/api/calendar/t.ics", method = "GET") => new Request(url, { method });

describe("enlace .ics: respuesta", () => {
  it("con el secreto válido responde text/calendar con las cabeceras de privacidad y solo los datos de esa empresa", async () => {
    const { d } = deps();
    const r = await respondFeed(req(), `${TOKEN}.ics`, "1.2.3.4", d);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(r.headers.get("cache-control")).toBe("private, no-cache");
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

  it("un secreto desconocido, desactivado o mal formado responde el mismo 404 sin cuerpo informativo y anota el fallo de la IP", async () => {
    const { d, misses } = deps();
    const unknown = await respondFeed(req(), `${generateFeedToken()}.ics`, "9.9.9.9", d);
    const malformed = await respondFeed(req(), "no-es-un-secreto.ics", "9.9.9.9", d);
    const empty = await respondFeed(req(), "", "9.9.9.9", d);
    for (const r of [unknown, malformed, empty]) {
      expect(r.status).toBe(404);
      expect(await r.text()).toBe("Not found\n");
    }
    expect(misses).toEqual(["9.9.9.9", "9.9.9.9", "9.9.9.9"]);
    expect(d.resolve).toHaveBeenCalledTimes(1); // el mal formado ni siquiera llega a la base
  });

  it("una IP con los intentos fallidos agotados recibe 429 sin consultar la base; un secreto agotado también", async () => {
    const a = deps({ missesExhausted: () => true });
    const r1 = await respondFeed(req(), `${TOKEN}.ics`, "9.9.9.9", a.d);
    expect(r1.status).toBe(429);
    expect(r1.headers.get("retry-after")).toBe("3600");
    expect(a.d.resolve).not.toHaveBeenCalled();
    const b = deps({ allowFetch: () => false });
    expect((await respondFeed(req(), `${TOKEN}.ics`, null, b.d)).status).toBe(429);
    expect(b.d.resolve).not.toHaveBeenCalled();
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
