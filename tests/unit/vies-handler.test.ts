/**
 * `POST /api/vies/` (src/lib/vies/handler.ts, D-097): origen, forma, límites por IP y globales, y que el número no se guarda ni se
 * registra. Sin red: el VIES es un doble.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DAILY_LIMIT, GLOBAL_LIMIT, handleViesCheck, IP_LIMIT, MAX_BODY_BYTES, type ViesApiBody } from "@/lib/vies/handler";
import { BREAKER_MS, MAX_CONCURRENT, resetViesGuards } from "@/lib/vies/guard";
import type { ViesResult } from "@/lib/vies/client";
import { resetRateLimits } from "@/lib/leads/rate-limit";
import { POST } from "@/app/api/vies/route";

const HOST = "asesoriafiscalecommerce.es";
const T0 = 1_800_000_000_000;
const env = { TRUSTED_PROXY_HOPS: "1" };

function req(body: unknown, opts: { ip?: string; origin?: string | null; raw?: string } = {}): Request {
  const headers: Record<string, string> = { host: HOST, "content-type": "application/json", "x-forwarded-for": opts.ip ?? "203.0.113.7" };
  if (opts.origin !== null) headers.origin = opts.origin ?? `https://${HOST}`;
  return new Request(`https://${HOST}/api/vies/`, { method: "POST", headers, body: opts.raw ?? JSON.stringify(body) });
}
const read = async (r: Response) => (await r.json()) as ViesApiBody;
const VALID: ViesResult = { state: "valid", requestDate: "2026-12-08T10:00:00.000Z", name: "ACME SL" };

beforeEach(() => {
  resetRateLimits();
  resetViesGuards();
});

function setup(result: ViesResult = VALID) {
  const check = vi.fn(async () => result);
  const lines: string[] = [];
  const run = (r: Request, now = T0) => handleViesCheck(r, { check, now: () => now, env, log: (l) => lines.push(l) });
  return { check, lines, run };
}

describe("origen y forma de la petición", () => {
  it("solo el propio sitio: sin Origin o con otro, 403 y sin consulta", async () => {
    const { check, run } = setup();
    for (const origin of [null, "https://evil.example", "null", `https://${HOST}.evil.example`]) {
      const r = await run(req({ country: "ES", number: "B12345678" }, { origin }));
      expect(r.status, String(origin)).toBe(403);
    }
    expect(check).not.toHaveBeenCalled();
  });

  it("cuerpo que no es JSON, ni objeto, ni con texto: 400 sin consulta", async () => {
    const { check, run } = setup();
    for (const raw of ["no json", "[]", "null", "42", JSON.stringify({ country: "ES" }), JSON.stringify({ country: 1, number: "B1" }), JSON.stringify({ country: "ES", number: 12345678 })]) {
      const r = await run(req(null, { raw }));
      expect(r.status, raw).toBe(400);
    }
    expect(check).not.toHaveBeenCalled();
  });

  it("cuerpo grande: 413, por cabecera y por lo leído", async () => {
    const { check, run } = setup();
    const big = JSON.stringify({ country: "ES", number: "B".repeat(MAX_BODY_BYTES) });
    expect((await run(req(null, { raw: big }))).status).toBe(413);
    const lying = new Request(`https://${HOST}/api/vies/`, { method: "POST", headers: { host: HOST, origin: `https://${HOST}`, "content-length": "99999", "x-forwarded-for": "203.0.113.7" }, body: "{}" });
    expect((await run(lying)).status).toBe(413);
    expect(check).not.toHaveBeenCalled();
  });

  it("forma por país: 422 con el motivo, sin consulta", async () => {
    const { check, run } = setup();
    const r = await run(req({ country: "DE", number: "12345" }));
    expect(r.status).toBe(422);
    expect(await read(r)).toEqual({ ok: false, error: "bad_format" });
    expect(await read(await run(req({ country: "ES", number: "DE123456789" })))).toEqual({ ok: false, error: "wrong_country_prefix" });
    expect(await read(await run(req({ country: "ES", number: " " })))).toEqual({ ok: false, error: "empty" });
    expect(await read(await run(req({ country: "GB", number: "123456789" })))).toEqual({ ok: false, error: "bad_format" });
    expect(check).not.toHaveBeenCalled();
  });
});

describe("consulta", () => {
  it("normaliza (prefijo, espacios) y consulta con país ISO y número limpio; responde sin caché", async () => {
    const { check, run } = setup();
    const r = await run(req({ country: "ES", number: "es b-12.345 678" }));
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await read(r)).toEqual({ ok: true, result: VALID });
    expect(check).toHaveBeenCalledWith({ country: "ES", number: "B12345678" });
  });

  it("«servicio no disponible» sale como estado, no como inválido", async () => {
    const { run } = setup({ state: "unavailable", reason: "member_state" });
    expect(await read(await run(req({ country: "ES", number: "B12345678" })))).toEqual({ ok: true, result: { state: "unavailable", reason: "member_state" } });
  });

  it("la ruta real exporta solo POST", async () => {
    const mod = await import("@/app/api/vies/route");
    expect(Object.keys(mod).sort()).toEqual(["POST"]);
    expect(typeof POST).toBe("function");
  });
});

describe("privacidad: ni el número ni la respuesta del VIES se registran", () => {
  it("una línea por consulta con el desenlace y nada más", async () => {
    const { lines, run } = setup({ state: "valid", requestDate: "2026-12-08T10:00:00.000Z", name: "ACME SL", address: "CALLE MAYOR 1", reference: "WAPIAAAAZ1b2" });
    await run(req({ country: "ES", number: "B12345678" }));
    await run(req({ country: "ES", number: "B12345678" }, { ip: "203.0.113.8" }));
    expect(lines).toHaveLength(2);
    for (const l of lines) {
      expect(JSON.parse(l)).toEqual({ event: "vies_check", state: "valid" });
      for (const secret of ["B12345678", "ACME", "MAYOR", "WAPIAAAA", "203.0.113"]) expect(l).not.toContain(secret);
    }
  });

  it("también cuando falla: solo estado y motivo; y las peticiones rechazadas no registran nada", async () => {
    const unavailable = setup({ state: "unavailable", reason: "timeout" });
    await unavailable.run(req({ country: "ES", number: "B12345678" }));
    expect(unavailable.lines.map((l) => JSON.parse(l))).toEqual([{ event: "vies_check", state: "unavailable", reason: "timeout" }]);
    const bad = setup();
    await bad.run(req({ country: "ES", number: "999" }));
    await bad.run(req({ country: "ES", number: "B12345678" }, { origin: "https://evil.example" }));
    expect(bad.lines).toEqual([]);
  });

  it("no escribe en la consola con el número (ni con el registro por defecto)", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const check = vi.fn(async () => VALID);
    await handleViesCheck(req({ country: "ES", number: "B12345678" }), { check, now: () => T0, env });
    for (const spy of [info, err, warn]) expect(JSON.stringify(spy.mock.calls)).not.toContain("B12345678");
    expect(info).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });
});

describe("M1: protección del VIES (concurrencia y cortacircuitos)", () => {
  it(`como mucho ${MAX_CONCURRENT} consultas a la vez: la siguiente responde «ocupado» SIN llamar al VIES, y al terminar una se libera el hueco`, async () => {
    const releases: Array<() => void> = [];
    const check = vi.fn(() => new Promise<ViesResult>((resolve) => releases.push(() => resolve(VALID))));
    const lines: string[] = [];
    const run = (ip: string) => handleViesCheck(req({ country: "ES", number: "B12345678" }, { ip }), { check, now: () => T0, env, log: (l) => lines.push(l) });
    const inflight = Array.from({ length: MAX_CONCURRENT }, (_, i) => run(`198.51.100.${i + 1}`));
    await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(MAX_CONCURRENT));
    const extra = await run("198.51.100.99");
    expect(extra.status).toBe(200);
    expect(await read(extra)).toEqual({ ok: true, result: { state: "unavailable", reason: "busy" } });
    expect(extra.headers.get("retry-after")).toBe("5");
    expect(check).toHaveBeenCalledTimes(MAX_CONCURRENT);
    releases.shift()!();
    expect((await inflight[0]!).status).toBe(200);
    const next = run("198.51.100.100");
    await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(MAX_CONCURRENT + 1));
    for (const r of releases.splice(0)) r();
    expect((await next).status).toBe(200);
    for (const p of inflight.slice(1)) expect((await p).status).toBe(200);
    expect(lines.some((l) => l.includes("concurrency"))).toBe(true);
  });

  it("el hueco se libera aunque la consulta falle (no queda ocupado para siempre)", async () => {
    const check = vi.fn(async () => {
      throw new Error("boom");
    });
    for (let i = 0; i < MAX_CONCURRENT + 2; i++) {
      await handleViesCheck(req({ country: "ES", number: "B12345678" }, { ip: `198.51.100.${i + 1}` }), { check, now: () => T0, env, log: () => {} }).catch(() => {});
    }
    expect(check).toHaveBeenCalledTimes(MAX_CONCURRENT + 2);
  });

  it("IP_BLOCKED o GLOBAL_MAX_*: el comprobador se pausa 10 minutos (sin llamar al VIES), con retry-after, y reanuda pasado ese tiempo", async () => {
    const blockedResult = { state: "unavailable", reason: "busy", blocked: true } as ViesResult;
    const { check, run } = setup(blockedResult);
    const first = await run(req({ country: "ES", number: "B12345678" }, { ip: "198.51.100.1" }), T0);
    expect(first.status).toBe(200);
    // la marca interna de bloqueo no sale al navegador
    expect(await read(first)).toEqual({ ok: true, result: { state: "unavailable", reason: "busy" } });
    expect(check).toHaveBeenCalledTimes(1);
    const during = await run(req({ country: "ES", number: "B12345678" }, { ip: "198.51.100.2" }), T0 + 60_000);
    expect(await read(during)).toEqual({ ok: true, result: { state: "unavailable", reason: "busy" } });
    expect(during.headers.get("retry-after")).toBe(String((BREAKER_MS - 60_000) / 1000));
    expect(check).toHaveBeenCalledTimes(1);
    const after = await run(req({ country: "ES", number: "B12345678" }, { ip: "198.51.100.3" }), T0 + BREAKER_MS + 1);
    expect(after.status).toBe(200);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it("durante la pausa, un número mal formado sigue dando 422 y las peticiones pausadas no gastan cupo global", async () => {
    const answer = { r: { state: "unavailable", reason: "busy", blocked: true } as ViesResult };
    const check = vi.fn(async () => answer.r);
    const run = (r: Request, now: number) => handleViesCheck(r, { check, now: () => now, env, log: () => {} });
    await run(req({ country: "ES", number: "B12345678" }), T0);
    expect((await run(req({ country: "ES", number: "999" }, { ip: "198.51.100.9" }), T0 + 1000)).status).toBe(422);
    for (let i = 0; i < GLOBAL_LIMIT.max * 2; i++) await run(req({ country: "ES", number: "B12345678" }, { ip: `198.51.${i >> 8}.${(i & 255) + 1}` }), T0 + 2000);
    expect(check).toHaveBeenCalledTimes(1);
    // levantada la pausa, el cupo global del minuto sigue entero: las pausadas no lo gastaron (60 consultas caben)
    resetViesGuards();
    answer.r = VALID;
    for (let i = 0; i < GLOBAL_LIMIT.max - 1; i++) expect((await run(req({ country: "ES", number: "B12345678" }, { ip: `192.0.${i >> 8}.${(i & 255) + 1}` }), T0 + 3000)).status, `${i}`).toBe(200);
    expect(check).toHaveBeenCalledTimes(GLOBAL_LIMIT.max); // la primera (bloqueada) y las 59 siguientes
  });

  it("un «ocupado» normal del Estado miembro (sin bloqueo) no pausa nada", async () => {
    const { check, run } = setup({ state: "unavailable", reason: "busy" });
    for (let i = 0; i < 5; i++) await run(req({ country: "ES", number: "B12345678" }, { ip: `198.51.100.${i + 1}` }), T0 + i);
    expect(check).toHaveBeenCalledTimes(5);
  });
});

describe("M1: tamaño leído de verdad (readBodyCapped)", () => {
  it("un cuerpo en flujo, sin Content-Length, que pasa del tope: 413 sin consulta", async () => {
    const { check, run } = setup();
    const big = new TextEncoder().encode(JSON.stringify({ country: "ES", number: "B".repeat(MAX_BODY_BYTES * 2) }));
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(big);
        c.close();
      },
    });
    const r = new Request(`https://${HOST}/api/vies/`, { method: "POST", headers: { host: HOST, origin: `https://${HOST}`, "content-type": "application/json", "x-forwarded-for": "203.0.113.7" }, body: stream, duplex: "half" } as RequestInit);
    const res = await run(r);
    expect(res.status).toBe(413);
    expect(await read(res)).toEqual({ ok: false, error: "too_large" });
    expect(check).not.toHaveBeenCalled();
  });
});

describe("límite de uso", () => {
  it(`por IP: ${IP_LIMIT.max} consultas por ventana; la siguiente da 429 sin consultar al VIES y no afecta a otra IP`, async () => {
    const { check, run } = setup();
    for (let i = 0; i < IP_LIMIT.max; i++) expect((await run(req({ country: "ES", number: "B12345678" }), T0 + i)).status, `consulta ${i + 1}`).toBe(200);
    expect(check).toHaveBeenCalledTimes(IP_LIMIT.max);
    const blocked = await run(req({ country: "ES", number: "B12345678" }), T0 + 100);
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe("600"); // la ventana de la IP: 10 minutos
    expect(await read(blocked)).toEqual({ ok: false, error: "rate_limited" });
    expect(check).toHaveBeenCalledTimes(IP_LIMIT.max);
    expect((await run(req({ country: "ES", number: "B12345678" }, { ip: "203.0.113.99" }), T0 + 100)).status).toBe(200);
    // pasada la ventana vuelve a admitir
    expect((await run(req({ country: "ES", number: "B12345678" }), T0 + IP_LIMIT.windowMs + 1000)).status).toBe(200);
  });

  it("una IP limitada no gasta cupo global, y las peticiones mal formadas no gastan cupo de nadie", async () => {
    const { run } = setup();
    for (let i = 0; i < 30; i++) await run(req(null, { raw: "no json" }), T0);
    for (let i = 0; i < IP_LIMIT.max; i++) expect((await run(req({ country: "ES", number: "B12345678" }), T0)).status).toBe(200);
  });

  it("IPv6: las /64 de un mismo /56 comparten cupo", async () => {
    const { run } = setup();
    for (let i = 0; i < IP_LIMIT.max; i++) {
      const ip = `2001:db8:abcd:${(i & 0xff).toString(16).padStart(2, "0")}::1`;
      expect((await run(req({ country: "ES", number: "B12345678" }, { ip }), T0)).status, ip).toBe(200);
    }
    expect((await run(req({ country: "ES", number: "B12345678" }, { ip: "2001:db8:abcd:aa::5" }), T0)).status).toBe(429);
    expect((await run(req({ country: "ES", number: "B12345678" }, { ip: "2001:db8:abce:00::5" }), T0)).status).toBe(200);
  });

  it(`global: ${GLOBAL_LIMIT.max} por minuto entre todas las IP; después 429 aunque la IP sea nueva`, async () => {
    const { check, run } = setup();
    for (let i = 0; i < GLOBAL_LIMIT.max; i++) {
      const ip = `198.51.${Math.floor(i / 250) + 1}.${(i % 250) + 1}`;
      expect((await run(req({ country: "ES", number: "B12345678" }, { ip }), T0)).status, `${i}`).toBe(200);
    }
    expect((await run(req({ country: "ES", number: "B12345678" }, { ip: "192.0.2.200" }), T0 + 1)).status).toBe(429);
    expect(check).toHaveBeenCalledTimes(GLOBAL_LIMIT.max);
    expect((await run(req({ country: "ES", number: "B12345678" }, { ip: "192.0.2.201" }), T0 + GLOBAL_LIMIT.windowMs + 1)).status).toBe(200);
  });

  it("M1: el cupo global es de unas 60 por minuto y 2.000 al día, y su 429 lleva el retry-after de su ventana", async () => {
    expect(GLOBAL_LIMIT).toEqual({ max: 60, windowMs: 60_000 });
    expect(DAILY_LIMIT.max).toBe(2000);
    expect(DAILY_LIMIT.windowMs).toBe(24 * 60 * 60_000);
    const { check, run } = setup();
    for (let i = 0; i < GLOBAL_LIMIT.max; i++) await run(req({ country: "ES", number: "B12345678" }, { ip: `198.51.100.${i + 1}` }), T0);
    const r = await run(req({ country: "ES", number: "B12345678" }, { ip: "192.0.2.50" }), T0);
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("60");
    expect(check).toHaveBeenCalledTimes(GLOBAL_LIMIT.max);
  });

  it("M1: el tope diario corta aunque cada minuto vaya por debajo del cupo por minuto; 429 con retry-after de una hora; no llama al VIES", async () => {
    const { check, run } = setup();
    let ok = 0;
    for (let i = 0; i < DAILY_LIMIT.max; i++) {
      const now = T0 + Math.floor(i / 50) * 61_000; // 50 por minuto: bajo el cupo por minuto
      const res = await run(req({ country: "ES", number: "B12345678" }, { ip: `198.${i >> 8}.${i & 255}.1` }), now);
      if (res.status === 200) ok++;
    }
    expect(ok).toBe(DAILY_LIMIT.max);
    expect(check).toHaveBeenCalledTimes(DAILY_LIMIT.max);
    const last = T0 + Math.floor(DAILY_LIMIT.max / 50) * 61_000;
    const over = await run(req({ country: "ES", number: "B12345678" }, { ip: "192.0.2.77" }), last);
    expect(over.status).toBe(429);
    expect(over.headers.get("retry-after")).toBe("3600");
    expect(check).toHaveBeenCalledTimes(DAILY_LIMIT.max);
  });

  it("M1: un número mal formado (422) no gasta cupo global ni diario", async () => {
    const { check, run } = setup();
    for (let i = 0; i < GLOBAL_LIMIT.max * 3; i++) expect((await run(req({ country: "ES", number: "999" }, { ip: `203.0.${i >> 8}.${(i & 255) + 1}` }), T0)).status).toBe(422);
    for (let i = 0; i < GLOBAL_LIMIT.max; i++) expect((await run(req({ country: "ES", number: "B12345678" }, { ip: `198.51.${i >> 8}.${(i & 255) + 1}` }), T0)).status, `${i}`).toBe(200);
    expect(check).toHaveBeenCalledTimes(GLOBAL_LIMIT.max);
  });

  it("sin IP identificable (red interna) solo aplica el límite global, como /api/leads/", async () => {
    const { run } = setup();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    for (let i = 0; i < IP_LIMIT.max + 5; i++) expect((await run(req({ country: "ES", number: "B12345678" }, { ip: "10.0.0.5" }), T0 + i)).status).toBe(200);
    vi.restoreAllMocks();
  });
});
