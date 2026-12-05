/**
 * F1 de la auditoría de EPR y GPSR: los topes de longitud de texto de la base se aplican al texto SIN recortar y el texto ya
 * viene recortado. `check (length(btrim(x)) between 1 and 160)` deja guardar «a» seguido de megabytes de espacios, que luego
 * viajan en cada lectura (amplificación de lectura). La migración `20261206150000_text_caps.sql` corrige el mismo patrón en D1
 * (entities.legal_name, custom_deadlines.title, documents.title); products.name va corregido en su propia migración.
 */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261206150000_text_caps";
const OWNER = "c7000000-0000-4000-8000-000000000001";
let t: TestDb;
let E: string;

const constraintDef = async (table: string, col: string) =>
  (await t.one<{ def: string }>(
    `select string_agg(pg_get_constraintdef(c.oid), ' | ') as def from pg_constraint c where c.conrelid = $1::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) ~ $2`,
    [`public.${table}`, `\\m${col}\\M`],
  )).def;

beforeAll(async () => {
  t = await createTestDb();
  await t.users(OWNER);
  E = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Acme', 'DE') returning id`, [OWNER])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [E, OWNER]);
}, 60_000);

const insertDoc = (title: string) =>
  t.db.query(
    `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at, uploaded_by)
     values ($1, $2, $3, 'registration_certificate', 'application/pdf', 10, $4, now(), $5)`,
    [E, `${E}/${randomUUID()}.pdf`, title, randomUUID().replace(/-/g, "").repeat(2), OWNER],
  );
const insertDeadline = (title: string) => t.db.query(`insert into public.custom_deadlines (entity_id, due_on, title) values ($1, '2026-12-31', $2)`, [E, title]);
const insertEntity = (name: string) => t.db.query(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, $2, 'DE')`, [OWNER, name]);

describe("topes de texto sin recortar", () => {
  const cases: [string, number, (s: string) => Promise<unknown>][] = [
    ["entities.legal_name", 160, insertEntity],
    ["custom_deadlines.title", 120, insertDeadline],
    ["documents.title", 160, insertDoc],
  ];
  for (const [label, max, insert] of cases) {
    it(`${label}: acepta el máximo, rechaza espacios en los extremos y rechaza el exceso aunque sea de espacios`, async () => {
      await expect(insert("a".repeat(max))).resolves.toBeDefined();
      await expect(insert("Bien")).resolves.toBeDefined();
      await expect(insert("a".repeat(max + 1))).rejects.toThrow(/_check/);
      await expect(insert(" Bien")).rejects.toThrow(/_check/);
      await expect(insert("Bien ")).rejects.toThrow(/_check/);
      await expect(insert("   ")).rejects.toThrow(/_check/);
      await expect(insert("")).rejects.toThrow(/_check/);
      await expect(insert("a" + " ".repeat(max))).rejects.toThrow(/_check/);
      await expect(insert("a" + " ".repeat(1_000_000))).rejects.toThrow(/_check/);
    });
  }

  it("la definición de cada check usa la longitud del texto completo y la igualdad con su recorte", async () => {
    for (const [table, col, max] of [["entities", "legal_name", 160], ["custom_deadlines", "title", 120], ["documents", "title", 160], ["products", "name", 160]] as const) {
      const def = await constraintDef(table, col);
      expect(def, `${table}.${col}`).toMatch(new RegExp(`length\\(${col}\\) >= 1\\) AND \\(length\\(${col}\\) <= ${max}\\)|length\\(${col}\\) >= 1 AND length\\(${col}\\) <= ${max}`));
      expect(def, `${table}.${col}`).toMatch(new RegExp(`${col} = btrim\\(${col}\\)`));
      expect(def, `${table}.${col}`).not.toMatch(new RegExp(`length\\(btrim\\(${col}\\)\\)`));
    }
  });

  it("create_entity sigue recortando lo que recibe y deja guardar el nombre con espacios alrededor", async () => {
    await t.db.query(`update public.profiles set privacy_accepted_at = now() where id = $1`, [OWNER]);
    const id = (await t.as<{ id: string }>(OWNER, "aal1", `select public.create_entity('  Con espacios SL  ', 'DE', null) as id`))[0].id;
    expect((await t.one<{ legal_name: string }>(`select legal_name from public.entities where id = $1`, [id])).legal_name).toBe("Con espacios SL");
  });

  it("el cliente autenticado no guarda un nombre de empresa con espacios de más al editarlo", async () => {
    await expect(t.as(OWNER, "aal2", `update public.entities set legal_name = $2 where id = $1`, [E, "a" + " ".repeat(5000)])).rejects.toThrow(/entities_legal_name_check/);
    await expect(t.as(OWNER, "aal2", `update public.entities set legal_name = $2 where id = $1`, [E, " Acme "])).rejects.toThrow(/entities_legal_name_check/);
    expect((await t.as(OWNER, "aal2", `update public.entities set legal_name = 'Acme Europe GmbH' where id = $1 returning id`, [E])).length).toBe(1);
  });
});

describe("la migración sanea datos previos y se revierte", () => {
  it("recorta lo que ya hubiera con espacios y se puede revertir y volver a aplicar", async () => {
    const r = await createTestDb({ migrate: false });
    const files = migrationFiles().filter((f) => path.basename(f) < `${MIGRATION}.sql`);
    for (const f of files) await r.db.exec(readSql(f));
    await r.users(OWNER);
    const eid = (await r.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, '  Antes de la migración  ', 'DE') returning id`, [OWNER])).id;
    await r.db.query(`insert into public.custom_deadlines (entity_id, due_on, title) values ($1, '2026-12-31', ' Plazo ')`, [eid]);
    await r.db.query(
      `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at, uploaded_by_staff)
       values ($1, $2, ' Doc ', 'engagement_letter', 'application/pdf', 10, $3, now(), true)`,
      [eid, `${eid}/${randomUUID()}.pdf`, "d".repeat(64)],
    );
    await r.db.exec(readSql(path.join(migrationFiles().find((f) => f.endsWith(`${MIGRATION}.sql`))!)));
    expect((await r.one<{ legal_name: string }>(`select legal_name from public.entities where id = $1`, [eid])).legal_name).toBe("Antes de la migración");
    expect((await r.one<{ title: string }>(`select title from public.custom_deadlines where entity_id = $1`, [eid])).title).toBe("Plazo");
    expect((await r.one<{ title: string }>(`select title from public.documents where entity_id = $1`, [eid])).title).toBe("Doc");
    // Reversión: vuelve el check anterior (con espacios de más permitidos) y es idempotente.
    await r.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    await r.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    await r.db.query(`update public.entities set legal_name = ' Con espacios ' where id = $1`, [eid]);
    await r.db.exec(readSql(path.join(migrationFiles().find((f) => f.endsWith(`${MIGRATION}.sql`))!)));
    expect((await r.one<{ legal_name: string }>(`select legal_name from public.entities where id = $1`, [eid])).legal_name).toBe("Con espacios");
  }, 120_000);

  it("va después de las demás y tiene su reversión", () => {
    const names = migrationFiles().map((f) => path.basename(f));
    expect(names.indexOf(`${MIGRATION}.sql`)).toBeGreaterThan(names.indexOf("20261206140000_products.sql"));
  });
});
