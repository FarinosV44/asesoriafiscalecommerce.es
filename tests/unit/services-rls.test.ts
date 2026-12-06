/**
 * Lo que `/app/servicios/` (D9) da por hecho de la base de datos, comprobado sobre PGlite con las políticas reales: quién abre
 * expedientes, quién lee sus mensajes, qué encargos ve cada rol y la puerta de las condiciones.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/pglite";

const OWNER = "d9a00000-0000-4000-8000-000000000001";
const MEMBER = "d9a00000-0000-4000-8000-000000000002";
const VIEWER = "d9a00000-0000-4000-8000-000000000003";
const ADMIN = "d9a00000-0000-4000-8000-000000000004";
const STRANGER = "d9a00000-0000-4000-8000-000000000005";
const PENDING = "d9a00000-0000-4000-8000-000000000006";
let t: TestDb;
let E: string;
let memberCase: string;

beforeAll(async () => {
  t = await createTestDb();
  await t.users(OWNER, MEMBER, VIEWER, ADMIN, STRANGER);
  await t.pendingUsers(PENDING);
  E = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Acme GmbH', 'DE') returning id`, [OWNER])).id;
  for (const [u, r] of [[OWNER, "owner"], [MEMBER, "member"], [VIEWER, "viewer"], [ADMIN, "admin"], [PENDING, "member"]] as const) await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, $3)`, [E, u, r]);
  await t.db.query(
    `insert into public.engagements (entity_id, reference, status, scopes, mode, includes_app) values
       ($1, 'ECC-E-2026-0001', 'draft', array['oss-registration'], 'direct', true),
       ($1, 'ECC-E-2026-0002', 'sent', array['oss-registration'], 'direct', true)`,
    [E],
  );
}, 60_000);

const open = (as: string, aal: "aal1" | "aal2", service = "oss-registration", title = "Alta en la ventanilla única OSS", body = "Hola") =>
  t.as<{ id: string }>(as, aal, `select public.open_client_case($1, $2, $3, $4) as id`, [E, service, title, body]);

describe("abrir una solicitud (open_client_case)", () => {
  it("un miembro abre el expediente con su primer mensaje en una sola operación", async () => {
    memberCase = (await open(MEMBER, "aal1"))[0]!.id;
    expect(memberCase).toMatch(/^[0-9a-f-]{36}$/);
    const msgs = await t.as<{ body: string }>(MEMBER, "aal1", `select body from public.case_messages where case_id = $1`, [memberCase]);
    expect(msgs.map((m) => m.body)).toEqual(["Hola"]);
  });

  it("un visor, un ajeno y quien no ha aceptado las condiciones no pueden abrir", async () => {
    await expect(open(VIEWER, "aal1")).rejects.toThrow(/permission denied|row-level/i);
    await expect(open(STRANGER, "aal1")).rejects.toThrow(/permission denied|row-level/i);
    await expect(open(PENDING, "aal1")).rejects.toThrow(/terms_not_accepted/);
  });

  it("un título o mensaje con caracteres no permitidos lo frena la base", async () => {
    await expect(open(MEMBER, "aal1", "oss-registration", "Alta\nOSS")).rejects.toThrow(/cases_title_check/);
    await expect(open(MEMBER, "aal1", "oss-registration", "Alta", "hola‮")).rejects.toThrow(/case_messages_body_check/);
  });

  it("tope diario de solicitudes: llega con un código que la aplicación traduce (case_daily_limit)", async () => {
    await open(MEMBER, "aal1");
    await open(MEMBER, "aal1");
    await expect(open(MEMBER, "aal1")).rejects.toThrow(/case_daily_limit/);
  });
});

describe("lectura", () => {
  it("el propietario ve la solicitud de su compañero pero NO sus mensajes; el compañero sí", async () => {
    expect((await t.as(OWNER, "aal1", `select id from public.cases where id = $1`, [memberCase])).length).toBe(1);
    expect(await t.as(OWNER, "aal1", `select id from public.case_messages where case_id = $1`, [memberCase])).toEqual([]);
    expect((await t.as(MEMBER, "aal1", `select id from public.case_messages where case_id = $1`, [memberCase])).length).toBe(1);
  });

  it("un visor no ve las solicitudes de la empresa y un ajeno no ve nada", async () => {
    expect(await t.as(VIEWER, "aal1", `select id from public.cases where entity_id = $1`, [E])).toEqual([]);
    expect(await t.as(STRANGER, "aal1", `select id from public.cases where entity_id = $1`, [E])).toEqual([]);
    expect(await t.as(STRANGER, "aal1", `select id from public.case_messages where case_id = $1`, [memberCase])).toEqual([]);
  });

  it("los encargos los ven owner y admin, nunca un borrador; member y visor no ven ninguno", async () => {
    for (const u of [OWNER, ADMIN]) expect((await t.as<{ reference: string }>(u, "aal1", `select reference from public.engagements where entity_id = $1`, [E])).map((r) => r.reference)).toEqual(["ECC-E-2026-0002"]);
    for (const u of [MEMBER, VIEWER, STRANGER]) expect(await t.as(u, "aal1", `select reference from public.engagements where entity_id = $1`, [E])).toEqual([]);
  });

  it("el cliente no puede cambiar encargos ni expedientes ajenos (solo lee)", async () => {
    await expect(t.as(OWNER, "aal1", `update public.engagements set status = 'active' where entity_id = $1`, [E])).rejects.toThrow();
    await expect(t.as(OWNER, "aal1", `update public.cases set status = 'closed' where id = $1`, [memberCase])).rejects.toThrow();
  });
});

describe("escribir mensajes", () => {
  it("el autor escribe en su expediente; no en el de un compañero ni uno cerrado; sin condiciones, tampoco", async () => {
    await t.as(MEMBER, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'Segundo')`, [memberCase, MEMBER]);
    await expect(t.as(OWNER, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'Intruso')`, [memberCase, OWNER])).rejects.toThrow();
    await expect(t.as(MEMBER, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'Suplanto')`, [memberCase, OWNER])).rejects.toThrow();
    await t.db.query(`update public.profiles set terms_version = null, terms_accepted_at = null, business_declared_at = null where id = $1`, [MEMBER]);
    await expect(t.as(MEMBER, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'Sin condiciones')`, [memberCase, MEMBER])).rejects.toThrow();
    await t.acceptCurrent(MEMBER);
    await t.db.query(`update public.cases set status = 'closed' where id = $1`, [memberCase]);
    await expect(t.as(MEMBER, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'Tras cerrar')`, [memberCase, MEMBER])).rejects.toThrow();
    expect((await t.as(MEMBER, "aal1", `select id from public.case_messages where case_id = $1`, [memberCase])).length).toBe(2);
  });
});
