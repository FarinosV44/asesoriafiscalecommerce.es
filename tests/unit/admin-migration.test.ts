/**
 * Migración 20261205120000_admin.sql sobre PGlite (U8): listado de suscripciones y backoffice de expedientes. Todas las
 * funciones son solo de service_role; las que escriben comprueban que quien actúa es personal admin ACTIVO y dejan su fila
 * de auditoría en la misma transacción, sin copiar nunca el texto de un mensaje.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const A = "11111111-1111-4111-8111-111111111111"; // cliente con expedientes
const B = "22222222-2222-4222-8222-222222222222"; // cliente
const ADMIN = "44444444-4444-4444-8444-444444444444";
const PRO = "55555555-5555-4555-8555-555555555555"; // profesional
const SUPPORT = "66666666-6666-4666-8666-666666666666"; // soporte
const OFF = "77777777-7777-4777-8777-777777777777"; // administrador desactivado
const NOBODY = "88888888-8888-4888-8888-888888888888"; // existe en Auth, no es personal
let t: TestDb;
let c1: string; // en curso, el último mensaje es del cliente
let c2: string; // cerrado
let c3: string; // solicitado, de B

const one = async <T>(sql: string, params: unknown[] = []) => (await t.asService<T>(sql, params))[0];
const audit = (action: string) => t.db.query<{ admin_id: string; admin_email: string; target_id: string; meta: Record<string, unknown>; path: string }>(`select admin_id, admin_email, target_id, meta, path from public.admin_audit_log where action = $1 order by id`, [action]).then((r) => r.rows);
const auditCount = async () => (await t.one<{ n: number }>(`select count(*)::int as n from public.admin_audit_log`)).n;
const messageCount = async (c: string) => (await t.one<{ n: number }>(`select count(*)::int as n from public.case_messages where case_id = $1`, [c])).n;

beforeAll(async () => {
  t = await createTestDb();
  const users: [string, string, string][] = [
    [A, "ana@example.test", "2026-11-01T10:00:00Z"],
    [B, "berta@example.test", "2026-11-10T10:00:00Z"],
    [ADMIN, "admin@example.test", "2026-10-01T10:00:00Z"],
    [PRO, "pro@example.test", "2026-10-02T10:00:00Z"],
    [SUPPORT, "soporte@example.test", "2026-10-03T10:00:00Z"],
    [OFF, "baja@example.test", "2026-10-04T10:00:00Z"],
    [NOBODY, "nadie@example.test", "2026-10-05T10:00:00Z"],
  ];
  for (const [id, email, at] of users) await t.db.query(`insert into auth.users (id, email, created_at) values ($1, $2, $3)`, [id, email, at]);
  await t.db.query(`update public.profiles set full_name = 'Ana Pérez', company_name = 'Nordlicht GmbH', vat_number = 'DE811907980' where id = $1`, [A]);
  await t.db.query(`insert into public.staff (user_id, role, display_name, active) values ($1, 'admin', 'Administración', true), ($2, 'professional', 'Profesional', true), ($3, 'support', 'Soporte', true), ($4, 'admin', 'Baja', false)`, [ADMIN, PRO, SUPPORT, OFF]);

  c1 = (await t.db.query<{ id: string }>(`insert into public.cases (client_id, service_id, title, status, updated_at) values ($1, 'oss', 'Alta OSS', 'in_progress', '2026-12-01T10:00:00Z') returning id`, [A])).rows[0].id;
  c2 = (await t.db.query<{ id: string }>(`insert into public.cases (client_id, service_id, title, status, updated_at) values ($1, 'epr', 'EPR envases', 'closed', '2026-11-20T10:00:00Z') returning id`, [A])).rows[0].id;
  c3 = (await t.db.query<{ id: string }>(`insert into public.cases (client_id, service_id, title, status, updated_at) values ($1, 'gpsr', 'GPSR persona responsable', 'requested', '2026-12-03T10:00:00Z') returning id`, [B])).rows[0].id;
  await t.db.query(`insert into public.case_messages (case_id, author_id, body, created_at) values ($1, $2, 'primera consulta', '2026-12-01T09:00:00Z'), ($1, $3, 'respuesta del despacho', '2026-12-01T09:30:00Z'), ($1, $2, 'segunda consulta', '2026-12-01T09:45:00Z')`, [c1, A, ADMIN]);
  await t.db.query(`insert into public.case_messages (case_id, author_id, body, created_at) values ($1, $2, 'hola', '2026-12-03T09:00:00Z')`, [c3, B]);
  await t.db.query(`insert into public.subscriptions (user_id, plan, status, billing_interval, stripe_customer_id, updated_at) values ($1, 'control', 'active', 'month', 'cus_x', '2026-11-12T00:00:00Z'), ($2, 'empresa', 'past_due', 'year', null, '2026-11-13T00:00:00Z')`, [A, B]);
}, 60_000);

const SERVICE_ONLY = [
  `select * from public.admin_list_subscriptions()`,
  `select * from public.admin_list_cases()`,
  `select public.admin_case_detail('11111111-1111-4111-8111-111111111111')`,
  `select public.admin_reply_case('11111111-1111-4111-8111-111111111111', '44444444-4444-4444-8444-444444444444', 'hola')`,
  `select public.admin_set_case_status('11111111-1111-4111-8111-111111111111', '44444444-4444-4444-8444-444444444444', null, 'closed')`,
  `select public.admin_assign_case('11111111-1111-4111-8111-111111111111', '44444444-4444-4444-8444-444444444444', null, null)`,
  `select * from public.admin_list_staff()`,
  `select public.admin_mark_message_emailed('11111111-1111-4111-8111-111111111111', '44444444-4444-4444-8444-444444444444', null)`,
];

describe("funciones del backoffice: solo service_role", () => {
  for (const sql of SERVICE_ONLY) {
    it(`${sql.slice(0, 56)}… denegada a anon, cliente, personal y admin con MFA`, async () => {
      for (const who of [null, A, PRO, SUPPORT, ADMIN] as const) await expect(t.as(who, "aal2", sql)).rejects.toThrow(/permission denied/);
    });
    it(`${sql.slice(0, 56)}… la comprobación interna falla con otro rol aunque tuviera EXECUTE`, async () => {
      await expect(t.db.query(sql)).rejects.toThrow(/permission denied/);
    });
  }

  it("no son ejecutables por PUBLIC, anon ni authenticated", async () => {
    const rows = (await t.db.query<{ fn: string; anon: boolean; auth: boolean; pub: boolean; svc: boolean }>(
      `select p.proname as fn, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as auth,
              exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') as pub,
              has_function_privilege('service_role', p.oid, 'execute') as svc
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public', 'app_private') and p.proname in ('admin_list_subscriptions', 'admin_list_cases', 'admin_case_detail', 'admin_reply_case', 'admin_set_case_status', 'admin_assign_case', 'admin_list_staff', 'admin_mark_message_emailed', 'assert_active_admin')`,
    )).rows;
    expect(rows.length).toBe(9);
    for (const r of rows) {
      expect({ fn: r.fn, anon: r.anon, auth: r.auth, pub: r.pub }).toEqual({ fn: r.fn, anon: false, auth: false, pub: false });
      if (r.fn !== "assert_active_admin") expect(r.svc, r.fn).toBe(true);
    }
  });
});

describe("admin_list_subscriptions", () => {
  it("lista por actualización descendente, sin el identificador de Stripe", async () => {
    const rows = await t.asService<Record<string, unknown>>(`select * from public.admin_list_subscriptions()`);
    expect(rows.map((r) => r.user_id)).toEqual([B, A]);
    expect(rows[0]).toMatchObject({ email: "berta@example.test", plan: "empresa", status: "past_due", has_stripe: false, billing_interval: "year" });
    expect(rows[1]).toMatchObject({ plan: "control", has_stripe: true });
    expect(Object.keys(rows[0]).some((k) => /stripe_(customer|subscription)/.test(k))).toBe(false);
  });

  it("filtra por estado y plan y valida las listas cerradas", async () => {
    expect((await t.asService<{ user_id: string }>(`select user_id from public.admin_list_subscriptions('active')`)).map((r) => r.user_id)).toEqual([A]);
    expect((await t.asService<{ user_id: string }>(`select user_id from public.admin_list_subscriptions(null, 'empresa')`)).map((r) => r.user_id)).toEqual([B]);
    await expect(t.asService(`select * from public.admin_list_subscriptions('borrada')`)).rejects.toThrow(/estado no válido/);
    await expect(t.asService(`select * from public.admin_list_subscriptions(null, 'gestion')`)).rejects.toThrow(/plan no válido/);
  });

  it("pagina por clave sin repetir ni saltar filas", async () => {
    const first = await t.asService<{ user_id: string; updated_at: string }>(`select user_id, updated_at::text as updated_at from public.admin_list_subscriptions(null, null, null, null, 1)`);
    expect(first.map((r) => r.user_id)).toEqual([B]);
    const second = await t.asService<{ user_id: string }>(`select user_id from public.admin_list_subscriptions(null, null, $1, $2, 1)`, [first[0].updated_at, first[0].user_id]);
    expect(second.map((r) => r.user_id)).toEqual([A]);
  });
});

describe("admin_list_cases y admin_case_detail", () => {
  it("ordena por actividad, con cliente, empresa, espera de respuesta y recuento", async () => {
    const rows = await t.asService<Record<string, unknown>>(`select * from public.admin_list_cases()`);
    expect(rows.map((r) => r.id)).toEqual([c3, c1, c2]);
    expect(rows.find((r) => r.id === c1)).toMatchObject({ client_email: "ana@example.test", client_name: "Ana Pérez", company_name: "Nordlicht GmbH", messages: 3, awaiting_reply: true, email_pending: false, assigned_to: null });
    // Cerrado: no espera respuesta aunque el último mensaje fuera del cliente.
    expect(rows.find((r) => r.id === c2)?.awaiting_reply).toBe(false);
    expect(Object.keys(rows[0])).not.toContain("vat_number");
  });

  it("filtra por estado y busca por título, correo, empresa o uuid sin tratar comodines", async () => {
    const ids = async (sql: string, p: unknown[] = []) => (await t.asService<{ id: string }>(sql, p)).map((r) => r.id);
    expect(await ids(`select id from public.admin_list_cases('requested')`)).toEqual([c3]);
    expect(await ids(`select id from public.admin_list_cases(null, 'GPSR')`)).toEqual([c3]);
    expect(await ids(`select id from public.admin_list_cases(null, 'berta@')`)).toEqual([c3]);
    expect(await ids(`select id from public.admin_list_cases(null, 'nordlicht')`)).toEqual([c1, c2]);
    expect(await ids(`select id from public.admin_list_cases(null, $1)`, [c2])).toEqual([c2]);
    // Por el uuid del cliente (enlace desde la ficha del usuario).
    expect(await ids(`select id from public.admin_list_cases(null, $1)`, [B])).toEqual([c3]);
    expect(await ids(`select id from public.admin_list_cases(null, '%')`)).toEqual([]);
    expect(await ids(`select id from public.admin_list_cases(null, '_')`)).toEqual([]);
    await expect(t.asService(`select * from public.admin_list_cases('otro')`)).rejects.toThrow(/estado no válido/);
  });

  it("pagina por clave (updated_at, id)", async () => {
    const seen: string[] = [];
    let after: { updated_at: string; id: string } | null = null;
    for (let i = 0; i < 4; i++) {
      const page: { id: string; updated_at: string }[] = after
        ? await t.asService(`select id, updated_at::text as updated_at from public.admin_list_cases(null, null, $1, $2, 1)`, [after.updated_at, after.id])
        : await t.asService(`select id, updated_at::text as updated_at from public.admin_list_cases(null, null, null, null, 1)`);
      if (!page.length) break;
      seen.push(page[0].id);
      after = page[0];
    }
    expect(seen).toEqual([c3, c1, c2]);
  });

  it("la ficha trae los mensajes en orden, quién escribe, el contenido y sin NIF-IVA", async () => {
    const [{ admin_case_detail: d }] = await t.asService<{ admin_case_detail: Record<string, unknown> & { messages: Record<string, unknown>[] } }>(`select public.admin_case_detail($1)`, [c1]);
    expect(d).toMatchObject({ id: c1, client_email: "ana@example.test", company_name: "Nordlicht GmbH", assigned_to: null });
    expect(d.messages.map((m) => [m.body, m.from_staff])).toEqual([["primera consulta", false], ["respuesta del despacho", true], ["segunda consulta", false]]);
    expect(JSON.stringify(d)).not.toContain("DE811907980");
    expect((await t.asService(`select public.admin_case_detail('00000000-0000-4000-8000-000000000000') as d`))[0]).toEqual({ d: null });
  });

  it("con más de 500 mensajes trae los 500 más recientes, en orden cronológico", async () => {
    const cid = (await t.db.query<{ id: string }>(`insert into public.cases (client_id, service_id, title, status) values ($1, 'oss', 'Hilo largo', 'in_progress') returning id`, [B])).rows[0].id;
    await t.db.query(`insert into public.case_messages (case_id, author_id, body, created_at) select $1, $2, 'm' || n, timestamptz '2026-01-01T00:00:00Z' + (n || ' minutes')::interval from generate_series(1, 520) n`, [cid, B]);
    const [{ admin_case_detail: d }] = await t.asService<{ admin_case_detail: { messages: { body: string }[] } }>(`select public.admin_case_detail($1)`, [cid]);
    expect(d.messages).toHaveLength(500);
    expect(d.messages[0].body).toBe("m21");
    expect(d.messages[499].body).toBe("m520");
    expect(d.messages.map((m) => Number(m.body.slice(1)))).toEqual(Array.from({ length: 500 }, (_, i) => i + 21));
    await t.db.query(`delete from public.cases where id = $1`, [cid]);
  });

  it("un autor con la cuenta borrada (author_id nulo) se muestra como personal", async () => {
    // Desde D9 el tipo de autor (author_kind) se fija al insertar: el mensaje lo escribe el personal y al borrar su cuenta el autor
    // queda nulo (on delete set null) sin dejar de ser del personal. Un mensaje insertado ya sin autor es un aviso del sistema.
    await t.db.query(`insert into public.case_messages (case_id, author_id, body, created_at) values ($1, $2, 'de alguien que ya no está', '2026-12-02T08:00:00Z')`, [c3, ADMIN]);
    await t.db.query(`update public.case_messages set author_id = null where case_id = $1 and body = 'de alguien que ya no está'`, [c3]);
    const [{ admin_case_detail: d }] = await t.asService<{ admin_case_detail: { messages: { body: string; from_staff: boolean; author_id: string | null }[] } }>(`select public.admin_case_detail($1)`, [c3]);
    const m = d.messages.find((x) => x.body === "de alguien que ya no está");
    expect(m).toMatchObject({ from_staff: true, author_id: null });
    await t.db.query(`delete from public.case_messages where case_id = $1 and author_id is null`, [c3]);
  });
});

describe("admin_reply_case", () => {
  it("guarda la respuesta con correo pendiente, cambia el estado y audita en la misma transacción sin copiar el texto", async () => {
    const before = await auditCount();
    const r = await one<{ id: string }>(`select public.admin_reply_case($1, $2, $3, 'in_progress', 'admin@example.test') as id`, [c1, ADMIN, "  Texto de la respuesta  "]);
    const m = await t.one<{ body: string; email_status: string; author_id: string }>(`select body, email_status, author_id from public.case_messages where id = $1`, [r.id]);
    expect(m).toEqual({ body: "Texto de la respuesta", email_status: "pending", author_id: ADMIN });
    expect((await t.one<{ status: string }>(`select status from public.cases where id = $1`, [c1])).status).toBe("in_progress");
    const rows = await audit("case.reply");
    expect(await auditCount()).toBe(before + 1);
    expect(rows[0]).toMatchObject({ admin_id: ADMIN, admin_email: "admin@example.test", target_id: c1, path: `/admin/expedientes/${c1}/`, meta: { chars: 21, from: "in_progress", to: "in_progress" } });
    expect(JSON.stringify(rows)).not.toContain("Texto de la respuesta");
  });

  it("sin estado, el expediente pasa a «esperando al cliente»; la respuesta aparece en la lista como pendiente de correo", async () => {
    await one(`select public.admin_reply_case($1, $2, 'Otra respuesta')`, [c3, ADMIN]);
    expect((await t.one<{ status: string }>(`select status from public.cases where id = $1`, [c3])).status).toBe("waiting_client");
    const row = await one<{ email_pending: boolean; awaiting_reply: boolean }>(`select email_pending, awaiting_reply from public.admin_list_cases(null, null, null, null, 5) where id = $1`, [c3]);
    expect(row).toEqual({ email_pending: true, awaiting_reply: false });
  });

  it("rechaza a quien no es admin activo (soporte, profesional, baja, desconocido) sin dejar mensaje ni rastro", async () => {
    const msgs = await messageCount(c1);
    const logs = await auditCount();
    for (const who of [SUPPORT, PRO, OFF, NOBODY, "99999999-9999-4999-8999-999999999999"]) {
      await expect(t.asService(`select public.admin_reply_case($1, $2, 'intruso')`, [c1, who])).rejects.toThrow(/permission denied/);
    }
    await expect(t.asService(`select public.admin_reply_case($1, null, 'intruso')`, [c1])).rejects.toThrow(/permission denied/);
    expect(await messageCount(c1)).toBe(msgs);
    expect(await auditCount()).toBe(logs);
  });

  it("valida estado, mensaje y existencia; un expediente cerrado no admite respuestas", async () => {
    await expect(t.asService(`select public.admin_reply_case($1, $2, 'x', 'accepted')`, [c1, ADMIN])).rejects.toThrow(/estado no válido/);
    await expect(t.asService(`select public.admin_reply_case($1, $2, '   ')`, [c1, ADMIN])).rejects.toThrow(/mensaje no válido/);
    await expect(t.asService(`select public.admin_reply_case($1, $2, $3)`, [c1, ADMIN, "x".repeat(10_001)])).rejects.toThrow(/mensaje no válido/);
    await expect(t.asService(`select public.admin_reply_case('00000000-0000-4000-8000-000000000000', $1, 'x')`, [ADMIN])).rejects.toThrow(/no encontrado/);
    await expect(t.asService(`select public.admin_reply_case($1, $2, 'x')`, [c2, ADMIN])).rejects.toThrow(/cerrado/);
  });
});

describe("admin_set_case_status", () => {
  it("cambia el estado, audita desde→hacia y devuelve false si no cambia", async () => {
    expect(await one(`select public.admin_set_case_status($1, $2, 'admin@example.test', 'quoted') as r`, [c3, ADMIN])).toEqual({ r: true });
    expect((await t.one<{ status: string }>(`select status from public.cases where id = $1`, [c3])).status).toBe("quoted");
    expect(await one(`select public.admin_set_case_status($1, $2, null, 'quoted') as r`, [c3, ADMIN])).toEqual({ r: false });
    const rows = await audit("case.status");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ target_id: c3, meta: { from: "waiting_client", to: "quoted" } });
  });

  it("rechaza a quien no es admin activo, 'requested', estados inventados y expedientes cerrados o inexistentes", async () => {
    for (const who of [SUPPORT, PRO, OFF, NOBODY]) await expect(t.asService(`select public.admin_set_case_status($1, $2, null, 'accepted')`, [c3, who])).rejects.toThrow(/permission denied/);
    await expect(t.asService(`select public.admin_set_case_status($1, $2, null, 'requested')`, [c3, ADMIN])).rejects.toThrow(/estado no válido/);
    await expect(t.asService(`select public.admin_set_case_status($1, $2, null, 'borrado')`, [c3, ADMIN])).rejects.toThrow(/estado no válido/);
    await expect(t.asService(`select public.admin_set_case_status($1, $2, null, null)`, [c3, ADMIN])).rejects.toThrow(/estado no válido/);
    await expect(t.asService(`select public.admin_set_case_status($1, $2, null, 'accepted')`, [c2, ADMIN])).rejects.toThrow(/cerrado/);
    await expect(t.asService(`select public.admin_set_case_status('00000000-0000-4000-8000-000000000000', $1, null, 'accepted')`, [ADMIN])).rejects.toThrow(/no encontrado/);
    expect((await t.one<{ status: string }>(`select status from public.cases where id = $1`, [c2])).status).toBe("closed");
  });
});

describe("admin_assign_case y admin_list_staff", () => {
  it("asigna a personal activo, audita quién lo recibe y quién lo tenía y abre al asignado el expediente por RLS (solo con aal2)", async () => {
    // Antes de asignar, el profesional no ve el expediente.
    expect(await t.as(PRO, "aal2", `select id from public.cases where id = $1`, [c1])).toEqual([]);
    expect(await one(`select public.admin_assign_case($1, $2, 'admin@example.test', $3) as r`, [c1, ADMIN, PRO])).toEqual({ r: true });
    const row = await one<{ assigned_name: string }>(`select assigned_name from public.admin_list_cases(null, null, null, null, 5) where id = $1`, [c1]);
    expect(row.assigned_name).toBe("Profesional");
    expect((await t.as<{ id: string }>(PRO, "aal2", `select id from public.cases where id = $1`, [c1])).map((r) => r.id)).toEqual([c1]);
    expect(await t.as(PRO, "aal1", `select id from public.cases where id = $1`, [c1])).toEqual([]);
    const rows = await audit("case.assign");
    expect(rows[0]).toMatchObject({ target_id: c1, meta: { assigned: true, role: "professional", assignee: PRO, previous: null } });
    // Reasignar: la fila lleva al nuevo y al anterior.
    await one(`select public.admin_assign_case($1, $2, null, $3)`, [c1, ADMIN, SUPPORT]);
    expect((await audit("case.assign")).at(-1)?.meta).toEqual({ assigned: true, role: "support", assignee: SUPPORT, previous: PRO });
    await one(`select public.admin_assign_case($1, $2, null, $3)`, [c1, ADMIN, PRO]);
  });

  it("reasignar a la misma persona (o desasignar lo que no tiene asignado) devuelve false y no deja fila de auditoría", async () => {
    const before = await auditCount();
    expect(await one(`select public.admin_assign_case($1, $2, null, $3) as r`, [c1, ADMIN, PRO])).toEqual({ r: false });
    expect(await auditCount()).toBe(before);
    expect((await t.one<{ assigned_to: string }>(`select assigned_to from public.cases where id = $1`, [c1])).assigned_to).toBe(PRO);
    // c3 está sin asignar: desasignar tampoco cambia nada.
    expect(await one(`select public.admin_assign_case($1, $2, null, null) as r`, [c3, ADMIN])).toEqual({ r: false });
    expect(await auditCount()).toBe(before);
    // Un cambio real sí se audita.
    expect(await one(`select public.admin_assign_case($1, $2, null, $3) as r`, [c1, ADMIN, SUPPORT])).toEqual({ r: true });
    expect(await auditCount()).toBe(before + 1);
    await one(`select public.admin_assign_case($1, $2, null, $3)`, [c1, ADMIN, PRO]);
  });

  it("un administrador no puede ser asignatario (solo professional y support)", async () => {
    await expect(t.asService(`select public.admin_assign_case($1, $2, null, $3)`, [c1, ADMIN, ADMIN])).rejects.toThrow(/personal no válido/);
    expect((await t.one<{ assigned_to: string | null }>(`select assigned_to from public.cases where id = $1`, [c1])).assigned_to).toBe(PRO);
  });

  it("personal inactivo o ajeno no puede ser asignado", async () => {
    await expect(t.asService(`select public.admin_assign_case($1, $2, null, $3)`, [c1, ADMIN, OFF])).rejects.toThrow(/personal no válido/);
    await expect(t.asService(`select public.admin_assign_case($1, $2, null, $3)`, [c1, ADMIN, NOBODY])).rejects.toThrow(/personal no válido/);
    expect((await t.one<{ assigned_to: string }>(`select assigned_to from public.cases where id = $1`, [c1])).assigned_to).toBe(PRO);
  });

  it("quien no es admin activo no asigna; un expediente cerrado o inexistente tampoco", async () => {
    for (const who of [SUPPORT, PRO, OFF, NOBODY]) await expect(t.asService(`select public.admin_assign_case($1, $2, null, $3)`, [c1, who, SUPPORT])).rejects.toThrow(/permission denied/);
    await expect(t.asService(`select public.admin_assign_case($1, $2, null, $3)`, [c2, ADMIN, SUPPORT])).rejects.toThrow(/cerrado/);
    await expect(t.asService(`select public.admin_assign_case('00000000-0000-4000-8000-000000000000', $1, null, $2)`, [ADMIN, SUPPORT])).rejects.toThrow(/no encontrado/);
  });

  it("desasigna con null y deja de dar acceso al personal", async () => {
    await one(`select public.admin_assign_case($1, $2, null, null)`, [c1, ADMIN]);
    expect((await t.one<{ assigned_to: string | null }>(`select assigned_to from public.cases where id = $1`, [c1])).assigned_to).toBeNull();
    expect(await t.as(PRO, "aal2", `select id from public.cases where id = $1`, [c1])).toEqual([]);
    expect((await audit("case.assign")).at(-1)?.meta).toEqual({ assigned: false, role: null, assignee: null, previous: PRO });
  });

  it("admin_list_staff devuelve solo nombre visible, rol y estado (sin correo ni titulación)", async () => {
    const rows = await t.asService<Record<string, unknown>>(`select * from public.admin_list_staff()`);
    expect(rows.map((r) => r.display_name)).toEqual(["Administración", "Profesional", "Soporte", "Baja"]);
    expect(Object.keys(rows[0]).sort()).toEqual(["active", "display_name", "role", "user_id"]);
  });
});

describe("admin_mark_message_emailed", () => {
  it("marca como enviada una respuesta pendiente, audita y no repite", async () => {
    const m = (await t.db.query<{ id: string }>(`select id from public.case_messages where email_status = 'pending' order by created_at limit 1`)).rows[0].id;
    expect(await one(`select public.admin_mark_message_emailed($1, $2, 'admin@example.test') as r`, [m, ADMIN])).toEqual({ r: true });
    const row = await t.one<{ email_status: string; emailed_at: string | null }>(`select email_status, emailed_at from public.case_messages where id = $1`, [m]);
    expect(row.email_status).toBe("sent");
    expect(row.emailed_at).not.toBeNull();
    expect(await one(`select public.admin_mark_message_emailed($1, $2, null) as r`, [m, ADMIN])).toEqual({ r: false });
    expect((await audit("case.email_marked")).length).toBe(1);
  });

  it("no la marca quien no es admin activo ni un mensaje que no está pendiente", async () => {
    const m = (await t.db.query<{ id: string }>(`select id from public.case_messages where email_status = 'pending' limit 1`)).rows[0].id;
    for (const who of [SUPPORT, PRO, OFF]) await expect(t.asService(`select public.admin_mark_message_emailed($1, $2, null)`, [m, who])).rejects.toThrow(/permission denied/);
    expect((await t.one<{ email_status: string }>(`select email_status from public.case_messages where id = $1`, [m])).email_status).toBe("pending");
    const gone = await one(`select public.admin_mark_message_emailed('00000000-0000-4000-8000-000000000000', $1, null) as r`, [ADMIN]);
    expect(gone).toEqual({ r: false });
  });
});

describe("migración y reversión", () => {
  it("aplicar, revertir y volver a aplicar deja las funciones como estaban", async () => {
    const fresh = await createTestDb();
    const count = async () => (await fresh.one<{ n: number }>(`select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'app_private') and (p.proname like 'admin\\_%' or p.proname = 'assert_active_admin')`)).n;
    const withAdmin = await count();
    await fresh.db.exec(readSql(path.join(rollbackDir, "20261205120000_admin.down.sql")));
    expect(await count()).toBe(withAdmin - 9);
    await expect(fresh.asService(`select * from public.admin_list_cases()`)).rejects.toThrow(/does not exist/);
    // Las funciones de los cimientos siguen.
    expect((await fresh.asService<{ admin_overview: unknown }>(`select public.admin_overview()`)).length).toBe(1);
    const sql = readSql(path.join(import.meta.dirname, "../../supabase/migrations/20261205120000_admin.sql"));
    await fresh.db.exec(sql);
    expect(await count()).toBe(withAdmin);
  }, 60_000);
});

describe("staff.totp_factor_id (factor TOTP vinculado al conceder el rol)", () => {
  const col = (c: TestDb) => c.db.query<{ data_type: string; is_nullable: string }>(`select data_type, is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'staff' and column_name = 'totp_factor_id'`).then((r) => r.rows[0]);

  it("existe, admite null y se deja a null si el factor se elimina (la guarda deniega: hay que volver a vincularlo)", async () => {
    expect(await col(t)).toEqual({ data_type: "uuid", is_nullable: "YES" });
    const U = "99999999-9999-4999-8999-999999999999";
    await t.db.query(`insert into auth.users (id, email) values ($1, 'factor@example.test')`, [U]);
    const f = (await t.db.query<{ id: string }>(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified') returning id`, [U])).rows[0].id;
    await t.db.query(`insert into public.staff (user_id, role, display_name, totp_factor_id) values ($1, 'admin', 'Con factor', $2)`, [U, f]);
    expect((await t.one<{ totp_factor_id: string }>(`select totp_factor_id from public.staff where user_id = $1`, [U])).totp_factor_id).toBe(f);
    await t.db.query(`delete from auth.mfa_factors where id = $1`, [f]);
    expect((await t.one<{ totp_factor_id: string | null }>(`select totp_factor_id from public.staff where user_id = $1`, [U])).totp_factor_id).toBeNull();
    // Un identificador que no es un factor no se puede vincular.
    await expect(t.db.query(`update public.staff set totp_factor_id = gen_random_uuid() where user_id = $1`, [U])).rejects.toThrow(/foreign key|violates/i);
  });

  it("el propio usuario lee su vínculo por staff_self; otro usuario no ve la fila", async () => {
    const U = "99999999-9999-4999-8999-999999999998";
    await t.db.query(`insert into auth.users (id, email) values ($1, 'factor2@example.test')`, [U]);
    const f = (await t.db.query<{ id: string }>(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified') returning id`, [U])).rows[0].id;
    await t.db.query(`insert into public.staff (user_id, role, display_name, totp_factor_id) values ($1, 'admin', 'Otro', $2)`, [U, f]);
    expect((await t.as(U, "aal2", `select totp_factor_id from public.staff where user_id = $1`, [U])).map((r) => (r as { totp_factor_id: string }).totp_factor_id)).toEqual([f]);
    expect(await t.as(A, "aal2", `select totp_factor_id from public.staff where user_id = $1`, [U])).toEqual([]);
  });

  it("la reversión quita la columna y volver a aplicar la restituye", async () => {
    const fresh = await createTestDb();
    expect(await col(fresh)).toBeDefined();
    await fresh.db.exec(readSql(path.join(rollbackDir, "20261205120000_admin.down.sql")));
    expect(await col(fresh)).toBeUndefined();
    await fresh.db.exec(readSql(path.join(import.meta.dirname, "../../supabase/migrations/20261205120000_admin.sql")));
    expect(await col(fresh)).toEqual({ data_type: "uuid", is_nullable: "YES" });
  }, 60_000);
});
