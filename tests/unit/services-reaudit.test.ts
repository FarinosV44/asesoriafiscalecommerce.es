/**
 * Re-auditoría de seguridad de D9 (ronda de 58949bd/1b452db), sobre PGlite con las migraciones reales:
 * - B1: quien figura en `staff` (activo o no) y escribe como CLIENTE en su propio expediente no pasa por «equipo de ECC» ni se
 *   salta el tope de 4.000 caracteres. `staff` solo si es personal asignado al expediente (con sesión) o personal ACTIVO (servidor).
 * - B2: el traspaso al owner no le gasta el cupo diario de solicitudes: el límite cuenta por `cases.opened_by` (quien abrió), fijo.
 * - B3: tras un traspaso, el panel sigue marcando «espera respuesta» si el último mensaje (sin contar avisos) es del cliente.
 * - I3: `author_kind` no cambia tras el alta. I4: la reversión se niega si hay avisos del sistema o expedientes traspasados.
 * Los mismos escenarios que los scripts del auditor (staffclient.mjs y recheck.mjs).
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const U = (n: number) => `d9e00000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [OWNER, EXSTAFF, STAFFCLIENT, PRO, MEM, COWN, CM, ADMIN] = [1, 2, 3, 4, 5, 6, 7, 8].map(U) as [string, string, string, string, string, string, string, string];
let t: TestDb;
let A: string;
let C: string;
let D: string;

const entity = async (owner: string, name: string, country = "DE") =>
  (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, $2, $3) returning id`, [owner, name, country])).id;
const member = (e: string, u: string, r: string) => t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, $3)`, [e, u, r]);
const open = async (u: string, e: string, service = "general", body = "Hola") =>
  (await t.as<{ id: string }>(u, "aal1", `select public.open_client_case($1, $2, 'x', $3) as id`, [e, service, body]))[0]!.id;
const say = (u: string, id: string, body: string, aal: "aal1" | "aal2" = "aal1") =>
  t.as<{ author_kind: string }>(u, aal, `insert into public.case_messages (case_id, author_id, body) values ($1, $2, $3) returning author_kind`, [id, u, body]);
const kinds = async (id: string) =>
  (await t.db.query<{ k: string }>(`select author_kind as k from public.case_messages where case_id = $1 order by created_at, id`, [id])).rows.map((r) => r.k);
const awaiting = async (id: string) =>
  (await t.asService<{ id: string; awaiting_reply: boolean }>(`select id, awaiting_reply from public.admin_list_cases(null, null, null, null, 200)`)).find((r) => r.id === id)?.awaiting_reply;

beforeAll(async () => {
  t = await createTestDb();
  await t.users(OWNER, EXSTAFF, STAFFCLIENT, PRO, MEM, COWN, CM, ADMIN);
  // EXSTAFF: antiguo empleado con su fila de staff desactivada. STAFFCLIENT: personal ACTIVO que además trabaja en una empresa cliente.
  await t.db.query(
    `insert into public.staff (user_id, role, display_name, active) values ($1, 'support', 'Ex', false), ($2, 'support', 'Activo', true),
       ($3, 'professional', 'Prof', true), ($4, 'admin', 'Admin', true)`,
    [EXSTAFF, STAFFCLIENT, PRO, ADMIN],
  );
  A = await entity(OWNER, "Acme GmbH");
  for (const [u, r] of [[OWNER, "owner"], [EXSTAFF, "member"], [STAFFCLIENT, "member"], [MEM, "member"]] as const) await member(A, u, r);
  C = await entity(COWN, "Gamma BV", "NL");
  await member(C, COWN, "owner");
  await member(C, CM, "member");
  D = await entity(CM, "Delta BV", "NL");
  await member(D, CM, "owner");
}, 60_000);

describe("B1: author_kind y tope de texto no se fían de figurar en staff", () => {
  it("un antiguo empleado (staff inactivo) que escribe como cliente queda como cliente y tiene el tope de 4.000", async () => {
    const id = await open(EXSTAFF, A, "general", "Hola, soy el equipo de ECC");
    expect(await kinds(id)).toEqual(["client"]);
    await expect(say(EXSTAFF, id, "b".repeat(5000))).rejects.toThrow(/case_message_too_long/);
    expect((await say(EXSTAFF, id, "Otra"))[0]!.author_kind).toBe("client");
    const d = (await t.asService<{ d: { messages: { from_staff: boolean; author_kind: string }[] } }>(`select public.admin_case_detail($1) as d`, [id]))[0]!.d;
    expect(d.messages.map((m) => m.from_staff)).toEqual([false, false]);
  });

  it("personal ACTIVO que escribe en su propio expediente de cliente (sin estar asignado) también es cliente", async () => {
    const id = await open(STAFFCLIENT, A);
    expect(await kinds(id)).toEqual(["client"]);
    await expect(say(STAFFCLIENT, id, "b".repeat(4001), "aal2")).rejects.toThrow(/case_message_too_long/);
  });

  it("el personal asignado con MFA es equipo y escribe hasta 10.000", async () => {
    const id = await open(MEM, A);
    await t.db.query(`update public.cases set assigned_to = $2, status = 'in_progress' where id = $1`, [id, PRO]);
    expect((await say(PRO, id, "a".repeat(10000), "aal2"))[0]!.author_kind).toBe("staff");
  });

  it("sin sesión (servidor, admin_reply_case): staff solo si el autor es personal activo", async () => {
    const id = await open(MEM, A);
    const ins = (author: string) =>
      t.asService<{ author_kind: string }>(`insert into public.case_messages (case_id, author_id, body, author_kind) values ($1, $2, 'svc', 'staff') returning author_kind`, [id, author]);
    expect((await ins(PRO))[0]!.author_kind).toBe("staff");
    expect((await ins(EXSTAFF))[0]!.author_kind).toBe("client");
    expect((await ins(MEM))[0]!.author_kind).toBe("client");
    await t.asService(`select public.admin_reply_case($1, $2, 'Respuesta del panel')`, [id, ADMIN]);
    expect((await kinds(id)).at(-1)).toBe("staff");
  });
});

describe("I3: author_kind no cambia tras el alta", () => {
  it("ni el servidor puede reescribirlo", async () => {
    const id = await open(MEM, A);
    const r = await t.asService<{ author_kind: string }>(`update public.case_messages set author_kind = 'staff' where case_id = $1 returning author_kind`, [id]);
    expect(r.map((x) => x.author_kind)).toEqual(["client"]);
  });
});

describe("B2 y B3: traspaso al owner", () => {
  let cases: string[] = [];

  it("opened_by se fija al abrir con quien abre, y nadie lo cambia (ni el cliente ni el servidor)", async () => {
    cases = [await open(CM, C, "general"), await open(CM, C, "oss-registration"), await open(CM, C, "vat-returns")];
    const rows = (await t.db.query<{ o: string }>(`select opened_by as o from public.cases where id = any ($1::uuid[])`, [cases])).rows;
    expect(rows.map((r) => r.o)).toEqual([CM, CM, CM]);
    await expect(t.as(CM, "aal1", `update public.cases set opened_by = $2 where id = $1`, [cases[0], COWN])).rejects.toThrow(/permission denied/);
    const r = await t.asService<{ o: string }>(`update public.cases set opened_by = $2 where id = $1 returning opened_by as o`, [cases[0], COWN]);
    expect(r[0]!.o).toBe(CM);
    // Ni al insertar: el servidor que manda otro opened_by lo ve sustituido por client_id.
    const s = await t.asService<{ o: string }>(`insert into public.cases (client_id, entity_id, service_id, title, opened_by) values ($1, $2, 'general', 'Consulta general', $3) returning opened_by as o`, [COWN, C, CM]);
    expect(s[0]!.o).toBe(COWN);
    await t.db.query(`delete from public.cases where client_id = $1 and opened_by = $1`, [COWN]);
  });

  it("B3: «espera respuesta» se conserva tras el traspaso (el último mensaje del cliente anterior cuenta; el aviso no)", async () => {
    expect(await awaiting(cases[0]!)).toBe(true);
    expect((await t.as<{ ok: boolean }>(COWN, "aal1", `select public.team_remove_member($1, $2) as ok`, [C, CM]))[0]!.ok).toBe(true);
    const moved = (await t.db.query<{ c: string; o: string }>(`select client_id as c, opened_by as o from public.cases where id = any ($1::uuid[])`, [cases])).rows;
    expect(moved.every((r) => r.c === COWN && r.o === CM)).toBe(true);
    expect((await kinds(cases[0]!)).at(-1)).toBe("system");
    expect(await awaiting(cases[0]!)).toBe(true);
    await t.asService(`select public.admin_reply_case($1, $2, 'Respuesta')`, [cases[0], ADMIN]);
    expect(await awaiting(cases[0]!)).toBe(false);
  });

  it("B2: el owner que recibe 3 expedientes de hoy sigue pudiendo abrir sus 3 solicitudes del día", async () => {
    for (const s of ["general", "oss-registration", "vat-returns"]) expect(await open(COWN, C, s)).toMatch(/^[0-9a-f-]{36}$/);
    await expect(open(COWN, C, "oss-returns")).rejects.toThrow(/case_daily_limit/);
  });

  it("B2: quien abrió y salió sigue contando sus 3 altas del día en otra empresa", async () => {
    await expect(open(CM, D)).rejects.toThrow(/case_daily_limit/);
  });

  it("I-f: el panel encuentra por id a quien ABRIÓ un expediente traspasado (opened_by), no solo al cliente actual", async () => {
    const found = (await t.asService<{ id: string; client_id: string }>(`select id, client_id from public.admin_list_cases(null, $1, null, null, 200)`, [CM])).filter((r) => cases.includes(r.id));
    expect(found.map((r) => r.id).sort()).toEqual([...cases].sort());
    expect(found.every((r) => r.client_id === COWN)).toBe(true);
  });
});

describe("F1: el límite de mensajes por hora (D3) sigue el mismo criterio que author_kind", () => {
  // Personas nuevas: el límite cuenta los mensajes de la última hora de cada autor y el cupo diario de altas, por quien abre.
  const [EX, SC, CLI, PRO2] = [21, 22, 23, 24].map(U) as [string, string, string, string];
  let cEx: string;
  let cSc: string;
  let cCli: string;
  const burst = async (u: string, id: string, n: number, aal: "aal1" | "aal2") => {
    let ok = 0;
    let error = "";
    for (let i = 0; i < n; i++) {
      try {
        await say(u, id, `m${i}`, aal);
        ok++;
      } catch (e) {
        error = (e as Error).message;
        break;
      }
    }
    return { ok, error };
  };
  const bulk = (u: string, id: string, n: number) =>
    t.as(u, "aal2", `insert into public.case_messages (case_id, author_id, body) select $1, $2, repeat('x', 4000) from generate_series(1, $3) returning 1`, [id, u, n]);

  beforeAll(async () => {
    await t.users(EX, SC, CLI, PRO2);
    await t.db.query(
      `insert into public.staff (user_id, role, display_name, active) values ($1, 'support', 'Ex F1', false), ($2, 'support', 'Activo F1', true),
         ($3, 'professional', 'Prof F1', true)`,
      [EX, SC, PRO2],
    );
    for (const u of [EX, SC, CLI]) await member(A, u, "member");
    cEx = await open(EX, A);
    cSc = await open(SC, A);
    cCli = await open(CLI, A);
  });

  it("un staff INACTIVO que escribe como cliente se corta en un INSERT masivo y en el 20.º mensaje de la hora (el de la apertura cuenta)", async () => {
    await expect(bulk(EX, cEx, 500)).rejects.toThrow(/message_rate_limit/);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.case_messages where author_id = $1`, [EX])).n).toBe(1);
    const r = await burst(EX, cEx, 25, "aal2");
    expect(r.ok).toBe(19);
    expect(r.error).toMatch(/message_rate_limit/);
  });

  it("un staff ACTIVO no asignado que escribe como cliente se corta igual, también en un INSERT masivo", async () => {
    await expect(bulk(SC, cSc, 500)).rejects.toThrow(/message_rate_limit/);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.case_messages where author_id = $1`, [SC])).n).toBe(1);
    const r = await burst(SC, cSc, 25, "aal2");
    expect(r.ok).toBe(19);
    expect(r.error).toMatch(/message_rate_limit/);
  });

  it("el profesional asignado (con MFA) y admin_reply_case no se cortan", async () => {
    await t.db.query(`update public.cases set assigned_to = $2, status = 'in_progress' where id = $1`, [cCli, PRO2]);
    const r = await burst(PRO2, cCli, 30, "aal2");
    expect(r).toEqual({ ok: 30, error: "" });
    for (let i = 0; i < 25; i++) await t.asService(`select public.admin_reply_case($1, $2, $3)`, [cCli, ADMIN, `r${i}`]);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.case_messages where case_id = $1 and author_kind = 'staff'`, [cCli])).n).toBe(55);
  });
});

describe("I4: la reversión no deshace en silencio un traspaso", () => {
  it("se niega con un mensaje claro si hay avisos del sistema o expedientes traspasados", async () => {
    await expect(t.db.exec(readSql(path.join(rollbackDir, "20261207160000_services.down.sql")))).rejects.toThrow(/traspasad|aviso/i);
    await t.db.exec("rollback");
    expect((await t.one<{ n: number }>(`select count(*)::int as n from information_schema.columns where table_name = 'cases' and column_name = 'opened_by'`)).n).toBe(1);
  });
});
