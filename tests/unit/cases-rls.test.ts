/**
 * Expedientes y mensajes (supabase/migrations/*_foundations.sql) sobre PGlite: acceso del personal asignado (activo, con MFA
 * y expediente abierto), columnas reservadas al servidor, límite diario atómico de altas y alta con mensaje en una
 * transacción. Portado de AFD (rls.test.ts, «profesionales» y «endurecimiento»; cases_daily_limit).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/pglite";

const C = "55555555-5555-4555-8555-555555555555"; // cliente
const PRO = "66666666-6666-4666-8666-666666666666"; // profesional asignado
const ADMIN = "77777777-7777-4777-8777-777777777777";
const L = "88888888-8888-4888-8888-888888888888"; // cliente para el límite diario
let t: TestDb;
let caseId: string;
let entityL: string;

beforeAll(async () => {
  t = await createTestDb();
  await t.users(C, PRO, ADMIN, L);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'professional', 'Profesional'), ($2, 'admin', 'Admin')`, [PRO, ADMIN]);
  caseId = (await t.one<{ id: string }>(`insert into public.cases (client_id, service_id, title, status, assigned_to) values ($1, 'oss', 'Alta OSS', 'in_progress', $2) returning id`, [C, PRO])).id;
  await t.db.query(`insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'Hola')`, [caseId, C]);
  // open_client_case es por entidad desde D1 (*_app_domain.sql): L tiene su empresa.
  entityL = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Lim GmbH', 'DE') returning id`, [L])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [entityL, L]);
}, 60_000);

describe("personal asignado: activo, con MFA y expediente abierto", () => {
  it("con todo en regla ve el expediente, sus mensajes y el perfil del cliente, y puede responder", async () => {
    expect((await t.as(PRO, "aal2", `select id from public.cases`)).length).toBe(1);
    expect((await t.as(PRO, "aal2", `select id from public.case_messages`)).length).toBe(1);
    expect((await t.as<{ id: string }>(PRO, "aal2", `select id from public.profiles where id = $1`, [C])).length).toBe(1);
    await t.as(PRO, "aal2", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'Recibido')`, [caseId, PRO]);
  });

  it("sin MFA (aal1) no ve nada aunque tenga expediente", async () => {
    expect(await t.as(PRO, "aal1", `select id from public.cases`)).toEqual([]);
    expect(await t.as(PRO, "aal1", `select id from public.case_messages`)).toEqual([]);
    expect(await t.as(PRO, "aal1", `select id from public.profiles where id = $1`, [C])).toEqual([]);
  });

  it("no puede modificar el perfil del cliente", async () => {
    await t.as(PRO, "aal2", `update public.profiles set company_name = 'Otra' where id = $1`, [C]);
    expect((await t.one<{ company_name: string | null }>(`select company_name from public.profiles where id = $1`, [C])).company_name).toBeNull();
  });

  it("desactivado pierde expediente y mensajes y no puede escribir", async () => {
    await t.db.query(`update public.staff set active = false where user_id = $1`, [PRO]);
    try {
      expect(await t.as(PRO, "aal2", `select id from public.cases`)).toEqual([]);
      expect(await t.as(PRO, "aal2", `select id from public.case_messages`)).toEqual([]);
      await expect(t.as(PRO, "aal2", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'x')`, [caseId, PRO])).rejects.toThrow();
    } finally {
      await t.db.query(`update public.staff set active = true where user_id = $1`, [PRO]);
    }
  });

  it("con el expediente cerrado pierde el acceso; el cliente conserva su historial pero no escribe", async () => {
    await t.db.query(`update public.cases set status = 'closed' where id = $1`, [caseId]);
    try {
      expect(await t.as(PRO, "aal2", `select id from public.cases`)).toEqual([]);
      expect(await t.as(PRO, "aal2", `select id from public.profiles where id = $1`, [C])).toEqual([]);
      await expect(t.as(PRO, "aal2", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'x')`, [caseId, PRO])).rejects.toThrow();
      expect((await t.as(C, "aal1", `select id from public.case_messages`)).length).toBe(2);
      await expect(t.as(C, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'x')`, [caseId, C])).rejects.toThrow();
    } finally {
      await t.db.query(`update public.cases set status = 'in_progress' where id = $1`, [caseId]);
    }
  });

  it("el admin no lee expedientes, mensajes ni perfiles ajenos por RLS, ni con MFA (solo por las funciones admin_*)", async () => {
    for (const aal of ["aal1", "aal2"] as const) {
      expect(await t.as(ADMIN, aal, `select id from public.cases`), aal).toEqual([]);
      expect(await t.as(ADMIN, aal, `select id from public.case_messages`), aal).toEqual([]);
      expect(await t.as(ADMIN, aal, `select id from public.profiles where id = $1`, [C]), aal).toEqual([]);
    }
  });

  it("el personal de soporte asignado ve expediente y mensajes, pero no la ficha de empresa del cliente", async () => {
    const SUP = "99999999-9999-4999-8999-999999999999";
    await t.users(SUP);
    await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'support', 'Soporte')`, [SUP]);
    await t.db.query(`update public.cases set assigned_to = $1 where id = $2`, [SUP, caseId]);
    try {
      expect((await t.as(SUP, "aal2", `select id from public.cases`)).length).toBe(1);
      expect((await t.as(SUP, "aal2", `select id from public.case_messages`)).length).toBeGreaterThan(0);
      expect(await t.as(SUP, "aal2", `select id from public.profiles where id = $1`, [C])).toEqual([]);
    } finally {
      await t.db.query(`update public.cases set assigned_to = $1 where id = $2`, [PRO, caseId]);
    }
  });
});

describe("columnas reservadas al servidor", () => {
  it("el cliente no fija precio, encargo firmado, estado ni asignación al pedir un servicio", async () => {
    await expect(t.as(C, "aal1", `insert into public.cases (client_id, service_id, title, quoted_amount) values ($1, 'oss', 'x', 0.01)`, [C])).rejects.toThrow();
    await expect(t.as(C, "aal1", `insert into public.cases (client_id, service_id, title, engagement_signed_at) values ($1, 'oss', 'x', now())`, [C])).rejects.toThrow();
    await expect(t.as(C, "aal1", `insert into public.cases (client_id, service_id, title, status) values ($1, 'oss', 'x', 'accepted')`, [C])).rejects.toThrow();
    await expect(t.as(C, "aal1", `insert into public.cases (client_id, service_id, title, assigned_to) values ($1, 'oss', 'x', $2)`, [C, PRO])).rejects.toThrow();
  });

  it("el cliente no modifica ni borra expedientes ni mensajes, ni marca el estado del correo", async () => {
    await expect(t.as(C, "aal1", `update public.cases set status = 'closed' where id = $1`, [caseId])).rejects.toThrow(/permission denied/);
    await expect(t.as(C, "aal1", `delete from public.cases where id = $1`, [caseId])).rejects.toThrow(/permission denied/);
    await expect(t.as(C, "aal1", `update public.case_messages set body = 'x'`)).rejects.toThrow(/permission denied/);
    await expect(t.as(C, "aal1", `insert into public.case_messages (case_id, author_id, body, email_status) values ($1, $2, 'x', 'sent')`, [caseId, C])).rejects.toThrow(/permission denied/);
  });

  it("el perfil solo acepta datos de empresa con formato válido", async () => {
    await t.as(C, "aal1", `update public.profiles set company_name = 'Acme SAS', country_of_establishment = 'FR', vat_number = 'FR12345678901' where id = $1`, [C]);
    await expect(t.as(C, "aal1", `update public.profiles set country_of_establishment = 'fra' where id = $1`, [C])).rejects.toThrow(/check/);
    await expect(t.as(C, "aal1", `update public.profiles set vat_number = 'FR 123.456' where id = $1`, [C])).rejects.toThrow(/check/);
  });
});

describe("límite diario de altas y alta con mensaje", () => {
  it("open_client_case crea expediente y primer mensaje juntos", async () => {
    const [{ id }] = await t.as<{ id: string }>(L, "aal1", `select public.open_client_case($1, 'ioss-registration', 'Alta IOSS', 'Vendemos desde China.') as id`, [entityL]);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.case_messages where case_id = $1`, [id])).n).toBe(1);
  });

  it("como mucho 3 altas del propio cliente en 24 h, por cualquier camino; al rechazar no queda nada a medias", async () => {
    await t.as(L, "aal1", `insert into public.cases (client_id, entity_id, service_id, title) values ($1, $2, 'epr-packaging-registration', 'EPR envases')`, [L, entityL]);
    await t.as(L, "aal1", `select public.open_client_case($1, 'gpsr-responsible-person', 'Persona responsable', 'Necesitamos persona responsable.')`, [entityL]);
    await expect(t.as(L, "aal1", `insert into public.cases (client_id, entity_id, service_id, title) values ($1, $2, 'oss-registration', 'Cuarto')`, [L, entityL])).rejects.toThrow(/case_daily_limit/);
    await expect(t.as(L, "aal1", `select public.open_client_case($1, 'oss-registration', 'Cuarto', 'mensaje')`, [entityL])).rejects.toThrow(/case_daily_limit/);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.cases where client_id = $1`, [L])).n).toBe(3);
  });

  it("las altas del servidor no cuentan para el límite", async () => {
    await t.asService(`insert into public.cases (client_id, service_id, title) values ($1, 'oss', 'Alta por el despacho')`, [L]);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.cases where client_id = $1`, [L])).n).toBe(4);
  });

  it("anon no puede abrir expedientes", async () => {
    await expect(t.as(null, "aal1", `select public.open_client_case($1, 'oss', 'x', 'y')`, [entityL])).rejects.toThrow(/permission denied/);
  });
});

describe("límite de mensajes de clientes (20 por hora y 100 al día por autor)", () => {
  const M = "aaaaaaaa-1111-4111-8111-111111111111";
  const N = "aaaaaaaa-2222-4222-8222-222222222222";
  let mCase: string;
  let nCase: string;
  const count = async (author: string) => (await t.one<{ n: number }>(`select count(*)::int as n from public.case_messages where author_id = $1`, [author])).n;

  beforeAll(async () => {
    await t.users(M, N);
    mCase = (await t.one<{ id: string }>(`insert into public.cases (client_id, service_id, title) values ($1, 'oss', 'M') returning id`, [M])).id;
    nCase = (await t.one<{ id: string }>(`insert into public.cases (client_id, service_id, title, assigned_to, status) values ($1, 'oss', 'N', $2, 'in_progress') returning id`, [N, PRO])).id;
  });

  it("20 en una hora; el 21.º se rechaza, también en un INSERT de muchas filas en una sola sentencia", async () => {
    await expect(
      t.as(M, "aal1", `insert into public.case_messages (case_id, author_id, body) select $1, $2, repeat('x', 4000) from generate_series(1, 2000)`, [mCase, M]),
    ).rejects.toThrow(/message_rate_limit/);
    expect(await count(M)).toBe(0); // la sentencia entera se deshace
    for (let i = 0; i < 20; i++) await t.as(M, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, $3)`, [mCase, M, `m${i}`]);
    await expect(t.as(M, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'm20')`, [mCase, M])).rejects.toThrow(/message_rate_limit/);
    expect(await count(M)).toBe(20);
  });

  it("100 en 24 horas aunque estén repartidos en varias horas", async () => {
    await t.db.query(`insert into public.case_messages (case_id, author_id, body, created_at) select $1, $2, 'viejo', now() - interval '2 hours' from generate_series(1, 95)`, [nCase, N]);
    for (let i = 0; i < 5; i++) await t.as(N, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'n')`, [nCase, N]);
    await expect(t.as(N, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'n')`, [nCase, N])).rejects.toThrow(/message_rate_limit/);
    // Lo de hace más de 24 horas ya no cuenta.
    await t.db.query(`update public.case_messages set created_at = now() - interval '25 hours' where author_id = $1 and body = 'viejo'`, [N]);
    await t.as(N, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'n')`, [nCase, N]);
  });

  it("no cuenta para el personal asignado ni para el servidor", async () => {
    for (let i = 0; i < 25; i++) await t.as(PRO, "aal2", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'respuesta')`, [nCase, PRO]);
    for (let i = 0; i < 25; i++) await t.asService(`insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'aviso')`, [mCase, M]);
    expect(await count(M)).toBe(45);
  });
});

describe("borrado de cuentas", () => {
  it("al borrar la cuenta de un miembro del personal, sus expedientes quedan sin asignar y sus mensajes sin autor", async () => {
    const P2 = "bbbbbbbb-1111-4111-8111-111111111111";
    await t.users(P2);
    await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'professional', 'Saliente')`, [P2]);
    const id = (await t.one<{ id: string }>(`insert into public.cases (client_id, service_id, title, status, assigned_to) values ($1, 'epr', 'EPR', 'in_progress', $2) returning id`, [C, P2])).id;
    const msg = (await t.one<{ id: string }>(`insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'Respuesta') returning id`, [id, P2])).id;
    await t.db.query(`delete from auth.users where id = $1`, [P2]);
    expect(await t.one(`select assigned_to from public.cases where id = $1`, [id])).toEqual({ assigned_to: null });
    expect(await t.one(`select author_id, body from public.case_messages where id = $1`, [msg])).toEqual({ author_id: null, body: "Respuesta" });
  });

  it("la cuenta de un cliente con expedientes no se borra sin el procedimiento de supresión (RESTRICT)", async () => {
    await expect(t.db.query(`delete from auth.users where id = $1`, [C])).rejects.toThrow(/foreign key/);
  });
});
