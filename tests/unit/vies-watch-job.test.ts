/**
 * Vigilancia VIES (D-097): el trabajo `vies_watch` del cron CONTRA las funciones SQL reales (PGlite), con el VIES y Resend simulados:
 * sin red y sin correos reales. Comprueba que solo avisa en un cambio, que «no disponible» no cambia nada ni avisa, que un aviso que no
 * llegó se reintenta sin repetir lo ya enviado, que el recorrido respeta el presupuesto y que ni el número ni el correo llegan al registro.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ViesResult } from "@/lib/vies/client";
import { CronJobError, type CronContext, type CronDb } from "@/server/cron/housekeeping";
import { BUDGET_MS, DB_ERROR_STREAK_MAX, makeViesWatchJob, startCursor, viesWatchPurge } from "@/server/cron/jobs/vies-watch";
import type { DeliverDeps, EmailLogStore } from "@/server/email/deliver";
import { teamRecipient } from "@/server/services/notify";
import { createTestDb, type TestDb } from "./helpers/pglite";

const OWNER = "f8000000-0000-4000-8000-000000000001";
const ADMIN = "f8000000-0000-4000-8000-000000000002";
const MEMBER = "f8000000-0000-4000-8000-000000000003";
const NUMBER = "B12345678";
const SECRET_NAME = "Nordlicht Secreta GmbH";

let t: TestDb;
let E1: string;

const valid: ViesResult = { state: "valid", requestDate: "2026-12-08T10:00:00.000Z", name: "NOMBRE DEL VIES", address: "CALLE DEL VIES 1" };
const invalid: ViesResult = { state: "invalid", requestDate: "2026-12-08T10:00:00.000Z" };
const unavailable: ViesResult = { state: "unavailable", reason: "member_state" };

/** Adaptador CronDb sobre PGlite: llama a las funciones reales como service_role. */
function dbOver(calls: string[] = []): CronDb {
  return {
    rpc: async (fn, args = {}) => {
      calls.push(fn);
      const keys = Object.keys(args);
      const named = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
      try {
        const rows = await t.asService<{ r: unknown }>(`select public.${fn}(${named}) as r`, keys.map((k) => args[k]));
        return { data: rows[0]!.r, error: null };
      } catch (e) {
        return { data: null, error: { code: String((e as { code?: string }).code ?? "XX000") } };
      }
    },
  };
}

function memoryStore() {
  const rows = new Map<string, { id: string; status: string; attempts: number }>();
  const claims: Array<{ userId: string; kind: string; dedupeKey: string }> = [];
  let n = 0;
  const store: EmailLogStore = {
    async claim(req) {
      claims.push({ userId: req.userId, kind: req.kind, dedupeKey: req.dedupeKey });
      const key = `${req.userId}|${req.dedupeKey}`;
      const cur = rows.get(key);
      if (cur && cur.status !== "failed") return { id: cur.id, outcome: "duplicate", attempts: cur.attempts, createdAt: new Date() };
      const row = cur ?? { id: `log-${++n}`, status: "pending", attempts: 0 };
      row.attempts++;
      row.status = "pending";
      rows.set(key, row);
      return { id: row.id, outcome: "claimed", attempts: row.attempts, createdAt: new Date() };
    },
    async finish(id, result) {
      for (const r of rows.values()) if (r.id === id) r.status = result.status;
    },
  };
  return { store, claims };
}

type Sent = { to: string; subject: string; html: string; text: string; kind: string };
function harness(over: { results?: Record<string, ViesResult | "throw">; send?: (m: Sent, n: number) => ReturnType<DeliverDeps["send"]>; configured?: boolean; mem?: ReturnType<typeof memoryStore> } = {}) {
  const mem = over.mem ?? memoryStore();
  const sent: Sent[] = [];
  const attempts: Sent[] = [];
  const logs: string[] = [];
  const rpcCalls: string[] = [];
  const checked: string[] = [];
  let concurrent = 0;
  let maxConcurrent = 0;
  const deliver: DeliverDeps = {
    isConfigured: () => over.configured ?? true,
    store: mem.store,
    send: async (m) => {
      attempts.push(m);
      const r = over.send ? await over.send(m, attempts.length) : ({ status: "sent", id: `re_${attempts.length}` } as const);
      if (r.status === "sent") sent.push(m);
      return r;
    },
  };
  const results = over.results ?? {};
  const job = makeViesWatchJob({
    check: async (country, number) => {
      concurrent++;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      checked.push(`${country}${number}`);
      await Promise.resolve();
      concurrent--;
      const r = results[`${country}${number}`] ?? valid;
      if (r === "throw") throw new Error("boom");
      return r;
    },
    deliver: async () => deliver,
    log: (l) => logs.push(l),
  });
  const run = (ctx: Partial<CronContext> = {}) => job.run({ db: dbOver(rpcCalls), now: () => Date.now(), signal: new AbortController().signal, ...ctx });
  return { run, sent, attempts, logs, rpcCalls, checked, mem, maxConcurrent: () => maxConcurrent };
}

const rowOf = (id: string) => t.one<Record<string, unknown>>(`select * from public.vies_watches where id = $1`, [id]);
const ageAll = () => t.db.exec(`update public.vies_watches set attempted_at = attempted_at - interval '2 days', checked_at = checked_at - interval '2 days'`);
let n = 0;
const addWatch = async (country = "ES", number = NUMBER, lang = "en") => {
  const id = (await t.as<{ id: string }>(OWNER, "aal2", `select public.vies_watch_add($1, $2, $3, $4) as id`, [E1, country, number, lang]))[0]!.id;
  n++;
  return id;
};

beforeAll(async () => {
  t = await createTestDb();
  await t.pendingUsers(OWNER, ADMIN, MEMBER);
  await t.db.query(`update auth.users set email_confirmed_at = now()`);
  await t.acceptCurrent(OWNER, ADMIN, MEMBER);
  E1 = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, $2, 'DE') returning id`, [OWNER, SECRET_NAME])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'admin'), ($1, $4, 'member')`, [E1, OWNER, ADMIN, MEMBER]);
  await t.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'control', 'active')`, [OWNER]);
}, 60_000);

beforeEach(async () => {
  await t.db.exec(`delete from public.vies_watches`);
});

describe("vies_watch: comprobación y avisos", () => {
  it("la primera comprobación fija el estado y NO envía ningún correo", async () => {
    const id = await addWatch();
    const h = harness();
    const r = await h.run();
    expect(r).toEqual({ count: 1 });
    expect(h.checked).toEqual([`ES${NUMBER}`]);
    expect(await rowOf(id)).toMatchObject({ status: "active", alert_pending: false });
    expect(h.attempts).toEqual([]);
    expect(h.mem.claims).toEqual([]);
  });

  it("mismo estado al día siguiente: no cambia nada y no envía nada", async () => {
    await addWatch();
    await harness().run();
    await ageAll();
    const h = harness();
    await h.run();
    expect(h.checked).toHaveLength(1);
    expect(h.attempts).toEqual([]);
  });

  it("una comprobación reciente no se repite (20 horas)", async () => {
    await addWatch();
    await harness().run();
    const h = harness();
    expect(await h.run()).toEqual({ count: 0 });
    expect(h.checked).toEqual([]);
  });

  it("un cambio avisa a propietarios y administradores (no a los miembros) y al equipo, una sola vez, y deja el aviso entregado", async () => {
    const id = await addWatch("ES", NUMBER, "es");
    await harness().run(); // activo
    await ageAll();
    const h = harness({ results: { [`ES${NUMBER}`]: invalid } });
    await h.run();
    expect(h.sent.map((m) => m.kind)).toEqual(["vies_status", "vies_status", "vies_status"]);
    const toClient = h.sent.filter((m) => m.to.startsWith("f8000000"));
    expect(toClient.map((m) => m.to).sort()).toEqual([`${ADMIN}@example.test`, `${OWNER}@example.test`].sort());
    expect(toClient.every((m) => /VIES: ESB12345678 ahora figura como no activo/.test(m.subject))).toBe(true);
    const team = h.sent.filter((m) => !m.to.startsWith("f8000000"));
    expect(team).toHaveLength(1);
    expect(team[0]!.text).toContain("ES***678"); // enmascarado: país y tres últimos
    expect(team[0]!.text).not.toContain(NUMBER);
    expect(team[0]!.text).not.toMatch(/oportunidad|ROI/i); // M4: aviso de servicio neutro
    expect(await rowOf(id)).toMatchObject({ status: "not_active", previous_status: "active", alert_pending: false });
    // nada de lo que devolvió el VIES (nombre, dirección) llega a un correo
    for (const m of h.sent) expect(`${m.html}${m.text}`).not.toMatch(/NOMBRE DEL VIES|CALLE DEL VIES/);
    // y una ejecución posterior no repite el aviso
    await ageAll();
    const again = harness({ results: { [`ES${NUMBER}`]: invalid } });
    await again.run();
    expect(again.attempts).toEqual([]);
  });

  it("el correo sale en el idioma guardado con el número", async () => {
    await addWatch("ES", NUMBER, "en");
    await harness().run();
    await ageAll();
    const h = harness({ results: { [`ES${NUMBER}`]: invalid } });
    await h.run();
    const client = h.sent.find((m) => m.to === `${OWNER}@example.test`)!;
    expect(client.subject).toBe("VIES: ESB12345678 is now not active");
    expect(client.html).toContain(">View VIES monitoring<");
  });

  it("vuelve a cambiar: otro aviso (clave distinta) y el historial lo registra", async () => {
    const id = await addWatch();
    await harness().run();
    await ageAll();
    const h1 = harness({ results: { [`ES${NUMBER}`]: invalid } });
    await h1.run();
    await ageAll();
    const h2 = harness({ results: { [`ES${NUMBER}`]: valid } });
    await h2.run();
    expect(h1.sent).toHaveLength(3);
    expect(h2.sent).toHaveLength(3);
    const hist = await t.db.query<{ status: string }>(`select status from public.vies_watch_checks where watch_id = $1 order by id`, [id]);
    expect(hist.rows.map((r) => r.status)).toEqual(["active", "not_active", "active"]);
  });

  it("L3: el VIES rechaza la forma (bad_input): se anota como «rechazado», no avisa y deja de consultarse cada día", async () => {
    const id = await addWatch();
    const h = harness({ results: { [`ES${NUMBER}`]: { state: "bad_input" } } });
    expect(await h.run()).toEqual({ count: 1 });
    expect(await rowOf(id)).toMatchObject({ status: "rejected", alert_pending: false, previous_status: null });
    expect(h.attempts).toEqual([]);
    await ageAll();
    const again = harness();
    expect(await again.run()).toEqual({ count: 0 });
    expect(again.checked).toEqual([]); // ya no se pregunta
    const hist = await t.db.query<{ status: string }>(`select status from public.vies_watch_checks where watch_id = $1`, [id]);
    expect(hist.rows.map((r) => r.status)).toEqual(["rejected"]);
  });

  it("L3: un número que pasa de «activo» a «rechazado» no genera aviso (el estado anterior sigue siendo «activo»)", async () => {
    const id = await addWatch();
    await harness().run();
    await ageAll();
    const h = harness({ results: { [`ES${NUMBER}`]: { state: "bad_input" } } });
    await h.run();
    expect(h.attempts).toEqual([]);
    expect(await rowOf(id)).toMatchObject({ status: "rejected", alert_pending: false, previous_status: "active" });
  });

  it("L3: un aviso pendiente no congela el número: se envía y, si toca, se vuelve a comprobar en la misma pasada", async () => {
    const id = await addWatch();
    await harness().run();
    await ageAll();
    await harness({ results: { [`ES${NUMBER}`]: invalid }, configured: false }).run(); // cambio con Resend apagado: aviso pendiente
    expect(await rowOf(id)).toMatchObject({ status: "not_active", alert_pending: true });
    await ageAll();
    const h = harness({ results: { [`ES${NUMBER}`]: valid } });
    await h.run();
    expect(h.checked).toEqual([`ES${NUMBER}`]); // se comprobó aunque tuviera el aviso pendiente
    expect(h.sent.length).toBeGreaterThan(0);
    // el aviso que salió es el del cambio antiguo (a «no activo»); el nuevo cambio a «activo» deja otro aviso entregado en la misma pasada
    expect(await rowOf(id)).toMatchObject({ status: "active", alert_pending: false });
  });

  it("L3: un aviso pendiente de más de 7 días se descarta sin enviarlo", async () => {
    const id = await addWatch();
    await harness().run();
    await ageAll();
    await harness({ results: { [`ES${NUMBER}`]: invalid }, configured: false }).run();
    await t.db.query(`update public.vies_watches set status_changed_at = now() - interval '8 days' where id = $1`, [id]);
    const h = harness();
    await h.run();
    expect(h.attempts).toEqual([]);
    expect(h.logs.join("\n")).toMatch(/stale_alerts=1/);
    expect(await rowOf(id)).toMatchObject({ alert_pending: false });
  });

  it("M1: si el VIES bloquea (IP_BLOCKED o GLOBAL_MAX_*), el trabajo se detiene ese día en lugar de seguir pidiendo", async () => {
    await addWatch("DE", "111111111");
    await addWatch("DE", "222222222");
    await addWatch("DE", "333333333");
    const blocked = { state: "unavailable", reason: "busy", blocked: true } as ViesResult;
    const all = { DE111111111: blocked, DE222222222: blocked, DE333333333: blocked };
    const h = harness({ results: all });
    await h.run();
    expect(h.checked).toHaveLength(1);
    expect(h.logs.join("\n")).toMatch(/blocked=1/);
    expect(h.logs.join("\n")).toMatch(/stopped_early=true/);
  });

  it("L2: el aviso al equipo sale aunque la empresa no tenga ningún destinatario, reservado a nombre del titular de la cuenta", async () => {
    await addWatch();
    await harness().run();
    await ageAll();
    // sin propietarios ni administradores en la empresa: no hay a quién avisar, pero el titular de la cuenta sigue siendo el de la reserva
    await t.db.exec(`update public.entity_members set role = 'member'`);
    try {
      const h = harness({ results: { [`ES${NUMBER}`]: invalid } });
      await h.run();
      expect(h.sent).toHaveLength(1);
      expect(h.sent[0]!.to).toBe(teamRecipient());
      expect(h.mem.claims.map((c) => c.userId)).toEqual([OWNER]);
    } finally {
      await t.db.query(`update public.entity_members set role = case user_id when $1 then 'owner' when $2 then 'admin' else 'member' end`, [OWNER, ADMIN]);
    }
  });

  it("«no disponible», entrada rechazada y un fallo del doble NO cambian el estado ni avisan, y se reintentan en la siguiente ejecución", async () => {
    const id = await addWatch();
    await harness().run();
    await ageAll();
    for (const res of [unavailable, "throw" as const]) {
      const h = harness({ results: { [`ES${NUMBER}`]: res } });
      await h.run();
      expect(h.attempts, JSON.stringify(res)).toEqual([]);
      expect(await rowOf(id)).toMatchObject({ status: "active", alert_pending: false });
    }
    // sigue pendiente de comprobar (no se anotó el intento): la siguiente ejecución lo vuelve a preguntar
    const h = harness({ results: { [`ES${NUMBER}`]: invalid } });
    await h.run();
    expect(h.checked).toHaveLength(1);
    expect(await rowOf(id)).toMatchObject({ status: "not_active" });
  });

  it("un número que no responde no impide comprobar los demás", async () => {
    const a = await addWatch("ES", NUMBER);
    const b = await addWatch("DE", "123456789");
    const h = harness({ results: { [`ES${NUMBER}`]: unavailable } });
    expect(await h.run()).toEqual({ count: 2 });
    expect((await rowOf(a)).status).toBeNull();
    expect((await rowOf(b)).status).toBe("active");
  });

  it("las consultas al VIES van de una en una", async () => {
    for (const num of ["111111111", "222222222", "333333333"]) await addWatch("DE", num);
    const h = harness();
    await h.run();
    expect(h.checked).toHaveLength(3);
    expect(h.maxConcurrent()).toBe(1);
  });
});

describe("vies_watch: el aviso que no llegó se reintenta sin repetir lo ya enviado", () => {
  async function changed() {
    const id = await addWatch();
    await harness().run();
    await ageAll();
    return id;
  }

  it("si falla un envío, el aviso queda pendiente; la siguiente ejecución completa solo lo que faltó", async () => {
    const id = await changed();
    const shared = memoryStore(); // el registro de envíos (email_log) es el mismo entre ejecuciones
    const h1 = harness({ mem: shared, results: { [`ES${NUMBER}`]: invalid }, send: async (m) => (m.to === `${ADMIN}@example.test` ? { status: "failed", reason: "http" } : { status: "sent", id: "re" }) });
    await h1.run();
    expect(h1.sent.map((m) => m.to)).toEqual([`${OWNER}@example.test`, teamRecipient()]);
    expect(await rowOf(id)).toMatchObject({ status: "not_active", alert_pending: true });
    expect(h1.logs.join("\n")).toMatch(/mail_failed=1/);
    const h2 = harness({ mem: shared });
    await h2.run();
    expect(h2.checked).toEqual([]); // un aviso pendiente no se vuelve a preguntar al VIES
    expect(h2.sent.map((m) => m.to)).toEqual([`${ADMIN}@example.test`]); // lo demás ya estaba enviado (reserva única)
    expect(await rowOf(id)).toMatchObject({ alert_pending: false });
  });

  it("sin Resend configurado el cambio se anota, el aviso queda pendiente y se envía cuando se configura", async () => {
    const id = await changed();
    const off = harness({ results: { [`ES${NUMBER}`]: invalid }, configured: false });
    await off.run();
    expect(off.attempts).toEqual([]);
    expect(await rowOf(id)).toMatchObject({ status: "not_active", alert_pending: true });
    const on = harness();
    await on.run();
    expect(on.sent).toHaveLength(3);
    expect(await rowOf(id)).toMatchObject({ alert_pending: false });
  });

  it("un aviso pendiente de un número que ya se quitó no se envía", async () => {
    const id = await changed();
    await harness({ results: { [`ES${NUMBER}`]: invalid }, configured: false }).run();
    await t.as(OWNER, "aal2", `select public.vies_watch_remove($1, $2)`, [E1, id]);
    const h = harness();
    await h.run();
    expect(h.attempts).toEqual([]);
  });
});

describe("vies_watch: presupuesto, errores y privacidad", () => {
  it("el recorrido para al agotar el presupuesto y lo pendiente se retoma en la siguiente ejecución", async () => {
    for (const num of ["111111111", "222222222", "333333333", "444444444"]) await addWatch("DE", num);
    let clock = Date.parse("2026-12-08T09:00:00Z");
    const h = harness();
    // cada consulta «cuesta» 20 s del reloj inyectado: caben 3 antes de pasar de los 55 s
    const slow = makeViesWatchJob({
      check: async () => ((clock += 20_000), valid),
      deliver: async () => ({ isConfigured: () => true, store: h.mem.store, send: async () => ({ status: "sent", id: "x" }) }),
      log: (l) => h.logs.push(l),
    });
    const ctx: CronContext = { db: dbOver(), now: () => clock, signal: new AbortController().signal };
    const first = await slow.run(ctx);
    expect(first.count).toBeGreaterThan(0);
    expect(first.count).toBeLessThan(4);
    expect(h.logs.join("\n")).toMatch(/stopped_early=true/);
    const left = Number((await t.one<{ n: number }>(`select count(*)::int as n from public.vies_watches where status is null`)).n);
    expect(left).toBe(4 - (first.count as number));
    expect(BUDGET_MS).toBe(55_000);
    const rest = await harness().run();
    expect(rest.count).toBe(left);
  });

  it("con la señal ya abortada no comprueba nada", async () => {
    await addWatch();
    const ac = new AbortController();
    ac.abort();
    const h = harness();
    expect(await h.run({ signal: ac.signal })).toEqual({ count: 0 });
    expect(h.checked).toEqual([]);
  });

  it("sin base de datos: not_configured", async () => {
    await expect(harness().run({ db: null })).rejects.toMatchObject({ code: "not_configured" });
  });

  it("si la base falla siempre, el trabajo falla con db_error (con el código, sin el mensaje)", async () => {
    const bad: CronDb = { rpc: async () => ({ data: null, error: { code: "42501" } }) };
    const h = harness();
    const err = await h.run({ db: bad }).catch((e) => e);
    expect(err).toBeInstanceOf(CronJobError);
    expect(err).toMatchObject({ code: "db_error" });
    expect(DB_ERROR_STREAK_MAX).toBe(3);
  });

  it("una respuesta de la base con forma inesperada: bad_result", async () => {
    const odd: CronDb = { rpc: async () => ({ data: { no: "es una lista" }, error: null }) };
    await expect(harness().run({ db: odd })).rejects.toMatchObject({ code: "bad_result" });
  });

  it("el registro lleva solo contadores: ni el número, ni el correo, ni el nombre de la empresa", async () => {
    await addWatch();
    await harness().run();
    await ageAll();
    const h = harness({ results: { [`ES${NUMBER}`]: unavailable }, send: async () => ({ status: "failed", reason: "http" }) });
    await h.run();
    const all = h.logs.join("\n");
    expect(all).toMatch(/\[cron\] vies_watch checked=1/);
    expect(all).not.toMatch(new RegExp(`${NUMBER}|example\\.test|${SECRET_NAME}|NOMBRE DEL VIES`));
  });

  it("el recorrido empieza cada día en un punto distinto y válido como uuid", () => {
    const a = startCursor("2026-12-08");
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(startCursor("2026-12-09")).not.toBe(a);
    expect(startCursor("2026-12-08")).toBe(a);
  });
});

describe("vies_watch_purge", () => {
  it("llama a la función de purga y devuelve las filas borradas (30 días tras quitar un número que ya tenía estado)", async () => {
    const id = await addWatch();
    await harness().run(); // ya tiene estado: quitarlo es lógico
    await t.as(OWNER, "aal2", `select public.vies_watch_remove($1, $2)`, [E1, id]);
    expect((await rowOf(id)).removed_at).not.toBeNull();
    await t.db.query(`update public.vies_watches set removed_at = now() - interval '31 days' where id = $1`, [id]);
    const calls: string[] = [];
    const r = await viesWatchPurge.run({ db: dbOver(calls), now: () => Date.now(), signal: new AbortController().signal });
    expect(r).toEqual({ count: 1 });
    expect(calls).toEqual(["vies_watch_purge"]);
    expect(viesWatchPurge.name).toBe("vies_watch_purge");
    expect(viesWatchPurge.timeoutMs).toBe(30_000);
  });
});
