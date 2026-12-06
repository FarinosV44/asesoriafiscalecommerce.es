/**
 * R1 y R2 (LAUNCH-PLAN §7, D-077), lado del servidor de acceso (src/server/auth/email-access.ts):
 *  - `limited()` comprueba primero los ámbitos por IP y sale sin crear claves por dirección de correo; `email_day` cuenta solo si pasa
 *    todo lo demás; hay un tope por IP y dirección (`ip_email`) muy inferior al diario de la dirección (R2).
 *  - Antes de rotar el token (generateLink) o mandar el correo se consulta el recuento PERSISTENTE de envíos del día de esa dirección
 *    (`sentToday`, RPC `auth_access_sends_today` sobre email_log): un reinicio del proceso no lo resetea.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACCESS_DAILY_MAX, ACCESS_MIN_RESPONSE_MS, requestPasswordResetCore, signUpWithEmailCore, type AccessDeps, type AdminLinkApi } from "@/server/auth/email-access";
import { resetRateLimits } from "@/lib/leads/rate-limit";
import { allowAccess } from "@/server/auth/limiters";
import type { DeliverRequest } from "@/server/email/deliver";

const SITE = "https://ecc.test";
const PW = "Str0ng!Passw0rd-xyz";
const env = {} as NodeJS.ProcessEnv;
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

const okLink = (id = "user-1") => ({
  data: { properties: { hashed_token: "h".repeat(40) }, user: { id, email: "ana@example.com", email_confirmed_at: id === "user-1" ? null : "2026-01-01T00:00:00.000Z", created_at: "2026-12-06T10:00:00.000Z", confirmation_sent_at: "2026-12-06T10:00:00.000Z" } },
  error: null,
});

type Opts = {
  ip?: string;
  sentToday?: AccessDeps["sentToday"];
  allow?: (scope: string, key: string) => boolean;
  /** Reloj compartido (ms): lo usa también el limitador real cuando no se pasa `allow`. */
  clock?: { t: number };
};

function setup(opts: Opts = {}) {
  const clock = opts.clock ?? { t: Date.parse("2026-12-06T10:00:00.000Z") };
  const queued: DeliverRequest[] = [];
  const events: string[] = [];
  const allowCalls: string[] = [];
  const order: string[] = [];
  const generateLink = vi.fn(async (_p: unknown) => {
    order.push("generateLink");
    return okLink() as never;
  });
  const updateUserById = vi.fn(async () => ({ error: null }));
  const deps: AccessDeps = {
    admin: { generateLink, updateUserById } as unknown as AdminLinkApi,
    queueEmail: (req) => void (order.push("queue"), queued.push(req)),
    allow: (scope, key) => {
      allowCalls.push(`${scope}:${key}`);
      return opts.allow ? opts.allow(scope, key) : allowAccess(scope, key, env, clock.t);
    },
    sentToday: opts.sentToday
      ? async (kind, email) => {
          order.push("sentToday");
          return opts.sentToday!(kind, email);
        }
      : undefined,
    ip: opts.ip ?? "203.0.113.7",
    siteUrl: SITE,
    lang: "en",
    now: () => clock.t,
    sleep: async (ms) => void (clock.t += ms),
    log: (e) => void events.push(e),
  };
  return { deps, queued, events, allowCalls, order, generateLink, clock };
}

const signup = (email = "ana@example.com") => ({ email, password: PW, companyName: "Acme GmbH", country: "DE" });

beforeEach(() => resetRateLimits());

describe("limited(): primero los ámbitos por IP, sin crear claves por dirección", () => {
  it.each([
    ["ip", ["ip:203.0.113.7"]],
    ["ip_hour", ["ip:203.0.113.7", "ip_hour:203.0.113.7"]],
  ])("%s agotado → sale sin tocar ningún ámbito por dirección ni el diario", async (scope, calls) => {
    for (const run of [(d: AccessDeps) => signUpWithEmailCore(d, signup()), (d: AccessDeps) => requestPasswordResetCore(d, { email: "ana@example.com" })]) {
      const f = setup({ allow: (s) => s !== scope });
      expect(await run(f.deps)).toMatchObject({ ok: false, message: expect.stringMatching(/too many/i) });
      expect(f.allowCalls).toEqual(calls);
      expect(f.generateLink).not.toHaveBeenCalled();
    }
  });

  it("`email_day` solo cuenta si pasa todo lo demás (IP, IP por hora, dirección y IP+dirección)", async () => {
    for (const scope of ["ip", "ip_hour", "ip_email", "email"]) {
      const f = setup({ allow: (s) => s !== scope });
      await requestPasswordResetCore(f.deps, { email: "ana@example.com" });
      expect(
        f.allowCalls.some((c) => c.startsWith("email_day:")),
        `${scope} agotado no puede gastar el cupo diario de la dirección`,
      ).toBe(false);
    }
    const ok = setup();
    await requestPasswordResetCore(ok.deps, { email: "ana@example.com" });
    expect(ok.allowCalls).toEqual(["ip:203.0.113.7", "ip_hour:203.0.113.7", "ip_email:203.0.113.7|recovery:ana@example.com", "email:recovery:ana@example.com", "email_day:recovery:ana@example.com", "global:access"]);
  });

  it("una IPv6 se agrupa en /48 también en el cupo por IP y dirección", async () => {
    const a = setup({ ip: "2001:db8:aa:1::/64" });
    const b = setup({ ip: "2001:db8:aa:2::/64" });
    await requestPasswordResetCore(a.deps, { email: "ana@example.com" });
    await requestPasswordResetCore(b.deps, { email: "ana@example.com" });
    expect(a.allowCalls.find((c) => c.startsWith("ip_email:"))).toBe(b.allowCalls.find((c) => c.startsWith("ip_email:")));
    expect(a.allowCalls.find((c) => c.startsWith("ip_email:"))).toBe("ip_email:2001:db8:aa::/48|recovery:ana@example.com");
  });
});

describe("R2: una IP no puede bloquear 24 h la dirección de otra persona", () => {
  it("una IP insistiendo durante horas solo se bloquea a sí misma: la víctima, desde otra IP, recibe su enlace", async () => {
    const clock = { t: Date.parse("2026-12-06T10:00:00.000Z") };
    const sends: string[] = []; // lo que habría en email_log
    const sentToday = async () => sends.length;
    const attacker = "203.0.113.9";
    let sentByAttacker = 0;
    for (let i = 0; i < 60; i++) {
      const f = setup({ ip: attacker, clock, sentToday });
      await requestPasswordResetCore(f.deps, { email: "victima@example.com" });
      if (f.queued.length) {
        sends.push("auth_recovery");
        sentByAttacker++;
      }
      clock.t += 3 * MIN;
    }
    // Tope por IP y dirección: muy por debajo del diario (10).
    expect(sentByAttacker).toBeLessThanOrEqual(4);
    expect(sentByAttacker).toBeLessThan(ACCESS_DAILY_MAX);
    const victim = setup({ ip: "198.51.100.4", clock, sentToday });
    expect(await requestPasswordResetCore(victim.deps, { email: "victima@example.com" })).toEqual({ ok: true });
    expect(victim.generateLink).toHaveBeenCalledTimes(1);
    expect(victim.queued).toHaveLength(1);
  });

  it("(documenta el límite) hacen falta al menos tres IP distintas para agotar el cupo de 10 de una dirección", async () => {
    const clock = { t: Date.parse("2026-12-06T10:00:00.000Z") };
    const reached: number[] = [];
    for (let n = 1; n <= 5; n++) {
      let sent = 0;
      for (let i = 0; i < 5; i++) {
        const f = setup({ ip: `203.0.113.${n}`, clock });
        await requestPasswordResetCore(f.deps, { email: "victima@example.com" });
        sent += f.queued.length;
        clock.t += 20 * MIN; // fuera de la ventana de 15 min de la dirección
      }
      reached.push(sent);
    }
    // Cada IP consigue 4 envíos a esa dirección: con dos van 8 y la tercera agota el diario de la dirección (10). Ninguna IP sola lo consigue.
    expect(reached).toEqual([4, 4, 2, 0, 0]);
  });
});

describe("límite persistente por dirección (antes de rotar el token y de mandar el correo)", () => {
  it.each([
    ["recovery", (d: AccessDeps) => requestPasswordResetCore(d, { email: " Ana@Example.com " }), "auth_recovery"],
    ["signup", (d: AccessDeps) => signUpWithEmailCore(d, signup(" Ana@Example.com ")), "auth_signup"],
  ] as const)("%s: con el tope diario ya enviado no se llama a generateLink ni se envía, y la respuesta es la de siempre", async (_n, run, kind) => {
    const seen: unknown[][] = [];
    const f = setup({ sentToday: async (k, e) => (seen.push([k, e]), ACCESS_DAILY_MAX) });
    expect(await run(f.deps)).toEqual({ ok: true });
    expect(f.generateLink).not.toHaveBeenCalled();
    expect(f.queued).toHaveLength(0);
    expect(f.events).toContain("auth_access_persist_limit");
    expect(seen).toEqual([[kind, "ana@example.com"]]);
    // mismo tiempo mínimo de respuesta que el camino normal
    expect(f.clock.t - Date.parse("2026-12-06T10:00:00.000Z")).toBe(ACCESS_MIN_RESPONSE_MS);
    // el tope global se comprueba ANTES que el persistente (F3): con él agotado, la respuesta no depende de la cuenta
    expect(f.allowCalls.at(-1)).toBe("global:access");
  });

  it("F3: con el tope global agotado, una cuenta con su tope persistente lleno y una dirección sin cuenta responden igual", async () => {
    for (const run of [(d: AccessDeps) => requestPasswordResetCore(d, { email: "ana@example.com" }), (d: AccessDeps) => signUpWithEmailCore(d, signup())]) {
      const asked: string[] = [];
      const blocked = setup({ allow: (s) => s !== "global", sentToday: async () => (asked.push("b"), ACCESS_DAILY_MAX) });
      const none = setup({ allow: (s) => s !== "global", sentToday: async () => (asked.push("n"), 0) });
      expect(await run(blocked.deps)).toEqual(await run(none.deps));
      // ni siquiera se consulta la base: el global decide primero
      expect(asked).toEqual([]);
      expect(blocked.generateLink).not.toHaveBeenCalled();
    }
  });

  it("con uno menos del tope, sigue: la consulta va ANTES de generateLink", async () => {
    const f = setup({ sentToday: async () => ACCESS_DAILY_MAX - 1 });
    expect(await requestPasswordResetCore(f.deps, { email: "ana@example.com" })).toEqual({ ok: true });
    expect(f.order).toEqual(["sentToday", "generateLink", "queue"]);
  });

  it("la respuesta no distingue una dirección con tope agotado de una que no existe", async () => {
    const blocked = setup({ sentToday: async () => ACCESS_DAILY_MAX });
    const none = setup({ sentToday: async () => 0 });
    expect(await requestPasswordResetCore(blocked.deps, { email: "ana@example.com" })).toEqual(await requestPasswordResetCore(none.deps, { email: "ana@example.com" }));
  });

  it("si la consulta falla o devuelve algo raro, se sigue (los límites en memoria y el tope global siguen vigentes) y se avisa", async () => {
    for (const bad of [async () => null, async () => Number.NaN, async () => -1, async () => { throw new Error("db"); }] as AccessDeps["sentToday"][]) {
      const f = setup({ sentToday: bad });
      expect(await requestPasswordResetCore(f.deps, { email: "ana@example.com" })).toEqual({ ok: true });
      expect(f.generateLink).toHaveBeenCalledTimes(1);
      expect(f.events).toContain("auth_access_persist_unavailable");
    }
  });

  it("un reinicio del proceso (memoria a cero) NO resetea el límite por dirección", async () => {
    const log: string[] = []; // email_log: sobrevive al reinicio
    const sentToday = async () => log.length;
    const clock = { t: Date.parse("2026-12-06T10:00:00.000Z") };
    let sent = 0;
    for (let i = 0; i < 40; i++) {
      // cada 15 min y desde una IP distinta para no chocar con los cupos de IP y de dirección en memoria
      const f = setup({ ip: `198.51.100.${(i % 200) + 1}`, clock, sentToday });
      if (i % 4 === 0) resetRateLimits(); // reinicio (o avalancha) frecuente
      await requestPasswordResetCore(f.deps, { email: "ana@example.com" });
      if (f.queued.length) {
        log.push("auth_recovery");
        sent++;
      }
      clock.t += 16 * MIN;
    }
    expect(sent).toBe(ACCESS_DAILY_MAX);
    // pasadas 24 h el recuento persistente baja (lo calcula la base de datos) y vuelve a enviarse
    log.length = 0;
    clock.t += DAY;
    const again = setup({ ip: "198.51.100.250", clock, sentToday });
    await requestPasswordResetCore(again.deps, { email: "ana@example.com" });
    expect(again.queued).toHaveLength(1);
  });
});
