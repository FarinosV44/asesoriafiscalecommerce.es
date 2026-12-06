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

  it("el título que manda el cliente se ignora (sale del catálogo) y un mensaje con caracteres no permitidos lo frena la base", async () => {
    const id = (await open(ADMIN, "aal1", "oss-registration", "Alta\nOSS"))[0]!.id;
    expect((await t.one<{ title: string }>(`select title from public.cases where id = $1`, [id])).title).toBe("Alta en la ventanilla única OSS");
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

/**
 * Auditoría de seguridad de D9, hallazgo 1: la rama del autor (`client_id = auth.uid()`) exige pertenencia vigente a la empresa
 * del expediente: cualquier rol para leer y `member` o superior para escribir. Hallazgo 2: un cliente ya no abre expedientes sin
 * empresa. Decisión del propietario (06/12/2026): al salir de la empresa, los expedientes ABIERTOS de quien sale pasan al owner.
 */
describe("pertenencia vigente y traspaso al owner (auditoría D9, hallazgo 1; decisión del 06/12/2026)", () => {
  const O = "d9b00000-0000-4000-8000-000000000001";
  const REMOVED = "d9b00000-0000-4000-8000-000000000002";
  const DEMOTED = "d9b00000-0000-4000-8000-000000000003";
  const KEPT = "d9b00000-0000-4000-8000-000000000004";
  const PRO = "d9b00000-0000-4000-8000-000000000005";
  const LONER = "d9b00000-0000-4000-8000-000000000006";
  const LEAVER = "d9b00000-0000-4000-8000-000000000007";
  const G_ADMIN = "d9b00000-0000-4000-8000-000000000008";
  const ORPHAN = "d9b00000-0000-4000-8000-000000000009";
  const H_OWNER = "d9b00000-0000-4000-8000-00000000000a";
  const H_ADMIN = "d9b00000-0000-4000-8000-00000000000b";
  let m: TestDb;
  let F: string;
  let G: string;
  let H: string;
  const cs: Record<string, string> = {};
  let removedClosed: string;
  const count = async (as: string, aal: "aal1" | "aal2", sql: string, p: unknown[]) => (await m.as<{ n: number }>(as, aal, sql, p))[0]!.n;
  const casesOf = (as: string, id: string) => count(as, "aal1", `select count(*)::int as n from public.cases where id = $1`, [id]);
  const msgsOf = (as: string, id: string, aal: "aal1" | "aal2" = "aal1") => count(as, aal, `select count(*)::int as n from public.case_messages where case_id = $1`, [id]);
  const write = (as: string, id: string, aal: "aal1" | "aal2" = "aal1") =>
    m.as(as, aal, `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'Sigo aquí') returning id`, [id, as]);
  const clientOf = async (id: string) => (await m.one<{ c: string }>(`select client_id as c from public.cases where id = $1`, [id])).c;
  const entity = async (owner: string, name: string) =>
    (await m.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, $2, 'DE') returning id`, [owner, name])).id;
  const member = (e: string, u: string, r: string) => m.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, $3)`, [e, u, r]);
  const openIn = async (u: string, e: string) => (await m.as<{ id: string }>(u, "aal1", `select public.open_client_case($1, 'oss-registration', 'x', 'Hola') as id`, [e]))[0]!.id;

  beforeAll(async () => {
    m = await createTestDb();
    await m.users(O, REMOVED, DEMOTED, KEPT, PRO, LONER, LEAVER, G_ADMIN, ORPHAN, H_OWNER, H_ADMIN);
    await m.db.query(`insert into public.staff (user_id, role, display_name, active) values ($1, 'professional', 'Prof', true)`, [PRO]);
    F = await entity(O, "Beta GmbH");
    for (const [u, r] of [[O, "owner"], [REMOVED, "member"], [DEMOTED, "member"], [KEPT, "member"], [LEAVER, "member"]] as const) await member(F, u, r);
    // G: empresa sin owner (solo un admin). H: el owner sale (fila borrada a mano: team_leave no deja salir al owner).
    G = await entity(G_ADMIN, "Gamma GmbH");
    await member(G, G_ADMIN, "admin");
    await member(G, ORPHAN, "member");
    H = await entity(H_OWNER, "Eta GmbH");
    await member(H, H_OWNER, "owner");
    await member(H, H_ADMIN, "admin");
    for (const u of [REMOVED, DEMOTED, KEPT, LEAVER]) cs[u] = await openIn(u, F);
    cs[ORPHAN] = await openIn(ORPHAN, G);
    cs[H_OWNER] = await openIn(H_OWNER, H);
    removedClosed = await openIn(REMOVED, F);
    await m.db.query(`update public.cases set status = 'closed' where id = $1`, [removedClosed]);
    await m.db.query(`update public.cases set assigned_to = $2, status = 'in_progress' where id = $1`, [cs[REMOVED], PRO]);
    await m.as(PRO, "aal2", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'Respuesta del equipo')`, [cs[REMOVED], PRO]);
    // Camino antiguo: expediente sin empresa creado por el servidor (los cimientos, antes de las empresas).
    cs[LONER] = (await m.one<{ id: string }>(`insert into public.cases (client_id, service_id, title) values ($1, 'general', 'Consulta general') returning id`, [LONER])).id;
    // Las salidas, por los caminos reales: quitar (owner), degradar (owner), salir (el propio miembro); y borrados directos de la fila.
    expect((await m.as<{ ok: boolean }>(O, "aal1", `select public.team_remove_member($1, $2) as ok`, [F, REMOVED]))[0]!.ok).toBe(true);
    expect((await m.as<{ ok: boolean }>(O, "aal1", `select public.team_change_role($1, $2, 'viewer') as ok`, [F, DEMOTED]))[0]!.ok).toBe(true);
    expect((await m.as<{ ok: boolean }>(LEAVER, "aal1", `select public.team_leave($1) as ok`, [F]))[0]!.ok).toBe(true);
    await m.db.query(`delete from public.entity_members where entity_id = $1 and user_id = $2`, [G, ORPHAN]);
    await m.db.query(`delete from public.entity_members where entity_id = $1 and user_id = $2`, [H, H_OWNER]);
  }, 60_000);

  it("traspaso: el expediente abierto de quien es quitado pasa al owner, con un aviso sin autor ni datos personales en el hilo", async () => {
    expect(await clientOf(cs[REMOVED]!)).toBe(O);
    const msgs = (await m.db.query<{ author_id: string | null; author_kind: string; body: string }>(`select author_id, author_kind, body from public.case_messages where case_id = $1 order by created_at, id`, [cs[REMOVED]])).rows;
    expect(msgs.map((x) => x.author_kind)).toEqual(["client", "staff", "system"]);
    expect(msgs[0]!.author_id).toBe(REMOVED);
    expect(msgs[2]).toEqual({ author_id: null, author_kind: "system", body: "Este expediente ha pasado al propietario de la empresa porque quien lo abrió ya no forma parte de ella." });
  });

  it("traspaso: el owner lee el hilo entero y escribe; quien fue quitado ya no ve nada ni escribe", async () => {
    expect(await casesOf(O, cs[REMOVED]!)).toBe(1);
    expect(await msgsOf(O, cs[REMOVED]!)).toBe(3);
    await write(O, cs[REMOVED]!);
    expect(await msgsOf(O, cs[REMOVED]!)).toBe(4);
    expect(await casesOf(REMOVED, cs[REMOVED]!)).toBe(0);
    expect(await msgsOf(REMOVED, cs[REMOVED]!)).toBe(0);
    await expect(write(REMOVED, cs[REMOVED]!)).rejects.toThrow(/row-level security/);
  });

  it("traspaso: también al salir con team_leave; el personal asignado sigue leyendo y respondiendo", async () => {
    expect(await clientOf(cs[LEAVER]!)).toBe(O);
    expect(await casesOf(LEAVER, cs[LEAVER]!)).toBe(0);
    expect(await msgsOf(PRO, cs[REMOVED]!, "aal2")).toBe(4);
    await write(PRO, cs[REMOVED]!, "aal2");
  });

  it("sin traspaso: los expedientes cerrados siguen a nombre de quien los abrió, que ya no los ve (hallazgo 1)", async () => {
    expect(await clientOf(removedClosed)).toBe(REMOVED);
    expect(await casesOf(REMOVED, removedClosed)).toBe(0);
    expect(await msgsOf(REMOVED, removedClosed)).toBe(0);
    expect((await m.one<{ n: number }>(`select count(*)::int as n from public.case_messages where case_id = $1 and author_kind = 'system'`, [removedClosed])).n).toBe(0);
  });

  it("sin traspaso: empresa sin owner; quien sale no lee ni escribe en su expediente abierto (hallazgo 1)", async () => {
    expect(await clientOf(cs[ORPHAN]!)).toBe(ORPHAN);
    expect(await casesOf(ORPHAN, cs[ORPHAN]!)).toBe(0);
    expect(await msgsOf(ORPHAN, cs[ORPHAN]!)).toBe(0);
    await expect(write(ORPHAN, cs[ORPHAN]!)).rejects.toThrow(/row-level security/);
  });

  it("sin traspaso: si quien sale es el owner, sus expedientes se quedan como están", async () => {
    expect(await clientOf(cs[H_OWNER]!)).toBe(H_OWNER);
    expect(await casesOf(H_OWNER, cs[H_OWNER]!)).toBe(0);
  });

  it("degradado a visor: no hay traspaso; lee su expediente y sus mensajes, pero no escribe", async () => {
    expect(await clientOf(cs[DEMOTED]!)).toBe(DEMOTED);
    expect(await casesOf(DEMOTED, cs[DEMOTED]!)).toBe(1);
    expect(await msgsOf(DEMOTED, cs[DEMOTED]!)).toBe(1);
    await expect(write(DEMOTED, cs[DEMOTED]!)).rejects.toThrow(/row-level security/);
  });

  it("miembro que sigue: lee y escribe", async () => {
    expect(await casesOf(KEPT, cs[KEPT]!)).toBe(1);
    await write(KEPT, cs[KEPT]!);
    expect(await msgsOf(KEPT, cs[KEPT]!)).toBe(2);
  });

  it("owner: ve los expedientes de la empresa pero no los mensajes de sus compañeros que siguen", async () => {
    for (const u of [DEMOTED, KEPT]) {
      expect(await casesOf(O, cs[u]!)).toBe(1);
      expect(await msgsOf(O, cs[u]!)).toBe(0);
    }
    expect(await casesOf(O, removedClosed)).toBe(1);
    expect(await msgsOf(O, removedClosed)).toBe(0);
  });

  it("camino antiguo sin empresa: el autor lee y escribe en su expediente, pero ya no abre ninguno nuevo sin empresa (hallazgo 2)", async () => {
    expect(await casesOf(LONER, cs[LONER]!)).toBe(1);
    await write(LONER, cs[LONER]!);
    expect(await msgsOf(LONER, cs[LONER]!)).toBe(1);
    await expect(m.as(LONER, "aal1", `insert into public.cases (client_id, service_id, title) values ($1, 'general', 'Consulta general')`, [LONER])).rejects.toThrow(/row-level security/);
  });

  it("author_kind lo fija la base: el cliente no puede declararse equipo ni aviso", async () => {
    await expect(m.as(KEPT, "aal1", `insert into public.case_messages (case_id, author_id, body, author_kind) values ($1, $2, 'x', 'staff')`, [cs[KEPT], KEPT])).rejects.toThrow(/permission denied/);
    const kinds = (await m.db.query<{ k: string }>(`select author_kind as k from public.case_messages where author_id = $1`, [KEPT])).rows.map((r) => r.k);
    expect(new Set(kinds)).toEqual(new Set(["client"]));
  });

  it("borrar la cuenta de quien tiene un expediente abierto sigue frenado como antes (restrict) y no se traspasa nada", async () => {
    await expect(m.db.query(`delete from auth.users where id = $1`, [KEPT])).rejects.toThrow(/foreign key|violates/);
    expect(await clientOf(cs[KEPT]!)).toBe(KEPT);
  });

  it("el texto de las tres políticas (y el de cases_insert_client, hallazgo 2) queda fijado: lectura con cualquier rol, escritura con member", async () => {
    const pol = Object.fromEntries((await m.db.query<{ policyname: string; qual: string | null; with_check: string | null }>(
      `select policyname, qual, with_check from pg_policies where schemaname = 'public' and policyname in ('cases_select', 'messages_select', 'messages_insert', 'cases_insert_client')`,
    )).rows.map((r) => [r.policyname, (r.qual ?? r.with_check ?? "").replace(/\s+/g, " ")]));
    expect(pol).toEqual(POLICY_TEXT);
  });
});

/** Texto de las políticas tal como lo devuelve `pg_policies` (espacios normalizados). Cambiarlo exige revisar el hallazgo 1 de D9. */
const POLICY_TEXT = {
  cases_select:
    "(((client_id = auth.uid()) AND ((entity_id IS NULL) OR (entity_id = ANY (ARRAY( SELECT app_private.my_entity_ids('viewer'::text) AS my_entity_ids))))) OR ((assigned_to = auth.uid()) AND app_private.is_assigned_staff(id)) OR (entity_id = ANY (ARRAY( SELECT app_private.my_entity_ids('admin'::text) AS my_entity_ids))))",
  messages_select:
    "(app_private.is_assigned_staff(case_id) OR (EXISTS ( SELECT 1 FROM cases c WHERE ((c.id = case_messages.case_id) AND (c.client_id = auth.uid()) AND ((c.entity_id IS NULL) OR (c.entity_id = ANY (ARRAY( SELECT app_private.my_entity_ids('viewer'::text) AS my_entity_ids))))))))",
  messages_insert:
    "((author_id = auth.uid()) AND (app_private.is_assigned_staff(case_id) OR (EXISTS ( SELECT 1 FROM cases c WHERE ((c.id = case_messages.case_id) AND (c.client_id = auth.uid()) AND (c.status <> ALL (ARRAY['closed'::text, 'cancelled'::text])) AND ((c.entity_id IS NULL) OR (c.entity_id = ANY (ARRAY( SELECT app_private.my_entity_ids('member'::text) AS my_entity_ids)))))))))",
  cases_insert_client:
    "((client_id = auth.uid()) AND (status = 'requested'::text) AND (assigned_to IS NULL) AND (engagement_id IS NULL) AND (entity_id IS NOT NULL) AND (entity_id = ANY (ARRAY( SELECT app_private.my_entity_ids('member'::text) AS my_entity_ids))))",
};

describe("catálogo, país y tope de texto en la base (auditoría D9, hallazgo 3)", () => {
  const DE_OWNER = "d9c00000-0000-4000-8000-000000000001";
  const ES_OWNER = "d9c00000-0000-4000-8000-000000000002";
  const US_OWNER = "d9c00000-0000-4000-8000-000000000003";
  const PRO = "d9c00000-0000-4000-8000-000000000004";
  let k: TestDb;
  const ent: Record<string, string> = {};
  const openAs = (u: string, service: string, title = "Lo que sea") =>
    k.as<{ id: string }>(u, "aal1", `select public.open_client_case($1, $2, $3, 'Hola') as id`, [ent[u], service, title]);

  beforeAll(async () => {
    k = await createTestDb();
    await k.users(DE_OWNER, ES_OWNER, US_OWNER, PRO);
    await k.db.query(`insert into public.staff (user_id, role, display_name, active) values ($1, 'professional', 'Prof', true)`, [PRO]);
    for (const [u, c] of [[DE_OWNER, "DE"], [ES_OWNER, "ES"], [US_OWNER, "US"]] as const) {
      ent[u] = (await k.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Empresa ' || $2, $2) returning id`, [u, c])).id;
      await k.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [ent[u], u]);
    }
  }, 60_000);

  it("un servicio que no está en el catálogo se rechaza, por la RPC y por la Data API directa", async () => {
    await expect(openAs(DE_OWNER, "oss")).rejects.toThrow(/case_service_unknown/);
    await expect(openAs(DE_OWNER, "inventado")).rejects.toThrow(/case_service_unknown/);
    await expect(k.as(DE_OWNER, "aal1", `insert into public.cases (client_id, entity_id, service_id, title) values ($1, $2, 'inventado', 'x')`, [DE_OWNER, ent[DE_OWNER]])).rejects.toThrow(/case_service_unknown/);
    expect((await k.one<{ n: number }>(`select count(*)::int as n from public.cases`)).n).toBe(0);
  });

  it("el título sale siempre del catálogo, nunca del que manda el cliente", async () => {
    const id = (await openAs(DE_OWNER, "oss-registration", "Título inventado"))[0]!.id;
    expect((await k.one<{ title: string }>(`select title from public.cases where id = $1`, [id])).title).toBe("Alta en la ventanilla única OSS");
    await k.as(DE_OWNER, "aal1", `insert into public.cases (client_id, entity_id, service_id, title) values ($1, $2, 'general', 'Otro título')`, [DE_OWNER, ent[DE_OWNER]]);
    expect((await k.one<{ title: string }>(`select title from public.cases where service_id = 'general'`)).title).toBe("Consulta general");
  });

  it("elegibilidad por país: RAEE solo en España, IOSS en España u otro país de la UE", async () => {
    await expect(openAs(DE_OWNER, "weee-registration")).rejects.toThrow(/case_service_ineligible/);
    await expect(openAs(US_OWNER, "ioss-registration")).rejects.toThrow(/case_service_ineligible/);
    expect((await openAs(ES_OWNER, "weee-registration"))[0]!.id).toMatch(/^[0-9a-f-]{36}$/);
    expect((await openAs(ES_OWNER, "ioss-registration"))[0]!.id).toMatch(/^[0-9a-f-]{36}$/);
    expect((await openAs(US_OWNER, "oss-registration"))[0]!.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("el cliente escribe como mucho 4.000 caracteres; el personal, hasta 10.000", async () => {
    const id = (await k.one<{ id: string }>(`select id from public.cases where client_id = $1 and service_id = 'oss-registration'`, [US_OWNER])).id;
    const say = (u: string, aal: "aal1" | "aal2", body: string) => k.as(u, aal, `insert into public.case_messages (case_id, author_id, body) values ($1, $2, $3)`, [id, u, body]);
    await say(US_OWNER, "aal1", "é".repeat(4000));
    await expect(say(US_OWNER, "aal1", "a".repeat(4001))).rejects.toThrow(/case_message_too_long/);
    await expect(k.as<{ id: string }>(US_OWNER, "aal1", `select public.open_client_case($1, 'general', 'x', $2) as id`, [ent[US_OWNER], "a".repeat(4001)])).rejects.toThrow(/case_message_too_long/);
    await k.db.query(`update public.cases set assigned_to = $2, status = 'in_progress' where id = $1`, [id, PRO]);
    await say(PRO, "aal2", "a".repeat(10000));
  });
});
