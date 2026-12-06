/**
 * Auditoría de seguridad de D5 (L3, I1, I2): `20261206210000_registrations_hardening.sql`.
 *  - L3: no se borra un registro al que apunta un documento probatorio o subido por ECC (el cliente no puede editarlo y el
 *    `on delete set null` de D1 lo reescribiría); el borrado en cascada de una empresa no pasa por ese disparador.
 *  - I1: OSS/IOSS solo con un Estado miembro de la UE; `EU` no es un país.
 *  - I2: identificador sin controles ni invisibles, texto libre sin controles de dirección, motivo y nombres recortados.
 * Los valores se escriben con String.fromCodePoint: ningún carácter invisible queda en el fichero.
 */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261206210000_registrations_hardening";
const OWNER = "c8000000-0000-4000-8000-000000000001";
const MEMBER = "c8000000-0000-4000-8000-000000000002";
const cp = (...n: number[]) => String.fromCodePoint(...n);
let t: TestDb;
let E: string;

const ins = (over: Record<string, unknown>, who: string = MEMBER) => {
  const row: Record<string, unknown> = { country: "DE", kind: "vat", ...over };
  const cols = Object.keys(row);
  return t.as(who, "aal1", `insert into public.country_registrations (entity_id, ${cols.join(", ")}) values ($1, ${cols.map((_, i) => `$${i + 2}`).join(", ")}) returning id`, [E, ...Object.values(row)]);
};

beforeAll(async () => {
  t = await createTestDb();
  await t.users(OWNER, MEMBER);
  await t.db.query(`update public.profiles set privacy_accepted_at = now(), privacy_policy_version = '2026-12-03'`);
  E = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Acme', 'DE') returning id`, [OWNER])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member')`, [E, OWNER, MEMBER]);
}, 60_000);

const doc = (registration: string, flags: { evidence?: boolean; staff?: boolean }) =>
  t.db.query(
    `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at, uploaded_by_staff, evidence, registration_id, country)
     values ($1, $2, 'Certificado', 'registration_certificate', 'application/pdf', 10, $3, now(), $4, $5, $6, 'FR')`,
    [E, `${E}/${randomUUID()}.pdf`, randomUUID().replace(/-/g, "").repeat(2), Boolean(flags.staff), Boolean(flags.evidence), registration],
  );
const newReg = async (country: string, kind = "vat") =>
  (await t.one<{ id: string }>(`insert into public.country_registrations (entity_id, country, kind) values ($1, $2, $3) returning id`, [E, country, kind])).id;

describe("L3: un registro con documentos probatorios o de ECC no se borra", () => {
  it("rechaza el borrado del cliente con un documento subido por ECC y con uno probatorio; el documento no se reescribe", async () => {
    const a = await newReg("FR");
    await doc(a, { staff: true });
    await expect(t.as(MEMBER, "aal1", `delete from public.country_registrations where id = $1`, [a])).rejects.toThrow(/registration_has_evidence_documents/);
    const b = await newReg("IT");
    await doc(b, { evidence: true });
    await expect(t.as(MEMBER, "aal1", `delete from public.country_registrations where id = $1`, [b])).rejects.toThrow(/registration_has_evidence_documents/);
    expect((await t.one<{ n: number }>(`select count(*)::int n from public.documents where registration_id = any($1::uuid[])`, [[a, b]])).n).toBe(2);
    expect((await t.one<{ n: number }>(`select count(*)::int n from public.country_registrations where id = any($1::uuid[])`, [[a, b]])).n).toBe(2);
  });
  it("también lo rechaza para quien no pasa por RLS (el disparador no depende del rol)", async () => {
    const a = await newReg("PL");
    await doc(a, { staff: true });
    await expect(t.db.query(`delete from public.country_registrations where id = $1`, [a])).rejects.toThrow(/registration_has_evidence_documents/);
  });
  it("un registro sin documentos, o con documentos del propio cliente sin prueba, se borra como antes", async () => {
    const a = await newReg("NL");
    expect((await t.as(MEMBER, "aal1", `delete from public.country_registrations where id = $1 returning id`, [a])).length).toBe(1);
    const b = await newReg("BE");
    await doc(b, {});
    expect((await t.as(MEMBER, "aal1", `delete from public.country_registrations where id = $1 returning id`, [b])).length).toBe(1);
    expect((await t.one<{ r: string | null }>(`select registration_id as r from public.documents where title = 'Certificado' and registration_id is null limit 1`)).r).toBeNull();
  });
});

describe("I1: OSS/IOSS solo en la UE y `EU` no es un país", () => {
  it("rechaza OSS/IOSS fuera de la UE y la pseudofila EU; admite OSS/IOSS en un Estado miembro y el resto de tipos fuera", async () => {
    for (const kind of ["oss_union", "oss_non_union", "ioss"]) await expect(ins({ country: "US", kind }), kind).rejects.toThrow(/reg_oss_eu_only/);
    await expect(ins({ country: "GB", kind: "ioss" })).rejects.toThrow(/reg_oss_eu_only/);
    await expect(ins({ country: "EU", kind: "vat" })).rejects.toThrow(/reg_country_not_pseudo/);
    await expect(ins({ country: "EU", kind: "oss_union" })).rejects.toThrow(/reg_(country_not_pseudo|oss_eu_only)/);
    await expect(ins({ country: "IE", kind: "oss_union" })).resolves.toHaveLength(1);
    await expect(ins({ country: "FR", kind: "ioss" })).resolves.toHaveLength(1);
    await expect(ins({ country: "US", kind: "eori" })).resolves.toHaveLength(1);
  });
});

describe("I2: texto recortado y sin caracteres que falsean lo que se lee", () => {
  it("identificador: sin controles, bidi ni invisibles, ni espacios en los extremos", async () => {
    for (const bad of [`ES${cp(0x202e)}B1${cp(0x202c)}`, "A\nB", "A\u0007B", `A${cp(0x200b)}B`, `A${cp(0x2066)}B`, `A${cp(0xe0041)}B`, " B12345678", "B12345678 ", " "]) {
      await expect(ins({ country: "SE", identifier: bad }), JSON.stringify(bad)).rejects.toThrow(/reg_identifier_plain/);
    }
    await expect(ins({ country: "SE", identifier: "SE556677889901" })).resolves.toHaveLength(1);
    await expect(ins({ country: "DK", identifier: "DK 12 34 56 78" })).resolves.toHaveLength(1);
  });
  it("motivo de «no necesario» y notas: sin controles de dirección; el motivo, recortado y sin controles; las notas admiten saltos de línea", async () => {
    await expect(ins({ country: "AT", status: "not_required", not_required_reason: `x${cp(0x202e)}y` })).rejects.toThrow(/reg_free_text_no_bidi/);
    await expect(ins({ country: "AT", status: "not_required", not_required_reason: " " })).rejects.toThrow(/reg_free_text_no_bidi/);
    await expect(ins({ country: "AT", status: "not_required", not_required_reason: "x\ny" })).rejects.toThrow(/reg_free_text_no_bidi/);
    await expect(ins({ country: "AT", status: "not_required", not_required_reason: " motivo" })).rejects.toThrow(/reg_free_text_no_bidi/);
    for (const bad of [`a${cp(0x202e)}b`, `a${cp(0x2067)}b`, `a${cp(0x200f)}b`, `a${cp(0x061c)}b`]) await expect(ins({ country: "CZ", notes: bad }), JSON.stringify(bad)).rejects.toThrow(/reg_free_text_no_bidi/);
    await expect(ins({ country: "AT", status: "not_required", not_required_reason: "Vende solo a empresas" })).resolves.toHaveLength(1);
    await expect(ins({ country: "CZ", notes: "Primera línea\nSegunda línea, con acentos: ñ, é, ü" })).resolves.toHaveLength(1);
  });
  it("nombres de gestor y representante: sin espacios en los extremos", async () => {
    await expect(ins({ country: "PT", managed_by: "third_party", managed_by_name: " Gestoría SL" })).rejects.toThrow(/reg_names_trimmed/);
    await expect(ins({ country: "PT", representative: "third_party", representative_name: "Rep SL " })).rejects.toThrow(/reg_names_trimmed/);
    await expect(ins({ country: "PT", managed_by: "third_party", managed_by_name: "Gestoría SL" })).resolves.toHaveLength(1);
  });
  it("las constraints valen también para UPDATE", async () => {
    const id = await newReg("HU");
    await expect(t.as(MEMBER, "aal1", `update public.country_registrations set identifier = $2 where id = $1`, [id, `a${cp(0x202e)}b`])).rejects.toThrow(/reg_identifier_plain/);
  });
});

describe("la migración y su reversión", () => {
  it("se aplica sobre datos previos válidos, se revierte (idempotente) y se vuelve a aplicar", async () => {
    const r = await createTestDb({ migrate: false });
    const file = migrationFiles().find((f) => f.endsWith(`${MIGRATION}.sql`))!;
    for (const f of migrationFiles().filter((f) => path.basename(f) < `${MIGRATION}.sql`)) await r.db.exec(readSql(f));
    await r.users(OWNER);
    const eid = (await r.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Previa', 'DE') returning id`, [OWNER])).id;
    const rid = (await r.one<{ id: string }>(`insert into public.country_registrations (entity_id, country, kind, identifier) values ($1, 'FR', 'vat', 'FR123') returning id`, [eid])).id;
    await r.db.exec(readSql(file));
    await expect(r.db.query(`insert into public.country_registrations (entity_id, country, kind) values ($1, 'US', 'ioss')`, [eid])).rejects.toThrow(/reg_oss_eu_only/);
    await r.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    await r.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    await expect(r.db.query(`insert into public.country_registrations (entity_id, country, kind) values ($1, 'US', 'ioss')`, [eid])).resolves.toBeDefined();
    await r.db.query(`delete from public.country_registrations where country = 'US'`);
    await r.db.exec(readSql(file));
    expect((await r.one<{ n: number }>(`select count(*)::int n from public.country_registrations where id = $1`, [rid])).n).toBe(1);
  }, 120_000);

  it("el borrado en cascada de una empresa no pasa por el disparador de L3 (documents.entity_id es RESTRICT y es quien lo gobierna)", async () => {
    const e2 = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Cascada', 'DE') returning id`, [OWNER])).id;
    const reg = (await t.one<{ id: string }>(`insert into public.country_registrations (entity_id, country, kind) values ($1, 'ES', 'vat') returning id`, [e2])).id;
    await t.db.query(`delete from public.entities where id = $1`, [e2]);
    expect((await t.one<{ n: number }>(`select count(*)::int n from public.country_registrations where id = $1`, [reg])).n).toBe(0);
  });

  it("va después de las demás", () => {
    const names = migrationFiles().map((f) => path.basename(f));
    expect(names.indexOf(`${MIGRATION}.sql`)).toBeGreaterThan(names.indexOf("20261206150000_text_caps.sql"));
  });
});
