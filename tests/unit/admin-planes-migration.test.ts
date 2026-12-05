/**
 * Migración de /admin/planes/ (U8b, auditoría de seguridad): 20261206160000_admin_planes.sql sobre PGlite con todas las anteriores.
 *  - admin_set_user_override rechaza la cuenta del propio administrador, las de personal y las de correo sin confirmar.
 *  - admin_resolve_discrepancy y admin_discard_event: solo service_role, comprueban que quien escribe es admin activo, validan estado y
 *    motivo (los caracteres invisibles no cuentan), solo actúan sobre lo que sigue abierto o fallido, y auditan en la misma
 *    transacción con la LONGITUD del motivo (nunca su texto).
 *  - Reversión: restaura la función de U7 y quita lo nuevo; idempotente.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261206160000_admin_planes";
const ADMIN = "d0000000-0000-4000-8000-000000000001";
const SUPPORT = "d0000000-0000-4000-8000-000000000002";
const INACTIVE = "d0000000-0000-4000-8000-000000000003";
const TARGET = "d0000000-0000-4000-8000-000000000004";
const UNCONFIRMED = "d0000000-0000-4000-8000-000000000005";
const STAFF_TARGET = "d0000000-0000-4000-8000-000000000006";
const STAFF_INACTIVE_TARGET = "d0000000-0000-4000-8000-000000000007";
let t: TestDb;

const admin = (sql: string, params: unknown[] = []) => t.asService(sql, params);
const override = (target: string, who = ADMIN) =>
  admin(`select public.admin_set_user_override($1, 'a@x.test', $2, 'empresa', '{}', 'cortesía de prueba', null) as r`, [who, `${target}@example.test`]);
const auditRows = (action: string) => t.db.query<{ admin_id: string; target_id: string | null; meta: Record<string, unknown> }>(`select admin_id, target_id, meta from public.admin_audit_log where action = $1 order by id`, [action]).then((r) => r.rows);

beforeAll(async () => {
  t = await createTestDb();
  await t.users(ADMIN, SUPPORT, INACTIVE, TARGET, UNCONFIRMED, STAFF_TARGET, STAFF_INACTIVE_TARGET);
  await t.db.query(`update auth.users set email_confirmed_at = now() where id <> $1`, [UNCONFIRMED]);
  await t.db.query(`insert into public.staff (user_id, role, display_name, active) values ($1, 'admin', 'Admin', true), ($2, 'support', 'Soporte', true), ($3, 'admin', 'Baja', false), ($4, 'professional', 'Pro', true), ($5, 'admin', 'Antiguo', false)`, [ADMIN, SUPPORT, INACTIVE, STAFF_TARGET, STAFF_INACTIVE_TARGET]);
}, 60_000);

describe("la migración", () => {
  it("existe, va después de todas las anteriores y tiene su reversión", () => {
    const names = migrationFiles().map((f) => path.basename(f, ".sql"));
    expect(names).toContain(MIGRATION);
    expect(names.indexOf(MIGRATION)).toBeGreaterThan(names.indexOf("20261206150000_text_caps"));
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop function/);
  });
});

describe("admin_set_user_override: a quién se puede conceder una cortesía", () => {
  it("control positivo: una cuenta de cliente con el correo confirmado la recibe y queda auditada", async () => {
    expect(await override(TARGET)).toEqual([{ r: TARGET }]);
    expect((await t.one<{ plan: string }>(`select app_private.account_plan($1) as plan`, [TARGET])).plan).toBe("empresa");
    expect((await auditRows("plan.override_set")).map((r) => r.target_id)).toEqual([TARGET]);
  });

  it("no se concede a la propia cuenta del administrador", async () => {
    await expect(override(ADMIN)).rejects.toThrow(/propia cuenta/);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.user_plan_overrides where user_id = $1`, [ADMIN])).n).toBe(0);
  });

  it("no se concede a ninguna cuenta de personal, esté activa o no, sea del rol que sea", async () => {
    for (const id of [SUPPORT, STAFF_TARGET, STAFF_INACTIVE_TARGET, INACTIVE]) {
      await expect(override(id), id).rejects.toThrow(/personal/);
      expect((await t.one<{ n: number }>(`select count(*)::int as n from public.user_plan_overrides where user_id = $1`, [id])).n).toBe(0);
    }
  });

  it("no se concede a una cuenta cuyo correo no está confirmado", async () => {
    await expect(override(UNCONFIRMED)).rejects.toThrow(/sin confirmar|no ha confirmado/);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.user_plan_overrides where user_id = $1`, [UNCONFIRMED])).n).toBe(0);
  });

  it("los rechazos no dejan fila de auditoría (la excepción deshace la transacción) y siguen valiendo las comprobaciones de U7", async () => {
    expect((await auditRows("plan.override_set")).length).toBe(1);
    await expect(override(TARGET, SUPPORT)).rejects.toThrow(/permission denied/);
    await expect(admin(`select public.admin_set_user_override($1, 'a@x.test', 'nadie@example.test', 'control', '{}', null, null)`, [ADMIN])).rejects.toThrow(/usuario no encontrado/);
    await expect(admin(`select public.admin_set_user_override($1, 'a@x.test', $2, 'gestion', '{}', null, null)`, [ADMIN, `${TARGET}@example.test`])).rejects.toThrow(/plan no válido/);
  });

  it("el correo se busca sin distinguir mayúsculas y sin espacios (como antes)", async () => {
    await admin(`select public.admin_set_user_override($1, 'a@x.test', $2, 'control', '{}', 'x', null)`, [ADMIN, `  ${TARGET.toUpperCase()}@Example.TEST `]);
    expect((await t.one<{ plan: string }>(`select plan_override as plan from public.user_plan_overrides where user_id = $1`, [TARGET])).plan).toBe("control");
  });
});

describe("admin_resolve_discrepancy", () => {
  let id: string;
  const open = async (kind = "state_mismatch", customer = "cus_1") =>
    (await t.one<{ id: string }>(`insert into public.billing_discrepancies (stripe_customer_id, kind, detail) values ($1, $2, '{}') returning id`, [customer, kind])).id;
  const resolve = (who: string, discrepancy: string, status: string, reason: string | null) =>
    admin(`select public.admin_resolve_discrepancy($1, 'a@x.test', $2, $3, $4) as r`, [who, discrepancy, status, reason]);

  beforeAll(async () => {
    id = await open();
  });

  it("solo la ejecuta service_role y solo un admin activo", async () => {
    await expect(t.as(ADMIN, "aal2", `select public.admin_resolve_discrepancy($1, 'a@x.test', $2, 'ignored', 'x')`, [ADMIN, id])).rejects.toThrow(/permission denied/);
    await expect(t.as(null, "aal1", `select public.admin_resolve_discrepancy($1, 'a@x.test', $2, 'ignored', 'x')`, [ADMIN, id])).rejects.toThrow(/permission denied/);
    for (const who of [SUPPORT, INACTIVE, TARGET]) await expect(resolve(who, id, "ignored", "x"), who).rejects.toThrow(/permission denied/);
    expect((await t.one<{ status: string }>(`select status from public.billing_discrepancies where id = $1`, [id])).status).toBe("open");
  });

  it("valida el estado y el motivo (vacío, solo invisibles, más de 500 caracteres)", async () => {
    await expect(resolve(ADMIN, id, "open", "x")).rejects.toThrow(/estado no válido/);
    await expect(resolve(ADMIN, id, "deleted", "x")).rejects.toThrow(/estado no válido/);
    await expect(resolve(ADMIN, id, "ignored", null)).rejects.toThrow(/motivo/);
    await expect(resolve(ADMIN, id, "ignored", "   ")).rejects.toThrow(/motivo/);
    await expect(resolve(ADMIN, id, "ignored", "​‍⁠﻿ ​")).rejects.toThrow(/motivo/);
    await expect(resolve(ADMIN, id, "ignored", "x".repeat(501))).rejects.toThrow(/motivo/);
    expect((await t.one<{ status: string }>(`select status from public.billing_discrepancies where id = $1`, [id])).status).toBe("open");
    expect(await auditRows("discrepancy.resolve")).toEqual([]);
  });

  it("resuelve lo abierto: guarda quién, cuándo y el motivo, y audita solo la longitud", async () => {
    expect(await resolve(ADMIN, id, "ignored", "  Reembolsado a mano en Stripe  ")).toEqual([{ r: true }]);
    const row = await t.one<{ status: string; resolved_by: string; resolution_note: string; resolved_at: string | null }>(`select status, resolved_by, resolution_note, resolved_at from public.billing_discrepancies where id = $1`, [id]);
    expect(row).toMatchObject({ status: "ignored", resolved_by: ADMIN, resolution_note: "Reembolsado a mano en Stripe" });
    expect(row.resolved_at).not.toBeNull();
    const a = await auditRows("discrepancy.resolve");
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ admin_id: ADMIN, target_id: id, meta: { status: "ignored", kind: "state_mismatch", reason_chars: 28 } });
    expect(JSON.stringify(a[0].meta)).not.toContain("Reembolsado");
  });

  it("lo que ya no está abierto no cambia, no se audita y devuelve false; un id que no existe también", async () => {
    expect(await resolve(ADMIN, id, "repaired", "otra vez")).toEqual([{ r: false }]);
    expect(await resolve(ADMIN, "00000000-0000-4000-8000-00000000dead", "repaired", "x")).toEqual([{ r: false }]);
    expect((await t.one<{ status: string }>(`select status from public.billing_discrepancies where id = $1`, [id])).status).toBe("ignored");
    expect(await auditRows("discrepancy.resolve")).toHaveLength(1);
  });

  it("«repaired» también vale y libera el hueco único de desajuste abierto por cliente y tipo", async () => {
    const dup = await open("duplicate_live", "cus_dup");
    await expect(open("duplicate_live", "cus_dup")).rejects.toThrow(/billing_discrepancies_open_unique/);
    expect(await resolve(ADMIN, dup, "repaired", "Cancelada la segunda")).toEqual([{ r: true }]);
    await expect(open("duplicate_live", "cus_dup")).resolves.toBeTruthy();
  });
});

describe("admin_discard_event", () => {
  const ago = (min: number) => `now() - interval '${min} minutes'`;
  const seed = (eventId: string, status: string, ageMin = 60) =>
    t.db.query(`insert into public.stripe_webhook_events (event_id, type, status, attempts, last_error, updated_at) values ($1, 'checkout.session.completed', $2, 3, 'boom', ${ago(ageMin)})`, [eventId, status]);
  const discard = (who: string, eventId: string, reason: string | null) =>
    admin(`select public.admin_discard_event($1, 'a@x.test', $2, $3) as r`, [who, eventId, reason]);
  const statusOf = (eventId: string) => t.one<{ status: string; last_error: string | null; discard_note: string | null }>(`select status, last_error, discard_note from public.stripe_webhook_events where event_id = $1`, [eventId]);

  beforeAll(async () => {
    await seed("evt_failed00001", "failed");
    await seed("evt_stuck000001", "processing", 30);
    await seed("evt_fresh000001", "processing", 1);
    await seed("evt_received001", "received", 1);
    await seed("evt_done0000001", "processed");
  });

  it("solo service_role y solo un admin activo; motivo obligatorio", async () => {
    await expect(t.as(ADMIN, "aal2", `select public.admin_discard_event($1, 'a@x.test', 'evt_failed00001', 'x')`, [ADMIN])).rejects.toThrow(/permission denied/);
    for (const who of [SUPPORT, INACTIVE, TARGET]) await expect(discard(who, "evt_failed00001", "x"), who).rejects.toThrow(/permission denied/);
    await expect(discard(ADMIN, "evt_failed00001", null)).rejects.toThrow(/motivo/);
    await expect(discard(ADMIN, "evt_failed00001", "​ ​")).rejects.toThrow(/motivo/);
    await expect(discard(ADMIN, "evt_failed00001", "x".repeat(501))).rejects.toThrow(/motivo/);
    expect((await statusOf("evt_failed00001")).status).toBe("failed");
    expect(await auditRows("billing.event_discard")).toEqual([]);
  });

  it("descarta un evento fallido: queda como tratado (no vuelve a reprocesarse ni a contarse), con su motivo, y audita la longitud", async () => {
    expect(await discard(ADMIN, "evt_failed00001", "  Pago devuelto fuera de la plataforma ")).toEqual([{ r: true }]);
    expect(await statusOf("evt_failed00001")).toEqual({ status: "processed", last_error: "discarded_by_admin", discard_note: "Pago devuelto fuera de la plataforma" });
    const a = await auditRows("billing.event_discard");
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ admin_id: ADMIN, target_id: "evt_failed00001", meta: { type: "checkout.session.completed", reason_chars: 36 } });
    expect(JSON.stringify(a[0].meta)).not.toContain("Pago");
    // Si Stripe lo vuelve a entregar, el reclamo lo da por tratado: nunca se aplica.
    const claim = await admin(`select public.claim_stripe_event('evt_failed00001', 'checkout.session.completed', now(), null, null) as r`);
    expect(claim).toEqual([{ r: "already_processed" }]);
  });

  it("un evento atascado (más de 15 minutos) se puede descartar; uno en curso o recién recibido, no", async () => {
    expect(await discard(ADMIN, "evt_stuck000001", "Atascado")).toEqual([{ r: true }]);
    expect(await discard(ADMIN, "evt_fresh000001", "En curso")).toEqual([{ r: false }]);
    expect(await discard(ADMIN, "evt_received001", "Recién llegado")).toEqual([{ r: false }]);
    expect((await statusOf("evt_fresh000001")).status).toBe("processing");
    expect((await statusOf("evt_received001")).status).toBe("received");
  });

  it("un evento ya tratado o que no existe devuelve false y no se audita", async () => {
    const before = (await auditRows("billing.event_discard")).length;
    expect(await discard(ADMIN, "evt_done0000001", "x")).toEqual([{ r: false }]);
    expect(await discard(ADMIN, "evt_noexiste001", "x")).toEqual([{ r: false }]);
    expect((await statusOf("evt_done0000001")).last_error).toBe("boom");
    expect((await auditRows("billing.event_discard")).length).toBe(before);
  });
});

describe("privilegios y reversión", () => {
  it("las funciones nuevas: SECURITY DEFINER con search_path fijo, solo service_role puede ejecutarlas", async () => {
    const rows = await t.db.query<{ fn: string; cfg: string[] | null; anon: boolean; auth: boolean; svc: boolean }>(
      `select p.proname as fn, p.proconfig as cfg,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as auth,
              has_function_privilege('service_role', p.oid, 'execute') as svc
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in ('admin_resolve_discrepancy', 'admin_discard_event', 'admin_set_user_override') and p.prosecdef`,
    );
    expect(rows.rows.map((r) => r.fn).sort()).toEqual(["admin_discard_event", "admin_resolve_discrepancy", "admin_set_user_override"]);
    for (const r of rows.rows) {
      expect(r.anon, r.fn).toBe(false);
      expect(r.auth, r.fn).toBe(false);
      expect(r.svc, r.fn).toBe(true);
      expect(r.cfg?.some((c) => c.startsWith("search_path=")), `${r.fn} search_path`).toBe(true);
    }
  });

  it("la reversión restaura la función de U7 (concede a cualquiera), quita lo nuevo y es idempotente; se puede volver a aplicar", async () => {
    const own = await createTestDb();
    await own.users(ADMIN, UNCONFIRMED);
    await own.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin')`, [ADMIN]);
    await own.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    await own.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    const gone = await own.one<{ fns: number; cols: number }>(
      `select (select count(*)::int from pg_proc where proname in ('admin_resolve_discrepancy', 'admin_discard_event')) as fns,
              (select count(*)::int from information_schema.columns where (table_name = 'billing_discrepancies' and column_name in ('resolved_by', 'resolution_note')) or (table_name = 'stripe_webhook_events' and column_name = 'discard_note')) as cols`,
    );
    expect(gone).toEqual({ fns: 0, cols: 0 });
    // Vuelve el comportamiento de U7: a una cuenta con el correo sin confirmar sí se le concede.
    expect((await own.asService(`select public.admin_set_user_override($1, 'a@x.test', $2, 'empresa', '{}', 'x', null) as r`, [ADMIN, `${UNCONFIRMED}@example.test`]))[0]).toEqual({ r: UNCONFIRMED });
    await own.db.exec(readSql(migrationFiles().find((f) => f.endsWith(`${MIGRATION}.sql`))!));
    await expect(own.asService(`select public.admin_set_user_override($1, 'a@x.test', $2, 'empresa', '{}', 'x', null)`, [ADMIN, `${UNCONFIRMED}@example.test`])).rejects.toThrow(/no ha confirmado|sin confirmar/);
  }, 60_000);
});
