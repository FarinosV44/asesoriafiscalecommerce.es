/**
 * Recordatorios sobre la base de datos REAL (PGlite): la lista `claimed` de `deadline_reminder_sources` tiene que seguir la misma regla
 * de reintento que `email_log_claim` (auditoría D6, H2). Con el doble en memoria de calendar-reminders-job.test.ts no se veía: ese doble
 * no simula ni el tope de intentos ni las reservas colgadas.
 *  - una reserva «pending» colgada (> 15 min) o «failed» con intentos libres NO está en `claimed` (la tarea la reintenta);
 *  - una «failed» agotada (3 intentos) SÍ está en `claimed` (no se gasta una llamada por ella en cada ejecución);
 *  - una «pending» reciente (otra ejecución a la vez) SÍ está en `claimed`.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { makeDeadlineRemindersJob } from "@/server/cron/jobs/deadline-reminders";
import type { CronContext, CronDb } from "@/server/cron/housekeeping";
import { EMAIL_LOG_MAX_ATTEMPTS, type DeliverDeps, type EmailLogStore } from "@/server/email/deliver";
import { createTestDb, migrationFiles, type TestDb } from "./helpers/pglite";

const OWNER = "d6aa0000-0000-4000-8000-000000000001";
const NOW = Date.parse("2027-01-27T10:00:00Z");
const cid = (n: number) => `${String(n).padStart(8, "0")}-1111-4111-8111-111111111111`;
const key = (e: string, n: number, due: string) => `dl:${e}:custom-${cid(n)}:${due}`;
let t: TestDb;
let E: string;

async function addDeadline(entity: string, n: number, due: string) {
  await t.db.query(`insert into public.custom_deadlines (id, entity_id, due_on, title) values ($1, $2, $3, $4)`, [cid(n), entity, due, `Deadline ${n}`]);
}
async function entity(name: string) {
  const id = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, $2, 'DE') returning id`, [OWNER, name])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [id, OWNER]);
  await t.db.query(`insert into public.deadline_alert_prefs (entity_id, user_id, topic, days_before) values ($1, $2, 'custom', 7)`, [id, OWNER]);
  return id;
}
const claim = async (k: string) => (await t.asService<{ outcome: string }>(`select outcome from public.email_log_claim($1, 'deadline_reminder', $2)`, [OWNER, k]))[0].outcome;
const sources = async (entityId: string) => {
  const r = (await t.asService<{ r: Array<{ entity: { id: string }; recipients: Array<{ claimed: string[] }> }> }>(`select public.deadline_reminder_sources(null, 100) as r`))[0].r;
  return r.find((s) => s.entity.id === entityId)!.recipients[0]!.claimed;
};

beforeAll(async () => {
  t = await createTestDb();
  await t.users(OWNER);
  await t.db.query(`update auth.users set email_confirmed_at = now() where id = $1`, [OWNER]);
  await t.acceptCurrent(OWNER);
  E = await entity("Acme GmbH");
}, 120_000);

describe("deadline_reminder_sources.claimed sigue la regla de reintento de email_log_claim", () => {
  it("el tope de intentos y la espera de las reservas colgadas de la base de datos (su ÚLTIMA definición) coinciden con los del servidor y con la lista claimed", () => {
    // La definición vigente de email_log_claim es la de la ÚLTIMA migración que la crea o la sustituye, no la de foundations.
    const defs = migrationFiles()
      .map((f) => ({ f, sql: readFileSync(f, "utf8") }))
      .filter(({ sql }) => /create (or replace )?function public\.email_log_claim\(/i.test(sql));
    expect(defs.length).toBeGreaterThan(0);
    const last = defs[defs.length - 1]!;
    const start = last.sql.search(/create (or replace )?function public\.email_log_claim\(/i);
    const rest = last.sql.slice(start + 1);
    const next = rest.search(/create (or replace )?function /i);
    const body = next < 0 ? rest : rest.slice(0, next);
    expect(body).toContain(`p_max_attempts integer default ${EMAIL_LOG_MAX_ATTEMPTS}`);
    expect(body).toContain("v_row.attempts < p_max_attempts");
    expect(body).toContain("v_row.status = 'failed' or (v_row.status = 'pending' and v_row.updated_at < now() - interval '15 minutes')");
    const cal = readFileSync(migrationFiles().find((f) => f.endsWith("20261207130000_calendar.sql"))!, "utf8");
    expect(cal).toContain(`x.attempts < ${EMAIL_LOG_MAX_ATTEMPTS}`);
    expect(cal).toContain("x.status = 'pending' and x.updated_at < now() - interval '15 minutes'");
    expect(readFileSync(path.join(process.cwd(), "src/server/email/deliver.ts"), "utf8")).toContain("p_max_attempts: EMAIL_LOG_MAX_ATTEMPTS");
  });

  it("colgado, fallido con intentos libres, fallido agotado y pendiente reciente: cada uno en el lado que le corresponde", async () => {
    const stuck = key(E, 1, "2027-01-20");
    const retryable = key(E, 2, "2027-01-21");
    const exhausted = key(E, 3, "2027-01-19");
    const recent = key(E, 4, "2027-01-22");
    const sent = key(E, 5, "2027-01-23");
    for (const k of [stuck, retryable, exhausted, recent, sent]) await claim(k);
    await t.db.query(`update public.email_log set updated_at = now() - interval '1 hour' where dedupe_key = $1`, [stuck]);
    await t.db.query(`update public.email_log set status = 'failed', attempts = 1 where dedupe_key = $1`, [retryable]);
    await t.db.query(`update public.email_log set status = 'failed', attempts = $2 where dedupe_key = $1`, [exhausted, EMAIL_LOG_MAX_ATTEMPTS]);
    await t.db.query(`update public.email_log set status = 'sent' where dedupe_key = $1`, [sent]);

    const claimed = await sources(E);
    expect(claimed).not.toContain(stuck); // la tarea lo reintenta
    expect(claimed).not.toContain(retryable);
    expect(claimed).toContain(exhausted); // no se gasta una llamada por él
    expect(claimed).toContain(recent);
    expect(claimed).toContain(sent);

    // Y es exactamente lo que email_log_claim haría con cada uno.
    expect(await claim(stuck)).toBe("claimed");
    expect(await claim(retryable)).toBe("claimed");
    expect(await claim(exhausted)).toBe("duplicate");
    expect(await claim(recent)).toBe("duplicate");
    expect(await claim(sent)).toBe("duplicate");
  });
});

describe("claimed frente a email_log_claim en los bordes (intentos 2 y 3, 14 y 16 minutos, suprimido, fallido con 0, enviado)", () => {
  it("cada estado de borde cae en el mismo lado en claimed y en email_log_claim", async () => {
    const E2 = await entity("Edge GmbH");
    const ekey = (n: number) => key(E2, n, `2027-01-2${n % 10}`);
    const rows: Array<[number, string, number, string]> = [
      [21, "failed", 2, "0 minutes"], // reintentable (2 < 3)
      [22, "pending", 3, "2 hours"], // colgado pero agotado
      [23, "suppressed", 0, "0 minutes"], // fila suprimida
      [24, "failed", 0, "0 minutes"], // fallido con 0 intentos
      [25, "pending", 1, "14 minutes"], // colgado reciente (aún no)
      [26, "pending", 1, "16 minutes"], // colgado (ya sí)
      [27, "failed", 3, "0 minutes"], // fallido agotado
      [28, "sent", 1, "3 hours"], // enviado
    ];
    for (const [n, status, attempts, off] of rows) {
      await addDeadline(E2, n, `2027-01-2${n % 10}`);
      await t.db.query(`insert into public.email_log (user_id, kind, dedupe_key, status, attempts, updated_at) values ($1, 'deadline_reminder', $2, $3, $4, now() - $5::interval)`, [OWNER, ekey(n), status, attempts, off]);
    }
    const claimed = new Set(await sources(E2));
    const mismatches: string[] = [];
    for (const [n, status, attempts, off] of rows) {
      const outcome = await claim(ekey(n));
      const expectInClaimed = outcome !== "claimed"; // lo que email_log_claim no volvería a reservar
      if (claimed.has(ekey(n)) !== expectInClaimed) mismatches.push(`${status}/${attempts}/${off}: claim=${outcome} inClaimed=${claimed.has(ekey(n))}`);
    }
    expect(mismatches).toEqual([]);
  });
});

describe("tarea de recordatorios contra email_log real", () => {
  /** Almacén sobre `email_log_claim` y la tabla real, con el mismo tope de intentos que el servidor. */
  function realStore(calls: string[]): EmailLogStore {
    return {
      async claim(req) {
        calls.push(req.dedupeKey);
        const r = (await t.asService<{ id: string | null; outcome: "claimed" | "duplicate" | "suppressed"; attempts: number; created_at: string }>(
          `select * from public.email_log_claim($1, $2, $3, null, null, $4, $5)`,
          [req.userId, req.kind, req.dedupeKey, EMAIL_LOG_MAX_ATTEMPTS, req.dailyMax ?? null],
        ))[0]!;
        return { id: r.id ?? "", outcome: r.outcome, attempts: Number(r.attempts), createdAt: new Date(r.created_at) };
      },
      async finish(id, result) {
        await t.db.query(`update public.email_log set status = $2, updated_at = now() where id = $1`, [id, result.status === "sent" ? "sent" : "failed"]);
      },
    };
  }
  const cron = (store: EmailLogStore, sent: string[]) => {
    const deliver: DeliverDeps = { isConfigured: () => true, store, send: async (m) => (sent.push(m.text), { status: "sent", id: "re_1" }) };
    const db: CronDb = {
      rpc: async (_fn, args) => {
        const a = args as { p_after: string | null; p_limit: number };
        return { data: (await t.asService<{ r: unknown }>(`select public.deadline_reminder_sources($1, $2) as r`, [a.p_after, a.p_limit]))[0].r, error: null };
      },
    };
    const job = makeDeadlineRemindersJob({ deliver: async () => deliver, log: () => {} });
    return { job, ctx: { db, now: () => NOW, signal: new AbortController().signal } as CronContext };
  };

  it("25 avisos agotados no bloquean uno nuevo, y una reserva colgada se reintenta y se envía", async () => {
    const E2 = await entity("Beta BV");
    // 25 plazos con 3 intentos fallidos + 1 colgado + 1 nuevo (todos dentro de los 7 días).
    for (let n = 100; n < 125; n++) {
      await addDeadline(E2, n, "2027-01-28");
      // Directo en la tabla: email_log_claim aplica el tope diario (20) y no dejaría reservar tantas.
      await t.db.query(`insert into public.email_log (user_id, kind, dedupe_key, status, attempts) values ($1, 'deadline_reminder', $2, 'failed', $3)`, [OWNER, key(E2, n, "2027-01-28"), EMAIL_LOG_MAX_ATTEMPTS]);
    }
    await addDeadline(E2, 200, "2027-01-29");
    await t.db.query(`insert into public.email_log (user_id, kind, dedupe_key, status, attempts, updated_at) values ($1, 'deadline_reminder', $2, 'pending', 1, now() - interval '2 hours')`, [OWNER, key(E2, 200, "2027-01-29")]);
    await addDeadline(E2, 201, "2027-01-30"); // nuevo

    const calls: string[] = [];
    const sent: string[] = [];
    const { job, ctx } = cron(realStore(calls), sent);
    const r = await job.run(ctx);
    const own = calls.filter((k) => k.startsWith(`dl:${E2}:`));
    // Ninguna de las 25 agotadas gasta una llamada; solo el colgado y el nuevo.
    expect(own.sort()).toEqual([key(E2, 200, "2027-01-29"), key(E2, 201, "2027-01-30")].sort());
    expect(sent.some((text) => text.includes("Deadline 201") && text.includes("Deadline 200"))).toBe(true);
    expect(r.count).toBeGreaterThanOrEqual(1);
    // Una segunda ejecución no repite nada de lo de Beta.
    const calls2: string[] = [];
    const again = cron(realStore(calls2), []);
    await again.job.run(again.ctx);
    expect(calls2.filter((k) => k.startsWith(`dl:${E2}:`))).toEqual([]);
  });
});
