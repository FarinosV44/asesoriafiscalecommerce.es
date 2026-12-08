/**
 * Migración de dominio (supabase/migrations/*_app_domain.sql, unidad D1) sobre PGlite: privilegios efectivos, límites
 * legales en check y disparadores, topes duros y por plan (también en INSERT de muchas filas), importación atómica del CSV,
 * funciones del backoffice auditadas, purgas solo de service_role y reversión (aplicar, revertir, comparar con los
 * cimientos y volver a aplicar).
 */
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, migrationFiles, migrationsDir, readSql, rollbackDir, root, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261203230000_app_domain";
const DOMAIN_TABLES = [
  "country_registrations", "custom_deadlines", "deadline_alert_prefs", "deadline_marks", "documents", "engagements",
  "entities", "entity_members", "oss_sales", "provider_capabilities", "sales_imports", "service_payments",
];
/** Lo que authenticated puede ejecutar de lo que crea esta migración. */
const CLIENT_FUNCTIONS = [
  "app_private.can_edit_entity", "app_private.is_reserved_provider_name", "app_private.my_accessible_entity_ids",
  "app_private.my_entity_ids", "public.create_entity", "public.delete_entity", "public.entity_contacts", "public.open_client_case",
];
/** Las usan solo otras funciones SECURITY DEFINER: nadie las ejecuta directamente (salvo el propietario). */
const INTERNAL_FUNCTIONS = [
  "app_private.can_access_entity", "app_private.can_manage_entity", "app_private.entity_role",
];
/** Solo servidor: service_role y nadie más. */
const SERVICE_FUNCTIONS = [
  "public.admin_engagement_create", "public.admin_engagement_transition", "public.admin_engagement_update",
  "public.admin_set_provider_capability", "public.engagements_purge", "public.sales_import_commit", "public.service_payments_purge",
  "public.admin_registrations_hand_back", "public.admin_document_retention_set",
];

const U = "e0000000-0000-4000-8000-000000000001"; // propietario
const W = "e0000000-0000-4000-8000-000000000002"; // otro usuario
const ADMIN = "e0000000-0000-4000-8000-000000000003";
const PRO = "e0000000-0000-4000-8000-000000000004";

async function seedOwner(t: TestDb, owner = U, country = "DE"): Promise<string> {
  const id = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Empresa', $2) returning id`, [owner, country])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [id, owner]);
  return id;
}

/** Encargo aceptado (requisitos cumplidos), listo para activar. */
let refSeq = 1000;
async function acceptedEngagement(t: TestDb, entity: string, scopes: string[]): Promise<string> {
  return (await t.one<{ id: string }>(
    `insert into public.engagements (entity_id, reference, status, scopes, mode, conflict_checked_at, kyc_completed_at, engagement_letter_signed_at, accepted_at, accepted_by, includes_app)
     values ($1, $4, 'accepted', $2, 'direct', now(), now(), now(), now(), $3, true) returning id`,
    [entity, scopes, ADMIN, `ECC-E-2026-${++refSeq}`],
  )).id;
}

describe("estructura y privilegios", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = (await createTestDb()).db;
  }, 60_000);

  it("la migración va después de los cimientos y tiene su reversión", () => {
    const names = migrationFiles().map((f) => path.basename(f));
    expect(names.slice(0, 2)).toEqual(["20261203220000_foundations.sql", `${MIGRATION}.sql`]);
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop table/);
  });

  it("todas las tablas nuevas tienen RLS y la política restrictiva mfa_required (mfa_ok y not_anonymous)", async () => {
    const rows = (await db.query<{ t: string; rls: boolean; qual: string | null }>(
      `select c.relname as t, c.relrowsecurity as rls, p.qual
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
         left join pg_policies p on p.schemaname = 'public' and p.tablename = c.relname and p.policyname = 'mfa_required' and p.permissive = 'RESTRICTIVE'
        where n.nspname = 'public' and c.relname = any ($1) order by 1`,
      [DOMAIN_TABLES],
    )).rows;
    expect(rows.map((r) => r.t)).toEqual(DOMAIN_TABLES);
    for (const r of rows) {
      expect(r.rls, r.t).toBe(true);
      expect(r.qual, r.t).toMatch(/mfa_ok\(\).*not_anonymous\(\)/s);
    }
    const storage = (await db.query<{ policyname: string; permissive: string; cmd: string }>(
      `select policyname, permissive, cmd from pg_policies where schemaname = 'storage' and tablename = 'objects' order by 1`,
    )).rows;
    // D8 (20261207190000_documents_client.sql, H3) retira la política permisiva de lectura entity_documents_select: el cliente no tiene
    // INSERT, DELETE ni SELECT en el bucket (el servidor escribe y firma las descargas con la clave de servicio; ver
    // documents-client-migration.test.ts). Quedan solo las restrictivas.
    expect(storage).toEqual([
      { policyname: "entity_documents_mfa_required", permissive: "RESTRICTIVE", cmd: "ALL" },
      { policyname: "entity_documents_no_anon_select", permissive: "RESTRICTIVE", cmd: "SELECT" },
      { policyname: "entity_documents_no_client_delete", permissive: "RESTRICTIVE", cmd: "DELETE" },
      { policyname: "entity_documents_no_client_insert", permissive: "RESTRICTIVE", cmd: "INSERT" },
      { policyname: "entity_documents_no_client_update", permissive: "RESTRICTIVE", cmd: "UPDATE" },
      { policyname: "entity_documents_select_guard", permissive: "RESTRICTIVE", cmd: "SELECT" },
    ]);
  });

  it("ninguna política de cliente usa is_admin() ni da acceso al personal por su rol", async () => {
    const r = await db.query<{ n: number }>(`select count(*)::int as n from pg_policies where coalesce(qual, '') || coalesce(with_check, '') ~ 'is_admin|staff_role'`);
    expect(r.rows[0].n).toBe(0);
  });

  it("privilegios EFECTIVOS de las funciones nuevas (has_function_privilege)", async () => {
    const rows = (await db.query<{ fn: string; auth: boolean; anon: boolean; svc: boolean; definer: boolean; cfg: string[] | null }>(
      `select n.nspname || '.' || p.proname as fn, has_function_privilege('authenticated', p.oid, 'execute') as auth,
              has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('service_role', p.oid, 'execute') as svc,
              p.prosecdef as definer, p.proconfig as cfg
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname || '.' || p.proname = any ($1)`,
      [[...CLIENT_FUNCTIONS, ...SERVICE_FUNCTIONS, ...INTERNAL_FUNCTIONS]],
    )).rows;
    expect(rows.map((r) => r.fn).sort()).toEqual([...CLIENT_FUNCTIONS, ...SERVICE_FUNCTIONS, ...INTERNAL_FUNCTIONS].sort());
    for (const r of rows) {
      expect(r.anon, `${r.fn} anon`).toBe(false);
      expect(r.cfg?.some((c) => c.startsWith("search_path=")), `${r.fn} search_path`).toBe(true);
      if (SERVICE_FUNCTIONS.includes(r.fn)) {
        expect(r.auth, `${r.fn} authenticated`).toBe(false);
        expect(r.svc, `${r.fn} service_role`).toBe(true);
        expect(r.definer, `${r.fn} definer`).toBe(true);
      } else if (INTERNAL_FUNCTIONS.includes(r.fn)) {
        expect(r.auth, `${r.fn} authenticated`).toBe(false);
        expect(r.svc, `${r.fn} service_role`).toBe(false);
      } else {
        expect(r.auth, `${r.fn} authenticated`).toBe(true);
      }
    }
    // La firma antigua de open_client_case ya no existe.
    expect((await db.query(`select 1 from pg_proc where proname = 'open_client_case' and pronargs = 3`)).rows).toEqual([]);
  });

  it("privilegios de columna: lo reservado al servidor no se concede al cliente", async () => {
    const cols: [string, string, string, boolean][] = [
      ["entities", "legal_name", "update", true],
      ["entities", "compliance_profile", "update", true],
      ["entities", "country_of_establishment", "update", false],
      ["entities", "billing_owner_id", "update", false],
      ["entities", "legal_name", "insert", false],
      ["country_registrations", "managed_by", "insert", true],
      ["country_registrations", "engagement_id", "insert", false],
      ["country_registrations", "engagement_id", "update", false],
      ["country_registrations", "created_by", "insert", false],
      ["country_registrations", "entity_id", "update", false],
      ["deadline_marks", "marked_by_staff", "insert", false],
      ["deadline_marks", "marked_by", "insert", false],
      ["oss_sales", "source", "insert", false],
      ["oss_sales", "import_id", "insert", false],
      ["oss_sales", "entity_id", "update", false],
      ["documents", "title", "update", true],
      ["documents", "evidence", "update", false],
      ["documents", "uploaded_by_staff", "update", false],
      ["documents", "retain_until", "update", false],
      ["documents", "storage_path", "insert", false],
      ["service_payments", "amount_cents", "select", true],
      ["service_payments", "stripe_checkout_session_id", "select", false],
      ["service_payments", "stripe_payment_intent_id", "select", false],
      ["service_payments", "status", "update", false],
      ["engagements", "status", "update", false],
      ["provider_capabilities", "confirmed", "select", false],
      ["cases", "entity_id", "insert", true],
      ["cases", "engagement_id", "insert", false],
      ["deadline_alert_prefs", "user_id", "update", false],
    ];
    for (const [table, col, priv, expected] of cols) {
      const r = await db.query<{ ok: boolean }>(`select has_column_privilege('authenticated', $1, $2, $3) as ok`, [`public.${table}`, col, priv]);
      expect(r.rows[0].ok, `${table}.${col} ${priv}`).toBe(expected);
    }
    for (const table of DOMAIN_TABLES) {
      const r = await db.query<{ ok: boolean }>(
        `select has_table_privilege('anon', $1, 'select') or has_table_privilege('anon', $1, 'insert') or has_table_privilege('anon', $1, 'update') or has_table_privilege('anon', $1, 'delete') as ok`,
        [`public.${table}`],
      );
      expect(r.rows[0].ok, table).toBe(false);
    }
    // Encargos y capacidades: ni el servidor los escribe directamente (solo con funciones auditadas).
    for (const table of ["engagements", "provider_capabilities"]) {
      const r = await db.query<{ ok: boolean }>(`select has_table_privilege('service_role', $1, 'insert') or has_table_privilege('service_role', $1, 'update') or has_table_privilege('service_role', $1, 'delete') as ok`, [`public.${table}`]);
      expect(r.rows[0].ok, table).toBe(false);
    }
  });

  it("no referencia objetos de U7 (plan_config, user_plan_overrides, billing_config…) fuera de los comentarios", () => {
    const code = readSql(path.join(migrationsDir, `${MIGRATION}.sql`)).replace(/--.*$/gm, "");
    expect(code).not.toMatch(/plan_config|user_plan_overrides|billing_config|account_limits|account_plan|entity_entitlements/);
  });

  it("bucket privado de 10 MB con PDF, JPEG, PNG y WebP; capacidades sembradas sin confirmar", async () => {
    expect((await db.query(`select id, public, file_size_limit::int as size, allowed_mime_types as mimes from storage.buckets`)).rows).toEqual([
      { id: "entity-documents", public: false, size: 10485760, mimes: ["application/pdf", "image/jpeg", "image/png", "image/webp"] },
    ]);
    expect((await db.query(`select capability, confirmed from public.provider_capabilities order by 1`)).rows).toEqual([
      { capability: "epr_authorised_rep_es", confirmed: false },
      { capability: "fiscal_rep_es", confirmed: false },
      { capability: "gpsr_responsible_person", confirmed: false },
    ]);
  });
});

describe("límites legales (check y disparadores; valen también para el servidor)", () => {
  let t: TestDb;
  let E: string;
  let ENG: string;
  const reg = (cols: string, vals: string, params: unknown[] = []) =>
    t.asService(`insert into public.country_registrations (entity_id, ${cols}) values ($1, ${vals}) returning id`, [E, ...params]);

  beforeAll(async () => {
    t = await createTestDb();
    await t.users(U, W, ADMIN, PRO);
    await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin'), ($2, 'professional', 'Pro')`, [ADMIN, PRO]);
    E = await seedOwner(t);
    ENG = await acceptedEngagement(t, E, ["vat-returns", "fiscal-representation", "gpsr-responsible-person", "epr-authorised-rep"]);
  }, 60_000);

  it("los alcances de encargo excluyen la intermediación IOSS y la representación de RAEE y pilas", async () => {
    for (const bad of ["ioss-intermediary", "weee-authorised-rep", "batteries-authorised-rep", "invented"]) {
      await expect(acceptedEngagement(t, E, ["vat-returns", bad]), bad).rejects.toThrow(/check/);
    }
    await expect(acceptedEngagement(t, E, ["oss-returns", "oss-returns"])).rejects.toThrow(/check/);
    await expect(t.db.query(`insert into public.engagements (entity_id, reference, scopes, mode) values ($1, 'ECC-E-2026-9999', '{oss-returns}', 'collaborator')`, [E])).rejects.toThrow(/eng_collaborator_named/);
    await expect(t.db.query(`insert into public.engagements (entity_id, reference, scopes, mode, countries) values ($1, 'ECC-E-2026-9998', '{oss-returns}', 'direct', '{es}')`, [E])).rejects.toThrow(/check/);
    await expect(t.db.query(`insert into public.engagements (entity_id, reference, scopes, mode) values ($1, 'ECC-2026-1', '{oss-returns}', 'direct')`, [E])).rejects.toThrow(/check/);
  });

  it("un encargo no pasa a aceptado o activo sin conflicto, KYC, hoja de encargo y aceptación de personal", async () => {
    const id = (await t.one<{ id: string }>(`insert into public.engagements (entity_id, reference, scopes, mode) values ($1, 'ECC-E-2026-0500', '{oss-returns}', 'direct') returning id`, [E])).id;
    await expect(t.db.query(`update public.engagements set status = 'active' where id = $1`, [id])).rejects.toThrow(/eng_acceptance/);
    await t.db.query(`update public.engagements set conflict_checked_at = now(), kyc_completed_at = now(), accepted_at = now(), accepted_by = $2 where id = $1`, [id, ADMIN]);
    await expect(t.db.query(`update public.engagements set status = 'accepted' where id = $1`, [id])).rejects.toThrow(/eng_acceptance/);
    await t.db.query(`update public.engagements set engagement_letter_signed_at = now(), status = 'active' where id = $1`, [id]);
    // Quien acepta tiene que ser personal activo con rol de admin o profesional.
    await expect(t.db.query(`update public.engagements set accepted_by = $2 where id = $1`, [id, W])).rejects.toThrow(/engagement_acceptor_not_staff/);
  });

  it("una representación no se activa sin mandato firmado ni con la capacidad sin confirmar", async () => {
    await expect(t.db.query(`update public.engagements set status = 'active' where id = $1`, [ENG])).rejects.toThrow(/engagement_mandate_required/);
    await t.db.query(`update public.engagements set mandate_signed_at = now() where id = $1`, [ENG]);
    await expect(t.db.query(`update public.engagements set status = 'active' where id = $1`, [ENG])).rejects.toThrow(/engagement_capability_not_confirmed/);
    await expect(t.db.query(`update public.provider_capabilities set confirmed = true where capability = 'fiscal_rep_es'`)).rejects.toThrow(/cap_confirmed_needs_insurance/);
    await t.db.query(`update public.provider_capabilities set confirmed = true, insurance_confirmed_at = now(), confirmed_by = $1`, [ADMIN]);
    await t.db.query(`update public.engagements set status = 'active' where id = $1`, [ENG]);
    expect((await t.one<{ status: string }>(`select status from public.engagements where id = $1`, [ENG])).status).toBe("active");
  });

  it("registros: sin intermediación IOSS, sin representar RAEE o pilas, ECC directo solo en España y terceros con nombre", async () => {
    await expect(reg(`country, kind, representative, engagement_id`, `'ES', 'ioss', 'ecc', $2`, [ENG])).rejects.toThrow(/reg_no_ioss_intermediary|reg_ecc_rep_scope/);
    await expect(reg(`country, kind, stream, representative, engagement_id`, `'ES', 'epr', 'weee', 'ecc', $2`, [ENG])).rejects.toThrow(/reg_no_direct_weee_batt_rep|reg_ecc_epr_rep_packaging/);
    await expect(reg(`country, kind, stream, representative, engagement_id`, `'ES', 'epr', 'batteries', 'ecc', $2`, [ENG])).rejects.toThrow(/reg_no_direct_weee_batt_rep|reg_ecc_epr_rep_packaging/);
    // D-029: ECC solo representa EPR de envases (textil u «otros», tampoco).
    await expect(reg(`country, kind, stream, representative, engagement_id`, `'ES', 'epr', 'textiles', 'ecc', $2`, [ENG])).rejects.toThrow(/reg_ecc_epr_rep_packaging|check/);
    await expect(reg(`country, kind, managed_by, engagement_id`, `'FR', 'vat', 'ecc', $2`, [ENG])).rejects.toThrow(/reg_ecc_direct_only_es/);
    await expect(reg(`country, kind, representative, engagement_id`, `'FR', 'vat', 'ecc', $2`, [ENG])).rejects.toThrow(/reg_ecc_rep_scope/);
    await expect(reg(`country, kind, representative, engagement_id`, `'ES', 'oss_union', 'ecc', $2`, [ENG])).rejects.toThrow(/reg_ecc_rep_scope/);
    await expect(reg(`country, kind, managed_by, engagement_id`, `'FR', 'vat', 'ecc_collaborator', $2`, [ENG])).rejects.toThrow(/reg_named/);
    await expect(reg(`country, kind, managed_by`, `'PL', 'vat', 'third_party'`)).rejects.toThrow(/reg_named/);
    await expect(reg(`country, kind, managed_by`, `'ES', 'eori', 'ecc'`)).rejects.toThrow(/reg_ecc_needs_engagement/);
    await expect(reg(`country, kind, status`, `'IT', 'vat', 'not_required'`)).rejects.toThrow(/reg_not_required_reason/);
    await expect(reg(`country, kind, stream`, `'IT', 'vat', 'packaging'`)).rejects.toThrow(/reg_stream_only_epr/);
    await expect(reg(`country, kind`, `'IT', 'epr'`)).rejects.toThrow(/reg_stream_only_epr/);
    await expect(reg(`country, kind`, `'it', 'vat'`)).rejects.toThrow(/check/);
    // Lo permitido: colaborador nombrado fuera de España; representación fiscal y GPSR de ECC en España con capacidad.
    await reg(`country, kind, managed_by, managed_by_name, engagement_id`, `'FR', 'vat', 'ecc_collaborator', 'Cabinet Dupont', $2`, [ENG]);
    await reg(`country, kind, managed_by, representative, engagement_id`, `'ES', 'vat', 'ecc', 'ecc', $2`, [ENG]);
    await reg(`country, kind, representative, engagement_id`, `'ES', 'gpsr_rp', 'ecc', $2`, [ENG]);
    await reg(`country, kind, stream, representative, engagement_id`, `'ES', 'epr', 'packaging', 'ecc', $2`, [ENG]);
    // Mismo país, tipo y flujo (también con flujo nulo) no se repite.
    await expect(reg(`country, kind`, `'FR', 'vat'`)).rejects.toThrow(/duplicate key|reg_unique/);
  });

  it("filas de ECC: encargo de la misma entidad, activo, y capacidad confirmada para representar", async () => {
    const other = await seedOwner(t, W, "FR");
    const engOther = await acceptedEngagement(t, other, ["vat-returns"]);
    await t.db.query(`update public.engagements set status = 'active' where id = $1`, [engOther]);
    await expect(reg(`country, kind, managed_by, engagement_id`, `'ES', 'eori', 'ecc', $2`, [engOther])).rejects.toThrow(/cross_entity_reference/);
    const notActive = await acceptedEngagement(t, E, ["eori"]);
    await expect(reg(`country, kind, managed_by, engagement_id`, `'ES', 'eori', 'ecc', $2`, [notActive])).rejects.toThrow(/registration_engagement_not_active/);
    await t.db.query(`update public.provider_capabilities set confirmed = false, insurance_confirmed_at = null, confirmed_by = null where capability = 'gpsr_responsible_person'`);
    try {
      await expect(t.asService(`update public.country_registrations set representative = 'none' where entity_id = $1 and kind = 'gpsr_rp'`, [E])).resolves.toBeDefined();
      await expect(t.asService(`update public.country_registrations set representative = 'ecc' where entity_id = $1 and kind = 'gpsr_rp'`, [E])).rejects.toThrow(/registration_capability_not_confirmed/);
    } finally {
      await t.db.query(`update public.provider_capabilities set confirmed = true, insurance_confirmed_at = now(), confirmed_by = $1 where capability = 'gpsr_responsible_person'`, [ADMIN]);
    }
  });

  it("no se cambia el país de establecimiento con un encargo vigente", async () => {
    await expect(t.asService(`update public.entities set country_of_establishment = 'AT' where id = $1`, [E])).rejects.toThrow(/entity_country_locked_by_engagement/);
    const free = await seedOwner(t, U, "DE");
    await t.asService(`update public.entities set country_of_establishment = 'AT' where id = $1`, [free]);
  });

  it("documentos: ruta dentro de la entidad, tipos cerrados y lo probatorio retenido hasta retain_until", async () => {
    const doc = (path: string, extra = "", vals = "") =>
      t.asService(
        `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at${extra}) values ($1, $2, 'Doc', 'mandate', 'application/pdf', 10, encode(sha256(convert_to($2, 'UTF8')), 'hex'), now()${vals}) returning id`,
        [E, path],
      );
    const other = randomUUID();
    await expect(doc(`${other}/${randomUUID()}.pdf`)).rejects.toThrow(/doc_path_in_entity/);
    await expect(doc(`${E}/${randomUUID()}.exe`)).rejects.toThrow(/check/);
    await expect(doc(`${E}/x/${randomUUID()}.pdf`)).rejects.toThrow(/check/);
    await expect(t.asService(`insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at) values ($1, $2, 'DNI', 'kyc', 'application/pdf', 10, $3, now())`, [E, `${E}/${randomUUID()}.pdf`, "f".repeat(64)])).rejects.toThrow(/check/);
    const [{ id }] = await doc(`${E}/${randomUUID()}.pdf`, ", evidence", ", true");
    await expect(t.asService(`delete from public.documents where id = $1`, [id])).rejects.toThrow(/document_retention_hold/);
    await t.db.query(`update public.documents set retain_until = current_date + 1 where id = $1`, [id]);
    await expect(t.db.query(`delete from public.documents where id = $1`, [id])).rejects.toThrow(/document_retention_hold/);
    // No se desarma en dos pasos (auditoría 13548f4 #6): ni evidence a false ni retain_until antes, salvo con la
    // función auditada.
    await expect(t.asService(`update public.documents set evidence = false where id = $1`, [id])).rejects.toThrow(/document_evidence_locked/);
    await expect(t.asService(`update public.documents set retain_until = current_date - 1 where id = $1`, [id])).rejects.toThrow(/document_retention_locked/);
    await expect(t.asService(`update public.documents set retain_until = null where id = $1`, [id])).rejects.toThrow(/document_retention_locked/);
    await t.asService(`update public.documents set retain_until = current_date + 30 where id = $1`, [id]); // alargar, sí
    await expect(t.asService(`select public.admin_document_retention_set($1, 'a@x.test', $2, true, current_date - 1, 'x')`, [ADMIN, id])).rejects.toThrow(/document_retention_reason_required/);
    await expect(t.asService(`select public.admin_document_retention_set($1, 'a@x.test', $2, true, current_date - 1, 'Plazo legal cumplido')`, [PRO, id])).rejects.toThrow(/permission denied/);
    expect(await t.asService(`select public.admin_document_retention_set($1, 'a@x.test', $2, true, current_date - 1, 'Plazo legal cumplido') as ok`, [ADMIN, id])).toEqual([{ ok: true }]);
    const audit = await t.one<{ meta: Record<string, unknown> }>(`select meta from public.admin_audit_log where action = 'document.retention' and target_id = $1`, [id]);
    expect(audit.meta).toMatchObject({ evidence_from: true, evidence_to: true, retain_until_earlier: true });
    expect(JSON.stringify(audit.meta)).not.toContain("Plazo");
    await t.asService(`delete from public.documents where id = $1`, [id]);
  });

  it("pagos de servicios: el pago no acepta el encargo y un rechazo exige devolución", async () => {
    const pay = (vals: string) => t.asService(`insert into public.service_payments (entity_id, item_id, price_ref, amount_cents, status, acceptance, paid_at) values ($1, 'alta-oss', 'prices:oss-ioss#0@D-047', 15000, ${vals})`, [E]);
    await expect(pay(`'pending', 'accepted', null`)).rejects.toThrow(/sp_accept_only_paid/);
    await expect(pay(`'paid', 'declined', now()`)).rejects.toThrow(/sp_declined_means_refund/);
    await expect(pay(`'paid', 'pending', null`)).rejects.toThrow(/sp_paid_at/);
    await expect(t.asService(`insert into public.service_payments (entity_id, item_id, price_ref, amount_cents, currency) values ($1, 'alta-oss', 'p', 15000, 'usd')`, [E])).rejects.toThrow(/check/);
    await pay(`'refund_pending', 'declined', now()`);
    await pay(`'paid', 'accepted', now()`);
  });

  it("la Gestión con app sube la cuenta del propietario mientras el encargo está activo y en fechas (Madrid)", async () => {
    const has = async (owner: string) => (await t.one<{ v: boolean }>(`select app_private.account_has_app_engagement($1) as v`, [owner])).v;
    expect(await has(U)).toBe(true); // ENG activo, includes_app por defecto
    expect(await has(PRO)).toBe(false);
    await t.db.query(`update public.engagements set includes_app = false where entity_id = $1`, [E]);
    expect(await has(U)).toBe(false);
    await t.db.query(`update public.engagements set includes_app = true, ends_on = current_date - 2, starts_on = current_date - 30 where id = $1`, [ENG]);
    expect(await has(U)).toBe(false);
    await t.db.query(`update public.engagements set ends_on = null, starts_on = current_date + 10 where id = $1`, [ENG]);
    expect(await has(U)).toBe(false);
    await t.db.query(`update public.engagements set starts_on = null where id = $1`, [ENG]);
    expect(await has(U)).toBe(true);
  });
});

describe("topes duros (también en un INSERT de muchas filas)", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
    await t.users(U, W);
  }, 60_000);

  it("50 empresas por propietario", async () => {
    await expect(t.db.query(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) select $1, 'E' || i, 'DE' from generate_series(1, 51) i`, [W])).rejects.toThrow(/hard_limit:entities/);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.entities`)).n).toBe(0);
    await t.db.query(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) select $1, 'E' || i, 'DE' from generate_series(1, 49) i`, [W]);
    await t.db.query(`update public.profiles set privacy_accepted_at = now() where id = $1`, [W]);
    await t.as(W, "aal1", `select public.create_entity('La 50', 'DE', null)`);
    await expect(t.as(W, "aal1", `select public.create_entity('La 51', 'DE', null)`)).rejects.toThrow(/hard_limit:entities/);
  });

  it("100 miembros, 200 registros, 200 recordatorios, 2.000 marcas, 1.000 importaciones, 5.000 ventas y 2.000 documentos por empresa", async () => {
    const E = await seedOwner(t);
    const ids = Array.from({ length: 101 }, () => randomUUID());
    for (const id of ids) await t.db.query(`insert into auth.users (id) values ($1)`, [id]);
    // Dos letras distintas por fila; «EU» (índice 124) no es un país (reg_country_not_pseudo) y se sustituye por «ZZ», que aquí no se repite.
    const twoLetters = `case when i = 124 then 'ZZ' else chr(65 + (i / 26)) || chr(65 + (i % 26)) end`;
    const cases: [string, string, number][] = [
      ["entity_members", `insert into public.entity_members (entity_id, user_id, role) select $1, u, 'member' from unnest($2::uuid[]) u`, 99],
      ["country_registrations", `insert into public.country_registrations (entity_id, country, kind) select $1, ${twoLetters}, 'vat' from generate_series(0, 200) i`, 200],
      ["custom_deadlines", `insert into public.custom_deadlines (entity_id, due_on, title) select $1, current_date + i, 'R' || i from generate_series(0, 200) i`, 200],
      ["deadline_marks", `insert into public.deadline_marks (entity_id, deadline_key, state, calendar_version) select $1, '303-' || lpad(i::text, 4, '0'), 'filed', '2026.11-c3' from generate_series(0, 2000) i`, 2000],
      ["sales_imports", `insert into public.sales_imports (entity_id, source, parser_version, file_sha256, file_bytes, periods, rows_read, rows_used) select $1, 'csv_generic', 'g1', md5(i::text) || md5(i::text), 1, '{2026-01}', 1, 1 from generate_series(0, 1000) i`, 1000],
      ["oss_sales", `insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents) select $1, 2026, 1 + (i % 12), chr(65 + (i / 12 / 26)) || chr(65 + ((i / 12) % 26)), 1 from generate_series(0, 5000) i`, 5000],
      ["documents", `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at) select $1::uuid, $1::text || '/' || gen_random_uuid() || '.pdf', 'D', 'other', 'application/pdf', 1, md5(i::text) || md5(i::text), now() from generate_series(0, 2000) i`, 2000],
    ];
    for (const [table, sql, max] of cases) {
      const params = table === "entity_members" ? [E, ids] : [E];
      // sales_imports solo la escribe sales_import_commit y entity_members solo las funciones SECURITY DEFINER (*_team.sql): se prueban como propietario (el tope vale para todos).
      const run = (s: string, p: unknown[]) => (table === "sales_imports" || table === "entity_members" ? t.db.query(s, p) : t.asService(s, p));
      await expect(run(sql, params), table).rejects.toThrow(new RegExp(`hard_limit:${table}`));
      expect((await t.one<{ n: number }>(`select count(*)::int as n from public.${table} where entity_id = $1`, [E])).n, `${table} sin filas a medias`).toBe(table === "entity_members" ? 1 : 0);
      // Justo en el tope, sí.
      const fit = table === "entity_members" ? [E, ids.slice(0, max)] : params;
      const fitSql = sql.replace(/generate_series\(0, (\d+)\)/, (_m, n) => `generate_series(0, ${Number(n) - 1})`);
      await run(fitSql, fit);
      expect((await t.one<{ n: number }>(`select count(*)::int as n from public.${table} where entity_id = $1`, [E])).n, table).toBe(table === "entity_members" ? 100 : max);
    }
  }, 120_000);
});

describe("límites por plan (stub app_private.plan_limit, que D3/U7 redefine)", () => {
  let t: TestDb;
  let E: string;
  beforeAll(async () => {
    t = await createTestDb();
    await t.users(U, W);
    await t.db.query(`update public.profiles set privacy_accepted_at = now()`);
    E = (await t.as<{ id: string }>(U, "aal1", `select public.create_entity('Primera', 'DE', null) as id`))[0].id;
  }, 60_000);

  it("el stub no limita nada (cobro apagado: todo abierto)", async () => {
    expect((await t.one<{ v: unknown }>(`select app_private.plan_limit($1, 'entities') as v`, [U])).v).toBeNull();
    await t.as(U, "aal1", `select public.create_entity('Segunda', 'DE', null)`);
  });

  it("al redefinirlo, los disparadores aplican entidades, plazas, almacenamiento e importaciones con plan_limit:<clave>", async () => {
    await t.db.exec(`create or replace function app_private.plan_limit(p_owner uuid, p_key text) returns bigint
      language sql stable security definer set search_path = public, pg_temp as $$
      select case p_key when 'entities' then 2 when 'seats' then 2 when 'storageMb' then 1 when 'importsPerMonth' then 1 end $$`);
    await expect(t.as(U, "aal1", `select public.create_entity('Tercera', 'DE', null)`)).rejects.toThrow(/plan_limit:entities/);
    // Plazas: usuarios DISTINTOS en las entidades del propietario (el propio owner cuenta).
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'member')`, [E, W]);
    const X = randomUUID();
    await t.users(X);
    await expect(t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'viewer')`, [E, X])).rejects.toThrow(/plan_limit:seats/);
    // Almacenamiento: 1 MB en total para el propietario.
    const doc = (size: number, sha: string) =>
      t.asService(`insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at) values ($1, $2, 'D', 'other', 'application/pdf', $3, $4, now())`, [E, `${E}/${randomUUID()}.pdf`, size, sha]);
    await doc(700_000, "1".repeat(64));
    await expect(doc(400_000, "2".repeat(64))).rejects.toThrow(/plan_limit:storageMb/);
    await doc(300_000, "3".repeat(64));
    // Importaciones: 1 al mes por propietario; borrar la importación no devuelve el cupo.
    const commit = (sha: string) =>
      t.asService(`select * from public.sales_import_commit($1, $2, 'csv_generic', 'g1', $3, 10, '{2026-03}', 1, 1, '{}', '[]')`, [E, U, sha]);
    const [{ import_id }] = await commit("4".repeat(64));
    await t.as(U, "aal1", `delete from public.sales_imports where id = $1`, [import_id]);
    await expect(commit("5".repeat(64))).rejects.toThrow(/plan_limit:importsPerMonth/);
  });
});

describe("sales_import_commit (solo servidor, atómica)", () => {
  let t: TestDb;
  let E: string;
  const rows = (r: [number, number, string, number][]) => JSON.stringify(r.map(([year, month, destination_country, net_amount_cents]) => ({ year, month, destination_country, net_amount_cents })));
  const commit = (sha: string, periods: string[], r: string, user = U, source = "csv_generic") =>
    t.asService<{ import_id: string; outcome: string }>(`select * from public.sales_import_commit($1, $2, $3, 'g1', $4, 100, $5, 9, 8, '{"b2b": 1}', $6)`, [E, user, source, sha, periods, r]);
  const sales = async () => (await t.db.query<{ k: string; v: number }>(`select year || '-' || month || '-' || destination_country || '-' || source as k, net_amount_cents::int as v from public.oss_sales where entity_id = $1 order by 1`, [E])).rows;

  beforeAll(async () => {
    t = await createTestDb();
    await t.users(U, W);
    E = await seedOwner(t);
    await t.db.query(`insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents) values ($1, 2026, 1, 'FR', 7)`, [E]);
  }, 60_000);

  it("guarda agregados sumados por clave, sin tocar lo manual, y cuenta el uso del PROPIETARIO", async () => {
    const [r] = await commit("a".repeat(64), ["2026-01", "2026-02"], rows([[2026, 1, "FR", 100], [2026, 1, "FR", 50], [2026, 2, "IT", 30]]));
    expect(r.outcome).toBe("created");
    expect(await sales()).toEqual([{ k: "2026-1-FR-csv_generic", v: 150 }, { k: "2026-1-FR-manual", v: 7 }, { k: "2026-2-IT-csv_generic", v: 30 }]);
    expect(await t.one(`select metric, value::int as value from public.usage_counters where user_id = $1`, [U])).toEqual({ metric: "sales_imports", value: 1 });
  });

  it("el mismo archivo devuelve 'duplicate' sin consumir cupo", async () => {
    const [r] = await commit("a".repeat(64), ["2026-01"], rows([[2026, 1, "FR", 1]]));
    expect(r.outcome).toBe("duplicate");
    expect((await t.one<{ v: number }>(`select value::int as v from public.usage_counters where user_id = $1`, [U])).v).toBe(1);
  });

  it("una importación nueva sustituye los meses que cubre y deja como 'superseded' la que queda cubierta entera", async () => {
    const [first] = await t.db.query<{ id: string }>(`select id from public.sales_imports where entity_id = $1`, [E]).then((x) => x.rows);
    await commit("b".repeat(64), ["2026-01"], rows([[2026, 1, "DE", 5]]));
    expect(await sales()).toEqual([{ k: "2026-1-DE-csv_generic", v: 5 }, { k: "2026-1-FR-manual", v: 7 }, { k: "2026-2-IT-csv_generic", v: 30 }]);
    expect((await t.one<{ status: string }>(`select status from public.sales_imports where id = $1`, [first.id])).status).toBe("completed");
    await commit("c".repeat(64), ["2026-01", "2026-02"], rows([[2026, 2, "IT", 31]]));
    expect((await t.one<{ status: string }>(`select status from public.sales_imports where id = $1`, [first.id])).status).toBe("superseded");
    expect(await sales()).toEqual([{ k: "2026-1-FR-manual", v: 7 }, { k: "2026-2-IT-csv_generic", v: 31 }]);
  });

  it("borrar la importación borra sus filas; el cupo no se devuelve", async () => {
    const before = (await t.one<{ v: number }>(`select value::int as v from public.usage_counters where user_id = $1`, [U])).v;
    await t.as(U, "aal1", `delete from public.sales_imports where file_sha256 = $1`, ["c".repeat(64)]);
    expect(await sales()).toEqual([{ k: "2026-1-FR-manual", v: 7 }]);
    expect((await t.one<{ v: number }>(`select value::int as v from public.usage_counters where user_id = $1`, [U])).v).toBe(before);
  });

  it("rechaza filas fuera de los periodos, periodos mal formados, otra fuente y a quien no edita la entidad, sin dejar nada", async () => {
    const n = async () => (await t.one<{ n: number }>(`select (select count(*) from public.sales_imports)::int + (select coalesce(sum(value), 0) from public.usage_counters)::int as n`)).n;
    const before = await n();
    await expect(commit("d".repeat(64), ["2026-03"], rows([[2026, 4, "FR", 1]]))).rejects.toThrow(/sales_import_row_outside_periods/);
    await expect(commit("d".repeat(64), ["2026-13"], rows([]))).rejects.toThrow(/sales_import_invalid_periods/);
    await expect(commit("d".repeat(64), ["2026-03", "2026-03"], rows([]))).rejects.toThrow(/sales_import_invalid_periods/);
    await expect(commit("d".repeat(64), ["2026-03"], rows([]), U, "manual")).rejects.toThrow(/sales_import_source_not_supported/);
    await expect(commit("d".repeat(64), ["2026-03"], rows([]), W)).rejects.toThrow(/permission denied/);
    expect(await n()).toBe(before);
  });

  it("ni el cliente con MFA ni una llamada sin rol service_role en el JWT la ejecutan", async () => {
    await expect(t.as(U, "aal2", `select * from public.sales_import_commit($1, $2, 'csv_generic', 'g1', $3, 1, '{2026-05}', 1, 1, '{}', '[]')`, [E, U, "e".repeat(64)])).rejects.toThrow(/permission denied/);
    await expect(t.db.query(`select * from public.sales_import_commit($1, $2, 'csv_generic', 'g1', $3, 1, '{2026-05}', 1, 1, '{}', '[]')`, [E, U, "e".repeat(64)])).rejects.toThrow(/permission denied/);
  });
});

describe("backoffice: encargos y capacidades (service_role, auditado)", () => {
  let t: TestDb;
  let E: string;
  const audit = async (action: string) => (await t.one<{ n: number }>(`select count(*)::int as n from public.admin_audit_log where action = $1`, [action])).n;

  beforeAll(async () => {
    t = await createTestDb();
    await t.users(U, ADMIN, PRO);
    await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin'), ($2, 'professional', 'Pro')`, [ADMIN, PRO]);
    E = await seedOwner(t);
  }, 60_000);

  it("solo un admin activo; nunca desde el cliente", async () => {
    await expect(t.asService(`select * from public.admin_engagement_create($1, 'p@x.test', $2, '{oss-returns}', '{}', 'direct', '{}', true, null)`, [PRO, E])).rejects.toThrow(/permission denied/);
    await expect(t.as(ADMIN, "aal2", `select * from public.admin_engagement_create($1, 'a@x.test', $2, '{oss-returns}', '{}', 'direct', '{}', true, null)`, [ADMIN, E])).rejects.toThrow(/permission denied/);
    await expect(t.asService(`select public.admin_set_provider_capability($1, 'p@x.test', 'fiscal_rep_es', true, now(), null)`, [PRO])).rejects.toThrow(/permission denied/);
    expect(await audit("engagement.create")).toBe(0);
  });

  it("ciclo completo con referencia correlativa, requisitos y rastro en admin_audit_log", async () => {
    const year = (await t.one<{ y: string }>(`select to_char(now() at time zone 'Europe/Madrid', 'YYYY') as y`)).y;
    const [e1] = await t.asService<{ id: string; reference: string }>(`select * from public.admin_engagement_create($1, 'a@x.test', $2, '{fiscal-representation,vat-returns}', '{ES}', 'direct', '{}', true, null)`, [ADMIN, E]);
    const [e2] = await t.asService<{ id: string; reference: string }>(`select * from public.admin_engagement_create($1, 'a@x.test', $2, '{oss-returns}', '{}', 'direct', '{}', true, null)`, [ADMIN, E]);
    expect([e1.reference, e2.reference]).toEqual([`ECC-E-${year}-0001`, `ECC-E-${year}-0002`]);
    const go = (to: string, reason: string | null = null) => t.asService(`select public.admin_engagement_transition($1, 'a@x.test', $2, $3, $4)`, [ADMIN, e1.id, to, reason]);
    await expect(go("active")).rejects.toThrow(/engagement_transition_invalid/);
    await go("sent");
    await expect(go("accepted")).rejects.toThrow(/eng_acceptance/);
    await expect(t.asService(`select public.admin_engagement_update($1, 'a@x.test', $2, '{"status": "active"}')`, [ADMIN, e1.id])).rejects.toThrow(/engagement_patch_invalid/);
    await t.asService(`select public.admin_engagement_update($1, 'a@x.test', $2, $3)`, [ADMIN, e1.id, JSON.stringify({ conflict_checked_at: "2026-12-01T10:00:00Z", kyc_completed_at: "2026-12-01T10:00:00Z", engagement_letter_signed_at: "2026-12-02T10:00:00Z", recurring_fee_cents: 9000, recurring_unit: "quarter", payment_link: "https://buy.stripe.com/test_123" })]);
    await go("accepted");
    expect(await t.one(`select accepted_by from public.engagements where id = $1`, [e1.id])).toEqual({ accepted_by: ADMIN });
    await expect(go("active")).rejects.toThrow(/engagement_mandate_required/);
    await t.asService(`select public.admin_engagement_update($1, 'a@x.test', $2, '{"mandate_signed_at": "2026-12-02T10:00:00Z"}')`, [ADMIN, e1.id]);
    await expect(go("active")).rejects.toThrow(/engagement_capability_not_confirmed/);
    await expect(t.asService(`select public.admin_set_provider_capability($1, 'a@x.test', 'fiscal_rep_es', true, null, 'sin póliza')`, [ADMIN])).rejects.toThrow(/cap_confirmed_needs_insurance/);
    await t.asService(`select public.admin_set_provider_capability($1, 'a@x.test', 'fiscal_rep_es', true, now(), 'Póliza RC 2026')`, [ADMIN]);
    await go("active");
    expect((await t.one<{ s: string; starts: unknown }>(`select status as s, starts_on as starts from public.engagements where id = $1`, [e1.id])).starts).not.toBeNull();
    await expect(go("ended")).rejects.toThrow(/engagement_end_reason_required/);
    await go("ended", "completed");
    await expect(t.asService(`select public.admin_engagement_update($1, 'a@x.test', $2, '{"includes_app": false}')`, [ADMIN, e1.id])).rejects.toThrow(/engagement_closed/);
    expect(await audit("engagement.create")).toBe(2);
    expect(await audit("engagement.transition")).toBe(4); // sent, accepted, active, ended (los rechazados no dejan fila)
    expect(await audit("engagement.update")).toBe(2);
    expect(await audit("capability.set")).toBe(1);
    // Solo metadatos: ni el enlace de pago ni la cuota.
    const metas = (await t.db.query<{ meta: unknown }>(`select meta from public.admin_audit_log where action = 'engagement.update'`)).rows.map((r) => JSON.stringify(r.meta));
    for (const m of metas) expect(m).not.toMatch(/stripe\.com|9000/);
  });
});

describe("conservación: purgas solo de service_role", () => {
  let t: TestDb;
  let E: string;
  beforeAll(async () => {
    t = await createTestDb();
    await t.users(U, ADMIN);
    await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin')`, [ADMIN]);
    E = await seedOwner(t);
  }, 60_000);

  it("pagos: 6 años desde el pago; nunca los que esperan devolución", async () => {
    await t.db.query(
      `insert into public.service_payments (entity_id, item_id, price_ref, amount_cents, status, paid_at, created_at, acceptance) values
        ($1, 'a', 'p', 1, 'paid', now() - interval '6 years 1 day', now() - interval '7 years', 'accepted'),
        ($1, 'b', 'p', 1, 'paid', now() - interval '5 years', now() - interval '7 years', 'accepted'),
        ($1, 'c', 'p', 1, 'refund_pending', now() - interval '7 years', now() - interval '7 years', 'declined'),
        ($1, 'd', 'p', 1, 'expired', null, now() - interval '6 years 1 day', 'pending')`,
      [E],
    );
    await expect(t.as(U, "aal2", `select public.service_payments_purge()`)).rejects.toThrow(/permission denied/);
    await expect(t.db.query(`select public.service_payments_purge()`)).rejects.toThrow(/permission denied/);
    expect((await t.asService<{ n: number }>(`select public.service_payments_purge() as n`))[0].n).toBe(2);
    expect((await t.db.query<{ item_id: string }>(`select item_id from public.service_payments order by 1`)).rows.map((r) => r.item_id)).toEqual(["b", "c"]);
  });

  it("encargos cerrados: 6 años desde el fin y sin registros que los citen", async () => {
    const mk = async (ref: string, status: string, endedYears: number) =>
      (await t.one<{ id: string }>(`insert into public.engagements (entity_id, reference, status, scopes, mode, ended_at) values ($1, $2, $3, '{oss-returns}', 'direct', now() - make_interval(years => $4)) returning id`, [E, ref, status, endedYears])).id;
    await mk("ECC-E-2019-0001", "cancelled", 7);
    await mk("ECC-E-2024-0001", "declined", 2);
    await mk("ECC-E-2019-0002", "draft", 7);
    expect((await t.asService<{ n: number }>(`select public.engagements_purge() as n`))[0].n).toBe(1);
    expect((await t.db.query<{ reference: string }>(`select reference from public.engagements order by 1`)).rows.map((r) => r.reference)).toEqual(["ECC-E-2019-0002", "ECC-E-2024-0001"]);
    await expect(t.as(U, "aal2", `select public.engagements_purge()`)).rejects.toThrow(/permission denied/);
  });

  it("purgar un encargo deja su expediente sin encargo aunque el cliente ya no sea miembro de la entidad", async () => {
    await t.users(W);
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'member')`, [E, W]);
    const eng = (await t.one<{ id: string }>(`insert into public.engagements (entity_id, reference, status, scopes, mode, ended_at) values ($1, 'ECC-E-2019-0003', 'cancelled', '{oss-returns}', 'direct', now() - interval '7 years') returning id`, [E])).id;
    const c = (await t.one<{ id: string }>(`insert into public.cases (client_id, entity_id, engagement_id, service_id, title, status) values ($1, $2, $3, 'oss', 'Antiguo', 'closed') returning id`, [W, E, eng])).id;
    await t.db.query(`delete from public.entity_members where entity_id = $1 and user_id = $2`, [E, W]);
    expect((await t.asService<{ n: number }>(`select public.engagements_purge() as n`))[0].n).toBe(1);
    expect(await t.one(`select engagement_id from public.cases where id = $1`, [c])).toEqual({ engagement_id: null });
  });
});

/** Huella del esquema que toca esta migración (public, app_private y storage), para comparar la reversión. El cuerpo de
 * las funciones, sin retornos de carro: con core.autocrlf los .sql se extraen con CRLF o LF según el archivo. */
async function schemaSnapshot(db: PGlite) {
  const q = async (sql: string) => (await db.query(sql)).rows;
  return {
    tables: await q(`select table_schema, table_name from information_schema.tables where table_schema in ('public', 'storage') order by 1, 2`),
    columns: await q(`select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' order by 1, 2`),
    constraints: await q(`select conrelid::regclass::text as rel, conname, pg_get_constraintdef(oid) as def from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2`),
    indexes: await q(`select tablename, indexname, indexdef from pg_indexes where schemaname = 'public' order by 1, 2`),
    policies: await q(`select schemaname, tablename, policyname, permissive, roles::text, cmd, qual, with_check from pg_policies order by 1, 2, 3`),
    functions: await q(`select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as args, replace(p.prosrc, chr(13), '') as prosrc, p.prosecdef, p.proconfig::text as cfg,
                               has_function_privilege('authenticated', p.oid, 'execute') as auth, has_function_privilege('anon', p.oid, 'execute') as anon,
                               has_function_privilege('service_role', p.oid, 'execute') as svc
                          from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'app_private') order by 1, 2, 3`),
    triggers: await q(`select tgrelid::regclass::text as rel, tgname, pg_get_triggerdef(oid) as def from pg_trigger where not tgisinternal order by 1, 2`),
    tableGrants: await q(`select grantee, table_schema, table_name, privilege_type from information_schema.role_table_grants where table_schema in ('public', 'storage') order by 1, 2, 3, 4`),
    columnGrants: await q(`select grantee, table_name, column_name, privilege_type from information_schema.column_privileges where table_schema = 'public' and grantee in ('anon', 'authenticated', 'service_role') order by 1, 2, 3, 4`),
    buckets: await q(`select id from storage.buckets order by 1`),
  };
}

describe("reversión", () => {
  it("aplicar → revertir deja exactamente el esquema sin esta migración, y se puede volver a aplicar", async () => {
    // Referencia: el esquema sin esta migración ni las que la prueba revierte antes: cobro de U7 y CRON (que se revierten
    // aunque no dependan del dominio) y las que cuelgan de él (EPR, productos…: referencian entities o country_registrations).
    const REVERTED_LATER = new Set(["20261204100000_billing.sql", "20261205130000_cron.sql", "20261206160000_admin_planes.sql", "20261206166000_offers_mark_paid_strict.sql", "20261206167000_offers_o2.sql", "20261207160000_services.sql", "20261207190000_documents_client.sql", "20261208120000_offers_suplidos_discounts.sql", "20261208153000_offers_o3.sql", "20261208160000_registration_tracker.sql"]); // admin_planes cuelga de las tablas de cobro; las dos de ofertas, de las ofertas; services amplía el check de email_log que el dominio crea (D9); documents_client, de las tablas de cobro; offers_suplidos_discounts (D-089) y offers_o3 (D-093), de las ofertas (O3 también amplía ese check); registration_tracker (D-095), de engagements
    const dependsOnDomain = (f: string) => /\bpublic\.(entities|entity_members|country_registrations)\b/.test(readSql(f));
    const dependents = migrationFiles().filter((f) => path.basename(f) > `${MIGRATION}.sql` && (REVERTED_LATER.has(path.basename(f)) || dependsOnDomain(f)));
    expect(dependents.map((f) => path.basename(f))).toEqual(
      expect.arrayContaining(["20261206110000_offers.sql", "20261206130000_epr.sql", "20261206140000_products.sql", "20261207120000_app_entitlements.sql", ...REVERTED_LATER]),
    );
    const others = migrationFiles().filter((f) => path.basename(f) !== `${MIGRATION}.sql` && !dependents.includes(f));
    expect(others.map((f) => path.basename(f))).toContain("20261203220000_foundations.sql");
    const base = await createTestDb({ migrate: false });
    for (const f of others) await base.db.exec(readSql(f));
    const expected = await schemaSnapshot(base.db);

    const t = await createTestDb();
    await t.users(U);
    await t.db.query(`update public.profiles set privacy_accepted_at = now() where id = $1`, [U]);
    const E = (await t.as<{ id: string }>(U, "aal1", `select public.create_entity('Para borrar', 'DE', null) as id`))[0].id;
    await t.as(U, "aal1", `insert into public.country_registrations (entity_id, country, kind) values ($1, 'DE', 'vat')`, [E]);
    await t.db.query(`insert into public.cases (client_id, service_id, title) values ($1, 'oss', 'Sin entidad')`, [U]);
    for (const f of [...dependents].reverse()) await t.db.exec(readSql(path.join(rollbackDir, path.basename(f).replace(/\.sql$/, ".down.sql"))));
    // Con el bucket todavía presente, la reversión se detiene y no toca nada (una sola transacción).
    const applied = await schemaSnapshot(t.db);
    await expect(t.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)))).rejects.toThrow(/Borra antes el bucket/);
    await t.db.exec("rollback");
    expect(await schemaSnapshot(t.db)).toEqual(applied);
    // Lo que haría la API de Storage: vaciar y borrar el bucket.
    await t.db.query(`delete from storage.objects where bucket_id = 'entity-documents'`);
    await t.db.query(`delete from storage.buckets where id = 'entity-documents'`);
    await t.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    const got = await schemaSnapshot(t.db);
    for (const k of Object.keys(expected) as (keyof typeof expected)[]) expect(got[k], k).toEqual(expected[k]);
    // Los datos de los cimientos siguen ahí (la reversión del dominio no borra datos de U2).
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.cases`)).n).toBe(1);
    // La función antigua vuelve a funcionar.
    await t.as(U, "aal1", `select public.open_client_case('oss', 'Otra', 'Hola')`);

    await t.db.exec(readSql(path.join(migrationsDir, `${MIGRATION}.sql`)));
    for (const f of dependents) await t.db.exec(readSql(f));
    const again = await createTestDb();
    expect(await schemaSnapshot(t.db)).toEqual(await schemaSnapshot(again.db));
  }, 120_000);

  it("la reversión no está en supabase/migrations (el CLI nunca la ejecuta)", () => {
    expect(migrationFiles().some((f) => f.includes(".down."))).toBe(false);
    expect(path.relative(root, rollbackDir)).toBe(path.join("supabase", "rollback"));
  });
});

/** Términos de la configuración de planes y cobro de U7 (APP-DESIGN §3.1, §6). */
const U7_BILLING = /\b(plan_config|user_plan_overrides|billing_config|plan_default_limits|valid_plan_limits|account_limits|account_plan)\b/i;
const PLAN_LIMIT_REDEFINED = /create\s+(or\s+replace\s+)?function\s+app_private\.plan_limit\s*\(/i;

/**
 * Las migraciones posteriores al dominio que ya hablan de planes o cobro tienen que redefinir app_private.plan_limit
 * (en esa o en una anterior posterior al dominio): si no, el stub seguiría devolviendo «sin límite» con el cobro
 * encendido. Devuelve las que incumplen.
 */
function migrationsMissingPlanLimit(files: { name: string; sql: string }[]): string[] {
  const after = files.filter((f) => f.name > `${MIGRATION}.sql`).sort((a, b) => a.name.localeCompare(b.name));
  const bad: string[] = [];
  let redefined = false;
  for (const f of after) {
    const code = f.sql.replace(/--.*$/gm, "");
    if (PLAN_LIMIT_REDEFINED.test(code)) redefined = true;
    if (U7_BILLING.test(code) && !redefined) bad.push(f.name);
  }
  return bad;
}

describe("auditoría de seguridad de 13548f4", () => {
  let t: TestDb;
  let E: string;
  const svc = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => t.asService<T>(sql, params);

  beforeAll(async () => {
    t = await createTestDb();
    await t.users(U, W, ADMIN, PRO);
    await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin'), ($2, 'professional', 'Pro')`, [ADMIN, PRO]);
    await t.db.query(`update public.provider_capabilities set confirmed = true, insurance_confirmed_at = now(), confirmed_by = $1`, [ADMIN]);
    E = await seedOwner(t, U, "DE");
  }, 60_000);

  /** Encargo activo, con mandato firmado. */
  const activeEngagement = async (entity: string, scopes: string[]) => {
    const id = await acceptedEngagement(t, entity, scopes);
    await t.db.query(`update public.engagements set mandate_signed_at = now() where id = $1`, [id]);
    await t.db.query(`update public.engagements set status = 'active' where id = $1`, [id]);
    return id;
  };

  it("#2 representar como ECC exige el alcance del encargo que corresponde (y su mandato)", async () => {
    const E2 = await seedOwner(t, U, "IT");
    const onlyReturns = await activeEngagement(E2, ["vat-returns"]);
    const rep = (kind: string, stream: string | null, eng: string) =>
      svc(`insert into public.country_registrations (entity_id, country, kind, stream, representative, engagement_id) values ($1, 'ES', $2, $3, 'ecc', $4) returning id`, [E2, kind, stream, eng]);
    await expect(rep("vat", null, onlyReturns)).rejects.toThrow(/registration_engagement_scope_missing/);
    await expect(rep("gpsr_rp", null, onlyReturns)).rejects.toThrow(/registration_engagement_scope_missing/);
    await expect(rep("epr", "packaging", onlyReturns)).rejects.toThrow(/registration_engagement_scope_missing/);
    const fiscal = await activeEngagement(E2, ["fiscal-representation"]);
    await expect(rep("gpsr_rp", null, fiscal)).rejects.toThrow(/registration_engagement_scope_missing/);
    await rep("vat", null, fiscal);
    // Tampoco se pasa después a un encargo sin el alcance.
    await expect(svc(`update public.country_registrations set engagement_id = $2 where entity_id = $1 and kind = 'vat'`, [E2, onlyReturns])).rejects.toThrow(/registration_engagement_scope_missing/);
    // Con un registro que lo cita, el encargo no pierde el mandato (engagements_guard, antes que el check; F1).
    await expect(t.db.query(`update public.engagements set mandate_signed_at = null where id = $1`, [fiscal])).rejects.toThrow(/engagement_representation_in_use/);
    // Sin registros, lo garantiza eng_rep_mandate: un encargo vigente con representación no puede perderlo.
    const fiscalBare = await activeEngagement(E2, ["fiscal-representation"]);
    await expect(t.db.query(`update public.engagements set mandate_signed_at = null where id = $1`, [fiscalBare])).rejects.toThrow(/eng_rep_mandate/);
    await t.db.query(`update public.engagements set status = 'suspended' where id = $1`, [fiscalBare]);
    await expect(t.db.query(`update public.engagements set mandate_signed_at = null where id = $1`, [fiscalBare])).rejects.toThrow(/eng_rep_mandate/);
    await expect(
      t.db.query(
        `insert into public.engagements (entity_id, reference, status, scopes, mode, conflict_checked_at, kyc_completed_at, engagement_letter_signed_at, accepted_at, accepted_by) values ($1, 'ECC-E-2026-7777', 'suspended', '{gpsr-responsible-person}', 'direct', now(), now(), now(), now(), $2)`,
        [E2, ADMIN],
      ),
    ).rejects.toThrow(/eng_rep_mandate/);
  });

  it("#3 ECC solo representa EPR de envases (D-029)", async () => {
    const E3 = await seedOwner(t, W, "NL");
    const eng = await activeEngagement(E3, ["epr-authorised-rep"]);
    for (const stream of ["textiles", "other", "weee", "batteries"]) {
      await expect(
        svc(`insert into public.country_registrations (entity_id, country, kind, stream, representative, engagement_id) values ($1, 'ES', 'epr', $2, 'ecc', $3)`, [E3, stream, eng]),
        stream,
      ).rejects.toThrow(/reg_ecc_epr_rep_packaging|reg_no_direct_weee_batt_rep/);
    }
    await svc(`insert into public.country_registrations (entity_id, country, kind, stream, representative, engagement_id) values ($1, 'ES', 'epr', 'packaging', 'ecc', $2)`, [E3, eng]);
    // Un tercero sí puede representar textil.
    await svc(`insert into public.country_registrations (entity_id, country, kind, stream, representative, representative_name) values ($1, 'ES', 'epr', 'textiles', 'third_party', 'Textil Rep SL')`, [E3]);
  });

  it("#4a un encargo no se cierra con registros de ECC; antes se devuelven al cliente con una función auditada", async () => {
    const E4 = await seedOwner(t, U, "AT");
    const eng = await activeEngagement(E4, ["fiscal-representation", "vat-returns"]);
    const [{ id: repId }] = await svc<{ id: string }>(`insert into public.country_registrations (entity_id, country, kind, representative, engagement_id) values ($1, 'ES', 'vat', 'ecc', $2) returning id`, [E4, eng]);
    const [{ id: mgdId }] = await svc<{ id: string }>(`insert into public.country_registrations (entity_id, country, kind, managed_by, engagement_id) values ($1, 'ES', 'oss_union', 'ecc', $2) returning id`, [E4, eng]);
    const close = (to: string) => svc(`select public.admin_engagement_transition($1, 'a@x.test', $2, $3, 'completed')`, [ADMIN, eng, to]);
    await expect(close("ended")).rejects.toThrow(/engagement_has_ecc_registrations/);
    await expect(svc(`select public.admin_registrations_hand_back($1, 'p@x.test', $2)`, [PRO, eng])).rejects.toThrow(/permission denied/);
    await expect(t.as(U, "aal2", `select public.admin_registrations_hand_back($1, 'a@x.test', $2)`, [ADMIN, eng])).rejects.toThrow(/permission denied/);
    expect(await svc(`select public.admin_registrations_hand_back($1, 'a@x.test', $2) as n`, [ADMIN, eng])).toEqual([{ n: 2 }]);
    const rows = (await t.db.query(`select id, managed_by, representative, representative_name, engagement_id from public.country_registrations where id = any ($1) order by kind`, [[repId, mgdId]])).rows;
    expect(rows).toEqual([
      { id: mgdId, managed_by: "client", representative: "none", representative_name: null, engagement_id: null },
      { id: repId, managed_by: "client", representative: "none", representative_name: null, engagement_id: null },
    ]);
    expect((await t.one<{ meta: unknown }>(`select meta from public.admin_audit_log where action = 'registration.hand_back' and target_id = $1`, [eng])).meta).toEqual({ registrations: 2 });
    await close("ended");
    expect((await t.one<{ status: string }>(`select status from public.engagements where id = $1`, [eng])).status).toBe("ended");
  });

  it("N3 hand_back bloquea primero los registros (por id) y después el encargo, como country_registrations_guard", async () => {
    // Concurrencia no verificable en PGlite (una conexión): se comprueba el orden de los bloqueos en el cuerpo.
    const src = (await t.one<{ s: string }>(`select pg_get_functiondef('public.admin_registrations_hand_back(uuid, text, uuid)'::regprocedure) as s`)).s;
    const regs = src.search(/from public\.country_registrations r where r\.engagement_id = p_engagement order by r\.id for update/);
    const eng = src.search(/from public\.engagements e where e\.id = p_engagement for update/);
    expect(regs).toBeGreaterThan(0);
    expect(eng).toBeGreaterThan(regs);
  });

  it("#4b retirar una capacidad con encargos o registros que dependen de ella exige forzarlo, y queda en la auditoría", async () => {
    const E5 = await seedOwner(t, W, "BE");
    const eng = await activeEngagement(E5, ["gpsr-responsible-person"]);
    await svc(`insert into public.country_registrations (entity_id, country, kind, representative, engagement_id) values ($1, 'ES', 'gpsr_rp', 'ecc', $2)`, [E5, eng]);
    const unconfirm = (force?: boolean) =>
      force === undefined
        ? svc(`select public.admin_set_provider_capability($1, 'a@x.test', 'gpsr_responsible_person', false, null, null) as ok`, [ADMIN])
        : svc(`select public.admin_set_provider_capability($1, 'a@x.test', 'gpsr_responsible_person', false, null, null, $2) as ok`, [ADMIN, force]);
    await expect(unconfirm()).rejects.toThrow(/capability_in_use/);
    await expect(unconfirm(false)).rejects.toThrow(/capability_in_use/);
    expect((await t.one<{ confirmed: boolean }>(`select confirmed from public.provider_capabilities where capability = 'gpsr_responsible_person'`)).confirmed).toBe(true);
    expect(await unconfirm(true)).toEqual([{ ok: true }]);
    const audit = await t.one<{ meta: Record<string, unknown> }>(
      `select meta from public.admin_audit_log where action = 'capability.set' and target_id = 'gpsr_responsible_person' order by id desc limit 1`,
    );
    expect(audit.meta).toMatchObject({ from: true, to: false, forced: true, dependent_engagements: 1, dependent_registrations: 1 });
    // Volver a confirmarla no exige forzar.
    expect(await svc(`select public.admin_set_provider_capability($1, 'a@x.test', 'gpsr_responsible_person', true, now(), null) as ok`, [ADMIN])).toEqual([{ ok: true }]);
  });

  it("#5 tope duro de 10 GB por propietario aunque el cobro esté apagado", async () => {
    const big = await seedOwner(t, PRO, "SE");
    // 1.024 documentos de 10 MiB = 10 GiB exactos: cabe.
    await svc(
      `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at)
       select $1::uuid, $1::text || '/' || gen_random_uuid() || '.pdf', 'Grande', 'other', 'application/pdf', 10485760, encode(sha256(convert_to(g::text, 'UTF8')), 'hex'), now()
         from generate_series(1, 1024) g`,
      [big],
    );
    const oneMore = (entity: string) =>
      svc(`insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at) values ($1, $2, 'Uno más', 'other', 'application/pdf', 1, $3, now())`, [entity, `${entity}/${randomUUID()}.pdf`, "f".repeat(64)]);
    await expect(oneMore(big)).rejects.toThrow(/hard_limit:storage/);
    // También repartido entre las entidades del mismo propietario.
    await expect(oneMore(await seedOwner(t, PRO, "FI"))).rejects.toThrow(/hard_limit:storage/);
  }, 60_000);

  it("#5 una migración posterior que toque planes o cobro (U7) tiene que redefinir app_private.plan_limit", () => {
    const files = migrationFiles().map((f) => ({ name: path.basename(f), sql: readSql(f) }));
    expect(migrationsMissingPlanLimit(files)).toEqual([]);
    // La guarda funciona: un ejemplo que incumple y otros que cumplen.
    expect(migrationsMissingPlanLimit([{ name: "20270101000000_billing.sql", sql: "create table public.plan_config (id text);" }])).toEqual(["20270101000000_billing.sql"]);
    expect(
      migrationsMissingPlanLimit([
        { name: "20270101000000_billing.sql", sql: "create table public.plan_config (id text);\ncreate or replace function app_private.plan_limit(p_owner uuid, p_key text) returns bigint language sql as $$ select 1 $$;" },
        { name: "20270102000000_more.sql", sql: "alter table public.billing_config add column x int;" },
      ]),
    ).toEqual([]);
    expect(migrationsMissingPlanLimit([{ name: "20270101000000_x.sql", sql: "-- plan_config solo en un comentario\nselect 1;" }])).toEqual([]);
  });

  it("#6 evidence no vuelve a false ni retain_until se adelanta, ni desde el servidor, salvo con la función auditada", async () => {
    const [{ id }] = await svc<{ id: string }>(
      `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at, evidence, retain_until) values ($1, $2, 'Prueba', 'other', 'application/pdf', 10, $3, now(), true, current_date + 365) returning id`,
      [E, `${E}/${randomUUID()}.pdf`, "9".repeat(64)],
    );
    await expect(svc(`update public.documents set evidence = false where id = $1`, [id])).rejects.toThrow(/document_evidence_locked/);
    await expect(t.db.query(`update public.documents set retain_until = current_date where id = $1`, [id])).rejects.toThrow(/document_retention_locked/);
    await expect(svc(`delete from public.documents where id = $1`, [id])).rejects.toThrow(/document_retention_hold/);
    await expect(svc(`select public.admin_document_retention_set($1, 'a@x.test', $2, false, null, null)`, [ADMIN, id])).rejects.toThrow(/document_retention_reason_required/);
    await svc(`select public.admin_document_retention_set($1, 'a@x.test', $2, false, null, 'Subido por error')`, [ADMIN, id]);
    // El permiso de la función no se queda puesto para la siguiente sentencia.
    await svc(`update public.documents set evidence = true, retain_until = current_date + 10 where id = $1`, [id]);
    await expect(svc(`update public.documents set evidence = false where id = $1`, [id])).rejects.toThrow(/document_evidence_locked/);
  });

  it("#9 includes_app es false por defecto y admin_engagement_create exige el valor", async () => {
    const id = (await t.one<{ id: string }>(`insert into public.engagements (entity_id, reference, scopes, mode) values ($1, 'ECC-E-2026-5001', '{legal}', 'direct') returning id`, [E])).id;
    expect((await t.one<{ v: boolean }>(`select includes_app as v from public.engagements where id = $1`, [id])).v).toBe(false);
    await expect(svc(`select * from public.admin_engagement_create($1, 'a@x.test', $2, '{oss-returns}', '{}', 'direct', '{}', null, null)`, [ADMIN, E])).rejects.toThrow(/engagement_includes_app_required/);
    const [row] = await svc<{ id: string }>(`select * from public.admin_engagement_create($1, 'a@x.test', $2, '{oss-returns}', '{}', 'direct', '{}', false, null)`, [ADMIN, E]);
    expect((await t.one<{ v: boolean }>(`select includes_app as v from public.engagements where id = $1`, [row.id])).v).toBe(false);
  });

  it("#10 un tercero no puede llamarse como el despacho (ECC, European Commerce Compliance, Praetoria)", async () => {
    const third = (col: "managed_by" | "representative", name: string, country: string) =>
      svc(`insert into public.country_registrations (entity_id, country, kind, ${col}, ${col}_name) values ($1, $2, 'vat', 'third_party', $3)`, [E, country, name]);
    for (const name of ["ECC", "E.C.C. Spain SL", "ecc", "European Commerce Compliance", "EUROPEAN-COMMERCE-COMPLIANCE S.L.", "Praetoria", "Praetória Consultores", "Grupo PRAETORIA"]) {
      await expect(third("representative", name, "PL"), name).rejects.toThrow(/reg_names_not_ecc/);
      await expect(third("managed_by", name, "PL"), name).rejects.toThrow(/reg_names_not_ecc/);
    }
    await third("representative", "Ecco Rep GmbH", "CZ");
    await third("managed_by", "Steuerbüro Becker", "SK");
  });

  it("#13 pagos: solo transiciones permitidas y lo cobrado no cambia", async () => {
    const [{ id }] = await svc<{ id: string }>(`insert into public.service_payments (entity_id, item_id, price_ref, amount_cents) values ($1, 'alta-oss', 'p@1', 15000) returning id`, [E]);
    const upd = (set: string) => svc(`update public.service_payments set ${set} where id = $1`, [id]);
    await expect(upd(`status = 'refunded', paid_at = now(), refunded_at = now()`)).rejects.toThrow(/service_payment_transition_invalid/);
    await expect(upd(`status = 'refund_pending', paid_at = now()`)).rejects.toThrow(/service_payment_transition_invalid/);
    await upd(`status = 'paid', paid_at = now()`);
    await expect(upd(`status = 'pending'`)).rejects.toThrow(/service_payment_transition_invalid/);
    await expect(upd(`amount_cents = 1`)).rejects.toThrow(/service_payment_immutable/);
    await expect(upd(`price_ref = 'otro'`)).rejects.toThrow(/service_payment_immutable/);
    await upd(`acceptance = 'accepted', decided_at = now()`);
    await expect(upd(`acceptance = 'pending'`)).rejects.toThrow(/service_payment_acceptance_invalid/);
    await upd(`status = 'refund_pending'`);
    await upd(`status = 'refunded', refunded_at = now()`);
    await expect(upd(`status = 'paid'`)).rejects.toThrow(/service_payment_transition_invalid/);
    // Rechazo: pagado pasa a devolución pendiente y rechazado a la vez.
    const [{ id: id2 }] = await svc<{ id: string }>(`insert into public.service_payments (entity_id, item_id, price_ref, amount_cents, status, paid_at) values ($1, 'alta-oss', 'p@1', 15000, 'paid', now()) returning id`, [E]);
    await svc(`update public.service_payments set status = 'refund_pending', acceptance = 'declined', decided_at = now() where id = $1`, [id2]);
    await expect(svc(`update public.service_payments set acceptance = 'accepted' where id = $1`, [id2])).rejects.toThrow(/service_payment_acceptance_invalid/);
  });

  it("#13 la purga de pagos cuenta los 6 años desde la devolución, no desde el pago", async () => {
    await t.db.query(`delete from public.service_payments`);
    const P = await seedOwner(t, W, "LU");
    const ins = (status: string, paid: string, refunded: string | null) =>
      t.db.query(
        `insert into public.service_payments (entity_id, item_id, price_ref, amount_cents, status, paid_at, refunded_at, created_at) values ($1, 'alta-oss', 'p@1', 100, $2, now() - $3::interval, now() - $4::interval, now() - interval '8 years')`,
        [P, status, paid, refunded],
      );
    await ins("refunded", "7 years", "5 years"); // pagado hace 7 años y devuelto hace 5: se conserva
    await ins("refunded", "8 years", "7 years"); // devuelto hace 7: se purga
    await ins("paid", "7 years", null); // pagado hace 7: se purga
    expect(await svc(`select public.service_payments_purge() as n`)).toEqual([{ n: 2 }]);
    expect((await t.db.query(`select status from public.service_payments where entity_id = $1`, [P])).rows).toEqual([{ status: "refunded" }]);
  });
});

describe("segunda auditoría de D1 (F1–F4)", () => {
  let t: TestDb;
  let E: string;
  const svc = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => t.asService<T>(sql, params);

  beforeAll(async () => {
    t = await createTestDb();
    await t.users(U, W, ADMIN);
    await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin')`, [ADMIN]);
    await t.db.query(`update public.provider_capabilities set confirmed = true, insurance_confirmed_at = now(), confirmed_by = $1`, [ADMIN]);
    E = await seedOwner(t, U, "DE");
  }, 60_000);

  it("F1 el encargo no pierde el alcance ni el mandato de una representación de ECC en uso; sí tras hand_back", async () => {
    const eng = await acceptedEngagement(t, E, ["fiscal-representation", "gpsr-responsible-person", "vat-returns"]);
    await t.db.query(`update public.engagements set mandate_signed_at = now() where id = $1`, [eng]);
    await t.db.query(`update public.engagements set status = 'active' where id = $1`, [eng]);
    await svc(`insert into public.country_registrations (entity_id, country, kind, representative, engagement_id) values ($1, 'ES', 'vat', 'ecc', $2)`, [E, eng]);
    await svc(`insert into public.country_registrations (entity_id, country, kind, representative, engagement_id) values ($1, 'ES', 'gpsr_rp', 'ecc', $2)`, [E, eng]);
    const patch = (p: object) => svc(`select public.admin_engagement_update($1, 'a@x.test', $2, $3) as ok`, [ADMIN, eng, JSON.stringify(p)]);
    const state = () => t.one<{ scopes: string[]; mandate: boolean }>(`select scopes, mandate_signed_at is not null as mandate from public.engagements where id = $1`, [eng]);
    const before = await state();
    await expect(patch({ scopes: ["gpsr-responsible-person", "vat-returns"] })).rejects.toThrow(/engagement_representation_in_use/);
    await expect(patch({ scopes: ["fiscal-representation", "vat-returns"] })).rejects.toThrow(/engagement_representation_in_use/);
    await expect(patch({ mandate_signed_at: null })).rejects.toThrow(/engagement_representation_in_use/);
    await expect(patch({ scopes: ["vat-returns"], mandate_signed_at: null })).rejects.toThrow(/engagement_representation_in_use/);
    // También fuera de 'active' (no lo cubre eng_rep_mandate) y también para el servidor sin la función.
    await expect(t.db.query(`update public.engagements set scopes = '{vat-returns}' where id = $1`, [eng])).rejects.toThrow(/engagement_representation_in_use/);
    expect(await state()).toEqual(before);
    // Añadir un alcance o cambiar la fecha del mandato (sin quitarlo) sí se puede.
    expect(await patch({ scopes: ["fiscal-representation", "gpsr-responsible-person", "vat-returns", "oss-returns"] })).toEqual([{ ok: true }]);
    expect(await patch({ mandate_signed_at: "2026-12-01T10:00:00Z" })).toEqual([{ ok: true }]);
    // Devueltos los registros al cliente, el encargo ya puede perder la representación y el mandato.
    expect(await svc(`select public.admin_registrations_hand_back($1, 'a@x.test', $2) as n`, [ADMIN, eng])).toEqual([{ n: 2 }]);
    expect(await patch({ scopes: ["vat-returns"], mandate_signed_at: null })).toEqual([{ ok: true }]);
    expect(await state()).toEqual({ scopes: ["vat-returns"], mandate: false });
  });

  it("F2 los nombres reservados no se saltan con separadores, invisibles, ancho completo, homoglifos ni cifras", async () => {
    const reserved = (name: string) => t.one<{ r: boolean }>(`select app_private.is_reserved_provider_name($1) as r`, [name]).then((x) => x.r);
    const blocked = [
      "ECC", "ecc", "E.C.C.", "E.C.C. Spain SL", "Grupo ECC", "E C C", "E-C-C", "E_C_C", "E / C / C", "E CC",
      "ECC​", "E​CC", "E⁠C­C", "﻿ECC", "E‎CC", "ＥＣＣ", "𝐄𝐂𝐂", "Ⓔⓒⓒ", "ÉCC",
      "ЕСС" /* cirílico */, "EСC" /* C cirílica */, "ΕCC" /* E griega */,
      "European Commerce Compliance", "EUROPEAN-COMMERCE-COMPLIANCE S.L.", "Eur0pean Commerce Compliance", "European Commerce Comp1iance",
      "European Commerce Comp|iance", "Еurореаn Соmmеrсе Соmрliаnсе" /* cirílico */, "E u r o p e a n  Commerce  Compliance",
      "Praetoria", "Praetória Consultores", "Grupo PRAETORIA", "Prætoria", "PRÆTORIA", "Praet0ria", "PRAETORlA", "Pr43t0r1a",
      "PRAETOR|A", "Praetor!a", "praet|oria", "Prae‍toria", "Ρraetoria" /* P griega */, "ＰＲＡＥＴＯＲＩＡ",
      // Tercera auditoría (N2): confusables de Unicode de las letras reservadas.
      "ᴇᴄᴄ" /* ᴇᴄᴄ versalitas */, "ꓰꓚꓚ" /* ꓰꓚꓚ lisu */, "ᎬᏟᏟ" /* ᎬᏟᏟ cheroqui */,
      "ꭼꮯꮯ" /* cheroqui minúsculas */, "ⲈⲤⲤ" /* ⲈⲤⲤ copto */, "ЄСС" /* ЄСС */, "ƐCC" /* ƐCC */,
      "ϵCC" /* ϵCC */, "ℇCC" /* ℇCC */, "\u{1F174}\u{1F172}\u{1F172}" /* 🅴🅲🅲 */, "\u{1F154}\u{1F152}\u{1F152}" /* 🅔🅒🅒 */,
      "\u{1F1EA}\u{1F1E8}\u{1F1E8}" /* indicadores regionales */, "\u{1F134}\u{1F132}\u{1F132}" /* 🄴🄲🄲 */,
      "Prɑetoria" /* ɑ */, "Pгaetoria" /* г */, "PʀAETORIA" /* ʀ */, "Praetorɩa" /* ɩ */,
      "PRAETORǀA" /* ǀ */, "PRAETOR│A" /* │ */, "PRAETOR∣A" /* ∣ */, "PRAETOR￨A" /* ￨ */, "PRAETOR¦A" /* ¦ */,
      "European Commerce Comp│iance", "ᴘʀᴀᴇᴛᴏʀɪᴀ" /* ᴘʀᴀᴇᴛᴏʀɪᴀ */,
      "ꓑꓣꓮꓰꓔꓳꓣꓲꓮ" /* lisu */, "\u{1F17F}\u{1F181}\u{1F170}\u{1F174}\u{1F183}\u{1F17E}\u{1F181}\u{1F178}\u{1F170}",
      "ᴇᴜʀᴏᴘᴇᴀɴ ᴄᴏᴍᴍᴇʀᴄᴇ ᴄᴏᴍᴘʟɪᴀɴᴄᴇ",
      // N6: iniciales con punto que forman «ecc», y & o coma pegados a la palabra.
      "E. C. C.", "E.C.C", "E.CC", "A. ECC", "Grupo ECC, S.L.", "ECC&Partners", "E#C#C",
      // Cuarta auditoría: formas jurídicas con punto tras «E.C.C.» (la unión de iniciales hacía «eccsl»), iniciales que
      // no forman una serie uniforme con las de delante, y separadores mixtos.
      "E.C.C. S.L.", "E.C.C. S.A.", "E.C.C. S.L.U.", "E.C.C. B.V.", "E.C.C. N.V.", "E.C.C. S.p.A.", "E.C.C. S.r.l.", "E.C.C. S.E.",
      "E.C.C. L.L.C.", "E.C.C. S.A.S.", "E.C.C. S.A.R.L.", "E.C.C. G.m.b.H.", "E.C.C. e.K.", "E.C.C.S.L.", "Grupo E.C.C. S.L.",
      "E. C. C. S. L.", "Е.С.С. S.L." /* cirílico */, "ᴇ.ᴄ.ᴄ. s.ʟ.", "E.C.C.1.", "A. E.C.C.", "S.L. E.C.C.", "S.L. E. C. C.",
      "J. E.C.C.", "1.E.C.C.", "E-C-C. S.L.", "Ec.c. S.L.", "E.C-C. S.L.", "E.C. C. S.L.",
      // Sigma lunada (NFKD la convertía en σ/Σ antes del mapa).
      "ΕϹϹ", "EϹϹ", "eϲϲ", "ЕϹϹ", "ΕϹϹ Spain SL",
      // , ; & pegados a la letra siguiente valen como punto (también el signo de interrogación griego y la coma pequeña).
      "E,C.C.", "E.C,C.", "E,C,C", "E;C;C", "E&C&C", "E\u037EC\u037EC", "E\uFE50C\uFE50C", "E,C.C. S.L.",
      // Mayúsculas de letras del mapa, «rn» por «m» y más confusables.
      "PRAETORƖA" /* Ɩ U+0196 */, "PRⱭETORIA" /* Ɑ U+2C6D */, "European Cornmerce Cornpliance", "Praetorla",
      "ⴹCC", "⋿CC", "℮CC", "ҽCC", "ꬲCC", "ɇCC", "ᗴCC", "Eƈƈ", "Eȼȼ", "Eꞓꞓ", "EϾϾ", "Eᑕᑕ", "Praetօria" /* օ armenia */,
      "Praetoɾia" /* ɾ */, "⍴raetoria" /* ⍴ */, "European Commerce Compliaηce" /* η */, "Eսropean Commerce Compliance" /* ս */,
      // Quinta revisión: el rescate de iniciales no se abre con invisibles, saltos de línea, «iniciales» decorativas ni más
      // de una inicial delante; los caracteres de compatibilidad (™ Ⓡ ¹ ª №…) no se pegan a la palabra; mayúsculas
      // armenias, Ɪ y ͼ; más de 480 caracteres tras NFKD (27 × U+FDFA).
      "ⁱ.E.C.C.", "ᵢ.E.C.C.", "ℹ.E.C.C.", "ⓘ.E.C.C.", "🅸.E.C.C.", "🇮.E.C.C.", "ᴶ.E.C.C.", "ʲ.E.C.C.", "ⅈ.E.C.C.", "ℓ.E.C.C.",
      "㏂E.C.C.", "㏘E.C.C.", "ⁱ. E. C. C.", "ⓘ. E. C. C. S.L.", "J.\u000AE. C. C.", "Holdings J.\u000AE. C. C.",
      "J.\u000D\u000AE. C. C.", "J.\u2028E. C. C.", "J.\u2029E. C. C.", "J.\u0085E. C. C.", "J.\u000BE. C. C.",
      "J.\u0009E. C. C.", "J.\u1680E. C. C.", "S.\u{1BCA0}L. E. C. C.", "S.\u{1D173}L. E. C. C.", "S.\uFFF9L. E. C. C.",
      "S.\u0483L. E. C. C.", "S.\u{E0100}L. E. C. C.", "S.\u2800L. E. C. C.", "E,\u{1BCA0}C.C.", "E.C,\u{1BCA0}C.",
      "E,\u{1BCA0}C,\u{1BCA0}C", "E;\u{1D173}C;\u{1D173}C", "E&\uFFF9C&\uFFF9C", "E,\u0483C.C.", "E,\u2800C.C.",
      "E,\u{E0100}C.C.", "E,\u2028C,\u2028C", "S.L.E.C.C.", "P.T.E.C.C.", "A.B.E.C.C.", "S. L. E. C. C.", "P. T. E. C. C.",
      "S. A. E. C. C.", "ECC™", "ECC℠", "ECC™ Spain SL", "Grupo ECC™", "ECC™, S.L.", "™ECC", "ECC¹", "ECC²", "ECCª", "ECCº",
      "№ECC", "ECCⓇ", "ECC℡", "E.C.C™", "E. C. C™", "E C C™", "ECCˢ", "ECCᵀᴹ", "ᵃECC", "ﷺ".repeat(160), "𜳚𜳘𜳘", "PRAETՕRIA",
      "Eͼͼ", "PRAETORꞮA", "EՍROPEAN COMMERCE COMPLIANCE", "ﷺ".repeat(27), "PГAETORIA",
      // N7: más de 200 caracteres (o más de 480 tras NFKD) es reservado: falla del lado seguro y acota el coste.
      "ECC" + " ".repeat(198), "x".repeat(201),
    ];
    for (const name of blocked) expect(await reserved(name), JSON.stringify(name)).toBe(true);
    // Regla de «ecc»: palabra suelta (sus letras pueden ir separadas), nunca dentro de otra palabra.
    const allowed = [
      "Ecco Shoes", "Deccan Ltd", "Ecco Rep GmbH", "Secco Srl", "Becc Advisors", "Rebecca Collins", "Ecc1", "E-Commerce Consulting SL",
      "E C Consulting", "Accountancy Partners", "Pretoria Tax (Pty) Ltd", "Euro Commerce GmbH", "Steuerbüro Becker", "日本税理士法人",
      "Компания Альфа", "TVA Conseil SARL",
      // N6: sin cambiar cifras en la regla de «ecc», y la coma, & o las iniciales de otro nombre no unen letras.
      "3CC Logistics", "Studio 3CC", "E, C & C Partners LLP", "J. E. C. C. Holdings", "E C, C", "E.C. Consult", "Steuerberatung E.C.",
      "ECCO Sko A/S", "E C Collins & Co", "Lecce Servizi", "Cecco & Figli",
      // Cuarta auditoría: series uniformes de iniciales, separadores seguidos de espacio, Σ griega y 200 caracteres justos.
      "J.E.C.C.", "J.E.C.C. S.L.", "E, C; C", "Corn Trading", "Martin & Co", "ΕΣΣ Σύμβουλοι", "Σίσσυ ΑΕ", "x".repeat(200),
      // Quinta revisión: una sola inicial ASCII delante (con espacios Unicode como espacio), comas con espacio, marcas
      // comerciales tras otra palabra, escrituras sin homoglifos y nombres largos de verdad.
      "J.E.C.C.", "J. E. C. C. Holdings", "J.E.C.C. S.L.", "Grupo J.E.C.C.", "J.E.C.C", "Holdings J. E. C. C.",
      "E, C & C Partners LLP", "E C, C", "E, C; C", "E, C, C", "E,\u00A0C,\u00A0C", "Müller & Co", "ECCO™", "ECCO Shoes™",
      "Eccé Studio", "Ecce Homo™", "Acme™ Logistics", "Deccan™ Ltd", "Société Générale", "Ессентуки ООО", "ＡＣＭＥ Trading",
      "가".repeat(160), "각".repeat(160), "ﬃ".repeat(160), "ﷺ Trading", "J.\u00A0E.\u00A0C.\u00A0C.", "J. E. C. C.\u00A0Holdings",
      "E﹐ C﹐ C", "J.\u202FE.\u202FC.\u202FC. S.L.", "JECC Müller GmbH",
    ];
    for (const name of allowed) expect(await reserved(name), JSON.stringify(name)).toBe(false);
    expect(await reserved(null as unknown as string)).toBe(false);
    expect(await reserved("ECC" + " ".repeat(197))).toBe(true);
    // Coste acotado: más de 200 caracteres, o más de 480 tras NFKD, no se analiza. El peor caso que sí se analiza es
    // 26 × U+FDFA (468 caracteres tras NFKD).
    let t0 = performance.now();
    expect(await reserved("a" + "́".repeat(20000) + "̣".repeat(20000))).toBe(true);
    expect(performance.now() - t0).toBeLessThan(1000);
    t0 = performance.now();
    expect(await reserved("\uFDFA".repeat(200))).toBe(true);
    expect(performance.now() - t0).toBeLessThan(1000);
    t0 = performance.now();
    expect(await reserved("\uFDFA".repeat(26))).toBe(false);
    expect(performance.now() - t0).toBeLessThan(1000);
    // Y por el check, como cliente y como servidor.
    await t.db.query(`update public.profiles set privacy_accepted_at = now() where id = $1`, [U]);
    await expect(
      t.as(U, "aal1", `insert into public.country_registrations (entity_id, country, kind, representative, representative_name) values ($1, 'PL', 'vat', 'third_party', $2)`, [E, "E / C / C"]),
    ).rejects.toThrow(/reg_names_not_ecc/);
    await expect(
      svc(`insert into public.country_registrations (entity_id, country, kind, managed_by, managed_by_name) values ($1, 'PL', 'vat', 'third_party', $2)`, [E, "ЕСС"]),
    ).rejects.toThrow(/reg_names_not_ecc/);
    await t.as(U, "aal1", `insert into public.country_registrations (entity_id, country, kind, representative, representative_name) values ($1, 'PL', 'vat', 'third_party', $2)`, [E, "Ecco Shoes"]);
  });

  it("F2 el mapa de homoglifos es 1:1, sin ASCII ni repetidos, y NFKD no cambia ningún carácter de su izquierda", async () => {
    const src = (await t.one<{ src: string }>(`select prosrc as src from pg_proc where proname = 'is_reserved_provider_name'`)).src;
    const maps = [...src.matchAll(/translate\(lower\(translate\(x,\s*'([^']*)',\s*'([^']*)'\)/g)].map((m) => [m[1], m[2]]);
    const second = src.match(/\)\),\s*'([^']*)',\s*'([^']*)'\) end as w/);
    expect(maps).toHaveLength(1);
    expect(second?.slice(1)).toEqual(maps[0]); // las dos pasadas usan el mismo mapa
    const [from, to] = maps[0].map((x) => [...x]);
    expect(from.length).toBeGreaterThan(200);
    expect(to).toHaveLength(from.length);
    expect(from.filter((c, i) => from.indexOf(c) !== i)).toEqual([]);
    expect(from.filter((c) => c.codePointAt(0)! < 128)).toEqual([]);
    expect(to.filter((c) => !/^[a-z|]$/.test(c))).toEqual([]);
    const unstable = await t.db.query<{ c: string }>(`select c from unnest($1::text[]) c where normalize(c, nfkd) <> c`, [from]);
    expect(unstable.rows).toEqual([]);
    // Lo que se traduce antes de NFKD (ϲ Ϲ) sí cambiaría con NFKD; por eso va antes.
    expect((await t.one<{ n: string }>(`select normalize('ϲϹ', nfkd) as n`)).n).not.toBe("ϲϹ");
    // En ASCII, A-Z a a-z con translate, sin lower() (que depende de la colación).
    expect(src).toContain("then translate(x, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') else");
  });

  it("F2 la segunda pasada del mapa recoge la mayúscula de una letra del mapa que no está en él", async () => {
    const src = (await t.one<{ src: string }>(`select prosrc as src from pg_proc where proname = 'is_reserved_provider_name'`)).src;
    const from = src.match(/translate\(lower\(translate\(x,\s*'([^']*)'/)![1];
    // Г no está en el mapa; su minúscula г sí (como r). Solo la segunda pasada, tras lower(), la convierte.
    expect(from).not.toContain("Г");
    expect(from).toContain("г");
    expect((await t.one<{ l: string }>(`select lower('Г') as l`)).l).toBe("г"); // colación de PGlite: C.UTF-8
    const r = (n: string) => t.one<{ r: boolean }>(`select app_private.is_reserved_provider_name($1) as r`, [n]).then((x) => x.r);
    expect(await r("PГAETORIA")).toBe(true);
    expect(await r("PГAETOR")).toBe(false);
  });

  it("F5 nombres de terceros: algo más que espacios, una sola línea y sin invisibles", async () => {
    await t.db.query(`update public.profiles set privacy_accepted_at = now() where id = $1`, [U]);
    const ins = (col: "managed_by_name" | "representative_name", name: string, country = "LT") => {
      const role = col === "managed_by_name" ? "managed_by" : "representative";
      return t.as(U, "aal1", `insert into public.country_registrations (entity_id, country, kind, ${role}, ${col}) values ($1, $3, 'vat', 'third_party', $2)`, [E, name, country]);
    };
    for (const col of ["managed_by_name", "representative_name"] as const) {
      await expect(ins(col, "   ")).rejects.toThrow(/country_registrations_(managed_by|representative)_name_check/);
      for (const bad of ["Acme\nLtd", "Acme\tLtd", "Acme\u0085Ltd", "Acme\u2028Ltd", "Acme\u2029Ltd", "Acme\u007FLtd", "Acme\u200BLtd",
        "Acme\u00ADLtd", "Acme\uFE0FLtd", "Acme\u{E0100}Ltd", "Acme\u{E0041}Ltd", "Acme\u{1BCA0}Ltd", "Acme\u{1D173}Ltd", "Acme\u2060Ltd"]) {
        await expect(ins(col, bad), JSON.stringify(bad)).rejects.toThrow(/reg_names_single_line/);
      }
    }
    // ZWNJ y ZWJ los necesitan el persa y las escrituras índicas: se admiten (la función de nombres reservados los quita).
    await ins("representative_name", "مشاور\u200Cپارس");
    await ins("managed_by_name", "Acme Ltd", "LV");
  });

  it("F3 la purga no borra un encargo con documentos enlazados (dejaría ver a cualquier miembro lo reservado)", async () => {
    const eng = (await t.one<{ id: string }>(`insert into public.engagements (entity_id, reference, status, scopes, mode, ended_at) values ($1, 'ECC-E-2019-0101', 'cancelled', '{oss-returns}', 'direct', now() - interval '7 years') returning id`, [E])).id;
    const bare = (await t.one<{ id: string }>(`insert into public.engagements (entity_id, reference, status, scopes, mode, ended_at) values ($1, 'ECC-E-2019-0102', 'cancelled', '{oss-returns}', 'direct', now() - interval '7 years') returning id`, [E])).id;
    const [{ id: doc }] = await svc<{ id: string }>(
      `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at, engagement_id, uploaded_by_staff) values ($1, $2, 'Informe interno', 'registration_certificate', 'application/pdf', 10, $3, now(), $4, true) returning id`,
      [E, `${E}/${randomUUID()}.pdf`, "d".repeat(64), eng],
    );
    expect(await svc(`select public.engagements_purge() as n`)).toEqual([{ n: 1 }]);
    expect((await t.db.query(`select id from public.engagements where id = any ($1) order by id`, [[eng, bare]])).rows).toEqual([{ id: eng }]);
    expect(await t.one(`select engagement_id from public.documents where id = $1`, [doc])).toEqual({ engagement_id: eng });
    // N5: tampoco se borra por otra vía (documents.engagement_id es ON DELETE RESTRICT, no SET NULL). service_role no
    // tiene DELETE en engagements; ni el propietario de las tablas lo consigue.
    await expect(svc(`delete from public.engagements where id = $1`, [eng])).rejects.toThrow(/permission denied/);
    await expect(t.db.query(`delete from public.engagements where id = $1`, [eng])).rejects.toThrow(/foreign key/);
    expect(await t.one(`select engagement_id from public.documents where id = $1`, [doc])).toEqual({ engagement_id: eng });
    expect(await t.one(`select confdeltype from pg_constraint where conrelid = 'public.documents'::regclass and contype = 'f' and conkey = array[(select attnum from pg_attribute where attrelid = 'public.documents'::regclass and attname = 'engagement_id')]`))
      .toEqual({ confdeltype: "r" });
    // Sin el documento (borrado por su propia vía), el encargo ya se purga.
    await svc(`delete from public.documents where id = $1`, [doc]);
    expect(await svc(`select public.engagements_purge() as n`)).toEqual([{ n: 1 }]);
  });

  it("F4 un bucket entity-documents que ya existía (público, sin límites) queda privado y con los límites", async () => {
    const pre = await createTestDb({ migrate: false });
    await pre.db.query(`insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('entity-documents', 'entity-documents', true, null, null)`);
    for (const f of migrationFiles()) await pre.db.exec(readSql(f));
    expect(await pre.one(`select public, file_size_limit::int as size, allowed_mime_types as mimes from storage.buckets where id = 'entity-documents'`)).toEqual({
      public: false, size: 10485760, mimes: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
    });
  }, 60_000);
});
