/**
 * Backoffice sobre PGlite: admin_audit_log (solo inserción, ni un admin con MFA la lee desde el cliente), el rol de admin
 * no se autoconcede y las lecturas transversales (admin_overview, admin_list_users, admin_user_detail) son solo de
 * service_role y no devuelven datos fiscales. Portado de AFD (admin-rls.test.ts) sin facturas ni documentos.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/pglite";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const ADMIN = "44444444-4444-4444-8444-444444444444";
let t: TestDb;
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

beforeAll(async () => {
  t = await createTestDb();
  const users: [string, string, string][] = [
    [A, "ana@example.test", "2026-11-01T10:00:00.123456Z"],
    [B, "berta@example.test", "2026-11-10T10:00:00.123456Z"],
    [C, "carlos@example.test", "2026-11-20T10:00:00.123456Z"],
    [ADMIN, "admin@example.test", "2026-10-01T10:00:00Z"],
  ];
  for (const [id, email, at] of users) await t.db.query(`insert into auth.users (id, email, created_at, last_sign_in_at) values ($1, $2, $3, $3)`, [id, email, at]);
  // El disparador crea los perfiles con created_at = now(): se fijan las fechas para que el orden sea determinista.
  for (const [id, , at] of users) await t.db.query(`update public.profiles set created_at = $2 where id = $1`, [id, at]);
  await t.db.query(`update public.profiles set full_name = 'Ana Pérez', company_name = 'Nordlicht GmbH', country_of_establishment = 'DE', vat_number = 'DE811907980' where id = $1`, [A]);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin de prueba')`, [ADMIN]);
  await t.db.query(`insert into public.subscriptions (user_id, plan, status, updated_at) values ($1, 'control', 'active', '2026-11-12T00:00:00Z'), ($2, 'empresa', 'canceled', '2026-11-13T00:00:00Z')`, [A, B]);
  await t.db.query(`insert into public.cases (client_id, service_id, title, status) values ($1, 'oss', 'OSS', 'in_progress'), ($1, 'epr', 'EPR', 'closed')`, [A]);
}, 60_000);

describe("admin_audit_log", () => {
  it("ni un usuario ni un admin con MFA ni un anónimo la leen o escriben", async () => {
    await t.asService(`insert into public.admin_audit_log (admin_id, action, path) values ($1, 'overview.view', '/admin/')`, [ADMIN]);
    for (const who of [A, ADMIN, null] as const) {
      await expect(t.as(who, "aal2", `select * from public.admin_audit_log`)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, "aal2", `insert into public.admin_audit_log (admin_id, action) values ($1, 'x')`, [ADMIN])).rejects.toThrow(/permission denied/);
    }
  });

  it("solo inserción, también para service_role y para el propietario", async () => {
    await expect(t.asService(`update public.admin_audit_log set action = 'nada'`)).rejects.toThrow();
    await expect(t.asService(`delete from public.admin_audit_log`)).rejects.toThrow();
    await expect(t.asService(`truncate public.admin_audit_log`)).rejects.toThrow();
    await expect(t.db.query(`delete from public.admin_audit_log`)).rejects.toThrow(/append-only/);
    await expect(t.db.query(`update public.admin_audit_log set action = 'nada'`)).rejects.toThrow(/append-only/);
    await expect(t.db.query(`truncate public.admin_audit_log`)).rejects.toThrow(/append-only/);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.admin_audit_log`)).n).toBe(1);
  });

  it("valida la acción y limita el tamaño de los metadatos", async () => {
    await expect(t.asService(`insert into public.admin_audit_log (admin_id, action) values ($1, 'No Válida; drop')`, [ADMIN])).rejects.toThrow(/check/);
    await expect(t.asService(`insert into public.admin_audit_log (admin_id, action, meta) values ($1, 'x.y', $2)`, [ADMIN, JSON.stringify({ a: "x".repeat(3000) })])).rejects.toThrow(/check/);
  });
});

describe("el rol de admin no se autoconcede", () => {
  it("un cliente no puede insertarse ni modificarse en staff", async () => {
    await expect(t.as(A, "aal2", `insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'yo')`, [A])).rejects.toThrow(/permission denied/);
    await expect(t.as(ADMIN, "aal2", `update public.staff set role = 'support' where user_id = $1`, [ADMIN])).rejects.toThrow(/permission denied/);
    await expect(t.as(ADMIN, "aal2", `delete from public.staff`)).rejects.toThrow(/permission denied/);
  });

  it("un cliente no ve filas de staff; el admin ve solo la suya, también con aal2 (la guarda de /admin la lee)", async () => {
    // C pasa a ser personal solo durante esta prueba (sin crear usuarios: los contadores de abajo cuentan 4).
    await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'support', 'Soporte')`, [C]);
    try {
      expect(await t.as(A, "aal2", `select * from public.staff`)).toEqual([]);
      for (const aal of ["aal1", "aal2"] as const) {
        expect((await t.as<{ user_id: string }>(ADMIN, aal, `select user_id from public.staff`)).map((r) => r.user_id), aal).toEqual([ADMIN]);
      }
    } finally {
      await t.db.query(`delete from public.staff where user_id = $1`, [C]);
    }
  });

  it("el admin con MFA no lee datos de clientes por RLS: perfiles, suscripciones, uso ni expedientes ajenos", async () => {
    for (const sql of [
      `select id from public.profiles where id <> '${ADMIN}'`,
      `select user_id from public.subscriptions`,
      `select user_id from public.usage_counters`,
      `select id from public.cases`,
      `select id from public.case_messages`,
    ]) expect(await t.as(ADMIN, "aal2", sql), sql).toEqual([]);
  });
});

describe("lecturas transversales: solo service_role", () => {
  const calls = [`select public.admin_overview()`, `select * from public.admin_list_users()`, `select public.admin_user_detail('${A}')`];
  for (const sql of calls) {
    it(`${sql.slice(0, 48)}… denegada a anon, cliente y admin con MFA`, async () => {
      for (const who of [null, A, ADMIN] as const) await expect(t.as(who, "aal2", sql)).rejects.toThrow(/permission denied/);
    });
  }

  it("la comprobación interna también falla con otro rol aunque tuviera EXECUTE", async () => {
    for (const sql of calls) await expect(t.db.query(sql)).rejects.toThrow(/permission denied/);
  });
});

describe("admin_overview", () => {
  it("cuenta usuarios, planes efectivos, suscripciones y expedientes abiertos; sin facturas ni documentos", async () => {
    const [{ admin_overview: o }] = await t.asService<{ admin_overview: Record<string, unknown> }>(`select public.admin_overview()`);
    expect(o.users_total).toBe(4);
    // Plan efectivo: B tiene 'empresa' pero cancelada, cuenta como gratuita.
    expect(o.users_by_plan).toEqual({ free: 3, control: 1 });
    expect(o.subscriptions_by_status).toEqual(expect.arrayContaining([{ plan: "control", status: "active", n: 1 }, { plan: "empresa", status: "canceled", n: 1 }]));
    expect(o.cases_open).toBe(1);
    expect(o.advisory_requests_open).toBe(0);
    expect(Object.keys(o).some((k) => /invoice|document/.test(k))).toBe(false);
  });
});

describe("admin_list_users", () => {
  it("ordena por alta descendente, con empresa y nº de expedientes", async () => {
    const rows = await t.asService<{ id: string; cases: number; plan: string; email: string; company_name: string | null }>(`select * from public.admin_list_users()`);
    expect(ids(rows)).toEqual([C, B, A, ADMIN]);
    expect(rows.find((r) => r.id === A)).toMatchObject({ cases: 2, plan: "control", email: "ana@example.test", company_name: "Nordlicht GmbH" });
    expect(rows.find((r) => r.id === B)?.plan).toBe("free");
  });

  it("filtra por plan efectivo y busca por correo, nombre, empresa o uuid sin tratar comodines", async () => {
    expect(ids(await t.asService(`select * from public.admin_list_users(null, 'control')`))).toEqual([A]);
    expect(ids(await t.asService(`select * from public.admin_list_users(null, 'free')`))).toEqual([C, B, ADMIN]);
    expect(ids(await t.asService(`select * from public.admin_list_users('BERTA')`))).toEqual([B]);
    expect(ids(await t.asService(`select * from public.admin_list_users('pérez')`))).toEqual([A]);
    expect(ids(await t.asService(`select * from public.admin_list_users('nordlicht')`))).toEqual([A]);
    expect(ids(await t.asService(`select * from public.admin_list_users($1)`, [C]))).toEqual([C]);
    expect(await t.asService(`select * from public.admin_list_users('%')`)).toEqual([]);
    expect(await t.asService(`select * from public.admin_list_users('_')`)).toEqual([]);
  });

  it("pagina por clave sin repetir ni saltar filas (microsegundos)", async () => {
    const seen: string[] = [];
    let after: { created_at: string; id: string } | null = null;
    for (let i = 0; i < 5; i++) {
      const page: { id: string; created_at: string }[] = after
        ? await t.asService(`select id, created_at::text as created_at from public.admin_list_users(null, null, $1, $2, 1)`, [after.created_at, after.id])
        : await t.asService(`select id, created_at::text as created_at from public.admin_list_users(null, null, null, null, 1)`);
      if (page.length === 0) break;
      seen.push(page[0].id);
      after = page[0];
    }
    expect(seen).toEqual([C, B, A, ADMIN]);
  });

  it("solo admite los planes de ECC (free, control, empresa); «gestion» se paga por encargo, no es un plan", async () => {
    for (const p of ["Gold; drop", "gestion", "pro"]) await expect(t.asService(`select * from public.admin_list_users(null, $1)`, [p]), p).rejects.toThrow(/plan no válido/);
    await expect(t.asService(`update public.subscriptions set plan = 'gestion' where user_id = $1`, [A])).rejects.toThrow(/check/);
    await expect(t.asService(`update public.subscriptions set pending_plan = 'free' where user_id = $1`, [A])).rejects.toThrow(/check/);
    await t.asService(`update public.subscriptions set pending_plan = 'empresa', pending_interval = 'year' where user_id = $1`, [A]);
    await t.asService(`update public.subscriptions set pending_plan = null, pending_interval = null where user_id = $1`, [A]);
  });
});

describe("admin_user_detail", () => {
  it("devuelve metadatos y contadores; del NIF-IVA solo si consta, nunca el valor", async () => {
    const [{ admin_user_detail: d }] = await t.asService<{ admin_user_detail: Record<string, unknown> }>(`select public.admin_user_detail($1)`, [A]);
    expect(d).toMatchObject({ id: A, email: "ana@example.test", company_name: "Nordlicht GmbH", country_of_establishment: "DE", has_vat_number: true, cases_total: 2, cases_open: 1 });
    expect(d.subscription).toMatchObject({ plan: "control", status: "active" });
    expect(JSON.stringify(d)).not.toContain("DE811907980");
    expect(d).not.toHaveProperty("vat_number");
  });

  it("un usuario inexistente da null", async () => {
    const [{ admin_user_detail: d }] = await t.asService<{ admin_user_detail: unknown }>(`select public.admin_user_detail('99999999-9999-4999-8999-999999999999')`);
    expect(d).toBeNull();
  });
});
