/**
 * Elegir la empresa de un encargo de gestión (CONTROL-INCLUDED, D-081, revisión H2 y M1), con las páginas renderizadas de verdad y
 * el administrador simulado: la ficha del usuario lista sus empresas con el enlace que preselecciona el alta, la búsqueda por
 * nombre legal o por propietario es literal (sin comodines), acotada y auditada, el alta y la ficha del encargo enseñan la cuenta
 * propietaria y nada de esto se lee sin ser administrador (las páginas rechazan a los demás: admin-coverage.test.ts).
 */
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_OK, DENIED, harness, type Harness } from "./helpers/admin-session";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
vi.mock("server-only", () => ({}));

let h: Harness;
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: () => h.createSessionClient(), createServiceClient: () => h.createServiceClient() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));

const { default: Gestion } = await import("@/app/admin/(panel)/gestion/page");
const { default: Engagement } = await import("@/app/admin/(panel)/gestion/[id]/page");
const { default: AdminUser } = await import("@/app/admin/(panel)/usuarios/[id]/page");
const { searchCompanies } = await import("@/server/admin/companies");
const { listManagerChoices, setAccountManager } = await import("@/server/admin/account-managers");

const OWNER = "22222222-2222-4222-8222-222222222222";
const E1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const E2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const E3 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ENG = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const text = async (el: unknown) => {
  const stream = await renderToReadableStream(el as never);
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll("<!-- -->", "");
};
const userRow = (over: object = {}) => ({ id: OWNER, email: "ana@nordlicht.example", full_name: "Ana Nord", company_name: "Nordlicht", country_of_establishment: "DE", created_at: "2026-11-01T10:00:00Z", last_sign_in_at: null, plan: "free", status: "none", cases: 0, ...over });
const detail = (over: object = {}) => ({ ...userRow(), email_confirmed_at: "2026-11-01T10:00:00Z", has_vat_number: false, onboarding_step: "done", marketing_consent_at: null, privacy_accepted_at: null, privacy_policy_version: null, subscription: null, cases_total: 0, cases_open: 0, ...over });
const STAFF1 = "55555555-5555-4555-8555-555555555551";
const STAFF2 = "55555555-5555-4555-8555-555555555552";
const entity = (id: string, legal_name: string) => ({ id, legal_name, country_of_establishment: "DE", billing_owner_id: OWNER });

beforeEach(() => {
  h = harness(ADMIN_OK);
  h.db
    .on("admin_user_detail", () => detail())
    .on("admin_empresa_without_manager", () => [{ entity_id: E3, legal_name: "Otra SL", billing_owner_id: OWNER }])
    .seed("staff", [{ user_id: STAFF1, display_name: "Marta Gestora", role: "professional", active: true }, { user_id: STAFF2, display_name: "Soporte Uno", role: "support", active: true }])
    .seed("entity_account_managers", [{ entity_id: E1, staff_user_id: STAFF1 }])
    .on("admin_list_users", (args) => (String(args.p_search).includes("ana@") ? [userRow()] : []))
    .seed("entities", [entity(E1, "Nordlicht GmbH"), entity(E2, "Nordlicht Handels 100% GmbH"), entity(E3, "Otra SL")])
    .seed("entity_members", [{ user_id: OWNER, role: "owner", entities: entity(E1, "Nordlicht GmbH") }, { user_id: OWNER, role: "admin", entities: entity(E3, "Otra SL") }])
    .seed("engagements", [{ id: ENG, reference: "ECC-E-2026-0001", status: "draft", entity_id: E1, scopes: ["oss-returns"], countries: ["DE"], mode: "direct", collaborator_names: [], includes_app: true, starts_on: null, ends_on: null, conflict_checked_at: null, kyc_completed_at: null, engagement_letter_signed_at: null, mandate_signed_at: null, end_reason: null, created_at: "2026-12-01T10:00:00Z", entities: { legal_name: "Nordlicht GmbH", billing_owner_id: OWNER } }]);
});

describe("ficha del usuario: empresas con el enlace al alta", () => {
  it("lista nombre legal, identificador y rol, y enlaza a /admin/gestion/?entity=<uuid>", async () => {
    const html = await text(await AdminUser({ params: Promise.resolve({ id: OWNER }) }));
    expect(html).toContain("Nordlicht GmbH");
    expect(html).toContain(E1);
    expect(html).toContain("propietario");
    expect(html).toContain(`/admin/gestion/?entity=${E1}#nuevo`);
    expect(html).toContain(`/admin/gestion/?entity=${E3}#nuevo`);
  });
});

describe("gestor de cuenta del plan Empresa (D-081)", () => {
  it("la ficha del usuario ofrece el selector por empresa propia con el gestor actual marcado, solo con personal admin o profesional", async () => {
    const html = await text(await AdminUser({ params: Promise.resolve({ id: OWNER }), searchParams: Promise.resolve({ r: "gestor-ok" }) }));
    expect(html).toContain("Gestor de cuenta asignado.");
    // PremiumSelect pinta la opción elegida y el valor oculto; la lista de opciones solo existe con el menú abierto.
    expect(html).toContain("Marta Gestora (profesional)");
    expect(html).toContain(`name="staff_id" value="${STAFF1}"`);
    expect(html).toContain('name="staff_id" value=""'); // la empresa sin gestor (E3) empieza en «Sin gestor»
    expect(html).toContain("Sin gestor");
    expect(html).toContain("Guardar gestor");
  });

  it("las opciones del selector son solo personal activo con rol admin o profesional", async () => {
    h.db.seed("staff", [{ user_id: "55555555-5555-4555-8555-555555555553", display_name: "Baja Antigua", role: "admin", active: false }]);
    const admin = { db: h.createServiceClient() as never, user: { id: OWNER, email: "admin@example.test" } } as never;
    expect((await listManagerChoices(admin)).map((c) => c.name)).toEqual(["Marta Gestora"]);
  });

  it("el panel de gestión avisa de las empresas Empresa sin gestor con el enlace a la ficha del propietario", async () => {
    const html = await text(await Gestion({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("sin gestor de cuenta");
    expect(html).toContain("Otra SL");
    expect(html).toContain(`/admin/usuarios/${OWNER}`);
    h.db.on("admin_empresa_without_manager", () => []);
    expect(await text(await Gestion({ searchParams: Promise.resolve({}) }))).not.toContain("sin gestor de cuenta");
  });

  it("setAccountManager: ids que no son uuid no llegan a la base; false de la función es «empresa»; el error de personal se distingue", async () => {
    const admin = { db: h.createServiceClient() as never, user: { id: OWNER, email: "admin@example.test" } } as never;
    const before = h.db.calls.length;
    expect(await setAccountManager(admin, "no-uuid", null)).toEqual({ ok: false, reason: "error" });
    expect(await setAccountManager(admin, E1, "no-uuid")).toEqual({ ok: false, reason: "error" });
    expect(h.db.calls.length).toBe(before);
    h.db.on("admin_set_account_manager", () => false);
    expect(await setAccountManager(admin, E1, STAFF1)).toEqual({ ok: false, reason: "empresa" });
    h.db.on("admin_set_account_manager", () => true);
    expect(await setAccountManager(admin, E1, null)).toEqual({ ok: true });
  });
});

describe("búsqueda de empresas en /admin/gestion/", () => {
  const render = async (sp: Record<string, string> = {}) => text(await Gestion({ searchParams: Promise.resolve(sp) }));
  const auditActions = () => h.db.table("admin_audit_log").map((r) => r.action);

  it("por nombre legal: devuelve la empresa con la cuenta propietaria y deja la auditoría con la longitud, no con el texto", async () => {
    const html = await render({ q: "otra" });
    expect(html).toContain("Otra SL");
    expect(html).toContain("ana@nordlicht.example");
    expect(html).toContain(`entity=${E3}#nuevo`);
    expect(html).not.toContain(E1 + "#nuevo");
    const row = h.db.table("admin_audit_log").find((r) => r.action === "companies.search");
    expect(row).toMatchObject({ meta: { q_len: 4, hits: 1 } });
    expect(JSON.stringify(row)).not.toContain("otra");
  });

  it("por correo del propietario: todas las empresas de esa cuenta, sin repetir", async () => {
    const html = await render({ q: "ana@nordlicht" });
    for (const id of [E1, E2, E3]) expect(html).toContain(`entity=${id}#nuevo`);
    expect(html.split(`entity=${E1}#nuevo`).length - 1).toBe(1);
  });

  it("los comodines se buscan literales: «%» no devuelve todo y «100%» solo la que lo contiene", async () => {
    expect(await render({ q: "%%%" })).toContain("Ninguna empresa coincide");
    const html = await render({ q: "100%" });
    expect(html).toContain("Handels 100% GmbH");
    expect(html).not.toContain(`entity=${E1}#nuevo`);
  });

  it("menos de 3 caracteres, más de 100 o vacío: no se busca ni se audita", async () => {
    for (const q of ["", "ab", "x".repeat(101)]) await render({ q });
    expect(auditActions().filter((a) => a === "companies.search")).toEqual([]);
    expect(h.db.calls.filter((c) => c.rpc === "admin_list_users")).toEqual([]);
  });

  it("como mucho 10 resultados", async () => {
    h.db.seed("entities", Array.from({ length: 15 }, (_, i) => entity(`e0000000-0000-4000-8000-${String(i).padStart(12, "0")}`, `Masiva ${i} SL`)));
    const hits = await searchCompanies({ db: h.createServiceClient() as never, user: { id: OWNER, email: null } }, "Masiva");
    expect(hits).toHaveLength(10);
  });

  it("?entity= preselecciona la empresa en el alta y enseña la cuenta propietaria; un valor que no es uuid no consulta nada", async () => {
    const html = await render({ entity: E1 });
    expect(html).toContain(`value="${E1}"`);
    expect(html).toContain("ana@nordlicht.example");
    expect(html).toContain("el plan Control será para toda esa cuenta");
    const bad = await render({ entity: "no-uuid" });
    expect(bad).not.toContain("el plan Control será para toda esa cuenta");
    expect(h.db.calls.filter((c) => c.rpc === "admin_user_detail")).toHaveLength(1);
  });
});

describe("ficha del encargo", () => {
  it("enseña la cuenta propietaria que recibe Control", async () => {
    const html = await text(await Engagement({ params: Promise.resolve({ id: ENG }), searchParams: Promise.resolve({}) }));
    expect(html).toContain("Cuenta propietaria (recibe el plan)");
    expect(html).toContain("ana@nordlicht.example");
    expect(html).toContain(OWNER);
  });
});

describe("solo el administrador con segundo factor llega a estas lecturas", () => {
  for (const s of DENIED) {
    it(`${s.name}: la búsqueda, el preselector y la ficha dan 404 o desafío y no tocan el servicio`, async () => {
      h = harness(s);
      for (const p of [Gestion({ searchParams: Promise.resolve({ q: "otra", entity: E1 }) }), Engagement({ params: Promise.resolve({ id: ENG }), searchParams: Promise.resolve({}) }), AdminUser({ params: Promise.resolve({ id: OWNER }) })]) {
        const d = await p.then(
          () => "ok",
          (e: { digest?: string }) => String(e.digest ?? e),
        );
        expect(d.startsWith("NEXT_HTTP_ERROR_FALLBACK;404") || d.startsWith("NEXT_REDIRECT"), d).toBe(true);
      }
      expect(h.serviceTouched()).toBe(false);
    });
  }
});
