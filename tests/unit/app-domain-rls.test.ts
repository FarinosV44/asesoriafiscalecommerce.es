/**
 * Dominio del área privada (supabase/migrations/*_app_domain.sql, unidad D1) sobre PGlite: aislamiento entre entidades
 * con aal1 y aal2, anónimos, sesiones anónimas de Supabase, roles de la entidad (owner, admin, member, viewer), personal
 * (el admin no lee nada por RLS; el profesional solo con expediente abierto asignado a la entidad), filas gestionadas por
 * ECC de solo lectura para el cliente, alta de empresas, storage por ruta de entidad y referencias cruzadas.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/pglite";

const A = "a0000000-0000-4000-8000-000000000001"; // owner de EA
const M = "a0000000-0000-4000-8000-000000000002"; // member de EA
const V = "a0000000-0000-4000-8000-000000000003"; // viewer de EA
const AD = "a0000000-0000-4000-8000-000000000004"; // admin (de la entidad) de EA
const B = "b0000000-0000-4000-8000-000000000001"; // owner de EB (otro cliente)
const PRO = "c0000000-0000-4000-8000-000000000001"; // profesional
const SUP = "c0000000-0000-4000-8000-000000000002"; // soporte
const ADMIN = "c0000000-0000-4000-8000-000000000003"; // administrador del despacho
const MF = "d0000000-0000-4000-8000-000000000001"; // con factor verificado
const NP = "d0000000-0000-4000-8000-000000000002"; // sin ninguna aceptación (ni privacidad ni condiciones)

let t: TestDb;
let EA: string;
let EB: string;
let ENG: string;
let regClient: string;
let regEcc: string;
let regB: string;
let docClient: string;
let docStaff: string;
let objectName: string;
let caseA: string;

const AALS = ["aal1", "aal2"] as const;
/** Denegado por la RLS o, antes, por el disparador de registros o un check (los BEFORE corren antes que el WITH CHECK). */
const DENIED_ECC = /row-level security|registration_engagement_not_active|reg_ecc_needs_engagement/;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => t.one<T>(sql, params);
const count = async (sql: string, params: unknown[] = []) => (await one<{ n: number }>(`select count(*)::int as n from (${sql}) q`, params)).n;

/**
 * Plan de una lectura de storage.objects (N1): los únicos SubPlan admitidos son el EXISTS de las políticas sobre
 * documents, como búsqueda por fila en el índice único de storage_path (`SubPlan exists_N` con Index Scan) o como subplan
 * hash calculado una vez (`hashed SubPlan exists_to_any_N`). Nunca un recorrido de documents por cada objeto, ni la
 * comparación con el array entero de rutas visibles (`name = ANY ((InitPlan …))`, O(objetos × documentos)), ni funciones
 * de app_private (SECURITY DEFINER) por fila.
 */
function expectStoragePlan(plan: string) {
  expect(plan).not.toMatch(/app_private\./);
  expect(plan).not.toMatch(/name = ANY \(\(InitPlan/);
  const lines = plan.split("\n");
  const headers = lines.map((l, i) => ({ i, m: l.match(/^(\s*)SubPlan (\w+)/) })).filter((x) => x.m);
  expect(headers.length, plan).toBeGreaterThan(0);
  for (const { i, m } of headers) {
    const [, indent, name] = m!;
    expect(name, plan).toMatch(/^exists(_to_any)?_\d+$/);
    const end = lines.findIndex((l, j) => j > i && l.search(/\S/) <= indent.length);
    const body = lines.slice(i + 1, end < 0 ? undefined : end).join("\n");
    expect(body, plan).toMatch(/on documents d/);
    if (name.startsWith("exists_to_any")) {
      // Convertido a ANY: solo vale en forma hash (una pasada); un ANY sin hash recorrería documents por cada objeto.
      expect(plan).toContain(`hashed SubPlan ${name}`);
    } else {
      // Por fila: tiene que ser la búsqueda por el índice de storage_path.
      expect(body, plan).toMatch(/Index (Only )?Scan using documents_storage_path_key on documents d/);
      expect(body, plan).not.toMatch(/Seq Scan on documents/);
    }
  }
}

/** Lectura de cada tabla del dominio filtrada a la entidad EA: si la RLS fallara, otro usuario vería filas. */
const EA_READS: Record<string, string> = {
  entities: `select id from public.entities where id = $1`,
  entity_members: `select user_id from public.entity_members where entity_id = $1`,
  engagements: `select id from public.engagements where entity_id = $1`,
  country_registrations: `select id from public.country_registrations where entity_id = $1`,
  deadline_marks: `select deadline_key from public.deadline_marks where entity_id = $1`,
  custom_deadlines: `select id from public.custom_deadlines where entity_id = $1`,
  sales_imports: `select id from public.sales_imports where entity_id = $1`,
  oss_sales: `select id from public.oss_sales where entity_id = $1`,
  documents: `select id from public.documents where entity_id = $1`,
  service_payments: `select id from public.service_payments where entity_id = $1`,
  deadline_alert_prefs: `select topic from public.deadline_alert_prefs where entity_id = $1`,
  cases: `select id from public.cases where entity_id = $1`,
  "storage.objects": `select name from storage.objects where bucket_id = 'entity-documents' and name like $1 || '/%'`,
};

/**
 * D8 (auditoría H3, supabase/migrations/20261207190000_documents_client.sql) RETIRA la política permisiva de lectura
 * `entity_documents_select` de storage.objects: el cliente ya no lee objetos del bucket (el servidor firma las descargas con la clave de
 * servicio, después de leer la fila con la sesión). Siguen las restrictivas, y entre ellas `entity_documents_select_guard` («solo lo
 * que se ve en documents»), que es la que protege el bucket si otra migración añade algún día una política permisiva de lectura. Estas
 * pruebas siguen verificando esa guarda (visibilidad por rol, documentos del encargo, forma del plan N1) con una política permisiva de
 * PRUEBA que hace de «otra migración»; que sin ella el cliente no lee nada lo prueba el test «sin política permisiva» de más abajo.
 */
const PROBE_POLICY = `create policy d1_probe_read on storage.objects for select to authenticated using (bucket_id = 'entity-documents')`;

beforeAll(async () => {
  t = await createTestDb();
  await t.db.query(PROBE_POLICY);
  await t.users(A, M, V, AD, B, PRO, SUP, ADMIN, MF);
  await t.pendingUsers(NP); // sin ninguna aceptación (LEGAL-2)
  await t.db.query(`update public.profiles set privacy_accepted_at = now(), privacy_policy_version = '2026-12-03' where id <> $1`, [NP]);
  await t.db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [MF]);
  await t.db.query(
    `insert into public.staff (user_id, role, display_name, verified_credentials) values
       ($1, 'professional', 'Laura Profesional', 'Asesora fiscal colegiada'), ($2, 'support', 'Soporte', null), ($3, 'admin', 'Admin', null)`,
    [PRO, SUP, ADMIN],
  );

  EA = (await one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment, vat_number) values ($1, 'Acme GmbH', 'DE', 'DE811907980') returning id`, [A])).id;
  EB = (await one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Beta SARL', 'FR') returning id`, [B])).id;
  await t.db.query(
    `insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member'), ($1, $4, 'viewer'), ($1, $5, 'admin'), ($6, $7, 'owner')`,
    [EA, A, M, V, AD, EB, B],
  );

  ENG = (await one<{ id: string }>(
    `insert into public.engagements (entity_id, reference, status, scopes, mode, conflict_checked_at, kyc_completed_at, engagement_letter_signed_at, accepted_at, accepted_by)
     values ($1, 'ECC-E-2026-0001', 'active', '{vat-returns}', 'direct', now(), now(), now(), now(), $2) returning id`,
    [EA, ADMIN],
  )).id;
  regClient = (await one<{ id: string }>(`insert into public.country_registrations (entity_id, country, kind, status, identifier) values ($1, 'DE', 'vat', 'granted', 'DE811907980') returning id`, [EA])).id;
  regEcc = (await one<{ id: string }>(`insert into public.country_registrations (entity_id, country, kind, status, managed_by, engagement_id) values ($1, 'ES', 'vat', 'granted', 'ecc', $2) returning id`, [EA, ENG])).id;
  regB = (await one<{ id: string }>(`insert into public.country_registrations (entity_id, country, kind) values ($1, 'FR', 'vat') returning id`, [EB])).id;
  await t.db.query(
    `insert into public.deadline_marks (entity_id, deadline_key, state, calendar_version, marked_by_staff) values ($1, '303-2026-1', 'filed', '2026.11-c3', false), ($1, '349-2026-1', 'filed', '2026.11-c3', true)`,
    [EA],
  );
  await t.db.query(`insert into public.custom_deadlines (entity_id, due_on, title) values ($1, '2026-12-31', 'Renovar poder')`, [EA]);
  await t.db.query(`insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents) values ($1, 2026, 1, 'FR', 120000)`, [EA]);
  await t.asService(
    `select * from public.sales_import_commit($1, $2, 'csv_generic', 'generic-1', $3, 1200, '{2026-02}', 3, 3, '{}', $4)`,
    [EA, A, "a".repeat(64), JSON.stringify([{ year: 2026, month: 2, destination_country: "IT", net_amount_cents: 50000 }])],
  );
  objectName = `${EA}/${randomUUID()}.pdf`;
  await t.db.query(`insert into storage.objects (bucket_id, name) values ('entity-documents', $1)`, [objectName]);
  docClient = (await one<{ id: string }>(
    `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at, uploaded_by)
     values ($1, $2, 'Certificado de alta', 'registration_certificate', 'application/pdf', 2048, $3, now(), $4) returning id`,
    [EA, objectName, "b".repeat(64), A],
  )).id;
  docStaff = (await one<{ id: string }>(
    `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at, uploaded_by_staff)
     values ($1, $2, 'Hoja de encargo', 'engagement_letter', 'application/pdf', 4096, $3, now(), true) returning id`,
    [EA, `${EA}/${randomUUID()}.pdf`, "c".repeat(64)],
  )).id;
  await t.db.query(
    `insert into public.service_payments (entity_id, payer_id, item_id, price_ref, amount_cents, stripe_checkout_session_id) values ($1, $2, 'alta-oss', 'prices:oss-ioss#0@D-047', 15000, 'cs_test_1')`,
    [EA, A],
  );
  await t.db.query(`insert into public.deadline_alert_prefs (entity_id, user_id, topic, days_before) values ($1, $2, 'oss', 7)`, [EA, A]);
  caseA = (await one<{ id: string }>(`insert into public.cases (client_id, entity_id, service_id, title) values ($1, $2, 'oss', 'Alta OSS') returning id`, [A, EA])).id;
}, 60_000);

describe("los datos de prueba existen", () => {
  it("cada tabla tiene filas de EA (la prueba de aislamiento no pasa por estar vacía)", async () => {
    for (const [table, sql] of Object.entries(EA_READS)) expect(await count(sql, [EA]), table).toBeGreaterThan(0);
  });
});

describe("otro cliente no lee ni escribe nada de la entidad ajena", () => {
  for (const [table, sql] of Object.entries(EA_READS)) {
    it(`${table}: ni B, ni el admin del despacho, ni soporte, con aal1 ni con aal2`, async () => {
      for (const who of [B, ADMIN, SUP, PRO]) for (const aal of AALS) expect(await t.as(who, aal, sql, [EA]), `${table} ${who} ${aal}`).toEqual([]);
    });
  }

  it("un anónimo (sin sesión) no lee ninguna tabla del dominio", async () => {
    // storage.objects: como en Supabase, anon tiene privilegios de tabla; la RLS no le deja ver nada (abajo).
    for (const table of Object.keys(EA_READS).filter((x) => x !== "cases" && x !== "storage.objects")) {
      await expect(t.as(null, "aal1", `select * from ${table.includes(".") ? table : `public.${table}`}`), table).rejects.toThrow(/permission denied/);
    }
  });

  it("una sesión anónima de Supabase (is_anonymous) no ve nada, ni siquiera de una entidad suya", async () => {
    for (const [table, sql] of Object.entries(EA_READS)) expect(await t.as(A, "aal1", sql, [EA], { is_anonymous: true }), table).toEqual([]);
    await expect(t.as(A, "aal1", `select public.create_entity('Anon Ltd', 'GB', null)`, [], { is_anonymous: true })).rejects.toThrow(/permission denied/);
    await expect(t.as(A, "aal1", `select public.open_client_case($1, 'oss', 'x', 'y')`, [EA], { is_anonymous: true })).rejects.toThrow(/not authenticated/);
    expect(await t.as(A, "aal1", `select * from public.entity_contacts($1)`, [EA], { is_anonymous: true })).toEqual([]);
  });

  for (const aal of AALS) {
    it(`B (${aal}) no escribe en EA: ni altas, ni cambios, ni borrados`, async () => {
      const before = await one(`select (select count(*)::int from public.country_registrations) r, (select count(*)::int from public.deadline_marks) m,
        (select count(*)::int from public.custom_deadlines) c, (select count(*)::int from public.oss_sales) o, (select count(*)::int from public.sales_imports) i,
        (select count(*)::int from public.documents) d, (select legal_name from public.entities where id = '${EA}') n`);
      await expect(t.as(B, aal, `insert into public.country_registrations (entity_id, country, kind) values ($1, 'IT', 'vat')`, [EA])).rejects.toThrow();
      await expect(t.as(B, aal, `insert into public.deadline_marks (entity_id, deadline_key, state, calendar_version) values ($1, 'oss-2026-2', 'filed', '2026.11-c3')`, [EA])).rejects.toThrow();
      await expect(t.as(B, aal, `insert into public.custom_deadlines (entity_id, due_on, title) values ($1, '2027-01-01', 'x')`, [EA])).rejects.toThrow();
      await expect(t.as(B, aal, `insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents) values ($1, 2026, 3, 'PT', 1)`, [EA])).rejects.toThrow();
      await expect(t.as(B, aal, `insert into public.deadline_alert_prefs (entity_id, user_id, topic, days_before) values ($1, $2, 'oss', 3)`, [EA, B])).rejects.toThrow();
      expect(await t.as(B, aal, `update public.entities set legal_name = 'Hack' where id = $1 returning id`, [EA])).toEqual([]);
      expect(await t.as(B, aal, `update public.country_registrations set notes = 'x' where entity_id = $1 returning id`, [EA])).toEqual([]);
      expect(await t.as(B, aal, `delete from public.country_registrations where entity_id = $1 returning id`, [EA])).toEqual([]);
      expect(await t.as(B, aal, `delete from public.deadline_marks where entity_id = $1 returning deadline_key`, [EA])).toEqual([]);
      expect(await t.as(B, aal, `update public.custom_deadlines set title = 'x' where entity_id = $1 returning id`, [EA])).toEqual([]);
      expect(await t.as(B, aal, `delete from public.custom_deadlines where entity_id = $1 returning id`, [EA])).toEqual([]);
      expect(await t.as(B, aal, `delete from public.oss_sales where entity_id = $1 returning id`, [EA])).toEqual([]);
      expect(await t.as(B, aal, `delete from public.sales_imports where entity_id = $1 returning id`, [EA])).toEqual([]);
      expect(await t.as(B, aal, `update public.documents set title = 'x' where entity_id = $1 returning id`, [EA])).toEqual([]);
      expect(await t.as(B, aal, `delete from public.deadline_alert_prefs where entity_id = $1 returning topic`, [EA])).toEqual([]);
      await expect(t.as(B, aal, `select public.delete_entity($1)`, [EA])).rejects.toThrow(/permission denied/);
      await expect(t.as(B, aal, `select public.open_client_case($1, 'oss', 'x', 'y')`, [EA])).rejects.toThrow(/permission denied/);
      await expect(t.as(B, aal, `insert into public.cases (client_id, entity_id, service_id, title) values ($1, $2, 'oss', 'x')`, [B, EA])).rejects.toThrow();
      expect(await t.as(B, aal, `select * from public.entity_contacts($1)`, [EA])).toEqual([]);
      const after = await one(`select (select count(*)::int from public.country_registrations) r, (select count(*)::int from public.deadline_marks) m,
        (select count(*)::int from public.custom_deadlines) c, (select count(*)::int from public.oss_sales) o, (select count(*)::int from public.sales_imports) i,
        (select count(*)::int from public.documents) d, (select legal_name from public.entities where id = '${EA}') n`);
      expect(after).toEqual(before);
    });
  }

  it("B no puede enlazar filas suyas a registros, encargos ni importaciones de EA (referencias cruzadas)", async () => {
    // Desde D3 (ronda de 3caad48) registration_id es una clave foránea compuesta con entity_id: la rechaza con el mismo 23503
    // que a un registro inexistente, antes que same_entity_refs (cross_entity_reference), que queda como red.
    const DEADLINE_FK = /violates foreign key constraint "custom_deadlines_registration_fk"/;
    const DOCUMENT_FK = /violates foreign key constraint "documents_registration_fk"/;
    await expect(t.as(B, "aal1", `insert into public.custom_deadlines (entity_id, due_on, title, registration_id) values ($1, '2027-01-01', 'x', $2)`, [EB, regClient])).rejects.toThrow(DEADLINE_FK);
    await expect(t.as(A, "aal1", `insert into public.custom_deadlines (entity_id, due_on, title, registration_id) values ($1, '2027-01-01', 'x', $2)`, [EA, regB])).rejects.toThrow(DEADLINE_FK);
    await expect(t.as(A, "aal1", `update public.documents set registration_id = $1 where id = $2`, [regB, docClient])).rejects.toThrow(DOCUMENT_FK);
  });

  it("en documents, un registro de otra empresa da el mismo error que uno inexistente (no se averigua si existe)", async () => {
    const ghost = "00000000-0000-4000-8000-00000000d0c5";
    const link = (reg: string) =>
      t.as(A, "aal1", `update public.documents set registration_id = $1 where id = $2`, [reg, docClient]).then(
        () => "sin error",
        (e: Error) => String(e.message).replaceAll(reg, "<reg>").replaceAll(EA, "<ea>"),
      );
    const other = await link(regB);
    expect(other).toMatch(/violates foreign key constraint "documents_registration_fk"/);
    expect(other).not.toMatch(/cross_entity_reference/);
    expect(other).toBe(await link(ghost));
  });
});

describe("roles de la entidad", () => {
  it("todos los miembros ven la entidad, sus miembros y sus registros; B no ve miembros de EA", async () => {
    for (const who of [A, M, V, AD]) {
      expect((await t.as(who, "aal1", `select id from public.entities`)).length, who).toBe(1);
      expect((await t.as(who, "aal1", `select user_id from public.entity_members`)).length, who).toBe(4);
      expect((await t.as(who, "aal1", `select id from public.country_registrations`)).length, who).toBe(2);
    }
    expect((await t.as<{ user_id: string }>(B, "aal1", `select user_id from public.entity_members`)).map((r) => r.user_id)).toEqual([B]);
  });

  it("viewer: lee pero no escribe nada", async () => {
    await expect(t.as(V, "aal1", `insert into public.country_registrations (entity_id, country, kind) values ($1, 'IT', 'vat')`, [EA])).rejects.toThrow();
    expect(await t.as(V, "aal1", `update public.country_registrations set notes = 'x' where id = $1 returning id`, [regClient])).toEqual([]);
    await expect(t.as(V, "aal1", `insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents) values ($1, 2026, 4, 'PT', 1)`, [EA])).rejects.toThrow();
    await expect(t.as(V, "aal1", `insert into public.deadline_marks (entity_id, deadline_key, state, calendar_version) values ($1, 'oss-2026-4', 'filed', '2026.11-c3')`, [EA])).rejects.toThrow();
    expect(await t.as(V, "aal1", `update public.documents set title = 'x' where id = $1 returning id`, [docClient])).toEqual([]);
    expect(await t.as(V, "aal1", `update public.entities set legal_name = 'x' where id = $1 returning id`, [EA])).toEqual([]);
    await expect(t.as(V, "aal1", `select public.open_client_case($1, 'oss', 'x', 'y')`, [EA])).rejects.toThrow(/permission denied/);
    expect(await t.as(V, "aal1", `select id from public.engagements`)).toEqual([]);
    expect(await t.as(V, "aal1", `select id from public.service_payments`)).toEqual([]);
  });

  it("member: edita registros, ventas manuales, plazos y documentos, pero no la empresa, ni ve encargos ni pagos", async () => {
    const [{ id, created_by }] = await t.as<{ id: string; created_by: string }>(M, "aal1", `insert into public.country_registrations (entity_id, country, kind, status) values ($1, 'IT', 'vat', 'planned') returning id, created_by`, [EA]);
    expect(created_by).toBe(M);
    expect((await t.as(M, "aal1", `update public.country_registrations set status = 'requested' where id = $1 returning id`, [id])).length).toBe(1);
    expect((await t.as(M, "aal1", `delete from public.country_registrations where id = $1 returning id`, [id])).length).toBe(1);
    const [mark] = await t.as<{ marked_by: string }>(M, "aal1", `insert into public.deadline_marks (entity_id, deadline_key, state, calendar_version) values ($1, 'oss-2026-4', 'filed', '2026.11-c3') returning marked_by`, [EA]);
    expect(mark.marked_by).toBe(M);
    expect((await t.as(M, "aal1", `delete from public.deadline_marks where entity_id = $1 and deadline_key = 'oss-2026-4' returning 1`, [EA])).length).toBe(1);
    const [sale] = await t.as<{ id: string }>(M, "aal1", `insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents) values ($1, 2026, 5, 'PT', 100) returning id`, [EA]);
    expect((await t.as(M, "aal1", `delete from public.oss_sales where id = $1 returning id`, [sale.id])).length).toBe(1);
    expect((await t.as(M, "aal1", `update public.documents set expires_on = '2027-06-30' where id = $1 returning id`, [docClient])).length).toBe(1);
    expect(await t.as(M, "aal1", `update public.entities set legal_name = 'x' where id = $1 returning id`, [EA])).toEqual([]);
    expect(await t.as(M, "aal1", `select id from public.engagements`)).toEqual([]);
    expect(await t.as(M, "aal1", `select id from public.service_payments`)).toEqual([]);
    await expect(t.as(M, "aal1", `select public.delete_entity($1)`, [EA])).rejects.toThrow(/permission denied/);
  });

  it("admin de la entidad: edita la empresa y ve encargos, pagos y expedientes de la entidad; no la borra", async () => {
    expect((await t.as(AD, "aal1", `update public.entities set intra_eu_operations = true where id = $1 returning id`, [EA])).length).toBe(1);
    expect((await t.as(AD, "aal1", `select id from public.engagements`)).length).toBe(1);
    expect((await t.as(AD, "aal1", `select id, amount_cents, status from public.service_payments`)).length).toBe(1);
    expect((await t.as<{ id: string }>(AD, "aal1", `select id from public.cases`)).map((r) => r.id)).toContain(caseA);
    expect(await t.as(M, "aal1", `select id from public.cases`)).toEqual([]);
    await expect(t.as(AD, "aal1", `select public.delete_entity($1)`, [EA])).rejects.toThrow(/permission denied/);
  });

  it("owner: no borra una empresa con encargos; sí una sin encargos, pagos, expedientes ni documentos", async () => {
    await expect(t.as(A, "aal1", `select public.delete_entity($1)`, [EA])).rejects.toThrow(/entity_has_engagements/);
    const [{ id }] = await t.as<{ id: string }>(A, "aal1", `select public.create_entity('Acme Iberia SL', 'ES', 'ESB12345678') as id`);
    await t.as(A, "aal1", `insert into public.country_registrations (entity_id, country, kind) values ($1, 'ES', 'oss_union')`, [id]);
    expect((await t.as<{ ok: boolean }>(A, "aal1", `select public.delete_entity($1) as ok`, [id]))[0].ok).toBe(true);
    expect(await count(`select 1 from public.country_registrations where entity_id = $1`, [id])).toBe(0);
  });

  it("columnas reservadas: ni el owner cambia propietario, país ni lo que fija el servidor", async () => {
    await expect(t.as(A, "aal2", `update public.entities set billing_owner_id = $1 where id = $2`, [B, EA])).rejects.toThrow(/permission denied/);
    await expect(t.as(A, "aal2", `update public.entities set country_of_establishment = 'ES' where id = $1`, [EA])).rejects.toThrow(/permission denied/);
    await expect(t.as(A, "aal2", `insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'x', 'DE')`, [A])).rejects.toThrow(/permission denied/);
    await expect(t.as(A, "aal2", `insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'admin')`, [EA, B])).rejects.toThrow(/permission denied/);
    await expect(t.as(A, "aal2", `update public.entity_members set role = 'viewer' where user_id = $1`, [M])).rejects.toThrow(/permission denied/);
    await expect(t.as(A, "aal2", `update public.engagements set status = 'ended'`)).rejects.toThrow(/permission denied/);
    await expect(t.as(A, "aal2", `select stripe_checkout_session_id from public.service_payments`)).rejects.toThrow(/permission denied/);
    await expect(t.as(A, "aal2", `update public.service_payments set status = 'paid'`)).rejects.toThrow(/permission denied/);
    await expect(t.as(A, "aal2", `update public.documents set evidence = false where id = $1`, [docStaff])).rejects.toThrow(/permission denied/);
    await expect(t.as(A, "aal2", `select * from public.provider_capabilities`)).rejects.toThrow(/permission denied/);
  });
});

describe("filas que gestiona ECC: solo lectura para el cliente", () => {
  it("el cliente no crea filas gestionadas o representadas por ECC ni las enlaza a un encargo", async () => {
    await expect(t.as(A, "aal1", `insert into public.country_registrations (entity_id, country, kind, managed_by) values ($1, 'ES', 'eori', 'ecc')`, [EA])).rejects.toThrow(DENIED_ECC);
    await expect(t.as(A, "aal1", `insert into public.country_registrations (entity_id, country, kind, representative) values ($1, 'ES', 'eori', 'ecc')`, [EA])).rejects.toThrow(DENIED_ECC);
    await expect(t.as(A, "aal1", `insert into public.country_registrations (entity_id, country, kind, managed_by, managed_by_name) values ($1, 'FR', 'eori', 'ecc_collaborator', 'Colaborador')`, [EA])).rejects.toThrow(DENIED_ECC);
    await expect(t.as(A, "aal1", `insert into public.country_registrations (entity_id, country, kind, engagement_id) values ($1, 'ES', 'eori', $2)`, [EA, ENG])).rejects.toThrow(/permission denied/);
  });

  it("no edita ni borra una fila gestionada por ECC ni convierte una suya en gestionada por ECC", async () => {
    expect(await t.as(A, "aal1", `update public.country_registrations set identifier = 'X' where id = $1 returning id`, [regEcc])).toEqual([]);
    expect(await t.as(A, "aal1", `update public.country_registrations set managed_by = 'client' where id = $1 returning id`, [regEcc])).toEqual([]);
    expect(await t.as(A, "aal1", `delete from public.country_registrations where id = $1 returning id`, [regEcc])).toEqual([]);
    await expect(t.as(A, "aal1", `update public.country_registrations set managed_by = 'ecc' where id = $1`, [regClient])).rejects.toThrow(DENIED_ECC);
    expect(await one(`select managed_by, identifier from public.country_registrations where id = $1`, [regEcc])).toEqual({ managed_by: "ecc", identifier: null });
    // Un tercero nombrado sí es del cliente.
    await t.as(A, "aal1", `update public.country_registrations set managed_by = 'third_party', managed_by_name = 'Gestoría Müller' where id = $1`, [regClient]);
  });

  it("las marcas de plazo del personal no las toca el cliente ni las puede imitar", async () => {
    expect(await t.as(A, "aal1", `delete from public.deadline_marks where entity_id = $1 and deadline_key = '349-2026-1' returning 1`, [EA])).toEqual([]);
    await expect(t.as(A, "aal1", `insert into public.deadline_marks (entity_id, deadline_key, state, calendar_version, marked_by_staff) values ($1, 'oss-2026-6', 'filed', '2026.11-c3', true)`, [EA])).rejects.toThrow(/permission denied/);
  });

  it("lo importado solo cambia con su importación; el cliente no inserta como importado", async () => {
    expect(await t.as(A, "aal1", `update public.oss_sales set net_amount_cents = 1 where entity_id = $1 and source = 'csv_generic' returning id`, [EA])).toEqual([]);
    expect(await t.as(A, "aal1", `delete from public.oss_sales where entity_id = $1 and source = 'csv_generic' returning id`, [EA])).toEqual([]);
    await expect(t.as(A, "aal1", `insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents, source) values ($1, 2026, 7, 'PT', 1, 'csv_generic')`, [EA])).rejects.toThrow(/permission denied/);
    await expect(t.as(A, "aal1", `insert into public.sales_imports (entity_id, source, parser_version, file_sha256, file_bytes, periods, rows_read, rows_used) values ($1, 'csv_generic', 'x', $2, 1, '{2026-07}', 1, 1)`, [EA, "d".repeat(64)])).rejects.toThrow(/permission denied/);
  });

  it("documentos: sin alta ni borrado de cliente; lo subido por ECC no se edita", async () => {
    await expect(t.as(A, "aal1", `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at) values ($1, $2, 'x', 'other', 'application/pdf', 1, $3, now())`, [EA, `${EA}/${randomUUID()}.pdf`, "e".repeat(64)])).rejects.toThrow(/permission denied/);
    await expect(t.as(A, "aal1", `delete from public.documents where id = $1`, [docClient])).rejects.toThrow(/permission denied/);
    expect(await t.as(A, "aal1", `update public.documents set title = 'Cambiada' where id = $1 returning id`, [docStaff])).toEqual([]);
    expect((await t.as(A, "aal1", `update public.documents set title = 'Certificado de alta (DE)' where id = $1 returning id`, [docClient])).length).toBe(1);
  });
});

describe("personal del despacho", () => {
  it("el profesional solo entra con un expediente ABIERTO asignado a la entidad, con aal2, y solo lee", async () => {
    expect(await t.as(PRO, "aal2", `select id from public.entities where id = $1`, [EA])).toEqual([]);
    // Un expediente asignado SIN entidad no abre la entidad.
    await t.db.query(`insert into public.cases (client_id, service_id, title, status, assigned_to) values ($1, 'oss', 'Sin entidad', 'in_progress', $2)`, [A, PRO]);
    expect(await t.as(PRO, "aal2", `select id from public.entities where id = $1`, [EA])).toEqual([]);
    await t.db.query(`update public.cases set assigned_to = $1, status = 'in_progress' where id = $2`, [PRO, caseA]);
    try {
      for (const table of ["entities", "country_registrations", "documents", "storage.objects", "deadline_marks", "oss_sales"]) {
        expect((await t.as(PRO, "aal2", EA_READS[table], [EA])).length, table).toBeGreaterThan(0);
        expect(await t.as(PRO, "aal1", EA_READS[table], [EA]), `${table} aal1`).toEqual([]);
      }
      expect(await t.as(PRO, "aal2", EA_READS.entities, [EB])).toEqual([]);
      // Encargos y pagos: solo owner y admin de la entidad.
      expect(await t.as(PRO, "aal2", `select id from public.engagements`)).toEqual([]);
      expect(await t.as(PRO, "aal2", `select id from public.service_payments`)).toEqual([]);
      // No escribe por RLS (lo hará con funciones auditadas de service_role).
      await expect(t.as(PRO, "aal2", `insert into public.country_registrations (entity_id, country, kind) values ($1, 'PL', 'vat')`, [EA])).rejects.toThrow();
      expect(await t.as(PRO, "aal2", `update public.entities set legal_name = 'x' where id = $1 returning id`, [EA])).toEqual([]);
      expect(await t.as(PRO, "aal2", `update public.documents set title = 'x' where id = $1 returning id`, [docClient])).toEqual([]);
      // El cliente ve a su contacto (con la credencial verificada).
      expect(await t.as(A, "aal1", `select * from public.entity_contacts($1)`, [EA])).toEqual([{ display_name: "Laura Profesional", verified_credentials: "Asesora fiscal colegiada" }]);
      expect(await t.as(B, "aal2", `select * from public.entity_contacts($1)`, [EA])).toEqual([]);
      // Soporte asignado: ve el expediente, no la entidad.
      await t.db.query(`update public.cases set assigned_to = $1 where id = $2`, [SUP, caseA]);
      expect((await t.as(SUP, "aal2", `select id from public.cases where id = $1`, [caseA])).length).toBe(1);
      expect(await t.as(SUP, "aal2", EA_READS.entities, [EA])).toEqual([]);
      await t.db.query(`update public.cases set assigned_to = $1 where id = $2`, [PRO, caseA]);
      // Con el expediente cerrado pierde el acceso.
      await t.db.query(`update public.cases set status = 'closed' where id = $1`, [caseA]);
      expect(await t.as(PRO, "aal2", EA_READS.entities, [EA])).toEqual([]);
      expect(await t.as(A, "aal1", `select * from public.entity_contacts($1)`, [EA])).toEqual([]);
    } finally {
      await t.db.query(`update public.cases set status = 'requested', assigned_to = null where id = $1`, [caseA]);
      await t.db.query(`delete from public.cases where title = 'Sin entidad'`);
    }
  });

  it("el administrador del despacho no ve nada del dominio por RLS, ni con MFA", async () => {
    for (const aal of AALS) for (const [table, sql] of Object.entries(EA_READS)) expect(await t.as(ADMIN, aal, sql, [EA]), `${table} ${aal}`).toEqual([]);
  });
});

describe("segundo factor", () => {
  let EF: string;
  beforeAll(async () => {
    [{ id: EF }] = await t.as<{ id: string }>(MF, "aal2", `select public.create_entity('Mfa Oy', 'FI', 'FI12345678') as id`);
    const name = `${EF}/${randomUUID()}.png`;
    await t.db.query(`insert into storage.objects (bucket_id, name) values ('entity-documents', $1)`, [name]);
    await t.db.query(
      `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at) values ($1, $2, 'Foto', 'other', 'image/png', 10, $3, now())`,
      [EF, name, "e".repeat(64)],
    );
  });

  it("con factor verificado y aal1 no lee ni escribe nada de su entidad ni crea otra", async () => {
    for (const [table, sql] of Object.entries(EA_READS)) expect(await t.as(MF, "aal1", sql, [EF]), table).toEqual([]);
    await expect(t.as(MF, "aal1", `insert into public.country_registrations (entity_id, country, kind) values ($1, 'FI', 'vat')`, [EF])).rejects.toThrow();
    await expect(t.as(MF, "aal1", `select public.create_entity('Otra Oy', 'FI', null)`)).rejects.toThrow(/permission denied/);
    await expect(t.as(MF, "aal1", `select public.delete_entity($1)`, [EF])).rejects.toThrow(/permission denied/);
  });

  it("con aal2 funciona con normalidad", async () => {
    expect((await t.as(MF, "aal2", EA_READS.entities, [EF])).length).toBe(1);
    expect((await t.as(MF, "aal2", EA_READS["storage.objects"], [EF])).length).toBe(1);
    await t.as(MF, "aal2", `insert into public.country_registrations (entity_id, country, kind) values ($1, 'FI', 'vat')`, [EF]);
  });
});

describe("alta de empresa (create_entity)", () => {
  it("crea la entidad con su owner, normaliza país y NIF-IVA", async () => {
    const [{ id }] = await t.as<{ id: string }>(B, "aal1", `select public.create_entity('  Beta Lda ', ' pt ', 'pt 123.456-789') as id`);
    expect(await one(`select billing_owner_id, legal_name, country_of_establishment, vat_number from public.entities where id = $1`, [id])).toEqual({
      billing_owner_id: B, legal_name: "Beta Lda", country_of_establishment: "PT", vat_number: "PT123456789",
    });
    expect(await t.as(B, "aal1", `select user_id, role from public.entity_members where entity_id = $1`, [id])).toEqual([{ user_id: B, role: "owner" }]);
  });

  it("exige el país de establecimiento (ISO alfa-2) y la aceptación vigente (condiciones y privacidad, LEGAL-2)", async () => {
    await expect(t.as(B, "aal1", `select public.create_entity('Sin país', null, null)`)).rejects.toThrow(/check/);
    await expect(t.as(B, "aal1", `select public.create_entity('Mal país', 'ESP', null)`)).rejects.toThrow(/check/);
    await expect(t.as(B, "aal1", `select public.create_entity('', 'ES', null)`)).rejects.toThrow(/check/);
    await expect(t.as(NP, "aal1", `select public.create_entity('No acepta SL', 'ES', null)`)).rejects.toThrow(/terms_not_accepted/);
    await expect(t.as(null, "aal1", `select public.create_entity('Anon SL', 'ES', null)`)).rejects.toThrow(/permission denied/);
  });

  it("el owner tiene que ser el propietario de facturación (ni el propietario de la base lo salta: lo impide el disparador)", async () => {
    await expect(t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [EB, A])).rejects.toThrow(/entity_owner_must_be_billing_owner|duplicate key/);
    const E = (await one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Huérfana', 'DE') returning id`, [B])).id;
    await expect(t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [E, A])).rejects.toThrow(/entity_owner_must_be_billing_owner/);
  });
});

describe("expedientes por entidad", () => {
  it("open_client_case exige poder editar la entidad y deja el expediente enlazado", async () => {
    const [{ id }] = await t.as<{ id: string }>(M, "aal1", `select public.open_client_case($1, 'eori-registration', 'EORI', 'Necesitamos EORI.') as id`, [EA]);
    expect(await one(`select client_id, entity_id from public.cases where id = $1`, [id])).toEqual({ client_id: M, entity_id: EA });
    expect((await t.as(AD, "aal1", `select id from public.cases where id = $1`, [id])).length).toBe(1);
    await expect(t.as(V, "aal1", `select public.open_client_case($1, 'oss', 'x', 'y')`, [EA])).rejects.toThrow(/permission denied/);
    await expect(t.as(M, "aal1", `select public.open_client_case(null, 'oss', 'x', 'y')`)).rejects.toThrow(/permission denied/);
  });

  it("un expediente de una entidad es de un miembro y su encargo es de la misma entidad (también para el servidor)", async () => {
    await expect(t.asService(`insert into public.cases (client_id, entity_id, service_id, title) values ($1, $2, 'oss', 'x')`, [B, EA])).rejects.toThrow(/case_client_not_member/);
    await expect(t.asService(`insert into public.cases (client_id, entity_id, engagement_id, service_id, title) values ($1, $2, $3, 'oss', 'x')`, [B, EB, ENG])).rejects.toThrow(/cross_entity_reference/);
    await expect(t.as(A, "aal1", `insert into public.cases (client_id, entity_id, engagement_id, service_id, title) values ($1, $2, $3, 'oss', 'x')`, [A, EA, ENG])).rejects.toThrow(/permission denied/);
  });
});

describe("preferencias de avisos", () => {
  it("cada miembro gestiona solo las suyas", async () => {
    await t.as(M, "aal1", `insert into public.deadline_alert_prefs (entity_id, user_id, topic, days_before) values ($1, $2, 'oss', 3)`, [EA, M]);
    expect((await t.as<{ user_id: string }>(M, "aal1", `select user_id from public.deadline_alert_prefs`)).map((r) => r.user_id)).toEqual([M]);
    await expect(t.as(M, "aal1", `insert into public.deadline_alert_prefs (entity_id, user_id, topic, days_before) values ($1, $2, 'ioss', 3)`, [EA, A])).rejects.toThrow(/row-level security/);
    expect(await t.as(M, "aal1", `update public.deadline_alert_prefs set days_before = 1 where user_id = $1 returning 1`, [A])).toEqual([]);
    // Quien no es miembro no puede guardar preferencias de esa entidad (clave foránea a entity_members).
    await expect(t.asService(`insert into public.deadline_alert_prefs (entity_id, user_id, topic, days_before) values ($1, $2, 'oss', 3)`, [EA, B])).rejects.toThrow(/foreign key/);
  });
});

describe("storage: bucket entity-documents por ruta de entidad", () => {
  it("D8 (H3): sin ninguna política permisiva de lectura, el cliente no ve ningún objeto del bucket, tenga fila o no, con aal1 o aal2", async () => {
    expect((await t.db.query<{ policyname: string }>(`select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'entity_documents_select'`)).rows).toEqual([]);
    await t.db.exec(`drop policy d1_probe_read on storage.objects`);
    try {
      for (const who of [A, M, V, AD, B, MF]) {
        for (const aal of AALS) {
          expect(await t.as(who, aal, `select name from storage.objects where bucket_id = 'entity-documents'`), `${who} ${aal}`).toEqual([]);
          expect(await t.as(who, aal, `select name from storage.objects where name = $1`, [objectName]), `${who} ${aal} por nombre`).toEqual([]);
        }
      }
      // La fila sí: de ella sale la ruta que firma el servidor.
      expect((await t.as(A, "aal1", `select id from public.documents where storage_path = $1`, [objectName])).length).toBe(1);
      expect(await t.as(B, "aal2", `select id from public.documents where storage_path = $1`, [objectName])).toEqual([]);
    } finally {
      await t.db.query(PROBE_POLICY);
    }
  });

  it("lee quien accede a la entidad; nadie sube, cambia ni borra desde el cliente", async () => {
    expect((await t.as(A, "aal1", `select name from storage.objects where name = $1`, [objectName])).length).toBe(1);
    expect((await t.as(V, "aal1", `select name from storage.objects where name = $1`, [objectName])).length).toBe(1);
    expect(await t.as(B, "aal2", `select name from storage.objects where name = $1`, [objectName])).toEqual([]);
    // anon tiene privilegios de tabla en storage.objects (como en Supabase): decide la RLS, que no le da nada.
    expect(await t.as(null, "aal1", `select name from storage.objects`)).toEqual([]);
    await expect(t.as(null, "aal1", `insert into storage.objects (bucket_id, name) values ('entity-documents', $1)`, [`${EA}/${randomUUID()}.pdf`])).rejects.toThrow(/row-level security/);
    expect(await t.as(null, "aal1", `delete from storage.objects where name = $1 returning name`, [objectName])).toEqual([]);
    await expect(t.as(A, "aal2", `insert into storage.objects (bucket_id, name) values ('entity-documents', $1)`, [`${EA}/${randomUUID()}.pdf`])).rejects.toThrow(/row-level security/);
    expect(await t.as(A, "aal2", `delete from storage.objects where name = $1 returning name`, [objectName])).toEqual([]);
    expect((await one<{ n: number }>(`select count(*)::int as n from storage.objects where name = $1`, [objectName])).n).toBe(1);
  });

  it("una ruta que no tiene la forma <entity_id>/<uuid>.<ext> no se ve, aunque empiece por la entidad", async () => {
    const odd = `${EA}/../${EB}/x.pdf`;
    await t.db.query(`insert into storage.objects (bucket_id, name) values ('entity-documents', $1)`, [odd]);
    expect(await t.as(A, "aal1", `select name from storage.objects where name = $1`, [odd])).toEqual([]);
  });
});

describe("auditoría de seguridad de 13548f4: RLS evaluada una vez y visibilidad", () => {
  it("#1 ninguna política llama por fila a las funciones de pertenencia SECURITY DEFINER", async () => {
    const r = await t.db.query<{ p: string }>(
      `select schemaname || '.' || tablename || '.' || policyname as p from pg_policies
        where coalesce(qual, '') || coalesce(with_check, '') ~ '(can_access_entity|can_edit_entity|can_manage_entity|entity_role)\\('`,
    );
    expect(r.rows).toEqual([]);
  });

  // `(select mfa_ok())` ya da un InitPlan en cualquier tabla: lo que se comprueba es que el filtro de la entidad sea
  // `= ANY ((InitPlan array_N).col1)` y que ninguna función de app_private aparezca en un Filter (llamada por fila). Con
  // la política antigua el plan mostraba `Filter: ... app_private.can_access_entity(entity_id)`.
  it("#1 el plan calcula las entidades del usuario una sola vez (InitPlan), sin llamadas ni subplanes por fila", async () => {
    for (const [table, sql] of Object.entries(EA_READS)) {
      const plan = (await t.as<{ "QUERY PLAN": string }>(A, "aal2", `explain ${sql}`, [EA])).map((r) => r["QUERY PLAN"]).join("\n");
      expect(plan, `${table}\n${plan}`).toMatch(/= ANY \(\(InitPlan array_\d+\)\.col1\)/);
      // cases es de los cimientos: su política conserva las funciones del cliente y del personal asignado.
      if (table !== "cases") expect(plan, `${table}\n${plan}`).not.toMatch(/app_private\./);
      if (table === "storage.objects") {
        // storage.objects comprueba cada objeto con EXISTS sobre documents (con la RLS de documents en InitPlans).
        expectStoragePlan(plan);
      } else if (table !== "cases") {
        expect(plan, `${table}\n${plan}`).not.toMatch(/SubPlan/);
      }
    }
  });

  it("#1 con muchas filas ajenas la lectura no llama a la función por fila (guarda de rendimiento)", async () => {
    // 20.000 ventas de otra entidad (carga directa sin los topes, solo para medir el plan).
    await t.db.exec(`alter table public.oss_sales disable trigger user`);
    try {
      await t.db.query(
        `insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents)
         select $1, 2021 + g / 8112, 1 + (g / 676) % 12, chr(65 + g % 26) || chr(65 + (g / 26) % 26), g
           from generate_series(0, 19999) g`,
        [EB],
      );
    } finally {
      await t.db.exec(`alter table public.oss_sales enable trigger user`);
    }
    const plan = (await t.as<{ "QUERY PLAN": string }>(A, "aal2", `explain (analyze, costs off, timing off, summary off) select count(*) from public.oss_sales`))
      .map((r) => r["QUERY PLAN"]).join("\n");
    // Una sola evaluación del conjunto y ningún subplan ni función por fila: el filtro compara con un array calculado.
    expect(plan).toMatch(/= ANY \(\(InitPlan array_\d+\)\.col1\)/);
    expect(plan).not.toMatch(/app_private\.|SubPlan/);
    const mine = (await one<{ n: number }>(`select count(*)::int as n from public.oss_sales where entity_id = $1`, [EA])).n;
    expect((await t.as<{ n: number }>(A, "aal2", `select count(*)::int as n from public.oss_sales`))[0].n).toBe(mine);
    await t.db.query(`delete from public.oss_sales where entity_id = $1`, [EB]);
  }, 60_000);

  it("N1 storage con miles de documentos: cada objeto se busca en el índice de documents.storage_path (sin O(n²))", async () => {
    // 3.000 documentos y objetos de EB (carga directa sin los topes, solo para el plan) y un índice como el de Supabase
    // (bucketid_objname) en storage.objects.
    await t.db.exec(`alter table public.documents disable trigger user`);
    try {
      await t.db.query(
        `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at)
         select $1::uuid, $1::text || '/' || gen_random_uuid()::text || '.pdf', 'N1', 'other', 'application/pdf', 10, md5(g::text) || md5('n1' || g::text), now()
           from generate_series(1, 3000) g`,
        [EB],
      );
    } finally {
      await t.db.exec(`alter table public.documents enable trigger user`);
    }
    await t.db.query(`insert into storage.objects (bucket_id, name) select 'entity-documents', storage_path from public.documents where entity_id = $1 and title = 'N1'`, [EB]);
    await t.db.exec(`create unique index if not exists n1_objects_bucket_name on storage.objects (bucket_id, name); analyze`);
    try {
      const folder = `select name from storage.objects where bucket_id = 'entity-documents' and name like $1 || '/%'`;
      const single = `select name from storage.objects where bucket_id = 'entity-documents' and name = $1`;
      const some = (await one<{ p: string }>(`select storage_path as p from public.documents where entity_id = $1 and title = 'N1' limit 1`, [EB])).p;
      const plan = async (who: string, sql: string, param: string) =>
        (await t.as<{ "QUERY PLAN": string }>(who, "aal2", `explain (analyze, costs off, timing off, summary off) ${sql}`, [param]))
          .map((r) => r["QUERY PLAN"]).join("\n");
      // Un objeto: búsqueda por el índice único de documents.storage_path, por cada política (y nada más).
      for (const who of [B, A]) {
        const p = await plan(who, single, some);
        expectStoragePlan(p);
        expect(p).toMatch(/Index (Only )?Scan using documents_storage_path_key on documents d/);
        expect(p).not.toMatch(/Seq Scan on documents/);
      }
      // Listado de 3.000 objetos: el planificador elige la búsqueda por índice o el subplan hash de una pasada; las dos
      // son lineales. Lo que no puede salir es la comparación con el array entero (la forma O(n²) anterior).
      expectStoragePlan(await plan(B, folder, EB));
      expectStoragePlan(await plan(A, folder, EB));
      const n = (who: string) => t.as<{ n: number }>(who, "aal2", `select count(*)::int as n from (${folder}) q`, [EB]).then((r) => r[0].n);
      expect(await n(B)).toBe(3000);
      expect(await n(A)).toBe(0);
    } finally {
      await t.db.query(`delete from storage.objects o using public.documents d where d.entity_id = $1 and d.title = 'N1' and o.name = d.storage_path`, [EB]);
      await t.db.query(`delete from public.documents where entity_id = $1 and title = 'N1'`, [EB]);
      await t.db.exec(`drop index if exists storage.n1_objects_bucket_name`);
    }
  }, 60_000);

  it("#7 el cliente no edita los datos de un documento probatorio", async () => {
    const [{ id }] = await t.asService<{ id: string }>(
      `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at, uploaded_by, evidence)
       values ($1, $2, 'Justificante', 'filing_receipt', 'application/pdf', 10, $3, now(), $4, true) returning id`,
      [EA, `${EA}/${randomUUID()}.pdf`, "7".repeat(64), A],
    );
    for (const who of [A, AD, M]) {
      expect(await t.as(who, "aal1", `update public.documents set title = 'Cambiado' where id = $1 returning id`, [id]), who).toEqual([]);
    }
    expect((await one<{ title: string }>(`select title from public.documents where id = $1`, [id])).title).toBe("Justificante");
    // Lo que no es probatorio, sí.
    expect(await t.as(M, "aal1", `update public.documents set title = title where id = $1 returning id`, [docClient])).toEqual([{ id: docClient }]);
  });

  it("#8 un encargo en borrador no lo ve nadie de la entidad", async () => {
    const draft = (await one<{ id: string }>(`insert into public.engagements (entity_id, reference, scopes, mode) values ($1, 'ECC-E-2026-0002', '{oss-returns}', 'direct') returning id`, [EA])).id;
    for (const who of [A, AD]) {
      expect(await t.as(who, "aal2", `select id from public.engagements where id = $1`, [draft]), who).toEqual([]);
      expect(await t.as(who, "aal2", `select id from public.engagements where id = $1`, [ENG]), who).toEqual([{ id: ENG }]);
    }
    await t.db.query(`delete from public.engagements where id = $1`, [draft]);
  });

  it("#8 hoja de encargo, mandato, justificante de pago o documento de un encargo: solo owner y admin (también en storage)", async () => {
    const [{ id: linked, storage_path: linkedPath }] = await t.asService<{ id: string; storage_path: string }>(
      `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at, engagement_id, uploaded_by_staff)
       values ($1, $2, 'Alta censal', 'registration_certificate', 'application/pdf', 10, $3, now(), $4, true) returning id, storage_path`,
      [EA, `${EA}/${randomUUID()}.pdf`, "8".repeat(64), ENG],
    );
    const [{ id: receipt }] = await t.asService<{ id: string }>(
      `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at, uploaded_by)
       values ($1, $2, 'Justificante', 'payment_receipt', 'application/pdf', 10, $3, now(), $4) returning id`,
      [EA, `${EA}/${randomUUID()}.pdf`, "6".repeat(64), M],
    );
    const staffPath = (await one<{ p: string }>(`select storage_path as p from public.documents where id = $1`, [docStaff])).p;
    await t.db.query(`insert into storage.objects (bucket_id, name) values ('entity-documents', $1), ('entity-documents', $2)`, [staffPath, linkedPath]);
    const docs = (who: string) => t.as<{ id: string }>(who, "aal1", `select id from public.documents where id = any ($1) order by id`, [[docStaff, linked, receipt, docClient]]);
    const objs = (who: string) => t.as<{ name: string }>(who, "aal1", `select name from storage.objects where name = any ($1) order by name`, [[staffPath, linkedPath, objectName]]);
    for (const who of [A, AD]) {
      expect((await docs(who)).map((r) => r.id), who).toEqual([docStaff, linked, receipt, docClient].sort());
      expect((await objs(who)).map((r) => r.name), who).toEqual([staffPath, linkedPath, objectName].sort());
    }
    for (const who of [M, V]) {
      expect((await docs(who)).map((r) => r.id), who).toEqual([docClient]);
      expect((await objs(who)).map((r) => r.name), who).toEqual([objectName]);
      // Ni editando: el que lo subió (M) tampoco cambia un justificante de pago.
      expect(await t.as(who, "aal1", `update public.documents set title = 'x' where id = $1 returning id`, [receipt])).toEqual([]);
    }
  });

  it("#11 aunque otra migración abra subidas genéricas, el bucket entity-documents sigue cerrado al cliente", async () => {
    await t.db.query(`insert into storage.buckets (id, name, public) values ('avatars', 'avatars', false) on conflict do nothing`);
    await t.db.query(`create policy generic_select on storage.objects for select to authenticated using (bucket_id = 'avatars')`);
    await t.db.query(`create policy generic_insert on storage.objects for insert to authenticated with check (true)`);
    await t.db.query(`create policy generic_update on storage.objects for update to authenticated using (true) with check (true)`);
    await t.db.query(`create policy generic_delete on storage.objects for delete to authenticated using (true)`);
    const avatar = `${A}/${randomUUID()}.png`;
    try {
      // La política genérica abre otros buckets (prueba de que la simulación funciona)…
      await t.as(A, "aal2", `insert into storage.objects (bucket_id, name) values ('avatars', $1)`, [avatar]);
      // …pero no este: ni subir, ni cambiar, ni borrar, ni mover un objeto dentro.
      await expect(t.as(A, "aal2", `insert into storage.objects (bucket_id, name) values ('entity-documents', $1)`, [`${EA}/${randomUUID()}.pdf`])).rejects.toThrow(/row-level security/);
      expect(await t.as(A, "aal2", `update storage.objects set metadata = '{}' where name = $1 returning name`, [objectName])).toEqual([]);
      expect(await t.as(A, "aal2", `delete from storage.objects where name = $1 returning name`, [objectName])).toEqual([]);
      await expect(
        t.as(A, "aal2", `update storage.objects set bucket_id = 'entity-documents', name = $2 where name = $1`, [avatar, `${EA}/${randomUUID()}.pdf`]),
      ).rejects.toThrow(/row-level security/);
      await expect(t.as(null, "aal1", `insert into storage.objects (bucket_id, name) values ('entity-documents', $1)`, [`${EA}/${randomUUID()}.pdf`])).rejects.toThrow(/row-level security/);
      expect((await one<{ n: number }>(`select count(*)::int as n from storage.objects where name = $1`, [objectName])).n).toBe(1);
    } finally {
      await t.db.exec(`drop policy generic_select on storage.objects; drop policy generic_insert on storage.objects; drop policy generic_update on storage.objects; drop policy generic_delete on storage.objects`);
      await t.db.query(`delete from storage.objects where bucket_id = 'avatars'`);
    }
  });
});

describe("segunda auditoría de D1: lectura de storage", () => {
  it("una política permisiva de SELECT sin filtrar por bucket no abre entity-documents (ni a otra entidad, ni a anon, ni a un member lo reservado)", async () => {
    const staffPath = (await one<{ p: string }>(`select storage_path as p from public.documents where id = $1`, [docStaff])).p;
    await t.db.query(
      `insert into storage.objects (bucket_id, name) select 'entity-documents', $1 where not exists (select 1 from storage.objects where name = $1)`,
      [staffPath],
    );
    const orphan = `${EA}/${randomUUID()}.pdf`; // objeto sin fila en documents
    await t.db.query(`insert into storage.objects (bucket_id, name) values ('entity-documents', $1)`, [orphan]);
    await t.db.query(`insert into storage.buckets (id, name, public) values ('avatars', 'avatars', false) on conflict do nothing`);
    const avatar = `${B}/${randomUUID()}.png`;
    await t.db.query(`insert into storage.objects (bucket_id, name) values ('avatars', $1)`, [avatar]);
    await t.db.query(`create policy generic_read_auth on storage.objects for select to authenticated using (true)`);
    await t.db.query(`create policy generic_read_anon on storage.objects for select to anon using (true)`);
    const all = [objectName, staffPath, orphan];
    const read = (who: string | null, aal: "aal1" | "aal2" = "aal2") =>
      t.as<{ name: string }>(who, aal, `select name from storage.objects where bucket_id = 'entity-documents' and name = any ($1) order by name`, [all]).then((r) => r.map((x) => x.name));
    try {
      // La política genérica sí abre otros buckets (prueba de que la simulación funciona)…
      expect(await t.as(A, "aal2", `select name from storage.objects where name = $1`, [avatar])).toEqual([{ name: avatar }]);
      expect(await t.as(null, "aal1", `select name from storage.objects where name = $1`, [avatar])).toEqual([{ name: avatar }]);
      // …pero en entity-documents cada uno sigue viendo solo lo suyo y lo que su rol le deja.
      expect(await read(B)).toEqual([]);
      expect(await read(null, "aal1")).toEqual([]);
      expect(await read(M)).toEqual([objectName]);
      expect(await read(A)).toEqual([objectName, staffPath].sort());
      // El huérfano, nadie (ni el owner).
      expect(await read(A)).not.toContain(orphan);
    } finally {
      await t.db.exec(`drop policy generic_read_auth on storage.objects; drop policy generic_read_anon on storage.objects`);
      await t.db.query(`delete from storage.objects where name = any ($1)`, [[orphan, avatar]]);
    }
  });
});
