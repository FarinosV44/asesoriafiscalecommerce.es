import { describe, expect, it, vi } from "vitest";
import { processMfaEnabled, processSessionEmails, sendMfaDisabled, sendPasswordChanged, sendWelcome } from "@/server/email/account-emails";
import { deliverAccountEmail, failOpenStore, supabaseEmailLogStore, type ClaimRequest, type DeliverDeps, type EmailLogStore } from "@/server/email/deliver";
import type { OutgoingEmail, SendResult } from "@/server/email/resend";
import { changePasswordCore, disableTwoFactorCore } from "@/server/email/security-ops";
import { loginEvent, mfaEnabledChange, welcomeEligible, type AuthUserLike } from "@/server/email/session-events";

/** Doble del registro con la misma semántica que email_log_claim (clave única por titular, ventana y tipos «silenciadores»). */
function memoryStore(clock: () => Date) {
  const rows: { id: string; userId: string; kind: string; key: string; status: string; attempts: number; createdAt: number }[] = [];
  const store: EmailLogStore = {
    async claim(req: ClaimRequest) {
      const hit = rows.find((r) => r.userId === req.userId && r.key === req.dedupeKey);
      if (hit) {
        if (hit.status === "failed" && hit.attempts < 3) {
          hit.status = "pending";
          hit.attempts++;
          return { id: hit.id, outcome: "claimed", attempts: hit.attempts, createdAt: new Date(hit.createdAt) };
        }
        return { id: hit.id, outcome: "duplicate", attempts: hit.attempts, createdAt: new Date(hit.createdAt) };
      }
      const now = clock().getTime();
      const quiet = req.quietKinds ?? [req.kind];
      const id = `row-${rows.length + 1}`;
      if (req.windowSeconds && rows.some((r) => r.userId === req.userId && quiet.includes(r.kind as never) && ["pending", "sent"].includes(r.status) && r.createdAt > now - req.windowSeconds! * 1000)) {
        rows.push({ id, userId: req.userId, kind: req.kind, key: req.dedupeKey, status: "suppressed", attempts: 0, createdAt: now });
        return { id, outcome: "suppressed", attempts: 0, createdAt: new Date(now) };
      }
      rows.push({ id, userId: req.userId, kind: req.kind, key: req.dedupeKey, status: "pending", attempts: 1, createdAt: now });
      return { id, outcome: "claimed", attempts: 1, createdAt: new Date(now) };
    },
    async finish(id, result) {
      rows.find((r) => r.id === id)!.status = result.status;
    },
  };
  return { store, rows };
}

function setup(opts: { configured?: boolean; send?: SendResult } = {}) {
  let now = new Date("2026-12-03T10:00:00Z");
  const clock = () => now;
  const { store, rows } = memoryStore(clock);
  const sent: OutgoingEmail[] = [];
  const deps: DeliverDeps = {
    store,
    isConfigured: () => opts.configured ?? true,
    send: vi.fn(async (m: OutgoingEmail): Promise<SendResult> => {
      sent.push(m);
      return opts.send ?? { status: "sent", id: `re_${sent.length}` };
    }),
    log: () => {},
  };
  return { deps, rows, sent, clock, advance: (ms: number) => (now = new Date(now.getTime() + ms)) };
}

const T0 = Date.parse("2026-12-03T10:00:00Z") / 1000;
const SESSION_A = "11111111-1111-4111-8111-111111111111";
const SESSION_B = "22222222-2222-4222-8222-222222222222";
const user = (over: Partial<AuthUserLike> = {}): AuthUserLike => ({
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  email: "ana@ejemplo.es",
  created_at: "2025-01-01T00:00:00Z",
  updated_at: "2026-12-03T09:59:00Z",
  app_metadata: { provider: "email" },
  user_metadata: {},
  factors: [],
  ...over,
});

describe("bienvenida", () => {
  it("una sola vez por titular aunque se pida varias veces (aceptar condiciones, layout, doble pestaña)", async () => {
    const { deps, sent } = setup();
    const u = user({ created_at: "2026-12-03T09:00:00Z" });
    expect(await sendWelcome(deps, u)).toBe("sent");
    expect(await sendWelcome(deps, u)).toBe("duplicate");
    expect(await processSessionEmails(deps, { user: u, sessionId: SESSION_A, amr: [], userAgent: null }, new Date("2026-12-03T10:00:00Z"))).toEqual({ welcome: "duplicate" });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toBe("Te damos la bienvenida a European Commerce Compliance");
    expect(sent[0]!.idempotencyKey).toBe("ecc-row-1");
  });

  it("no se envía a cuentas que ya existían (más de 7 días)", () => {
    expect(welcomeEligible(user({ created_at: "2026-11-20T00:00:00Z" }), new Date("2026-12-03T10:00:00Z"))).toBe(false);
    expect(welcomeEligible(user({ created_at: "2026-12-01T00:00:00Z" }), new Date("2026-12-03T10:00:00Z"))).toBe(true);
  });

  it("si el envío falla, se puede reintentar (y sigue saliendo una sola vez)", async () => {
    const s = setup({ send: { status: "failed", reason: "http", httpStatus: 500 } });
    const u = user({ created_at: "2026-12-03T09:00:00Z" });
    expect(await sendWelcome(s.deps, u)).toBe("failed");
    const firstKey = s.sent[0]!.idempotencyKey;
    s.deps.send = vi.fn(async (m: OutgoingEmail) => {
      s.sent.push(m);
      return { status: "sent", id: "re_ok" } as SendResult;
    });
    expect(await sendWelcome(s.deps, u)).toBe("sent");
    expect(await sendWelcome(s.deps, u)).toBe("duplicate");
    expect(s.deps.send).toHaveBeenCalledTimes(1);
    // El reintento usa la MISMA clave de idempotencia de Resend (una por reserva).
    expect(s.sent[1]!.idempotencyKey).toBe(firstKey);
  });
});

describe("aviso de inicio de sesión", () => {
  it("uno por sesión nueva y como mucho uno cada 10 minutos por titular", async () => {
    const s = setup();
    const u = user();
    const amr = [{ method: "password", timestamp: T0 - 30 }];
    const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
    expect(await processSessionEmails(s.deps, { user: u, sessionId: SESSION_A, amr, userAgent: ua }, s.clock())).toEqual({ login: "sent" });
    // La misma sesión en otra página: nada.
    expect(await processSessionEmails(s.deps, { user: u, sessionId: SESSION_A, amr, userAgent: ua }, s.clock())).toEqual({ login: "duplicate" });
    // Otra sesión 5 minutos después: suprimido por el límite.
    s.advance(5 * 60_000);
    expect(await processSessionEmails(s.deps, { user: u, sessionId: SESSION_B, amr: [{ method: "oauth", timestamp: T0 + 290 }], userAgent: ua }, s.clock())).toEqual({ login: "suppressed" });
    // Pasada la ventana, una sesión nueva vuelve a avisar.
    s.advance(6 * 60_000);
    const SESSION_C = "33333333-3333-4333-8333-333333333333";
    expect(await processSessionEmails(s.deps, { user: u, sessionId: SESSION_C, amr: [{ method: "password", timestamp: T0 + 650 }], userAgent: ua }, s.clock())).toEqual({ login: "sent" });
    expect(s.sent).toHaveLength(2);
    expect(s.sent[0]!.text).toContain("Chrome en Windows (aproximado)");
    expect(s.sent[0]!.text).toContain("3 de diciembre de 2026, 10:59 (hora de Madrid)");
    expect(s.sent[0]!.text).not.toMatch(/\d+\.\d+\.\d+\.\d+/); // ninguna IP
  });

  it("no avisa de sesiones antiguas (p. ej. tras un despliegue) ni sin session_id", () => {
    const now = new Date(T0 * 1000);
    expect(loginEvent(SESSION_A, [{ method: "password", timestamp: T0 - 16 * 60 }], user(), now)).toBeNull();
    expect(loginEvent("no-uuid", [{ method: "password", timestamp: T0 }], user(), now)).toBeNull();
    expect(loginEvent(SESSION_A, "x", user(), now)).toBeNull();
  });

  it("Google se identifica por el proveedor; con segundo factor, cuenta el primer factor", () => {
    const now = new Date(T0 * 1000);
    expect(loginEvent(SESSION_A, [{ method: "oauth", timestamp: T0 }], user({ app_metadata: { provider: "google" } }), now)?.method).toBe("google");
    const ev = loginEvent(SESSION_A, [{ method: "totp", timestamp: T0 }, { method: "password", timestamp: T0 - 60 }], user(), now);
    expect(ev?.method).toBe("password");
  });

  it("una cuenta nueva recibe la bienvenida y no, además, el aviso de inicio de sesión", async () => {
    const s = setup();
    const u = user({ created_at: "2026-12-03T09:58:00Z" });
    expect(await processSessionEmails(s.deps, { user: u, sessionId: SESSION_A, amr: [{ method: "oauth", timestamp: T0 }], userAgent: null }, s.clock())).toEqual({ welcome: "sent", login: "suppressed" });
    expect(s.sent.map((m) => m.kind)).toEqual(["welcome"]);
  });
});

describe("sin configuración o con fallos, nunca rompe el flujo", () => {
  it("sin RESEND_API_KEY: no reserva, no envía y no lanza", async () => {
    const s = setup({ configured: false });
    const claim = vi.spyOn(s.deps.store!, "claim");
    expect(await processSessionEmails(s.deps, { user: user({ created_at: "2026-12-03T09:00:00Z" }), sessionId: SESSION_A, amr: [{ method: "password", timestamp: T0 }], userAgent: null }, s.clock())).toEqual({ welcome: "disabled", login: "disabled" });
    expect(claim).not.toHaveBeenCalled();
    expect(s.sent).toHaveLength(0);
  });

  it("sin registro (falta la clave de servicio) no envía", async () => {
    const s = setup();
    expect(await sendWelcome({ ...s.deps, store: null }, user({ created_at: "2026-12-03T09:00:00Z" }))).toBe("disabled");
    expect(s.sent).toHaveLength(0);
  });

  it("si el registro falla, devuelve 'failed' sin lanzar ni registrar datos personales", async () => {
    const logs: string[] = [];
    const deps: DeliverDeps = {
      isConfigured: () => true,
      store: { claim: async () => Promise.reject(new Error("ana@ejemplo.es")), finish: async () => {} },
      send: vi.fn(),
      log: (e, d) => logs.push(JSON.stringify({ e, ...d })),
    };
    await expect(deliverAccountEmail(deps, { userId: "u", to: "ana@ejemplo.es", kind: "welcome", dedupeKey: "welcome", render: () => ({ subject: "s", html: "h", text: "t" }) })).resolves.toBe("failed");
    expect(logs.join()).not.toContain("ana@ejemplo.es");
    expect(deps.send).not.toHaveBeenCalled();
  });

  it("sin correo en la cuenta no hace nada", async () => {
    const s = setup();
    expect(await sendWelcome(s.deps, user({ email: null, created_at: "2026-12-03T09:00:00Z" }))).toBe("skipped");
  });
});

describe("avisos de seguridad: solo si la operación del servidor sale bien", () => {
  // Las reglas reales (política de contraseñas, formato del código TOTP, llamadas a Auth) viven con el acceso; aquí, dobles.
  const validatePassword = (p: string) => (p.length < 10 ? "La contraseña es demasiado corta." : null);
  const validateCode = (c: string) => (/^\d{6}$/.test(c.replace(/[\s-]/g, "")) ? null : "El código tiene 6 dígitos.");
  const translateError = (m: string) => (/invalid totp/i.test(m) ? "Código incorrecto." : "No se ha podido completar.");

  it("contraseña: se cambia en el servidor y solo entonces se avisa", async () => {
    const onChanged = vi.fn();
    const fail = vi.fn(async () => ({ error: { message: "same password" } }));
    expect(await changePasswordCore({ validatePassword, updatePassword: fail, onChanged }, "una-frase-larga-segura")).toEqual({ ok: false, message: expect.any(String) });
    expect(onChanged).not.toHaveBeenCalled();
    // Validación en el servidor: corta o no texto, ni se intenta.
    const ok = vi.fn(async () => ({ error: null }));
    expect((await changePasswordCore({ validatePassword, updatePassword: ok, onChanged }, "corta")).ok).toBe(false);
    expect((await changePasswordCore({ validatePassword, updatePassword: ok, onChanged }, 12345)).ok).toBe(false);
    expect((await changePasswordCore({ validatePassword, updatePassword: ok, onChanged }, "x".repeat(201))).ok).toBe(false);
    expect(ok).not.toHaveBeenCalled();
    // Si la llamada a Auth lanza, tampoco se avisa.
    const throws = vi.fn(async () => {
      throw new Error("red");
    });
    expect((await changePasswordCore({ validatePassword, updatePassword: throws, onChanged }, "una-frase-larga-segura")).ok).toBe(false);
    expect(onChanged).not.toHaveBeenCalled();
    expect(await changePasswordCore({ validatePassword, updatePassword: ok, onChanged }, "una-frase-larga-segura")).toEqual({ ok: true });
    expect(ok).toHaveBeenCalledWith("una-frase-larga-segura");
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("desactivar 2FA: se prueba el código contra cada TOTP verificado del titular, se retiran todos y el aviso sale al final", async () => {
    const F = "44444444-4444-4444-8444-444444444444";
    const G = "55555555-5555-4555-8555-555555555555";
    const factors = [
      { id: F, factor_type: "totp", status: "verified" },
      { id: G, factor_type: "totp", status: "verified" },
      { id: "66666666-6666-4666-8666-666666666666", factor_type: "totp", status: "unverified" },
    ];
    const onDisabled = vi.fn();
    const calls: string[] = [];
    const mk = (over: { badVerify?: string[]; badRemove?: string[] } = {}) => ({
      factors,
      validateCode,
      translateError,
      onDisabled,
      verifyCode: async (id: string) => {
        calls.push(`verify:${id}`);
        if (over.badVerify?.includes(id)) throw new Error("Invalid TOTP code entered");
      },
      removeFactor: async (id: string) => {
        calls.push(`remove:${id}`);
        if (over.badRemove?.includes(id)) throw new Error("x");
      },
    });
    // Código con formato incorrecto: ni se intenta.
    expect((await disableTwoFactorCore(mk(), "12ab")).ok).toBe(false);
    expect((await disableTwoFactorCore(mk(), 7)).ok).toBe(false);
    expect(calls).toEqual([]);
    // Sin ningún TOTP verificado: nada que retirar.
    expect((await disableTwoFactorCore({ ...mk(), factors: [factors[2]!] }, "123456")).ok).toBe(false);
    expect(calls).toEqual([]);
    // El código no coincide con ninguno: se prueban todos, no se retira nada, no se avisa y el mensaje es el traducido, no el de Auth.
    expect(await disableTwoFactorCore(mk({ badVerify: [F, G] }), "123456")).toEqual({ ok: false, message: "Código incorrecto." });
    expect(calls).toEqual([`verify:${F}`, `verify:${G}`]);
    expect(onDisabled).not.toHaveBeenCalled();
    // El código es del segundo: el primero falla, el segundo coincide; se retiran los dos, primero el que coincidió.
    calls.length = 0;
    expect(await disableTwoFactorCore(mk({ badVerify: [F] }), "123 456")).toEqual({ ok: true });
    expect(calls).toEqual([`verify:${F}`, `verify:${G}`, `remove:${G}`, `remove:${F}`]);
    expect(onDisabled).toHaveBeenCalledTimes(1);
    expect(onDisabled).toHaveBeenCalledWith(G);
    // Una retirada que falla (la del primero o la de otro): no se avisa.
    onDisabled.mockClear();
    for (const bad of [F, G]) {
      expect((await disableTwoFactorCore(mk({ badRemove: [bad] }), "123456")).ok).toBe(false);
    }
    expect(onDisabled).not.toHaveBeenCalled();
  });

  it("envíos: contraseña y 2FA desactivada, una vez por evento y con la fecha de la reserva", async () => {
    const s = setup();
    expect(await sendPasswordChanged(s.deps, user(), "evento-1")).toBe("sent");
    expect(await sendPasswordChanged(s.deps, user(), "evento-1")).toBe("duplicate");
    expect(s.sent[0]!.subject).toBe("Tu contraseña se ha cambiado");
    expect(s.sent[0]!.text).toContain("3 de diciembre de 2026, 11:00 (hora de Madrid)");
    const F = "44444444-4444-4444-8444-444444444444";
    expect(await sendMfaDisabled(s.deps, user(), F)).toBe("sent");
    expect(await sendMfaDisabled(s.deps, user(), F)).toBe("duplicate");
    expect(s.rows.find((r) => r.kind === "mfa_disabled")!.key).toBe(`mfa_disabled:${F}`);
  });

  it("2FA activada: hay un factor TOTP verificado reciente (lo dice Auth, no el cliente)", async () => {
    const now = new Date("2026-12-03T10:00:00Z");
    const factor = { id: "f1", factor_type: "totp", status: "verified", created_at: "2026-12-03T09:58:00Z", updated_at: "2026-12-03T09:59:00Z" };
    expect(mfaEnabledChange(user({ factors: [factor] }), now)).toEqual({ dedupeKey: "mfa_enabled:f1" });
    expect(mfaEnabledChange(user({ factors: [{ ...factor, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" }] }), now)).toBeNull();
    expect(mfaEnabledChange(user(), now)).toBeNull();
    const s = setup();
    expect(await processMfaEnabled(s.deps, user({ factors: [factor] }), now)).toBe("sent");
    expect(await processMfaEnabled(s.deps, user({ factors: [factor] }), now)).toBe("duplicate");
    expect(s.sent[0]!.subject).toBe("Verificación en dos pasos activada");
  });

  it("aviso de inicio de sesión: la frescura la marca el último factor PRIMARIO, no un TOTP posterior", () => {
    const now = new Date(T0 * 1000);
    expect(loginEvent(SESSION_A, [{ method: "password", timestamp: T0 - 20 * 60 }, { method: "totp", timestamp: T0 - 10 }], user(), now)).toBeNull();
  });
});

describe("idempotencia y registro de envíos", () => {
  it("dos peticiones simultáneas por el mismo evento envían un solo correo", async () => {
    const s = setup();
    const u = user({ created_at: "2026-12-03T09:00:00Z" });
    const r = await Promise.all([sendWelcome(s.deps, u), sendWelcome(s.deps, u), sendWelcome(s.deps, u)]);
    expect(r.filter((x) => x === "sent")).toHaveLength(1);
    expect(r.filter((x) => x === "duplicate")).toHaveLength(2);
    expect(s.sent).toHaveLength(1);
  });

  it("después de 3 intentos fallidos el evento no se vuelve a enviar", async () => {
    const s = setup({ send: { status: "failed", reason: "network" } });
    const u = user({ created_at: "2026-12-03T09:00:00Z" });
    expect(await sendWelcome(s.deps, u)).toBe("failed");
    expect(await sendWelcome(s.deps, u)).toBe("failed");
    expect(await sendWelcome(s.deps, u)).toBe("failed");
    expect(await sendWelcome(s.deps, u)).toBe("duplicate");
    expect(s.sent).toHaveLength(3);
  });

  it("el contenido usa la fecha de la reserva, igual en cada reintento", async () => {
    const s = setup({ send: { status: "failed", reason: "http", httpStatus: 503 } });
    await sendPasswordChanged(s.deps, user(), "evento-9");
    s.advance(60 * 60_000);
    await sendPasswordChanged(s.deps, user(), "evento-9");
    expect(s.sent).toHaveLength(2);
    expect(s.sent[1]!.text).toBe(s.sent[0]!.text);
    expect(s.sent[1]!.idempotencyKey).toBe(s.sent[0]!.idempotencyKey);
  });

  it("supabaseEmailLogStore llama a email_log_claim con los parámetros del contrato y anota el resultado como service role", async () => {
    const rpc = vi.fn(async (_fn: string, _args: Record<string, unknown>) => ({
      data: [{ id: "row-1", outcome: "claimed", attempts: 1, created_at: "2026-12-03T10:00:00Z" }],
      error: null,
    }));
    const eq = vi.fn(async (_c: string, _v: string) => ({ error: null }));
    const update = vi.fn((_patch: Record<string, unknown>) => ({ eq }));
    const db = { rpc, from: vi.fn((_t: string) => ({ update })) };
    const store = supabaseEmailLogStore(db as never);
    const c = await store.claim({ userId: "u1", kind: "login_alert", dedupeKey: "login:s1", windowSeconds: 600, quietKinds: ["login_alert", "welcome"], dailyMax: 10 });
    expect(c).toEqual({ id: "row-1", outcome: "claimed", attempts: 1, createdAt: new Date("2026-12-03T10:00:00Z") });
    expect(rpc).toHaveBeenCalledWith("email_log_claim", {
      p_user_id: "u1",
      p_kind: "login_alert",
      p_dedupe_key: "login:s1",
      p_window_seconds: 600,
      p_quiet_kinds: ["login_alert", "welcome"],
      p_max_attempts: 3,
      p_daily_max: 10,
    });
    await store.finish("row-1", { status: "sent", providerId: "re_1" });
    expect(db.from).toHaveBeenCalledWith("email_log");
    expect(update.mock.calls[0]![0]).toMatchObject({ status: "sent", provider_id: "re_1" });
    expect(eq).toHaveBeenCalledWith("id", "row-1");
    await store.finish("row-1", { status: "failed" });
    expect(update.mock.calls[1]![0]).toMatchObject({ status: "failed" });
    expect(update.mock.calls[1]![0]).not.toHaveProperty("provider_id");
  });

  it("una respuesta rara del RPC es un error (nunca se envía sin reserva válida)", async () => {
    const store = supabaseEmailLogStore({ rpc: async () => ({ data: [{ id: "x", outcome: "otro" }], error: null }) } as never);
    await expect(store.claim({ userId: "u", kind: "welcome", dedupeKey: "welcome" })).rejects.toThrow();
    const failing = supabaseEmailLogStore({ rpc: async () => ({ data: null, error: { message: "relation does not exist" } }) } as never);
    await expect(failing.claim({ userId: "u", kind: "welcome", dedupeKey: "welcome" })).rejects.toThrow("email_log_claim");
  });

  it("por encima del tope el RPC devuelve suppressed sin fila (id nulo): no se envía, ni siquiera con failOpenStore", async () => {
    const db = { rpc: async () => ({ data: [{ id: null, outcome: "suppressed", attempts: 0, created_at: null }], error: null }) };
    const store = failOpenStore(supabaseEmailLogStore(db as never), () => "local-1", () => {});
    const sent: OutgoingEmail[] = [];
    const deps: DeliverDeps = { store, isConfigured: () => true, send: async (m) => (sent.push(m), { status: "sent", id: "re_1" }), log: () => {} };
    expect(await deliverAccountEmail(deps, { userId: "u", to: "ana@ejemplo.es", kind: "auth_recovery", dedupeKey: "k", render: () => ({ subject: "s", html: "h", text: "t" }) })).toBe("suppressed");
    expect(sent).toHaveLength(0);
    const claimedWithoutId = supabaseEmailLogStore({ rpc: async () => ({ data: [{ id: null, outcome: "claimed" }], error: null }) } as never);
    await expect(claimedWithoutId.claim({ userId: "u", kind: "welcome", dedupeKey: "welcome" })).rejects.toThrow();
  });

  it("failOpenStore: si el registro no responde, los correos de acceso salen igualmente y sin registrar el error original", async () => {
    const logs: string[] = [];
    const broken: EmailLogStore = { claim: async () => Promise.reject(new Error("relation email_log does not exist")), finish: async () => Promise.reject(new Error("x")) };
    const store = failOpenStore(broken, () => "local-1", (e, d) => logs.push(JSON.stringify({ e, ...d })));
    const sent: OutgoingEmail[] = [];
    const deps: DeliverDeps = { store, isConfigured: () => true, send: async (m) => (sent.push(m), { status: "sent", id: "re_1" }), log: () => {} };
    expect(await deliverAccountEmail(deps, { userId: "u", to: "ana@ejemplo.es", kind: "auth_signup", dedupeKey: "k", render: () => ({ subject: "s", html: "h", text: "t" }) })).toBe("sent");
    expect(sent[0]!.idempotencyKey).toBe("ecc-local-1");
    expect(logs.join()).toContain("email_log_unavailable");
    // Del error original solo se registra su nombre, nunca el mensaje (podría llevar datos).
    expect(logs.join()).not.toContain("relation email_log does not exist");
    expect(logs.join()).toContain("Error");
  });

  it("si el render falla tras reservar, la fila se anota como fallida y no se envía nada", async () => {
    const s = setup();
    const finish = vi.spyOn(s.deps.store!, "finish");
    const r = await deliverAccountEmail(s.deps, {
      userId: "u",
      to: "ana@ejemplo.es",
      kind: "welcome",
      dedupeKey: "welcome",
      render: () => {
        throw new Error("plantilla rota ana@ejemplo.es");
      },
    });
    expect(r).toBe("failed");
    expect(finish).toHaveBeenCalledWith("row-1", { status: "failed" });
    expect(s.rows[0]!.status).toBe("failed");
    expect(s.sent).toHaveLength(0);
  });
});
