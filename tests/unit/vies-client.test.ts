/**
 * Cliente del VIES (src/lib/vies/client.ts, D-097): interpretación de las respuestas y fallos, con un doble de `fetch` y sin red.
 * Regla que se prueba una y otra vez: un fallo del servicio NUNCA se convierte en «inválido».
 */
import { describe, expect, it, vi } from "vitest";
import { checkVies, parseViesResponse, VIES_ENDPOINT, VIES_TIMEOUT_MS } from "@/lib/vies/client";

const NOW = new Date("2026-12-08T10:00:00.000Z");
const REQ = { country: "ES", number: "B12345678" };
const parse = (status: number, body: unknown, req = REQ) => parseViesResponse(status, body, req, NOW);

const VALID_BODY = {
  countryCode: "ES",
  vatNumber: "B12345678",
  requestDate: "2026-12-08T09:59:58.123Z",
  valid: true,
  requestIdentifier: "WAPIAAAAZ1b2c3d4",
  name: "ACME SOCIEDAD LIMITADA",
  address: "CALLE MAYOR 1\n46001 VALENCIA",
  traderName: "---",
};

describe("respuesta del VIES", () => {
  it("válido: nombre, dirección en una línea, fecha y referencia", () => {
    expect(parse(200, VALID_BODY)).toEqual({
      state: "valid",
      requestDate: "2026-12-08T09:59:58.123Z",
      name: "ACME SOCIEDAD LIMITADA",
      address: "CALLE MAYOR 1, 46001 VALENCIA",
      reference: "WAPIAAAAZ1b2c3d4",
    });
  });

  it("válido sin datos: «---» y la referencia vacía no se enseñan", () => {
    const r = parse(200, { ...VALID_BODY, name: "---", address: "---", requestIdentifier: "" });
    expect(r).toEqual({ state: "valid", requestDate: "2026-12-08T09:59:58.123Z" });
  });

  it("inválido: sin nombre ni dirección aunque el VIES los mande", () => {
    const r = parse(200, { ...VALID_BODY, valid: false });
    expect(r).toEqual({ state: "invalid", requestDate: "2026-12-08T09:59:58.123Z" });
  });

  it("sin fecha del VIES usa la hora de la consulta (reloj inyectado)", () => {
    expect(parse(200, { valid: false })).toEqual({ state: "invalid", requestDate: NOW.toISOString() });
    expect(parse(200, { valid: false, requestDate: "no es una fecha" })).toEqual({ state: "invalid", requestDate: NOW.toISOString() });
  });

  it("variante GET: userError VALID e INVALID, e isValid", () => {
    expect(parse(200, { isValid: true, userError: "VALID", name: "X SL", address: "---", requestDate: "2026-12-08T09:00:00Z" })).toEqual({ state: "valid", requestDate: "2026-12-08T09:00:00.000Z", name: "X SL" });
    expect(parse(200, { isValid: false, userError: "INVALID" }).state).toBe("invalid");
  });

  it("MS_UNAVAILABLE, TIMEOUT y saturación son «no disponible», nunca «inválido» (aunque llegue valid: false)", () => {
    expect(parse(200, { valid: false, userError: "MS_UNAVAILABLE" })).toEqual({ state: "unavailable", reason: "member_state" });
    expect(parse(200, { valid: false, userError: "TIMEOUT" })).toEqual({ state: "unavailable", reason: "timeout" });
    expect(parse(200, { valid: false, userError: "MS_MAX_CONCURRENT_REQ" })).toEqual({ state: "unavailable", reason: "busy" });
    expect(parse(200, { valid: false, userError: "SERVICE_UNAVAILABLE" })).toEqual({ state: "unavailable", reason: "service" });
    expect(parse(200, { valid: false, userError: "UNA_COSA_NUEVA" })).toEqual({ state: "unavailable", reason: "service" });
    for (const [error, reason] of [
      ["MS_UNAVAILABLE", "member_state"],
      ["TIMEOUT", "timeout"],
      ["SERVICE_UNAVAILABLE", "service"],
      ["MS_MAX_CONCURRENT_REQ_TIME", "busy"],
      ["VAT_BLOCKED", "busy"],
      ["ALGO_DESCONOCIDO", "service"],
    ] as const) {
      for (const status of [200, 400, 500]) expect(parse(status, { actionSucceed: false, errorWrappers: [{ error }] }), `${error} ${status}`).toEqual({ state: "unavailable", reason });
    }
  });

  it("IP_BLOCKED y GLOBAL_MAX_*: «ocupado» y además marcados como bloqueo (D-097: el servidor se pausa y la tarea diaria se detiene)", () => {
    for (const error of ["IP_BLOCKED", "GLOBAL_MAX_CONCURRENT_REQ", "GLOBAL_MAX_CONCURRENT_REQ_TIME"]) {
      for (const status of [200, 400, 500]) expect(parse(status, { actionSucceed: false, errorWrappers: [{ error }] }), `${error} ${status}`).toEqual({ state: "unavailable", reason: "busy", blocked: true });
    }
    // Los de límite por Estado miembro o por número NO son bloqueo del servidor.
    expect(parse(200, { valid: false, userError: "MS_MAX_CONCURRENT_REQ" })).not.toHaveProperty("blocked");
    expect(parse(200, { actionSucceed: false, errorWrappers: [{ error: "VAT_BLOCKED" }] })).not.toHaveProperty("blocked");
  });

  it("INVALID_INPUT es forma incorrecta, y con otro error a la vez gana «no disponible»", () => {
    expect(parse(400, { actionSucceed: false, errorWrappers: [{ error: "INVALID_INPUT" }] })).toEqual({ state: "bad_input" });
    expect(parse(200, { userError: "INVALID_INPUT" })).toEqual({ state: "bad_input" });
    expect(parse(400, { actionSucceed: false, errorWrappers: [{ error: "INVALID_INPUT" }, { error: "MS_UNAVAILABLE" }] })).toEqual({ state: "unavailable", reason: "member_state" });
  });

  it("cuerpo que no es un objeto, sin veredicto o con HTTP de error: no disponible, no inválido", () => {
    expect(parse(502, null)).toEqual({ state: "unavailable", reason: "service" });
    expect(parse(429, null)).toEqual({ state: "unavailable", reason: "service" });
    expect(parse(200, null)).toEqual({ state: "unavailable", reason: "bad_response" });
    expect(parse(200, "<html>")).toEqual({ state: "unavailable", reason: "bad_response" });
    expect(parse(200, [])).toEqual({ state: "unavailable", reason: "bad_response" });
    expect(parse(200, {})).toEqual({ state: "unavailable", reason: "bad_response" });
    expect(parse(200, { valid: "true" })).toEqual({ state: "unavailable", reason: "bad_response" });
    expect(parse(500, { valid: false })).toEqual({ state: "unavailable", reason: "service" });
    expect(parse(404, { valid: true })).toEqual({ state: "unavailable", reason: "bad_response" });
    expect(parse(200, { actionSucceed: false })).toEqual({ state: "unavailable", reason: "service" });
  });

  it("una respuesta de otro país u otro número no se enseña", () => {
    expect(parse(200, { ...VALID_BODY, countryCode: "DE" })).toEqual({ state: "unavailable", reason: "bad_response" });
    expect(parse(200, { ...VALID_BODY, vatNumber: "B99999999" })).toEqual({ state: "unavailable", reason: "bad_response" });
    expect(parse(200, { ...VALID_BODY, countryCode: "EL", vatNumber: "123456789" }, { country: "GR", number: "123456789" }).state).toBe("valid");
  });

  it("nombre y dirección: sin caracteres de control ni marcas de dirección, con tope", () => {
    const r = parse(200, { ...VALID_BODY, name: "ACME‮\u0007 SL", address: "A".repeat(1000) });
    expect(r).toMatchObject({ state: "valid", name: "ACME SL" });
    expect((r as { address: string }).address).toHaveLength(400);
    expect(parse(200, { ...VALID_BODY, requestIdentifier: "<b>x</b>" })).not.toHaveProperty("reference");
  });
});

const respond = (status: number, body: unknown, raw?: string) => new Response(raw ?? JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("consulta (con un fetch de prueba)", () => {
  it("POST al VIES con el país con prefijo de IVA (Grecia, EL), sin caché ni redirecciones y con tope de tiempo", async () => {
    const fetchDouble = vi.fn(async () => respond(200, { ...VALID_BODY, countryCode: "EL", vatNumber: "123456789" }));
    const r = await checkVies({ country: "GR", number: "123456789" }, { fetch: fetchDouble as unknown as typeof fetch, now: () => NOW });
    expect(r.state).toBe("valid");
    expect(fetchDouble).toHaveBeenCalledTimes(1);
    const [url, init] = fetchDouble.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(VIES_ENDPOINT);
    expect(url).toBe("https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ countryCode: "EL", vatNumber: "123456789" });
    expect(init.cache).toBe("no-store");
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(VIES_TIMEOUT_MS).toBe(8_000);
  });

  it("válido e inválido salen de la respuesta", async () => {
    const ok = vi.fn(async () => respond(200, VALID_BODY));
    expect((await checkVies(REQ, { fetch: ok as unknown as typeof fetch })).state).toBe("valid");
    const no = vi.fn(async () => respond(200, { ...VALID_BODY, valid: false }));
    expect((await checkVies(REQ, { fetch: no as unknown as typeof fetch })).state).toBe("invalid");
  });

  it("tiempo agotado: `unavailable` con motivo timeout (nunca inválido)", async () => {
    const slow = vi.fn(async () => {
      throw new DOMException("timeout", "TimeoutError");
    });
    expect(await checkVies(REQ, { fetch: slow as unknown as typeof fetch })).toEqual({ state: "unavailable", reason: "timeout" });
    const abort = vi.fn(async () => {
      throw new DOMException("abort", "AbortError");
    });
    expect(await checkVies(REQ, { fetch: abort as unknown as typeof fetch })).toEqual({ state: "unavailable", reason: "timeout" });
  });

  it("el tope de tiempo de verdad corta una petición colgada", async () => {
    const hung = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason))));
    const t = Date.now();
    const r = await checkVies(REQ, { fetch: hung as unknown as typeof fetch, timeoutMs: 30 });
    expect(r).toEqual({ state: "unavailable", reason: "timeout" });
    expect(Date.now() - t).toBeLessThan(2000);
  });

  it("fallo de red, JSON roto, HTML de un proxy y cuerpo enorme: `unavailable`", async () => {
    const net = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await checkVies(REQ, { fetch: net as unknown as typeof fetch })).toEqual({ state: "unavailable", reason: "network" });
    const broken = vi.fn(async () => respond(200, null, "{no es json"));
    expect(await checkVies(REQ, { fetch: broken as unknown as typeof fetch })).toEqual({ state: "unavailable", reason: "bad_response" });
    const html = vi.fn(async () => respond(503, null, "<html>Service Unavailable</html>"));
    expect(await checkVies(REQ, { fetch: html as unknown as typeof fetch })).toEqual({ state: "unavailable", reason: "service" });
    const huge = vi.fn(async () => respond(200, null, `{"valid":true,"name":"${"x".repeat(70_000)}"}`));
    expect(await checkVies(REQ, { fetch: huge as unknown as typeof fetch })).toEqual({ state: "unavailable", reason: "bad_response" });
  });

  it("MS_UNAVAILABLE con HTTP 200 o 500 del servicio real no es «inválido»", async () => {
    const ms = vi.fn(async () => respond(500, { actionSucceed: false, errorWrappers: [{ error: "MS_UNAVAILABLE" }] }));
    expect(await checkVies(REQ, { fetch: ms as unknown as typeof fetch })).toEqual({ state: "unavailable", reason: "member_state" });
  });
});
