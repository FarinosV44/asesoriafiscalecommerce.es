/**
 * Auditoría de seguridad de D5 (L3, I1, I2): `20261206165000_registrations_hardening.sql`.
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
import { BIDI_RANGES, CONTROL_EXCEPT_LINE_BREAKS, FORBIDDEN_RANGES, validateRegistration } from "@/lib/app/registration-input";

const MIGRATION = "20261206165000_registrations_hardening";
const OWNER = "c8000000-0000-4000-8000-000000000001";
const MEMBER = "c8000000-0000-4000-8000-000000000002";
const ADMIN = "c8000000-0000-4000-8000-000000000003";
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
  await t.users(OWNER, MEMBER, ADMIN);
  await t.db.query(`update public.profiles set privacy_accepted_at = now(), privacy_policy_version = '2026-12-03'`);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin')`, [ADMIN]);
  await t.db.query(`update public.provider_capabilities set confirmed = true, insurance_confirmed_at = now(), confirmed_by = $1`, [ADMIN]);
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

  it("va después de las de D1 y de la de planes y antes de `terms`, que debe seguir siendo la última (terms-migration.test.ts)", () => {
    const names = migrationFiles().map((f) => path.basename(f));
    expect(names.indexOf(`${MIGRATION}.sql`)).toBeGreaterThan(names.indexOf("20261206160000_admin_planes.sql"));
    expect(names.indexOf(`${MIGRATION}.sql`)).toBeLessThan(names.indexOf("20261206170000_terms.sql"));
  });
});

// ── L3, segunda ronda: la comprobación ve TODOS los documentos, no los que RLS deja ver a quien borra ──────────────────────────
describe("L3: el disparador es SECURITY DEFINER (el miembro no ve los documentos de encargo ni los reservados)", () => {
  let ref = 7000;
  const anyDoc = (registration: string, o: { category: string; engagement?: string | null }) =>
    t.db.query(
      `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at, uploaded_by_staff, evidence, retain_until, registration_id, engagement_id, country)
       values ($1, $2, 'Doc', $3, 'application/pdf', 10, $4, now(), true, true, current_date + 3650, $5, $6, 'ES')`,
      [E, `${E}/${randomUUID()}.pdf`, o.category, randomUUID().replace(/-/g, "").repeat(2), registration, o.engagement ?? null],
    );
  const activeEngagement = async (scopes: string[]) => {
    const id = (await t.one<{ id: string }>(
      `insert into public.engagements (entity_id, reference, status, scopes, mode, conflict_checked_at, kyc_completed_at, engagement_letter_signed_at, accepted_at, accepted_by, includes_app)
       values ($1, $4, 'accepted', $2, 'direct', now(), now(), now(), now(), $3, true) returning id`,
      [E, scopes, ADMIN, `ECC-E-2026-${++ref}`],
    )).id;
    await t.db.query(`update public.engagements set mandate_signed_at = now() where id = $1`, [id]);
    await t.db.query(`update public.engagements set status = 'active' where id = $1`, [id]);
    return id;
  };
  const linked = async (registration: string) => (await t.one<{ n: number }>(`select count(*)::int n from public.documents where registration_id = $1`, [registration])).n;

  it("la función está definida con SECURITY DEFINER y search_path vacío", async () => {
    const f = await t.one<{ secdef: boolean; cfg: string[] | null }>(`select prosecdef as secdef, proconfig as cfg from pg_proc where oid = 'app_private.registration_evidence_hold()'::regprocedure`);
    expect(f.secdef).toBe(true);
    expect(f.cfg).toContain('search_path=""');
  });

  it("tras admin_registrations_hand_back un miembro NO borra el registro: el documento del encargo, que él no ve, sigue enlazado", async () => {
    const eng = await activeEngagement(["fiscal-representation", "vat-returns"]);
    const [{ id: r }] = await t.asService<{ id: string }>(`insert into public.country_registrations (entity_id, country, kind, representative, engagement_id) values ($1, 'ES', 'vat', 'ecc', $2) returning id`, [E, eng]);
    await anyDoc(r, { category: "filing_receipt", engagement: eng });
    expect(await t.asService(`select public.admin_registrations_hand_back($1, 'a@x.test', $2) as n`, [ADMIN, eng])).toEqual([{ n: 1 }]);
    expect(await t.one(`select managed_by, representative, engagement_id from public.country_registrations where id = $1`, [r])).toEqual({ managed_by: "client", representative: "none", engagement_id: null });
    expect(await t.as(MEMBER, "aal1", `select id from public.documents where registration_id = $1`, [r])).toEqual([]); // RLS se lo oculta
    await expect(t.as(MEMBER, "aal1", `delete from public.country_registrations where id = $1`, [r])).rejects.toThrow(/registration_has_evidence_documents/);
    expect(await linked(r)).toBe(1);
  });

  it("un documento reservado del personal sin encargo (mandate, engagement_letter, payment_receipt) tampoco deja borrar al miembro", async () => {
    const countries: Record<string, string> = { mandate: "BG", engagement_letter: "HR", payment_receipt: "CY" };
    for (const category of Object.keys(countries)) {
      const r = await newReg(countries[category]!);
      await anyDoc(r, { category });
      expect(await t.as(MEMBER, "aal1", `select id from public.documents where registration_id = $1`, [r]), category).toEqual([]);
      await expect(t.as(MEMBER, "aal1", `delete from public.country_registrations where id = $1`, [r]), category).rejects.toThrow(/registration_has_evidence_documents/);
      expect(await linked(r), category).toBe(1);
    }
  });

  it("los registros normales se siguen borrando (sin documentos y con un documento propio del cliente sin prueba)", async () => {
    const a = await newReg("MT");
    expect((await t.as(MEMBER, "aal1", `delete from public.country_registrations where id = $1 returning id`, [a])).length).toBe(1);
    const b = await newReg("LU");
    await doc(b, {});
    expect((await t.as(MEMBER, "aal1", `delete from public.country_registrations where id = $1 returning id`, [b])).length).toBe(1);
  });
});

// ── I2, paridad: la validación de la aplicación y las constraints de la base de datos aceptan y rechazan lo mismo ─────────────────
describe("paridad aplicación y base de datos, un carácter por rango", () => {
  const rangeEnds = (ranges: ReadonlyArray<readonly [number, number]>) => ranges.flatMap(([a, b]) => [a - 1, a, Math.floor((a + b) / 2), b, b + 1]).filter((c) => c >= 0x01 && c <= 0x10ffff && !(c >= 0xd800 && c <= 0xdfff));
  const sample = [...new Set([...rangeEnds(FORBIDDEN_RANGES), ...rangeEnds(BIDI_RANGES), ...rangeEnds(CONTROL_EXCEPT_LINE_BREAKS.filter(([a]) => a > 0)), 0x09, 0x0a, 0x0d, 0x20, 0xa0, 0x200c, 0x200d, 0x41, 0xf1, 0x4e2d, 0x1f600])].sort((x, y) => x - y);
  let P: string; // fila con la que se prueban los UPDATE (superusuario: lo que se comprueba son las constraints)

  const base = { country: "DE", kind: "vat", stream: "", identifier: "", status: "planned", notRequiredReason: "", requestedOn: "", grantedOn: "", validUntil: "", deregisteredOn: "", managedBy: "client", managedByName: "", representative: "none", representativeName: "", notes: "" };
  const appRejects = (field: string, value: string, over: Record<string, string> = {}) => !validateRegistration({ ...base, ...over, [field]: value }).ok;
  const dbRejects = async (sql: string, value: string) => {
    try {
      await t.db.query(sql, [P, value]);
      return false;
    } catch (e) {
      expect((e as Error).message).toMatch(/violates check constraint/);
      return true;
    }
  };
  const FIELDS: Array<{ name: string; over: Record<string, string>; sql: string }> = [
    { name: "identifier", over: {}, sql: `update public.country_registrations set identifier = $2 where id = $1` },
    { name: "notRequiredReason", over: { status: "not_required" }, sql: `update public.country_registrations set status = 'not_required', not_required_reason = $2 where id = $1` },
    { name: "notes", over: {}, sql: `update public.country_registrations set notes = $2 where id = $1` },
    { name: "managedByName", over: { managedBy: "third_party" }, sql: `update public.country_registrations set managed_by = 'third_party', managed_by_name = $2 where id = $1` },
    { name: "representativeName", over: { representative: "third_party" }, sql: `update public.country_registrations set representative = 'third_party', representative_name = $2 where id = $1` },
  ];

  it("la muestra cubre cada rango por los dos extremos y por dentro, incluidos los cinco caracteres que faltaban en la aplicación", () => {
    expect(sample.length).toBeGreaterThan(100);
    for (const c of [0x34f, 0x115f, 0x1160, 0x17b4, 0x17b5, 0x1bca0, 0x1d173, 0xe0000]) expect(sample).toContain(c);
  });

  for (const f of FIELDS) {
    it(`${f.name}: para cada carácter de la muestra la aplicación y la base de datos rechazan o aceptan lo mismo`, async () => {
      P = (await t.one<{ id: string }>(`insert into public.country_registrations (entity_id, country, kind) values ($1, 'AT', 'eori') returning id`, [E])).id;
      const mismatches: string[] = [];
      for (const c of sample) {
        const value = `A${String.fromCodePoint(c)}B`;
        const app = appRejects(f.name, value, f.over);
        const db = await dbRejects(f.sql, value);
        if (app !== db) mismatches.push(`U+${c.toString(16).toUpperCase().padStart(4, "0")}: app ${app ? "rechaza" : "acepta"}, base de datos ${db ? "rechaza" : "acepta"}`);
      }
      expect(mismatches).toEqual([]);
      await t.db.query(`delete from public.country_registrations where id = $1`, [P]);
    }, 120_000);
  }
});
