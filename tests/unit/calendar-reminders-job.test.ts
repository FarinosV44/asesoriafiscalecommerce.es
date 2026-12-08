import { describe, expect, it, vi } from "vitest";
import { CronJobError, DEFAULT_JOB_TIMEOUT_MS, runHousekeeping, type CronContext, type CronDb } from "@/server/cron/housekeeping";
import { LEASE_RPC_TIMEOUT_MS, LEASE_TTL_SECONDS } from "@/server/cron/lease";
import { HOUSEKEEPING_JOBS } from "@/server/cron/registry";
import { BUDGET_MS, JOB_TIMEOUT_MS, makeDeadlineRemindersJob, startCursor } from "@/server/cron/jobs/deadline-reminders";
import { dueReminders, parseSources, reminderDedupeKey } from "@/server/calendar/reminders";
import type { CalendarItem } from "@/server/calendar/items";
import type { DeliverDeps, EmailLogStore } from "@/server/email/deliver";

const NOW = Date.parse("2027-01-27T10:00:00Z");
const E1 = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const E2 = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
const U1 = "bbbbbbbb-bbbb-4bbb-8bbb-000000000001";
const U2 = "bbbbbbbb-bbbb-4bbb-8bbb-000000000002";
const PII_EMAIL = "ana.garcia.secreta@example.com";
const PII_NAME = "Ana Garcia Secreta";

const source = (id: string, recipients: unknown[], custom: unknown[] = [{ id: "cccccccc-cccc-4ccc-8ccc-000000000001", title: "Renew power of attorney", due_on: "2027-01-30", country: null, done_at: null }]) => ({
  entity: { id, legal_name: "Acme GmbH", country_of_establishment: "DE", intra_eu_operations: false, intrastat_obliged: false, created_at: "2026-12-01T10:00:00Z" },
  registrations: [],
  marks: [],
  custom,
  recipients,
});
const recipient = (user: string, over: Record<string, unknown> = {}) => ({ user_id: user, email: PII_EMAIL, name: PII_NAME, lang: "es", prefs: [{ topic: "custom", days: 7 }], ...over });

/** Almacén de email_log en memoria: reserva única por (persona, clave), como la función SQL. */
function memoryStore() {
  const rows = new Map<string, { id: string; status: string; attempts: number }>();
  const finished: Array<[string, string]> = [];
  let n = 0;
  const store: EmailLogStore = {
    async claim(req) {
      const key = `${req.userId}|${req.dedupeKey}`;
      const cur = rows.get(key);
      if (cur && cur.status !== "failed") return { id: cur.id, outcome: "duplicate", attempts: cur.attempts, createdAt: new Date(NOW) };
      const row = cur ?? { id: `log-${++n}`, status: "pending", attempts: 0 };
      row.attempts++;
      row.status = "pending";
      rows.set(key, row);
      return { id: row.id, outcome: "claimed", attempts: row.attempts, createdAt: new Date(NOW) };
    },
    async finish(id, result) {
      finished.push([id, result.status]);
      for (const r of rows.values()) if (r.id === id) r.status = result.status;
    },
  };
  return { store, rows, finished };
}

function harness(data: unknown[], over: { send?: DeliverDeps["send"]; configured?: boolean; store?: EmailLogStore | null } = {}) {
  const mem = memoryStore();
  const sent: Array<{ to: string; subject: string; html: string; text: string; kind: string; idempotencyKey?: string }> = [];
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> | undefined }> = [];
  const logs: string[] = [];
  const deliverDeps: DeliverDeps = {
    isConfigured: () => over.configured ?? true,
    store: over.store === undefined ? mem.store : over.store,
    send: over.send ?? (async (m) => (sent.push(m), { status: "sent", id: `re_${sent.length}` })),
  };
  // Modela la función SQL: empresas con id > p_after, por id, hasta p_limit.
  const idOf = (x: unknown) => (x as { entity: { id: string } }).entity.id;
  const db: CronDb = {
    rpc: async (fn, args) => {
      rpcCalls.push({ fn, args });
      const after = (args as { p_after: string | null; p_limit: number }).p_after;
      const limit = (args as { p_after: string | null; p_limit: number }).p_limit;
      const rows = [...data].filter((x) => after === null || idOf(x) > after).sort((a, b) => (idOf(a) < idOf(b) ? -1 : 1));
      return { data: rows.slice(0, limit), error: null };
    },
  };
  const claimCalls: string[] = [];
  const realClaim = deliverDeps.store ? deliverDeps.store.claim.bind(deliverDeps.store) : null;
  if (deliverDeps.store && realClaim) deliverDeps.store.claim = async (req) => (claimCalls.push(req.dedupeKey), realClaim(req));
  const job = makeDeadlineRemindersJob({ deliver: async () => deliverDeps, log: (l) => logs.push(l) });
  const ctx = (extra: Partial<CronContext> = {}): CronContext => ({ db, now: () => NOW, signal: new AbortController().signal, ...extra });
  return { job, ctx, sent, rpcCalls, logs, mem, claimCalls, deliverDeps };
}

describe("recordatorios de plazos: tarea programada", () => {
  it("envía un correo por persona con el plazo que toca y lo registra como enviado", async () => {
    const h = harness([source(E1, [recipient(U1)])]);
    const r = await h.job.run(h.ctx());
    expect(r).toEqual({ count: 1 });
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toMatchObject({ to: PII_EMAIL, kind: "deadline_reminder" });
    expect(h.sent[0]!.subject).toContain("Acme GmbH");
    expect(h.sent[0]!.text).toContain("Renew power of attorney");
    expect(h.sent[0]!.text).toContain("30 de enero de 2027"); // idioma «es» de la persona
    expect(h.mem.finished).toEqual([["log-1", "sent"]]);
    expect(h.rpcCalls[0]).toEqual({ fn: "deadline_reminder_sources", args: { p_after: startCursor("2027-01-27"), p_limit: 25 } });
  });

  it("idempotente: una segunda ejecución el mismo día (y al día siguiente) no repite el aviso", async () => {
    const h = harness([source(E1, [recipient(U1)])]);
    await h.job.run(h.ctx());
    const again = await h.job.run(h.ctx());
    const nextDay = await h.job.run(h.ctx({ now: () => NOW + 86_400_000 }));
    expect(again).toEqual({ count: 0 });
    expect(nextDay).toEqual({ count: 0 });
    expect(h.sent).toHaveLength(1);
  });

  it("dos ejecuciones simultáneas no duplican: solo una gana la reserva", async () => {
    const h = harness([source(E1, [recipient(U1)])]);
    await Promise.all([h.job.run(h.ctx()), h.job.run(h.ctx())]);
    expect(h.sent).toHaveLength(1);
  });

  it("un plazo que aún no está dentro de la antelación pedida no se avisa, y se avisa cuando entra (ventana, no día exacto)", async () => {
    const h = harness([source(E1, [recipient(U1, { prefs: [{ topic: "custom", days: 1 }] })])]);
    expect(await h.job.run(h.ctx())).toEqual({ count: 0 }); // faltan 3 días, pide 1
    expect(await h.job.run(h.ctx({ now: () => Date.parse("2027-01-29T10:00:00Z") }))).toEqual({ count: 1 }); // falta 1
  });

  it("si el planificador se salta un día, el siguiente aviso lo recoge (dentro de la ventana)", async () => {
    const h = harness([source(E1, [recipient(U1, { prefs: [{ topic: "custom", days: 3 }] })])]);
    expect(await h.job.run(h.ctx({ now: () => Date.parse("2027-01-29T10:00:00Z") }))).toEqual({ count: 1 }); // faltan 1 día y la ventana es 3
  });

  it("no avisa de plazos vencidos, hechos, de otro tema ni a quien no tiene temas activos", async () => {
    const done = { id: "cccccccc-cccc-4ccc-8ccc-000000000002", title: "Hecho", due_on: "2027-01-30", country: null, done_at: "2027-01-20T10:00:00Z" };
    const past = { id: "cccccccc-cccc-4ccc-8ccc-000000000003", title: "Vencido", due_on: "2027-01-20", country: null, done_at: null };
    const h = harness([source(E1, [recipient(U1, { prefs: [{ topic: "oss", days: 30 }] })], [done, past]), source(E2, [recipient(U2)], [done, past])]);
    expect(await h.job.run(h.ctx())).toEqual({ count: 0 });
    expect(h.sent).toEqual([]);
  });

  it("un solo correo por persona y empresa con todos sus plazos nuevos; cada plazo con su reserva", async () => {
    const c2 = { id: "cccccccc-cccc-4ccc-8ccc-000000000002", title: "Second deadline", due_on: "2027-01-31", country: null, done_at: null };
    const h = harness([source(E1, [recipient(U1)], [{ id: "cccccccc-cccc-4ccc-8ccc-000000000001", title: "First deadline", due_on: "2027-01-30", country: null, done_at: null }, c2])]);
    expect(await h.job.run(h.ctx())).toEqual({ count: 1 });
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]!.text).toContain("First deadline");
    expect(h.sent[0]!.text).toContain("Second deadline");
    expect([...h.mem.rows.keys()].sort()).toEqual([
      `${U1}|dl:${E1}:custom-cccccccc-cccc-4ccc-8ccc-000000000001:2027-01-30`,
      `${U1}|dl:${E1}:custom-cccccccc-cccc-4ccc-8ccc-000000000002:2027-01-31`,
    ]);
    expect(h.mem.finished.map((f) => f[1])).toEqual(["sent", "sent"]);
  });

  it("si el envío falla, las reservas quedan «failed» y la siguiente ejecución lo reintenta", async () => {
    let fail = true;
    const sent: string[] = [];
    const h = harness([source(E1, [recipient(U1)])], { send: async (m) => (fail ? { status: "failed", reason: "http", httpStatus: 500 } : (sent.push(m.to), { status: "sent", id: "re_1" })) });
    expect(await h.job.run(h.ctx())).toEqual({ count: 0 });
    expect(h.mem.finished).toEqual([["log-1", "failed"]]);
    fail = false;
    expect(await h.job.run(h.ctx())).toEqual({ count: 1 });
    expect(sent).toEqual([PII_EMAIL]);
  });

  it("un envío que lanza excepción se anota como fallido y no rompe a los demás destinatarios", async () => {
    let calls = 0;
    const h = harness([source(E1, [recipient(U1), recipient(U2, { email: "otra@example.com" })])], {
      send: async (m) => {
        if (++calls === 1) throw new Error(`boom ${m.to}`);
        return { status: "sent", id: "re_2" };
      },
    });
    expect(await h.job.run(h.ctx())).toEqual({ count: 1 });
    expect(h.mem.finished.map((f) => f[1])).toEqual(["failed", "sent"]);
  });

  it("sin Resend o sin registro de envíos no lee datos de personas ni envía (falla cerrado)", async () => {
    for (const over of [{ configured: false }, { store: null }]) {
      const h = harness([source(E1, [recipient(U1)])], over);
      expect(await h.job.run(h.ctx())).toEqual({ count: 0 });
      expect(h.rpcCalls).toEqual([]);
      expect(h.sent).toEqual([]);
    }
  });

  it("sin cliente de base de datos, «not_configured»", async () => {
    const h = harness([]);
    await expect(h.job.run(h.ctx({ db: null }))).rejects.toMatchObject({ code: "not_configured" });
  });

  it("recorre las páginas con el cursor de la última empresa y para en la primera página corta", async () => {
    const ids = Array.from({ length: 25 }, (_, i) => `aaaaaaaa-aaaa-4aaa-8aaa-0000000001${String(i).padStart(2, "0")}`);
    const all = [...ids, E2];
    const h = harness(all.map((id) => source(id, [])));
    await h.job.run(h.ctx());
    // Pagina con el id de la última empresa recibida; tras el final da la vuelta (cursor nulo) hasta el punto de partida.
    const afters = h.rpcCalls.map((c) => (c.args as { p_after: string | null }).p_after);
    expect(afters[0]).toBe(startCursor("2027-01-27"));
    expect(afters.length).toBeGreaterThanOrEqual(2);
    expect(afters.length).toBeLessThanOrEqual(4);
    expect(afters.every((a) => a === null || a === startCursor("2027-01-27") || all.includes(a))).toBe(true);
  });

  it("una empresa corrupta se salta, el cursor avanza y las demás se procesan", async () => {
    const bad = { entity: { id: E1 }, registrations: "no", marks: [], custom: [], recipients: [recipient(U1)] };
    const h = harness([bad, source(E2, [recipient(U2)])]);
    expect(await h.job.run(h.ctx())).toEqual({ count: 1 });
    expect(h.logs.join("\n")).toContain("skipped_sources=1");
  });

  it("una respuesta que no es una lista es «bad_result»; un error de base de datos conserva solo el SQLSTATE", async () => {
    const h = harness([]);
    const badDb: CronDb = { rpc: async () => ({ data: { x: 1 }, error: null }) };
    await expect(h.job.run(h.ctx({ db: badDb }))).rejects.toMatchObject({ code: "bad_result" });
    const errDb: CronDb = { rpc: async () => ({ data: null, error: { code: "42501", message: `permission denied for ${PII_EMAIL}` } as { code: string } }) };
    const err = await h.job.run(h.ctx({ db: errDb })).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CronJobError);
    expect(JSON.stringify([(err as CronJobError).code, (err as CronJobError).detail, (err as CronJobError).message])).not.toContain(PII_EMAIL);
    expect((err as CronJobError).detail).toEqual({ sqlstate: "42501" });
  });

  it("respeta el presupuesto de tiempo y la señal de aborto: no empieza otra página ni otro destinatario", async () => {
    let t = NOW;
    const h = harness([source(E1, [recipient(U1), recipient(U2)]), source(E2, [recipient(U2)])], {
      send: async () => {
        t += BUDGET_MS + 1;
        return { status: "sent", id: "re" };
      },
    });
    const r = await h.job.run(h.ctx({ now: () => t }));
    expect(r).toEqual({ count: 1 }); // el segundo destinatario ya no cabe
    expect(h.rpcCalls).toHaveLength(1);
    expect(h.logs.join("\n")).toContain("stopped_early=true"); // y se dice: solo contadores
    const ac = new AbortController();
    ac.abort();
    const h2 = harness([source(E1, [recipient(U1)])]);
    expect(await h2.job.run(h2.ctx({ signal: ac.signal }))).toEqual({ count: 0 });
    expect(h2.rpcCalls).toEqual([]);
  });

  it("ni el registro ni el resultado llevan correo, nombre ni razón social", async () => {
    const h = harness([source(E1, [recipient(U1)]), { ...source(E2, [recipient(U2)]), registrations: "corrupto" }], { send: async () => ({ status: "failed", reason: "http" }) });
    const out = await runHousekeeping([h.job], { db: { rpc: async (fn, args) => ({ data: fn === "deadline_reminder_sources" ? (await Promise.resolve(h.ctx().db!.rpc(fn, args))).data : null, error: null }) }, now: () => NOW }, (l) => h.logs.push(l));
    const dump = JSON.stringify(out) + h.logs.join("\n");
    for (const secret of [PII_EMAIL, PII_NAME, "Acme GmbH", "Renew power"]) expect(dump).not.toContain(secret);
  });
});

describe("recordatorios de plazos: sin inanición, rotación y texto de usuario", () => {
  const CUS = (n: number) => `cccccccc-cccc-4ccc-8ccc-${String(n).padStart(12, "0")}`;
  const many = (n: number, from = 1) => Array.from({ length: n }, (_, i) => ({ id: CUS(from + i), title: `Plazo ${from + i}`, due_on: "2027-01-30", country: null, done_at: null }));
  const keyOf = (e: string, n: number) => `dl:${e}:custom-${CUS(n)}:2027-01-30`;

  it("lo ya reservado (claimed) no cuesta ninguna llamada: 300 plazos ya avisados y 1 nuevo = 1 reserva, no 301", async () => {
    const customs = many(301);
    const claimed = Array.from({ length: 300 }, (_, i) => keyOf(E1, i + 1));
    const h = harness([source(E1, [recipient(U1, { claimed })], customs)]);
    expect(await h.job.run(h.ctx())).toEqual({ count: 1 });
    expect(h.claimCalls).toEqual([keyOf(E1, 301)]);
    expect(h.sent[0]!.text).toContain("Plazo 301");
    expect(h.sent[0]!.text).not.toContain("Plazo 300");
  });

  it("sin nada nuevo no hay ni una llamada de reserva ni correo", async () => {
    const h = harness([source(E1, [recipient(U1, { claimed: [keyOf(E1, 1)] })], many(1))]);
    expect(await h.job.run(h.ctx())).toEqual({ count: 0 });
    expect(h.claimCalls).toEqual([]);
    expect(h.sent).toEqual([]);
  });

  it("tope de reservas nuevas por persona y ejecución: el resto se avisa en la siguiente, y se anota con contadores", async () => {
    const h = harness([source(E1, [recipient(U1)], many(200))]);
    expect(await h.job.run(h.ctx())).toEqual({ count: 1 });
    expect(h.claimCalls).toHaveLength(25);
    expect(h.logs.join("\n")).toMatch(/deferred=175 stopped_early=false/);
    // Siguiente ejecución: lo reservado llega en `claimed` y avanza con los siguientes 25.
    const h2 = harness([source(E1, [recipient(U1, { claimed: h.claimCalls })], many(200))]);
    await h2.job.run(h2.ctx());
    expect(h2.claimCalls).toHaveLength(25);
    expect(h2.claimCalls.some((k) => h.claimCalls.includes(k))).toBe(false);
  });

  it("al llegar al tope diario (suppressed) deja de reservar para esa persona y sigue con las demás", async () => {
    const h = harness([source(E1, [recipient(U1), recipient(U2, { email: "otra@example.com" })], many(40))]);
    const inner = h.deliverDeps.store!.claim;
    let n = 0;
    h.deliverDeps.store!.claim = async (req) => {
      if (req.userId === U1 && ++n > 3) return { id: "", outcome: "suppressed", attempts: 0, createdAt: new Date(NOW) };
      return inner(req);
    };
    expect(await h.job.run(h.ctx())).toEqual({ count: 2 });
    const u1Calls = h.claimCalls.length; // reservas de las dos personas que llegaron al almacén real (U1: solo las 3 primeras)
    expect(u1Calls).toBe(3 + 25);
    expect(h.logs.join("\n")).toMatch(/deferred=(\d+)/);
  });

  it("da la vuelta: primero las empresas con id mayor que el punto de partida y después las menores; todas, una vez", async () => {
    const LOW = "00000000-0000-4000-8000-000000000001";
    const HIGH = "ffffffff-ffff-4fff-8fff-fffffffffff1";
    const start = startCursor("2027-01-27");
    expect(LOW < start && start < HIGH).toBe(true);
    const h = harness([source(LOW, [recipient(U1)]), source(HIGH, [recipient(U2, { email: "otra@example.com" })])]);
    expect(await h.job.run(h.ctx())).toEqual({ count: 2 });
    expect(h.sent.map((m) => m.to)).toEqual(["otra@example.com", PII_EMAIL]); // HIGH (tras el inicio) y luego LOW (la vuelta)
    expect(h.rpcCalls.map((c) => (c.args as { p_after: string | null }).p_after)).toEqual([start, null]);
  });

  it("el punto de partida cambia cada día, es un uuid y cubre ambas mitades del espacio de ids", () => {
    const days = Array.from({ length: 60 }, (_, i) => startCursor(`2027-02-${String((i % 28) + 1).padStart(2, "0")}-${i}`));
    for (const c of days) expect(c).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set(days).size).toBe(60);
    expect(days.some((c) => c < "80000000")).toBe(true);
    expect(days.some((c) => c >= "80000000")).toBe(true);
    expect(startCursor("2027-01-27")).toBe(startCursor("2027-01-27"));
  });

  it("un plazo propio de otra persona va rotulado como añadido por un miembro, sin URL ni caracteres de dirección, y la razón social del asunto va limpia", async () => {
    const evil = { id: CUS(7), title: "Pagar en https://evil.example/pay fdp.exe", due_on: "2027-01-30", country: null, done_at: null, created_by: U2, author: "Eve \u202E www.evil.example" };
    const mine = { id: CUS(8), title: "Mi plazo", due_on: "2027-01-31", country: null, done_at: null, created_by: U1, author: "Ana" };
    const s = source(E1, [recipient(U1)], [evil, mine]);
    (s.entity as { legal_name: string }).legal_name = "Acme \u202E GmbH\u2028";
    const h = harness([s]);
    expect(await h.job.run(h.ctx())).toEqual({ count: 1 });
    const m = h.sent[0]!;
    for (const part of [m.subject, m.text, m.html]) {
      expect(part).not.toMatch(/evil.example/); // el punto del dominio lleva un espacio detrás y «://» se neutraliza
      expect(part).not.toMatch(/[\u202A-\u202E\u2066-\u2069\u2028]/);
    }
    expect(m.text).toMatch(/Añadido por Eve/);
    expect(m.text).toContain("Añadido por ti");
    expect(m.subject).toContain("Acme GmbH");
  });
});

describe("recordatorios de plazos: auditoría D6 (H2 e informativos)", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `cccccccc-cccc-4ccc-8ccc-${String(i + 1).padStart(12, "0")}`, title: `Plazo ${i + 1}`, due_on: "2027-01-30", country: null, done_at: null }));

  it("un destinatario mal formado no tira a la empresa: los demás reciben su aviso y se anota el recuento", async () => {
    const h = harness([source(E1, [recipient(U1, { lang: "fr" }), recipient(U2, { email: "otra@example.com" })])]);
    expect(await h.job.run(h.ctx())).toEqual({ count: 1 });
    expect(h.sent.map((m) => m.to)).toEqual(["otra@example.com"]);
    expect(h.logs.join("\n")).toContain("skipped_recipients=1");
  });

  it("quien llegó al tope diario (suppressed) en una empresa no vuelve a reservar en las demás de la misma ejecución", async () => {
    const h = harness([source(E1, [recipient(U1)], many(5)), source(E2, [recipient(U1), recipient(U2, { email: "otra@example.com" })], many(3))]);
    const inner = h.deliverDeps.store!.claim;
    h.deliverDeps.store!.claim = async (req) => (req.userId === U1 ? (h.claimCalls.push(req.dedupeKey), { id: "", outcome: "suppressed", attempts: 0, createdAt: new Date(NOW) }) : inner(req));
    await h.job.run(h.ctx());
    // U1: una sola llamada (la primera, en E1); en E2 no se le pide nada. U2 sí se atiende en E2.
    expect(h.claimCalls.filter((k) => k.startsWith(`dl:${E1}:`))).toHaveLength(1);
    expect(h.claimCalls.filter((k) => k.startsWith(`dl:${E2}:`))).toHaveLength(3); // solo las de U2
    expect(h.sent.map((m) => m.to)).toEqual(["otra@example.com"]);
  });

  it("si la base falla a mitad de las reservas de una persona, lo ya reservado queda «failed», no rompe la ejecución y las demás personas se atienden", async () => {
    const h = harness([source(E1, [recipient(U1), recipient(U2, { email: "otra@example.com" })], many(3))]);
    const inner = h.deliverDeps.store!.claim;
    let n = 0;
    h.deliverDeps.store!.claim = async (req) => {
      if (req.userId === U1 && ++n === 3) throw new Error("db down");
      return inner(req);
    };
    const r = await h.job.run(h.ctx());
    expect(r).toEqual({ count: 1 }); // U2 enviado
    const failed = h.mem.finished.filter((f) => f[1] === "failed");
    expect(failed).toHaveLength(2); // las dos que U1 había reservado antes del fallo
    expect(h.logs.join("\n")).toContain("claim_errors=1"); // se cuenta aparte de los fallos de envío
    expect(h.logs.join("\n")).toContain("failed=0");
    // Nada queda como «pending» sin cerrar para U1: las siguientes ejecuciones las reintentan.
    for (const row of h.mem.rows.values()) expect(row.status === "pending").toBe(false);
  });
});

describe("recordatorios de plazos: la base de datos falla siempre al reservar (auditoría D6, L3)", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `cccccccc-cccc-4ccc-8ccc-${String(i + 1).padStart(12, "0")}`, title: `Plazo ${i + 1}`, due_on: "2027-01-30", country: null, done_at: null }));
  const UX = (n: number) => `bbbbbbbb-bbbb-4bbb-8bbb-0000000001${String(n).padStart(2, "0")}`;
  const people = (n: number) => Array.from({ length: n }, (_, i) => recipient(UX(i + 1), { email: `p${i + 1}@example.com` }));

  it("tras 3 errores de reserva seguidos la tarea lanza db_error (no responde 200 con ceros) y cierra lo reservado como failed", async () => {
    const h = harness([source(E1, people(6), many(3))]);
    const inner = h.deliverDeps.store!.claim;
    let calls = 0;
    h.deliverDeps.store!.claim = async (req) => {
      calls++;
      // Cada persona reserva dos bien y falla la tercera: lo reservado hay que cerrarlo.
      if (calls % 3 === 0) throw new Error("email_log_claim");
      return inner(req);
    };
    await expect(h.job.run(h.ctx())).rejects.toMatchObject({ name: "CronJobError", code: "db_error" });
    expect(calls).toBe(9); // tres personas y se para: no se sigue gastando el presupuesto
    expect(h.sent).toHaveLength(0);
    expect(h.logs.join("\n")).toContain("claim_errors=3");
    for (const row of h.mem.rows.values()) expect(row.status === "pending").toBe(false);
    expect(h.mem.finished.filter((f) => f[1] === "failed")).toHaveLength(6);
  });

  it("con la reserva rota siempre, la ejecución del mantenimiento sale como error y no como 200 con ceros", async () => {
    const h = harness([source(E1, people(6), many(2))]);
    h.deliverDeps.store!.claim = async () => {
      throw new Error("email_log_claim");
    };
    const res = await runHousekeeping([h.job], { db: h.ctx().db!, now: () => NOW }, (l) => h.logs.push(l));
    console.log("resultado del mantenimiento", JSON.stringify(res));
    expect(JSON.stringify(res)).toContain("db_error");
  });

  it("errores aislados no cortan: una reserva correcta entre medias reinicia la racha", async () => {
    const h = harness([source(E1, people(5), many(1))]);
    const inner = h.deliverDeps.store!.claim;
    const bad = new Set([UX(1), UX(3), UX(4)]); // 1 mal, 2 bien, 3 y 4 mal (racha de 2), 5 bien
    h.deliverDeps.store!.claim = async (req) => {
      if (bad.has(req.userId)) throw new Error("db down");
      return inner(req);
    };
    const r = await h.job.run(h.ctx());
    expect(r).toEqual({ count: 2 });
    expect(h.logs.join("\n")).toContain("claim_errors=3");
  });
});

describe("recordatorios de plazos: piezas puras", () => {
  const item = (over: Partial<CalendarItem>): CalendarItem => ({ id: "m-1", kind: "model", key: "oss-2026-4", date: "2027-01-31", title: "x", model: "OSS", period: "4T 2026", country: null, topic: "oss", state: "open", daysLeft: 3, ...over }) as CalendarItem;
  it("dueReminders: ventana inclusiva 0..días, solo abiertos y del tema pedido", () => {
    const items = [item({ daysLeft: 0 }), item({ id: "m-2", daysLeft: 7 }), item({ id: "m-3", daysLeft: 8 }), item({ id: "m-4", daysLeft: -1, state: "overdue" }), item({ id: "m-5", state: "filed" }), item({ id: "m-6", topic: "349" })];
    expect(dueReminders(items, [{ topic: "oss", days: 7 }]).map((i) => i.id)).toEqual(["m-1", "m-2"]);
    expect(dueReminders(items, [])).toEqual([]);
  });
  it("la clave lleva empresa, plazo y fecha, y ningún dato personal", () => {
    expect(reminderDedupeKey(E1, { id: "custom-x", date: "2027-01-30" })).toBe(`dl:${E1}:custom-x:2027-01-30`);
    expect(reminderDedupeKey(E1, { id: "custom-x", date: "2027-02-02" })).not.toBe(reminderDedupeKey(E1, { id: "custom-x", date: "2027-01-30" }));
  });
  it("parseSources valida destinatario a destinatario: el que no vale se descarta y la empresa y los demás se conservan", () => {
    expect(parseSources(null)).toBeNull();
    const ok = parseSources([source(E1, [recipient(U1)])])!;
    expect(ok.sources).toHaveLength(1);
    expect(ok.skippedRecipients).toBe(0);
    for (const bad of [{ lang: "fr" }, { prefs: [{ topic: "oss", days: 99 }] }, { prefs: [] }, { user_id: "x" }, { email: "" }]) {
      const r = parseSources([source(E1, [recipient(U1, bad), recipient(U2, { email: "otra@example.com" })])])!;
      expect(r.sources, JSON.stringify(bad)).toHaveLength(1);
      expect(r.sources[0]!.recipients.map((x) => x.user_id)).toEqual([U2]); // el bueno sigue
      expect(r.skipped).toBe(0);
      expect(r.skippedRecipients).toBe(1);
      expect(r.cursor).toBe(E1);
    }
    // Lo que no es una lista de destinatarios sí descarta la empresa.
    const r = parseSources([{ ...source(E1, []), recipients: "no" }])!;
    expect(r.sources).toHaveLength(0);
    expect(r.skipped).toBe(1);
  });
});

describe("recordatorios de plazos: registro y concesión", () => {
  it("está registrado una sola vez y con nombre propio", () => {
    expect(HOUSEKEEPING_JOBS.map((j) => j.name)).toEqual(["email_log_purge", "advisory_requests_purge", "web_leads_purge", "team_invitations_expire", "deadline_reminders", "vies_watch", "vies_watch_purge"]);
  });
  it("la concesión cubre el peor caso con este trabajo: topes + 2 llamadas de la concesión + 60 s <= TTL", () => {
    const worst = HOUSEKEEPING_JOBS.reduce((n, j) => n + (j.timeoutMs ?? DEFAULT_JOB_TIMEOUT_MS), 0) + 2 * LEASE_RPC_TIMEOUT_MS + 60_000;
    expect(worst).toBeLessThanOrEqual(LEASE_TTL_SECONDS * 1000);
    expect(BUDGET_MS).toBeLessThan(JOB_TIMEOUT_MS);
  });
  void vi;
});
