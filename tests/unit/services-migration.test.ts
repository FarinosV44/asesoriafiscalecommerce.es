/**
 * Migración 20261207160000_services (D9): texto de expedientes y mensajes con el mismo criterio que la aplicación
 * (recortado, sin control ni bidi) y el tipo de correo `case_opened`, añadido sin pisar los que ya admitía el check.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const U = "d9000000-0000-4000-8000-000000000001";
let t: TestDb;
let E: string;
let C: string;

beforeAll(async () => {
  t = await createTestDb();
  await t.users(U);
  E = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Acme', 'DE') returning id`, [U])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [E, U]);
  C = (await t.one<{ id: string }>(`insert into public.cases (client_id, entity_id, service_id, title) values ($1, $2, 'oss', 'Alta OSS') returning id`, [U, E])).id;
}, 60_000);

const title = (v: string) => t.db.query(`insert into public.cases (client_id, entity_id, service_id, title) values ($1, $2, 'oss', $3)`, [U, E, v]);
const message = (v: string) => t.db.query(`insert into public.case_messages (case_id, author_id, body) values ($1, $2, $3)`, [C, U, v]);

describe("cases.title", () => {
  it("acepta el máximo y rechaza vacío, espacios en los extremos, exceso y saltos de línea", async () => {
    await expect(title("a".repeat(200))).resolves.toBeDefined();
    for (const bad of ["", "   ", " Alta", "Alta ", "a".repeat(201), "a" + " ".repeat(1_000_000), "Alta\nOSS", "Alta\tOSS", "Alta\u0007", "Alta‮OSS", "Alta‏OSS", "Alta OSS", "﻿Alta"]) {
      await expect(title(bad), JSON.stringify(bad.slice(0, 12))).rejects.toThrow(/cases_title_check/);
    }
  });
});

describe("case_messages.body", () => {
  it("acepta texto con saltos de línea, tabulaciones y emoji, y el máximo", async () => {
    await expect(message("Hola\nSegunda línea\n\tsangrada 🙂")).resolves.toBeDefined();
    await expect(message("a".repeat(10000))).resolves.toBeDefined();
    await expect(message("Hola\r\nmundo")).resolves.toBeDefined();
  });
  it("rechaza vacío, recortes pendientes, exceso, controles y bidi", async () => {
    for (const bad of ["", "  ", " hola", "hola ", "a".repeat(10001), "a" + " ".repeat(1_000_000), "ho\u0000la".replace("\u0000", "\u0001"), "ho\u001bla", "ho\u007fla", "ho\u0085la", "ho‪la", "ho⁦la", "ho‎la", "ho؜la", "ho﻿la"]) {
      await expect(message(bad), JSON.stringify(bad.slice(0, 12))).rejects.toThrow(/case_messages_body_check/);
    }
  });
  it("el cliente puede escribir con su sesión un texto válido y el check también lo frena", async () => {
    await t.as(U, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'Dato nuevo')`, [C, U]);
    await expect(t.as(U, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, E'mal\\u0001')`, [C, U])).rejects.toThrow(/case_messages_body_check/);
  });
});

describe("email_log.kind", () => {
  it("admite case_opened y conserva los tipos anteriores (también los de otras unidades)", async () => {
    const def = (await t.one<{ d: string }>(`select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'email_log_kind_check'`)).d;
    for (const k of ["case_opened", "welcome", "entity_invite", "service_payment_received", "deadline_reminder"]) expect(def).toContain(`'${k}'`);
    await t.asService(`select * from public.email_log_claim($1, 'case_opened', 'case_opened:x', null, null, 3, 5)`, [U]);
    await expect(t.asService(`select * from public.email_log_claim($1, 'otro_tipo', 'k', null, null, 3, 5)`, [U])).rejects.toThrow();
  });
});

describe("reversión", () => {
  it("el script de reversión deja los checks anteriores y quita case_opened", async () => {
    const db = await createTestDb();
    await db.users(U);
    await db.db.exec(readSql(path.join(rollbackDir, "20261207160000_services.down.sql")));
    const def = (await db.one<{ d: string }>(`select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'email_log_kind_check'`)).d;
    expect(def).not.toContain("case_opened");
    expect(def).toContain("entity_invite");
    const bt = (await db.one<{ d: string }>(`select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'case_messages_body_check'`)).d;
    expect(bt).not.toContain("btrim");
  }, 60_000);
});

describe("reversión de la ronda de seguridad (hallazgos 1 a 3), del traspaso al owner y de la re-auditoría (B1 a B3, I3)", () => {
  it("devuelve políticas, disparadores, columnas de cases y case_messages, índices, la ficha y la lista del panel y los límites a como estaban sin esta migración", async () => {
    const snapshot = async (db: TestDb) => ({
      policies: (await db.db.query(`select tablename, policyname, cmd, permissive, roles::text as roles, qual, with_check from pg_policies where tablename in ('cases', 'case_messages') order by 1, 2`)).rows,
      limit: (await db.one<{ s: string }>(`select replace(prosrc, chr(13), '') as s from pg_proc where proname = 'case_messages_client_limit'`)).s.trim(),
      triggers: (await db.db.query(`select tgrelid::regclass::text as t, tgname from pg_trigger where not tgisinternal and tgrelid in ('public.cases'::regclass, 'public.case_messages'::regclass, 'public.entity_members'::regclass) order by 1, 2`)).rows,
      columns: (await db.db.query(`select table_name, column_name from information_schema.columns where table_schema = 'public' and table_name in ('cases', 'case_messages') order by 1, 2`)).rows,
      indexes: (await db.db.query(`select indexname from pg_indexes where schemaname = 'public' and tablename = 'cases' order by 1`)).rows,
      dailyLimit: (await db.one<{ s: string }>(`select replace(prosrc, chr(13), '') as s from pg_proc where proname = 'cases_client_daily_limit'`)).s.trim(),
      list: (await db.one<{ s: string }>(`select replace(prosrc, chr(13), '') as s from pg_proc where proname = 'admin_list_cases'`)).s.trim(),
      detail: (await db.one<{ s: string }>(`select replace(prosrc, chr(13), '') as s from pg_proc where proname = 'admin_case_detail'`)).s.trim(),
      functions: (await db.db.query(`select proname from pg_proc where proname in ('client_service_catalog', 'is_eu27', 'cases_client_catalog', 'case_messages_client_length', 'case_messages_author_kind', 'entity_member_cases_to_owner', 'case_message_author_kind', 'cases_opened_by') order by 1`)).rows,
    });
    const before = await createTestDb({ migrate: false });
    for (const f of migrationFiles()) if (path.basename(f) !== "20261207160000_services.sql") await before.db.exec(readSql(f));
    const reverted = await createTestDb();
    await reverted.db.exec(readSql(path.join(rollbackDir, "20261207160000_services.down.sql")));
    const [a, b] = [await snapshot(before), await snapshot(reverted)];
    expect(b.functions).toEqual([]);
    expect(b).toEqual(a);
  }, 120_000);
});

describe("relleno de author_kind sobre filas previas", () => {
  it("un mensaje del cliente es `client`; uno de otro autor o que salió por correo (admin_reply_case, aunque el autor sea el propio cliente) es `staff`", async () => {
    const db = await createTestDb({ migrate: false });
    const d9 = migrationFiles().find((f) => f.endsWith("20261207160000_services.sql"))!;
    for (const f of migrationFiles()) if (f < d9) await db.db.exec(readSql(f));
    const [CLI, ADM] = ["d9000000-0000-4000-8000-0000000000a1", "d9000000-0000-4000-8000-0000000000a2"];
    await db.users(CLI, ADM);
    await db.db.query(`insert into public.staff (user_id, role, display_name, active) values ($1, 'admin', 'Adm', true)`, [ADM]);
    // Un administrador que además es cliente de su propio expediente: su respuesta desde el panel sale por correo (`pending`).
    const own = (await db.one<{ id: string }>(`insert into public.cases (client_id, service_id, title) values ($1, 'general', 'Propio') returning id`, [ADM])).id;
    const other = (await db.one<{ id: string }>(`insert into public.cases (client_id, service_id, title) values ($1, 'general', 'Otro') returning id`, [CLI])).id;
    await db.db.query(`insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'cliente')`, [other, CLI]);
    await db.db.query(`insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'equipo')`, [other, ADM]);
    await db.db.query(`insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'yo, como cliente')`, [own, ADM]);
    await db.asService(`select public.admin_reply_case($1, $2, 'yo, desde el panel')`, [own, ADM]);
    await db.db.exec(readSql(d9));
    const rows = (await db.db.query<{ body: string; k: string }>(`select body, author_kind as k from public.case_messages order by body`)).rows;
    expect(Object.fromEntries(rows.map((r) => [r.body, r.k]))).toEqual({
      cliente: "client",
      equipo: "staff",
      "yo, como cliente": "client",
      "yo, desde el panel": "staff",
    });
  }, 60_000);
});
