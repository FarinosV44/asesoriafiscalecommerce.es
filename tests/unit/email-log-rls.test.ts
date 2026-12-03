/**
 * email_log, email_log_claim y email_log_purge sobre PGlite: idempotencia, ventana de silencio, tope diario, reintento de
 * fallidos, conservación de 12 meses y permisos (el titular solo lee lo suyo y con segundo factor; solo service_role
 * reserva y anota). Portado de AFD (email-log-rls.test.ts) sin los tipos de VeriFactu.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/pglite";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const M = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // con factor verificado
let t: TestDb;

type Claim = { id: string; outcome: string; attempts: number; created_at: string };
const claim = (user: string, kind: string, key: string, windowS: number | null = null, quiet: string[] | null = null) =>
  t.asService<Claim>("select * from public.email_log_claim($1, $2, $3, $4, $5)", [user, kind, key, windowS, quiet]).then((r) => r[0]!);
const capped = (user: string, kind: string, key: string, dailyMax: number) =>
  t.asService<Claim>("select * from public.email_log_claim($1, $2, $3, null, null, 3, $4)", [user, kind, key, dailyMax]).then((r) => r[0]!.outcome);

beforeAll(async () => {
  t = await createTestDb();
  await t.users(A, B, M);
  await t.db.query("insert into auth.mfa_factors (user_id, status) values ($1, 'verified')", [M]);
}, 60_000);

describe("email_log_claim", () => {
  it("bienvenida idempotente: la segunda reserva es 'duplicate'; la clave es por titular", async () => {
    const first = await claim(A, "welcome", "welcome");
    expect(first).toMatchObject({ outcome: "claimed", attempts: 1 });
    expect((await claim(A, "welcome", "welcome")).outcome).toBe("duplicate");
    expect((await claim(B, "welcome", "welcome")).outcome).toBe("claimed");
  });

  it("aviso de inicio de sesión: dentro de la ventana queda 'suppressed' (y registrado); fuera, vuelve a reservar", async () => {
    expect((await claim(A, "login_alert", "login:s1", 600, ["login_alert"])).outcome).toBe("claimed");
    expect((await claim(A, "login_alert", "login:s2", 600, ["login_alert"])).outcome).toBe("suppressed");
    expect((await claim(A, "login_alert", "login:s2", 600, ["login_alert"])).outcome).toBe("duplicate");
    await t.db.query("update public.email_log set created_at = now() - interval '11 minutes' where user_id = $1 and kind = 'login_alert'", [A]);
    expect((await claim(A, "login_alert", "login:s3", 600, ["login_alert"])).outcome).toBe("claimed");
  });

  it("una bienvenida reciente suprime el aviso de inicio de sesión si se pide como tipo silenciador", async () => {
    expect((await claim(B, "login_alert", "login:b1", 600, ["login_alert", "welcome"])).outcome).toBe("suppressed");
  });

  it("un intento fallido se reintenta, uno enviado no", async () => {
    const c = await claim(M, "password_changed", "password:x");
    await t.asService("update public.email_log set status = 'failed' where id = $1", [c.id]);
    expect(await claim(M, "password_changed", "password:x")).toMatchObject({ id: c.id, outcome: "claimed", attempts: 2 });
    await t.asService("update public.email_log set status = 'sent', provider_id = 're_1', sent_at = now() where id = $1", [c.id]);
    expect((await claim(M, "password_changed", "password:x")).outcome).toBe("duplicate");
  });

  it("devuelve la fecha de la reserva", async () => {
    const c = await claim(A, "mfa_enabled", "mfa_enabled:f-fecha");
    expect(Number.isFinite(Date.parse(String(c.created_at)))).toBe(true);
  });

  it("tope diario por titular y tipo (20 por defecto), aunque cada clave sea distinta; cada tipo tiene el suyo", async () => {
    for (let i = 0; i < 20; i++) expect((await claim(A, "mfa_disabled", "mfa-off:" + i)).outcome).toBe("claimed");
    expect((await claim(A, "mfa_disabled", "mfa-off:20")).outcome).toBe("suppressed");
    expect((await claim(A, "password_changed", "pw:0")).outcome).toBe("claimed");
    expect(await capped(B, "mfa_enabled", "x1", 1)).toBe("claimed");
    expect(await capped(B, "mfa_enabled", "x2", 1)).toBe("suppressed");
  });

  it("por encima del tope diario devuelve 'suppressed' SIN escribir fila (200 peticiones → 20 filas)", async () => {
    const C = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    await t.users(C);
    const outcomes: Record<string, number> = {};
    for (let i = 0; i < 200; i++) {
      const r = await claim(C, "auth_recovery", `auth_recovery:${i}`);
      outcomes[r.outcome] = (outcomes[r.outcome] ?? 0) + 1;
      if (r.outcome === "suppressed") expect(r.id).toBeNull();
    }
    expect(outcomes).toEqual({ claimed: 20, suppressed: 180 });
    expect(await t.one("select status, count(*)::int as n from public.email_log where user_id = $1 group by 1", [C])).toEqual({ status: "pending", n: 20 });
    // La misma clave por encima del tope se vuelve a evaluar (sigue suprimida), no queda como 'duplicate'.
    expect((await claim(C, "auth_recovery", "auth_recovery:150")).outcome).toBe("suppressed");
  });

  it("las supresiones por ventana dejan fila, pero como mucho 50 por titular, tipo y día", async () => {
    const W = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    await t.users(W);
    expect((await claim(W, "login_alert", "login:w0", 600, ["login_alert"])).outcome).toBe("claimed");
    for (let i = 1; i < 120; i++) expect((await claim(W, "login_alert", `login:w${i}`, 600, ["login_alert"])).outcome).toBe("suppressed");
    expect((await t.one<{ n: number }>("select count(*)::int as n from public.email_log where user_id = $1", [W])).n).toBe(50);
  });

  it("admite los correos de acceso propios con su tope", async () => {
    expect((await claim(A, "auth_signup", "auth_signup:1")).outcome).toBe("claimed");
    expect((await claim(A, "auth_recovery", "auth_recovery:1")).outcome).toBe("claimed");
    expect(await capped(A, "auth_recovery", "auth_recovery:2", 2)).toBe("claimed");
    expect(await capped(A, "auth_recovery", "auth_recovery:3", 2)).toBe("suppressed");
  });

  it("rechaza tipos desconocidos, también los de VeriFactu de AFD", async () => {
    for (const kind of ["marketing", "verifactu_certificate_saved", "signup", "recovery"]) {
      await expect(claim(A, kind, "x-" + kind), kind).rejects.toThrow(/check/);
    }
  });

  it("purga lo de más de 12 meses (al reservar y con email_log_purge, solo service_role)", async () => {
    const old = (await t.one<{ id: string }>("insert into public.email_log (user_id, kind, dedupe_key, status, created_at, updated_at) values ($1, 'login_alert', 'login:viejo', 'sent', now() - interval '13 months', now() - interval '13 months') returning id", [B])).id;
    await claim(A, "login_alert", "login:purga", 600, ["login_alert"]);
    expect((await t.db.query("select 1 from public.email_log where id = $1", [old])).rows).toHaveLength(0);
    await t.db.query("insert into public.email_log (user_id, kind, dedupe_key, status, created_at) values ($1, 'welcome', 'viejo-2', 'sent', now() - interval '13 months')", [M]);
    await expect(t.as(A, "aal1", "select public.email_log_purge()")).rejects.toThrow(/permission denied/);
    expect((await t.asService<{ email_log_purge: number }>("select public.email_log_purge()"))[0]!.email_log_purge).toBe(1);
  });

  it("las funciones comprueban el rol del JWT aunque se llamen con otro rol con privilegios", async () => {
    await expect(t.db.query("select * from public.email_log_claim($1, 'welcome', 'directo')", [A])).rejects.toThrow(/permission denied/);
    await expect(t.db.query("select public.email_log_purge()")).rejects.toThrow(/permission denied/);
  });
});

describe("permisos de email_log", () => {
  it("el titular lee solo lo suyo; con factor verificado, solo en aal2", async () => {
    const mine = await t.as<{ user_id: string }>(A, "aal1", "select user_id from public.email_log");
    expect(mine.length).toBeGreaterThan(0);
    expect(new Set(mine.map((r) => r.user_id))).toEqual(new Set([A]));
    expect(await t.as(M, "aal1", "select id from public.email_log")).toEqual([]);
    expect((await t.as(M, "aal2", "select id from public.email_log")).length).toBe(1);
  });

  it("authenticated no puede escribir ni reservar", async () => {
    await expect(t.as(A, "aal1", "insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'welcome', 'otra')", [A])).rejects.toThrow();
    await expect(t.as(A, "aal1", "update public.email_log set status = 'sent'")).rejects.toThrow();
    await expect(t.as(A, "aal1", "delete from public.email_log")).rejects.toThrow();
    await expect(t.as(A, "aal1", "select * from public.email_log_claim($1, 'welcome', 'z')", [A])).rejects.toThrow();
  });

  it("service_role solo anota el resultado (no inserta a mano, no cambia el tipo, no borra)", async () => {
    await expect(t.asService("insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'welcome', 'manual')", [A])).rejects.toThrow();
    await expect(t.asService("update public.email_log set kind = 'welcome'")).rejects.toThrow();
    await expect(t.asService("delete from public.email_log")).rejects.toThrow();
  });

  it("al borrar la cuenta se borran sus registros", async () => {
    await t.db.query("delete from public.profiles where id = $1", [B]);
    expect((await t.one<{ n: number }>("select count(*)::int as n from public.email_log where user_id = $1", [B])).n).toBe(0);
  });
});
