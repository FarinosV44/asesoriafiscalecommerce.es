/**
 * supabase/migrations/20261208160000_registration_tracker.sql (D-095) sobre PGlite: seguimiento del alta de un encargo y lista de documentos.
 *  - RLS: el cliente (owner y admin de la empresa) LEE solo lo de sus encargos no borradores; un miembro, un visor, otra empresa y anon no leen
 *    nada; nadie del lado cliente escribe (ni con service_role directo a las tablas: solo las funciones).
 *  - Las tres funciones: solo service_role y administrador activo; auditan solo ids y estados (nunca la nota); rechazan un encargo cerrado.
 *  - Orden de las fases (mismo criterio que src/lib/registration/phases.ts) y «cambio real»: repetir el mismo estado no cambia nada.
 *  - email_log admite `registration_phase` sin pisar los tipos anteriores; la reversión es exacta y repetible.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PHASES } from "@/lib/registration/phases";
import { createTestDb, migrationFiles, migrationsDir, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261208160000_registration_tracker";
const ADMIN = "f5000000-0000-4000-8000-000000000001";
const SUPPORT = "f5000000-0000-4000-8000-000000000002";
const OWNER = "f5000000-0000-4000-8000-000000000003";
const ENT_ADMIN = "f5000000-0000-4000-8000-000000000004";
const MEMBER = "f5000000-0000-4000-8000-000000000005";
const OTHER_OWNER = "f5000000-0000-4000-8000-000000000006";

let t: TestDb;
let E1: string;
let E2: string;
let ENG: string; // encargo enviado de E1
let DRAFT: string; // borrador de E1
let OTHER: string; // encargo enviado de E2

async function entityFor(owner: string, name: string): Promise<string> {
  const id = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, $2, 'DE') returning id`, [owner, name])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [id, owner]);
  return id;
}
const create = (entity: string) =>
  t.asService<{ id: string }>(`select id from public.admin_engagement_create($1, 'a@x.test', $2, array['roi-registration'], array['ES'], 'direct', array[]::text[], false, null)`, [ADMIN, entity]).then((r) => r[0].id);
const toSent = (id: string) => t.asService(`select public.admin_engagement_transition($1, 'a@x.test', $2, 'sent', null)`, [ADMIN, id]);

const setPhase = (phase: string, status: string, on: string | null = null, note: string | null = null, eng = () => ENG, admin = ADMIN) =>
  t.asService<{ o_changed: boolean; o_revision: number; o_status_changed: boolean }>(`select * from public.admin_registration_phase_set($1, 'a@x.test', $2, $3, $4, $5::date, $6)`, [admin, eng(), phase, status, on, note]).then((r) => r[0]);
const setItem = (item: string, status: string, eng = ENG, admin = ADMIN) => t.asService<{ r: boolean }>(`select public.admin_registration_item_set($1, 'a@x.test', $2, $3, $4) as r`, [admin, eng, item, status]).then((r) => r[0].r);
const setType = (type: string | null, eng = ENG) => t.asService<{ r: boolean }>(`select public.admin_registration_type_set($1, 'a@x.test', $2, $3) as r`, [ADMIN, eng, type]).then((r) => r[0].r);
const audit = (action: string) => t.one<{ n: number }>(`select count(*)::int as n from public.admin_audit_log where action = $1`, [action]).then((r) => r.n);
const COLS = {
  registration_trackers: "engagement_id, company_type, created_at, updated_at",
  registration_phases: "engagement_id, phase, status, occurred_on, note, revision, updated_at",
  registration_checklist: "engagement_id, item, status, updated_at",
} as const;
const daysAgo = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() - n * 86_400_000));
const madridToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

beforeAll(async () => {
  t = await createTestDb();
  await t.users(ADMIN, SUPPORT, OWNER, ENT_ADMIN, MEMBER, OTHER_OWNER);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Ana Admin'), ($2, 'support', 'Sofía Soporte')`, [ADMIN, SUPPORT]);
  E1 = await entityFor(OWNER, "Nordlicht GmbH");
  E2 = await entityFor(OTHER_OWNER, "Otra GmbH");
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'admin'), ($1, $3, 'member')`, [E1, ENT_ADMIN, MEMBER]);
  ENG = await create(E1);
  DRAFT = await create(E1);
  OTHER = await create(E2);
  await toSent(ENG);
  await toSent(OTHER);
}, 60_000);

describe("estructura", () => {
  it("va después de la última migración anterior, tiene reversión y RLS en las tres tablas", async () => {
    expect(MIGRATION > "20261208153000").toBe(true);
    expect(migrationFiles().map((f) => path.basename(f))).toContain(`${MIGRATION}.sql`);
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop table if exists public\.registration_trackers/);
    for (const tb of ["registration_trackers", "registration_phases", "registration_checklist"]) {
      expect((await t.one<{ r: boolean }>(`select relrowsecurity as r from pg_class where oid = $1::regclass`, [`public.${tb}`])).r, tb).toBe(true);
      // Una política permisiva (lectura), la restrictiva mfa_required y las tres terms_required_*.
      expect(await t.one(`select count(*)::int as n from pg_policies where tablename = $1 and permissive = 'PERMISSIVE'`, [tb])).toEqual({ n: 1 });
      expect(await t.one(`select count(*)::int as n from pg_policies where tablename = $1 and policyname in ('mfa_required', 'terms_required_insert', 'terms_required_update', 'terms_required_delete')`, [tb])).toEqual({ n: 4 });
      const g = await t.one<{ s: boolean; i: boolean; u: boolean; d: boolean }>(
        `select has_table_privilege('authenticated', $1, 'select') as s, has_table_privilege('authenticated', $1, 'insert') as i, has_table_privilege('authenticated', $1, 'update') as u, has_table_privilege('authenticated', $1, 'delete') as d`,
        [`public.${tb}`],
      );
      // Sin privilegio de tabla: el cliente lee solo columnas concretas (nunca updated_by, quién del equipo hizo el cambio).
      expect(g, tb).toEqual({ s: false, i: false, u: false, d: false });
      const cols = COLS[tb as keyof typeof COLS].split(", ");
      for (const c of cols) expect((await t.one<{ r: boolean }>(`select has_column_privilege('authenticated', $1, $2, 'select') as r`, [`public.${tb}`, c])).r, `${tb}.${c}`).toBe(true);
      const all = (await t.db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_schema = 'public' and table_name = $1`, [tb])).rows.map((r) => r.column_name);
      expect(all.filter((c) => !cols.includes(c)), tb).toEqual(tb === "registration_trackers" ? [] : ["updated_by"]);
      expect((await t.one<{ a: boolean }>(`select has_table_privilege('anon', $1, 'select') as a`, [`public.${tb}`])).a, tb).toBe(false);
      const svc = await t.one<{ s: boolean; i: boolean }>(`select has_table_privilege('service_role', $1, 'select') as s, has_table_privilege('service_role', $1, 'insert') as i`, [`public.${tb}`]);
      expect(svc, tb).toEqual({ s: true, i: false });
    }
  });

  it("las funciones fijan search_path vacío, no las ejecuta anon ni authenticated y la lista de fases de la base coincide con la de TypeScript", async () => {
    const rows = await t.db.query<{ proname: string; cfg: string[] | null; anon: boolean; auth: boolean; svc: boolean }>(
      `select p.proname, p.proconfig as cfg, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as auth, has_function_privilege('service_role', p.oid, 'execute') as svc
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in ('admin_registration_item_set', 'admin_registration_phase_set', 'admin_registration_type_set') order by 1`,
    );
    expect(rows.rows.map((r) => r.proname)).toEqual(["admin_registration_item_set", "admin_registration_phase_set", "admin_registration_type_set"]);
    for (const r of rows.rows) {
      expect((r.cfg ?? []).join(","), r.proname).toMatch(/search_path=""/);
      expect([r.anon, r.auth, r.svc], r.proname).toEqual([false, false, true]);
    }
    expect((await t.one<{ ids: string[] }>(`select app_private.registration_phase_ids() as ids`)).ids).toEqual([...PHASES]);
    // El CHECK de la tabla acepta exactamente esas fases (misma lista, mismo orden).
    expect(readSql(path.join(migrationsDir, `${MIGRATION}.sql`))).toContain(`check (phase in (${PHASES.map((p) => `'${p}'`).join(", ")}))`);
  });
});

describe("escritura: solo servidor, solo administrador activo", () => {
  it("un cliente, el personal sin rol admin y la falta de administrador no escriben", async () => {
    await expect(t.as(OWNER, "aal2", `select * from public.admin_registration_phase_set($1, 'a@x.test', $2, 'documents_received', 'done', $3::date, null)`, [ADMIN, ENG, madridToday()])).rejects.toThrow();
    await expect(setPhase("documents_received", "done", madridToday(), null, () => ENG, SUPPORT)).rejects.toThrow(/permission denied/);
    await expect(t.asService(`select * from public.admin_registration_phase_set(null, 'a@x.test', $1, 'documents_received', 'done', $2::date, null)`, [ENG, madridToday()])).rejects.toThrow(/permission denied/);
    await expect(setItem("incorporation", "received", ENG, SUPPORT)).rejects.toThrow(/permission denied/);
    // Ni service_role escribe directamente en las tablas: solo por las funciones.
    await expect(t.asService(`insert into public.registration_trackers (engagement_id) values ($1)`, [ENG])).rejects.toThrow();
    expect(await t.one(`select count(*)::int as n from public.registration_trackers`)).toEqual({ n: 0 });
  });

  it("tipo de empresa: valores cerrados, audita ids y repetir no cambia", async () => {
    await expect(setType("martian")).rejects.toThrow(/registration_type_invalid/);
    expect(await setType("non_eu")).toBe(true);
    expect(await setType("non_eu")).toBe(false);
    expect(await audit("registration.type")).toBe(1);
    expect(await setType("eu_with_nif")).toBe(true);
    expect(await setType("non_eu")).toBe(true);
  });

  it("un encargo que no existe falla con clave propia", async () => {
    await expect(setType("eu", "00000000-0000-4000-8000-000000000000")).rejects.toThrow(/registration_engagement_missing/);
    await expect(setItem("incorporation", "received", "00000000-0000-4000-8000-000000000000")).rejects.toThrow(/registration_engagement_missing/);
  });
});

describe("fases: orden, fechas y cambio real", () => {
  it("una fase no se completa si hay anteriores sin hacer; la primera no tiene anteriores", async () => {
    await expect(setPhase("nif_provisional", "done", madridToday())).rejects.toThrow(/registration_phase_order/);
    await expect(setPhase("ready_for_stock", "done", madridToday())).rejects.toThrow(/registration_phase_order/);
    expect(await audit("registration.phase")).toBe(0);
    const r = await setPhase("documents_received", "done", madridToday(), "Recibidos todos");
    expect(r).toEqual({ o_changed: true, o_revision: 1, o_status_changed: true });
  });

  it("repetir el mismo estado, fecha y nota NO cambia nada ni audita (sirve de base al correo solo con cambios)", async () => {
    const before = await audit("registration.phase");
    expect(await setPhase("documents_received", "done", madridToday(), "Recibidos todos")).toEqual({ o_changed: false, o_revision: 1, o_status_changed: false });
    expect(await audit("registration.phase")).toBe(before);
    // Otra nota es un cambio real y sube la revisión.
    expect(await setPhase("documents_received", "done", madridToday(), "Recibidos todos y revisados")).toEqual({ o_changed: true, o_revision: 2, o_status_changed: false }); // solo la nota: no avisa
    expect(await audit("registration.phase")).toBe(before + 1);
  });

  it("«hecha» exige fecha real, no futura; «pendiente» y «no aplica» no guardan fecha", async () => {
    await expect(setPhase("nif_provisional", "done", null)).rejects.toThrow(/registration_phase_date/);
    await expect(setPhase("nif_provisional", "done", "2999-01-01")).rejects.toThrow(/registration_phase_date/);
    await expect(setPhase("nif_provisional", "done", "1999-01-01")).rejects.toThrow(/registration_phase_date/);
    expect(await setPhase("nif_provisional", "not_applicable", madridToday())).toMatchObject({ o_changed: true });
    expect((await t.one<{ occurred_on: string | null }>(`select occurred_on from public.registration_phases where engagement_id = $1 and phase = 'nif_provisional'`, [ENG])).occurred_on).toBeNull();
  });

  it("solo algunas fases admiten «no aplica»; los estados y las fases son de lista cerrada", async () => {
    await expect(setPhase("vies_active", "not_applicable")).rejects.toThrow(/registration_phase_na/);
    await expect(setPhase("documents_received", "not_applicable")).rejects.toThrow(/registration_phase_na/);
    await expect(setPhase("nada", "done", madridToday())).rejects.toThrow(/registration_phase_invalid/);
    await expect(setPhase("nif_definitive", "en_curso")).rejects.toThrow(/registration_phase_invalid/);
  });

  it("recorre el orden completo y deja las fases hechas por orden", async () => {
    for (const p of ["nif_definitive", "vat_registration", "roi_requested", "vies_active", "ready_for_stock"]) {
      expect((await setPhase(p, "done", madridToday())).o_changed, p).toBe(true);
    }
    const rows = await t.db.query<{ phase: string; status: string }>(`select phase, status from public.registration_phases where engagement_id = $1`, [ENG]);
    expect(rows.rows.length).toBe(7);
    expect(rows.rows.filter((r) => r.status === "done" || r.status === "not_applicable").length).toBe(7);
  });

  it("una fase solo se reabre de atrás hacia delante", async () => {
    await expect(setPhase("documents_received", "pending")).rejects.toThrow(/registration_phase_reopen/);
    await expect(setPhase("roi_requested", "pending")).rejects.toThrow(/registration_phase_reopen/);
    expect(await setPhase("ready_for_stock", "pending")).toMatchObject({ o_changed: true });
    expect(await setPhase("vies_active", "pending")).toMatchObject({ o_changed: true });
    expect(await setPhase("roi_requested", "pending")).toMatchObject({ o_changed: true });
    // Con una anterior sin hacer, la siguiente no se completa.
    await expect(setPhase("vies_active", "done", madridToday())).rejects.toThrow(/registration_phase_order/);
    expect(await setPhase("roi_requested", "done", madridToday())).toMatchObject({ o_changed: true });
  });

  it("la nota es de una línea y de hasta 300 caracteres", async () => {
    await expect(setPhase("roi_requested", "done", madridToday(), "x".repeat(301))).rejects.toThrow(/registration_note_invalid/);
    await expect(setPhase("roi_requested", "done", madridToday(), "dos\nlíneas")).rejects.toThrow(/registration_phases_note_check/);
    await expect(setPhase("roi_requested", "done", madridToday(), `texto${String.fromCharCode(0x202a)}invisible`)).rejects.toThrow(/registration_phases_note_check/);
    expect(await setPhase("roi_requested", "done", madridToday(), "  ")).toMatchObject({ o_changed: false }); // una nota en blanco es «sin nota»: no cambia nada
    expect(await setPhase("roi_requested", "done", madridToday(), "Con nota")).toMatchObject({ o_changed: true });
    expect(await setPhase("roi_requested", "done", madridToday(), "  ")).toMatchObject({ o_changed: true }); // y quitarla sí es un cambio
  });

  it("la auditoría guarda ids y estados, nunca la nota ni el correo del cliente", async () => {
    await setPhase("roi_requested", "done", madridToday(), "Nota que ve el cliente SECRETA-123");
    const meta = JSON.stringify((await t.db.query(`select meta from public.admin_audit_log where action like 'registration.%'`)).rows);
    expect(meta).not.toMatch(/SECRETA-123|Nordlicht|@example\.test/);
    expect(meta).toMatch(/roi_requested/);
  });
});

describe("lista de documentos", () => {
  it("estado de lista cerrada, forma del id comprobada y cambio real", async () => {
    await expect(setItem("incorporation", "enviado")).rejects.toThrow(/registration_item_invalid/);
    await expect(setItem("Incorporation; drop", "received")).rejects.toThrow(/registration_item_invalid/);
    expect(await setItem("incorporation", "pending")).toBe(false); // ya estaba pendiente (sin fila)
    expect(await setItem("incorporation", "received")).toBe(true);
    expect(await setItem("incorporation", "received")).toBe(false);
    expect(await setItem("apostille", "not_applicable")).toBe(true);
    expect(await audit("registration.item")).toBe(2);
  });
});

describe("encargo cerrado", () => {
  it("no admite cambios en el seguimiento", async () => {
    const closed = await create(E2);
    await toSent(closed);
    await setType("eu", closed);
    await t.asService(`select public.admin_engagement_transition($1, 'a@x.test', $2, 'cancelled', 'other')`, [ADMIN, closed]);
    await expect(setType("non_eu", closed)).rejects.toThrow(/engagement_closed/);
    await expect(setPhase("documents_received", "done", madridToday(), null, () => closed)).rejects.toThrow(/engagement_closed/);
    await expect(setItem("incorporation", "received", closed)).rejects.toThrow(/engagement_closed/);
  });
});

describe("encargo en borrador", () => {
  it("no admite seguimiento: ni tipo, ni fase, ni documento (clave propia, nada escrito)", async () => {
    await expect(setType("eu", DRAFT)).rejects.toThrow(/registration_engagement_draft/);
    await expect(setPhase("documents_received", "done", madridToday(), null, () => DRAFT)).rejects.toThrow(/registration_engagement_draft/);
    await expect(setItem("incorporation", "received", DRAFT)).rejects.toThrow(/registration_engagement_draft/);
    expect(await t.one(`select count(*)::int as n from public.registration_trackers where engagement_id = $1`, [DRAFT])).toEqual({ n: 0 });
  });
});

describe("cronología de las fechas y aviso solo con cambio de estado", () => {
  let NEW: string;
  beforeAll(async () => {
    NEW = await create(E1);
    await toSent(NEW);
  });
  const set = (phase: string, status: string, on: string | null = null, note: string | null = null) => setPhase(phase, status, on, note, () => NEW);

  it("una fase hecha no lleva fecha anterior a la de una anterior hecha ni posterior a la de una posterior hecha", async () => {
    expect(await set("documents_received", "done", daysAgo(3))).toMatchObject({ o_changed: true, o_status_changed: true });
    await expect(set("nif_provisional", "done", daysAgo(4))).rejects.toThrow(/registration_phase_date_order/);
    expect(await set("nif_provisional", "done", daysAgo(3))).toMatchObject({ o_changed: true }); // el mismo día vale
    expect(await set("nif_definitive", "done", daysAgo(1))).toMatchObject({ o_changed: true });
    // Mover una anterior por detrás de una posterior también se rechaza.
    await expect(set("documents_received", "done", daysAgo(2))).rejects.toThrow(/registration_phase_date_order/); // dejaría documentos (hace 2 días) después de NIF provisional (hace 3)
  });

  it("cambiar solo la fecha o la nota cambia la fila pero NO el estado; reabrir y «pendiente» sin fila", async () => {
    const r = await set("nif_definitive", "done", daysAgo(1), "Nota nueva");
    expect(r).toMatchObject({ o_changed: true, o_status_changed: false });
    expect(await set("nif_definitive", "done", daysAgo(0), "Nota nueva")).toMatchObject({ o_changed: true, o_status_changed: false });
    expect(await set("nif_definitive", "pending")).toMatchObject({ o_changed: true, o_status_changed: true });
    // «Pendiente» sobre una fase sin fila: no hace nada (ni fila, ni auditoría, ni revisión).
    const before = await audit("registration.phase");
    expect(await set("vat_registration", "pending")).toEqual({ o_changed: false, o_revision: 0, o_status_changed: false });
    expect(await t.one(`select count(*)::int as n from public.registration_phases where engagement_id = $1 and phase = 'vat_registration'`, [NEW])).toEqual({ n: 0 });
    expect(await audit("registration.phase")).toBe(before);
  });
});

describe("RLS de lectura", () => {
  it("owner y admin de la empresa leen el seguimiento de su encargo (no borrador)", async () => {
    for (const who of [OWNER, ENT_ADMIN]) {
      expect((await t.as(who, "aal2", `select phase from public.registration_phases where engagement_id = $1`, [ENG])).length, who).toBe(7);
      expect((await t.as(who, "aal2", `select item from public.registration_checklist where engagement_id = $1`, [ENG])).length, who).toBe(2);
      expect((await t.as<{ company_type: string }>(who, "aal2", `select company_type from public.registration_trackers where engagement_id = $1`, [ENG]))[0].company_type, who).toBe("non_eu");
    }
  });

  it("un miembro, otra empresa y anon no leen nada; sin segundo factor tampoco", async () => {
    for (const who of [MEMBER, OTHER_OWNER]) {
      expect(await t.as(who, "aal2", `select ${COLS.registration_phases} from public.registration_phases`), who).toEqual([]);
      expect(await t.as(who, "aal2", `select ${COLS.registration_trackers} from public.registration_trackers where engagement_id = $1`, [ENG]), who).toEqual([]);
      expect(await t.as(who, "aal2", `select ${COLS.registration_checklist} from public.registration_checklist`), who).toEqual([]);
    }
    // Con un segundo factor verificado, una sesión aal1 no lee (política restrictiva mfa_required); sin factor (el caso por defecto) sí.
    await t.db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [OWNER]);
    expect(await t.as(OWNER, "aal1", `select ${COLS.registration_phases} from public.registration_phases`)).toEqual([]);
    expect((await t.as(OWNER, "aal2", `select ${COLS.registration_phases} from public.registration_phases where engagement_id = $1`, [ENG])).length).toBeGreaterThan(0);
    await t.db.query(`delete from auth.mfa_factors where user_id = $1`, [OWNER]);
    await expect(t.as(null, "aal1", `select * from public.registration_phases`)).rejects.toThrow(/permission denied/);
  });

  it("el seguimiento de otra empresa no se ve desde la propia", async () => {
    await setType("eu", OTHER);
    await setPhase("documents_received", "done", madridToday(), "Otra", () => OTHER);
    expect((await t.as(OTHER_OWNER, "aal2", `select engagement_id from public.registration_phases`)).map((r) => (r as { engagement_id: string }).engagement_id)).toEqual([OTHER]);
    expect((await t.as(OWNER, "aal2", `select engagement_id from public.registration_phases where engagement_id = $1`, [OTHER])).length).toBe(0);
  });

  it("un encargo en borrador no se ve aunque (por un fallo) tuviera seguimiento: la política lo oculta", async () => {
    // Las funciones ya no escriben en un borrador; se siembra como propietario para probar que la lectura tampoco lo enseñaría.
    await t.db.query(`insert into public.registration_trackers (engagement_id, company_type) values ($1, 'eu')`, [DRAFT]);
    await t.db.query(`insert into public.registration_checklist (engagement_id, item, status) values ($1, 'incorporation', 'received')`, [DRAFT]);
    expect(await t.as(OWNER, "aal2", `select ${COLS.registration_trackers} from public.registration_trackers where engagement_id = $1`, [DRAFT])).toEqual([]);
    expect(await t.as(OWNER, "aal2", `select ${COLS.registration_checklist} from public.registration_checklist where engagement_id = $1`, [DRAFT])).toEqual([]);
    await t.db.query(`delete from public.registration_trackers where engagement_id = $1`, [DRAFT]);
  });

  it("el cliente lee las columnas permitidas, pero no updated_by (permission denied)", async () => {
    expect((await t.as(OWNER, "aal2", `select ${COLS.registration_phases} from public.registration_phases where engagement_id = $1`, [ENG])).length).toBe(7);
    for (const tb of ["registration_phases", "registration_checklist"]) {
      await expect(t.as(OWNER, "aal2", `select updated_by from public.${tb}`), tb).rejects.toThrow(/permission denied/);
      await expect(t.as(OWNER, "aal2", `select * from public.${tb}`), tb).rejects.toThrow(/permission denied/);
    }
    // El servicio sí lo lee (auditoría interna).
    expect((await t.asService(`select updated_by from public.registration_phases where engagement_id = $1`, [ENG])).length).toBe(7);
  });

  it("el cliente no escribe: ni insertar, ni actualizar, ni borrar", async () => {
    await expect(t.as(OWNER, "aal2", `insert into public.registration_checklist (engagement_id, item, status) values ($1, 'x_item', 'received')`, [ENG])).rejects.toThrow(/permission denied/);
    await expect(t.as(OWNER, "aal2", `update public.registration_phases set status = 'done'`)).rejects.toThrow(/permission denied/);
    await expect(t.as(OWNER, "aal2", `delete from public.registration_trackers`)).rejects.toThrow(/permission denied/);
  });
});

describe("correo y reversión", () => {
  it("email_log admite registration_phase y conserva los tipos anteriores", async () => {
    const def = (await t.one<{ d: string }>(`select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'email_log_kind_check'`)).d;
    for (const k of ["registration_phase", "case_opened", "welcome", "entity_invite", "service_payment_received"]) expect(def).toContain(`'${k}'`);
    await t.asService(`select * from public.email_log_claim($1, 'registration_phase', 'registration_phase:x:roi_requested:1', null, null, 3, 20)`, [OWNER]);
  });

  it("el script de reversión lo quita todo, deja los checks anteriores y se puede repetir", async () => {
    const down = readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`));
    await t.db.exec(down);
    await t.db.exec(down);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from pg_class where relname like 'registration_%' and relkind = 'r'`)).n).toBe(0);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from pg_proc where proname in ('admin_registration_item_set', 'admin_registration_phase_set', 'admin_registration_type_set')`)).n).toBe(0);
    const def = (await t.one<{ d: string }>(`select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'email_log_kind_check'`)).d;
    expect(def).not.toContain("registration_phase");
    expect(def).toContain("case_opened");
  });
});
