/**
 * La guarda de /admin de extremo a extremo con una sesión de Supabase simulada (U8, auditoría F1 de U3): cada acción de
 * servidor y cada route handler del panel rechaza a quien no es administrador activo con segundo factor reciente (cliente,
 * soporte, profesional, desactivado, aal1, TOTP caducado…) SIN tocar el cliente de servicio, y deja pasar al administrador.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_OK, DENIED, harness, type Harness, type Scenario } from "./helpers/admin-session";

// Pruebas que recorren todo src o importan módulos en frío: con la suite completa en paralelo superaban los 5 s por defecto (R2-4).
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

vi.mock("server-only", () => ({}));

let h: Harness;
let origin: string | null = "https://ecc.test";
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: () => h.createSessionClient(), createServiceClient: () => h.createServiceClient() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ ...(origin ? { origin } : {}), host: "ecc.test" }), cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));

const dir = mkdtempSync(path.join(tmpdir(), "ecc-admin-guard-"));
process.env.LEADS_DIR = dir;
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const { requireAdmin } = await import("@/server/admin/guard");
const leadActions = await import("@/app/admin/(panel)/actions");
const caseActions = await import("@/app/admin/(panel)/expedientes/actions");
const requestActions = await import("@/app/admin/(panel)/encargos/actions");
const planActions = await import("@/app/admin/(panel)/planes/actions");
const offerActions = await import("@/app/admin/(panel)/ofertas/actions");
const engagementActions = await import("@/app/admin/(panel)/gestion/actions");
const replyActions = await import("@/app/admin/(panel)/respuestas/actions");
const exportRoute = await import("@/app/admin/(panel)/usuarios/export/route");
const { saveLead } = await import("@/lib/leads/store");

const ID = "11111111-1111-4111-8111-111111111111";
const MSG = "22222222-2222-4222-8222-222222222222";
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const digestOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return String((e as { digest?: string }).digest ?? e);
  }
  return "ok";
};
const isNotFound = (d: string) => d.startsWith("NEXT_HTTP_ERROR_FALLBACK;404");
const isRedirect = (d: string) => d.startsWith("NEXT_REDIRECT");
/** Sesiones cuyo único defecto es el segundo factor: se redirigen al desafío en vez de recibir la 404. */
// D-086: también el admin con el factor sin vincular, con uno de más o con otro (mfa-bootstrap): en el desafío tiene la contraseña de emergencia.
const NEEDS_MFA = new Set([
  "administrador con sesión aal1 (sin segundo factor)",
  "administrador aal2 con el TOTP de hace 13 horas",
  "administrador aal2 sin marca de tiempo del TOTP",
  "administrador con un segundo factor TOTP inscrito después del rol",
  "administrador cuyo único factor no es el vinculado",
  "administrador con la fila de staff sin factor vinculado",
  "administrador sin ningún factor",
]);

const ENTRY_POINTS: [string, () => Promise<unknown>][] = [
  ["setLeadStatus", () => leadActions.setLeadStatus(form({ reference: "ECC-20261128-AAAAAA", status: "contactado" }))],
  ["retryEmails", () => leadActions.retryEmails()],
  ["eraseWebLead", () => leadActions.eraseWebLead(form({ reference: "ECC-20261128-AAAAAA", confirm: "borrar" }))],
  ["replyCaseAction", () => caseActions.replyCaseAction(form({ case_id: ID, body: "hola", status: "" }))],
  ["setCaseStatusAction", () => caseActions.setCaseStatusAction(form({ case_id: ID, status: "quoted" }))],
  ["assignCaseAction", () => caseActions.assignCaseAction(form({ case_id: ID, assignee: MSG }))],
  ["markEmailedAction", () => caseActions.markEmailedAction(form({ case_id: ID, message_id: MSG }))],
  ["updateAdvisoryRequestAction", () => requestActions.updateAdvisoryRequestAction(form({ id: ID, status: "contactada", payment_link: "", admin_note: "" }))],
  ["createEngagementAction", () => engagementActions.createEngagementAction(form({ entity_id: ID, scopes: "oss-returns", mode: "direct", countries: "DE", collaborator_names: "" }))],
  ["updateEngagementAction", () => engagementActions.updateEngagementAction(form({ id: ID, includes_app: "on", starts_on: "", ends_on: "" }))],
  ["transitionEngagementAction", () => engagementActions.transitionEngagementAction(form({ id: ID, to: "suspended" }))],
  ["setAccountManagerAction", () => engagementActions.setAccountManagerAction(form({ entity_id: ID, staff_id: MSG }))],
  ["setRegistrationTypeAction", () => engagementActions.setRegistrationTypeAction(form({ id: ID, company_type: "non_eu" }))],
  ["setRegistrationPhaseAction", () => engagementActions.setRegistrationPhaseAction(form({ id: ID, phase: "documents_received", to: "done", on: "", note: "", lang: "es" }))],
  ["setRegistrationItemAction", () => engagementActions.setRegistrationItemAction(form({ id: ID, item: "incorporation", to: "received" }))],
  ["savePlanLimitsAction", () => planActions.savePlanLimitsAction(form({ plan: "control", limit_entities: "3" }))],
  ["resetPlanLimitsAction", () => planActions.resetPlanLimitsAction(form({ plan: "control" }))],
  ["saveOverrideAction", () => planActions.saveOverrideAction(form({ email: "ana@example.org", plan_override: "control", note: "piloto", expires: "2999-01-01" }))],
  ["deleteOverrideAction", () => planActions.deleteOverrideAction(form({ user_id: ID }))],
  ["enforcementAction", () => planActions.enforcementAction(form({ enabled: "off" }))],
  ["reconcileDryRunAction", () => planActions.reconcileDryRunAction()],
  ["retryEventsAction", () => planActions.retryEventsAction(form({ event_id: "evt_1Pabcdefghij" }))],
  ["resolveDiscrepancyAction", () => planActions.resolveDiscrepancyAction(form({ id: ID, resolution: "ignored", reason: "motivo" }))],
  ["discardEventAction", () => planActions.discardEventAction(form({ event_id: "evt_1Pabcdefghij", reason: "motivo" }))],
  ["createOfferAction", () => offerActions.createOfferAction(null, form({ recipient_email: "ana@acme.test", title: "Oferta", billing_interval: "one_off", item_description: "Alta", item_quantity: "1", item_price: "900", validity_days: "30" }))],
  ["updateOfferAction", () => offerActions.updateOfferAction(null, form({ id: ID, recipient_email: "ana@acme.test", title: "Oferta", billing_interval: "one_off", item_description: "Alta", item_quantity: "1", item_price: "900", validity_days: "30" }))],
  ["sendOfferAction", () => offerActions.sendOfferAction(null, form({ id: ID, mode: "send", lang: "es" }))],
  ["cancelOfferAction", () => offerActions.cancelOfferAction(form({ id: ID, reason: "motivo" }))],
  ["declineOfferAction", () => offerActions.declineOfferAction(form({ id: ID, reason: "motivo" }))],
  ["cancelOfferSubscriptionAction", () => offerActions.cancelOfferSubscriptionAction(form({ id: ID }))],
  ["anonymiseOfferAction", () => offerActions.anonymiseOfferAction(form({ id: ID }))],
  ["loadReplyLibraryAction", () => replyActions.loadReplyLibraryAction()],
  ["GET /admin/usuarios/export/", async () => exportRoute.GET(new Request("https://ecc.test/admin/usuarios/export/", { headers: { "sec-fetch-site": "same-origin" } }))],
];

beforeEach(() => {
  origin = "https://ecc.test";
  h = harness(ADMIN_OK);
});

describe("ENTRY_POINTS se deriva de las exportaciones reales del panel", () => {
  it("cada función exportada por un módulo «use server» o una ruta del panel tiene su fila (y ninguna sobra)", async () => {
    const root = path.resolve(import.meta.dirname, "../../src/app/admin");
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    const loaders = import.meta.glob("../../src/app/admin/**/*.{ts,tsx,js,jsx,mjs}") as Record<string, () => Promise<Record<string, unknown>>>;
    const derived: string[] = [];
    for (const abs of walk(root)) {
      const rel = path.relative(root, abs).replace(/\\/g, "/");
      if (!/\.(ts|tsx|js|jsx|mjs)$/.test(rel)) continue;
      const isRoute = /(^|\/)route\.[a-z]+$/.test(rel);
      if (!isRoute && !/["']use server["']/.test(readFileSync(abs, "utf8"))) continue;
      const mod = await loaders[`../../src/app/admin/${rel}`]();
      const url = "/admin/" + rel.replace(/\([^)]*\)\//g, "").replace(/\/?route\.[a-z]+$/, "") + "/";
      for (const [name, value] of Object.entries(mod)) {
        if (typeof value !== "function") continue;
        derived.push(isRoute ? `${name} ${url.replace("//", "/")}` : name);
      }
    }
    expect(derived.length).toBeGreaterThanOrEqual(8);
    expect(derived.sort()).toEqual(ENTRY_POINTS.map(([n]) => n).sort());
  });
});

describe("requireAdmin()", () => {
  it("devuelve el contexto del administrador activo con aal2 y TOTP reciente", async () => {
    const ctx = await requireAdmin();
    expect(ctx.user).toEqual({ id: "00000000-0000-4000-8000-0000000000aa", email: "admin@example.test" });
    expect(ctx.db).toBeDefined();
  });

  for (const s of DENIED) {
    it(`${s.name}: ${NEEDS_MFA.has(s.name) ? "redirige al desafío del segundo factor" : "404"} y no crea el cliente de servicio`, async () => {
      h = harness(s);
      const d = await digestOf(requireAdmin());
      if (NEEDS_MFA.has(s.name)) {
        expect(isRedirect(d), d).toBe(true);
        expect(d).toContain("/acceso/mfa/?next=%2Fadmin%2F");
      } else {
        expect(isNotFound(d), d).toBe(true);
      }
      expect(h.serviceTouched()).toBe(false);
    });
  }

  it("ADMIN_EMAILS es un requisito adicional", async () => {
    vi.stubEnv("ADMIN_EMAILS", "otra@example.test");
    try {
      expect(isNotFound(await digestOf(requireAdmin()))).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("cada acción de servidor y cada route handler del panel rechaza a quien no es admin con segundo factor", () => {
  for (const [name, call] of ENTRY_POINTS) {
    describe(name, () => {
      for (const s of DENIED) {
        it(`${s.name}: rechazada sin tocar el servicio`, async () => {
          h = harness(s);
          const d = await digestOf(call());
          expect(d, d).not.toBe("ok");
          expect(isNotFound(d) || isRedirect(d), d).toBe(true);
          expect(h.serviceTouched(), "el cliente de servicio no debe usarse").toBe(false);
        });
      }

      it("una petición de otro origen es la 404 aunque sea admin (solo acciones)", async () => {
        if (name.startsWith("GET")) return;
        origin = "https://evil.example";
        const d = await digestOf(call());
        expect(isNotFound(d), d).toBe(true);
        expect(h.serviceTouched()).toBe(false);
      });
    });
  }
});

describe("el administrador sí llega a la base (el arnés no rechaza todo)", () => {
  it("responder a un expediente llama a admin_reply_case con su identidad y vuelve a la ficha", async () => {
    h.db.on("admin_reply_case", () => MSG);
    const d = await digestOf(caseActions.replyCaseAction(form({ case_id: ID, body: "  Gracias  ", status: "in_progress" })));
    expect(d).toContain(`/admin/expedientes/${ID}/?r=ok`);
    expect(h.db.calls).toEqual([{ rpc: "admin_reply_case", args: { p_case: ID, p_admin: "00000000-0000-4000-8000-0000000000aa", p_body: "Gracias", p_status: "in_progress", p_admin_email: "admin@example.test" } }]);
  });

  it("encargos de gestión (D-081): includes_app llega siempre como booleano explícito; los errores de la base vuelven como clave cerrada y los datos malos no llegan a la base", async () => {
    const ADMIN_ID = "00000000-0000-4000-8000-0000000000aa";
    h.db.on("admin_engagement_create", () => [{ id: MSG, reference: "ECC-E-2026-0001" }]).on("admin_engagement_update", () => true).on("admin_engagement_transition", () => true);
    expect(await digestOf(engagementActions.createEngagementAction(form({ entity_id: ID, scopes: "oss-returns", mode: "direct", countries: "de" })))).toContain(`/admin/gestion/${MSG}/?r=creado`);
    expect(h.db.calls[0]).toEqual({ rpc: "admin_engagement_create", args: { p_admin: ADMIN_ID, p_admin_email: "admin@example.test", p_entity: ID, p_scopes: ["oss-returns"], p_countries: ["DE"], p_mode: "direct", p_collaborator_names: [], p_includes_app: false, p_advisory_request_id: null } });
    expect(await digestOf(engagementActions.updateEngagementAction(form({ id: ID, includes_app: "on", starts_on: "", ends_on: "" })))).toContain(`/admin/gestion/${ID}/?r=ok`);
    expect(h.db.calls[1].args).toMatchObject({ p_id: ID, p_patch: { includes_app: true, starts_on: null, ends_on: null } });
    expect(await digestOf(engagementActions.transitionEngagementAction(form({ id: ID, to: "suspended" })))).toContain("r=estado-ok");
    // Con los campos `*_was` de la ficha real: solo viaja lo que cambió, y sin cambios no se llama a la base.
    const sent = h.db.calls.length;
    expect(await digestOf(engagementActions.updateEngagementAction(form({ id: ID, includes_app: "on", includes_app_was: "1", starts_on: "", starts_on_was: "", ends_on: "", ends_on_was: "" })))).toContain(`/admin/gestion/${ID}/?r=ok`);
    expect(h.db.calls.length).toBe(sent);
    expect(await digestOf(engagementActions.updateEngagementAction(form({ id: ID, includes_app_was: "1", starts_on: "", starts_on_was: "", ends_on: "", ends_on_was: "" })))).toContain("r=ok");
    expect(h.db.calls.at(-1)).toMatchObject({ rpc: "admin_engagement_update", args: { p_id: ID, p_patch: { includes_app: false } } });
    expect(Object.keys((h.db.calls.at(-1)!.args as { p_patch: object }).p_patch)).toEqual(["includes_app"]);
    const before = h.db.calls.length;
    expect(await digestOf(engagementActions.createEngagementAction(form({ entity_id: "no-uuid", scopes: "oss-returns", mode: "direct" })))).toContain("r=empresa");
    expect(await digestOf(engagementActions.createEngagementAction(form({ entity_id: ID, scopes: "inventado", mode: "direct" })))).toContain("r=alcance");
    expect(await digestOf(engagementActions.updateEngagementAction(form({ id: ID, starts_on: "2026-02-30" })))).toContain("r=fecha");
    expect(await digestOf(engagementActions.transitionEngagementAction(form({ id: ID, to: "ended" })))).toContain("r=motivo");
    expect(isNotFound(await digestOf(engagementActions.updateEngagementAction(form({ id: "no-uuid" }))))).toBe(true);
    expect(h.db.calls.length).toBe(before);
    h.db.on("admin_engagement_transition", () => { throw new Error("engagement_transition_invalid ana@example.com"); });
    const d = await digestOf(engagementActions.transitionEngagementAction(form({ id: ID, to: "active" })));
    expect(d).toContain("r=transicion");
    expect(d).not.toContain("ana@example.com");
  });

  it("gestor de cuenta (D-081): llega a admin_set_account_manager con la identidad del administrador; vacío lo quita; los datos malos no llegan a la base y los errores no filtran el mensaje", async () => {
    const ADMIN_ID = "00000000-0000-4000-8000-0000000000aa";
    h.db.on("admin_set_account_manager", () => true);
    expect(await digestOf(engagementActions.setAccountManagerAction(form({ entity_id: ID, staff_id: MSG, from_user: MSG })))).toContain(`/admin/usuarios/${MSG}/?r=gestor-ok`);
    expect(h.db.calls[0]).toEqual({ rpc: "admin_set_account_manager", args: { p_admin: ADMIN_ID, p_admin_email: "admin@example.test", p_entity: ID, p_staff: MSG } });
    expect(await digestOf(engagementActions.setAccountManagerAction(form({ entity_id: ID, staff_id: "" })))).toContain("/admin/gestion/?r=gestor-quitado");
    expect(h.db.calls[1].args).toMatchObject({ p_staff: null });
    const before = h.db.calls.length;
    expect(await digestOf(engagementActions.setAccountManagerAction(form({ entity_id: "no-uuid", staff_id: MSG })))).toContain("r=empresa");
    expect(await digestOf(engagementActions.setAccountManagerAction(form({ entity_id: ID, staff_id: "no-uuid" })))).toContain("r=gestor-personal");
    expect(h.db.calls.length).toBe(before);
    h.db.on("admin_set_account_manager", () => { throw new Error("account_manager_not_staff ana@example.com"); });
    const notStaff = await digestOf(engagementActions.setAccountManagerAction(form({ entity_id: ID, staff_id: MSG })));
    expect(notStaff).toContain("r=gestor-personal");
    expect(notStaff).not.toContain("ana@example.com");
    h.db.on("admin_set_account_manager", () => { throw new Error("boom ana@example.com"); });
    const bad = await digestOf(engagementActions.setAccountManagerAction(form({ entity_id: ID, staff_id: MSG })));
    expect(bad).toContain("r=gestor-error");
    expect(bad).not.toContain("ana@example.com");
    h.db.on("admin_set_account_manager", () => false);
    expect(await digestOf(engagementActions.setAccountManagerAction(form({ entity_id: ID, staff_id: MSG })))).toContain("r=empresa");
  });

  it("asignar a quien ya lo tiene (la función devuelve false) redirige a «sin cambio», no a «asignado»", async () => {
    h.db.on("admin_assign_case", () => false);
    expect(await digestOf(caseActions.assignCaseAction(form({ case_id: ID, assignee: MSG })))).toContain("r=sin-cambio");
    expect(await digestOf(caseActions.assignCaseAction(form({ case_id: ID, assignee: "" })))).toContain("r=sin-cambio");
  });

  it("cambiar estado, asignar y marcar el correo llaman a sus funciones; un id inválido no llega a la base", async () => {
    h.db.on("admin_set_case_status", () => true).on("admin_assign_case", () => true).on("admin_mark_message_emailed", () => true);
    expect(await digestOf(caseActions.setCaseStatusAction(form({ case_id: ID, status: "accepted" })))).toContain("r=estado-ok");
    expect(await digestOf(caseActions.assignCaseAction(form({ case_id: ID, assignee: MSG })))).toContain("r=asignado");
    expect(await digestOf(caseActions.assignCaseAction(form({ case_id: ID, assignee: "" })))).toContain("r=desasignado");
    expect(await digestOf(caseActions.markEmailedAction(form({ case_id: ID, message_id: MSG })))).toContain("r=enviado");
    expect(h.db.calls.map((c) => c.rpc)).toEqual(["admin_set_case_status", "admin_assign_case", "admin_assign_case", "admin_mark_message_emailed"]);
    expect(h.db.calls[2].args.p_assignee).toBeNull();
    const before = h.db.calls.length;
    expect(isNotFound(await digestOf(caseActions.setCaseStatusAction(form({ case_id: "no-uuid", status: "accepted" }))))).toBe(true);
    expect(await digestOf(caseActions.setCaseStatusAction(form({ case_id: ID, status: "requested" })))).toContain("r=estado");
    expect(await digestOf(caseActions.assignCaseAction(form({ case_id: ID, assignee: "no-uuid" })))).toContain("r=personal");
    expect(await digestOf(caseActions.replyCaseAction(form({ case_id: ID, body: "   " })))).toContain("r=vacio");
    expect(await digestOf(caseActions.replyCaseAction(form({ case_id: ID, body: "x", status: "accepted" })))).toContain("r=estado");
    expect(h.db.calls.length).toBe(before);
  });

  it("un error de la base se traduce a una clave de resultado de la ficha, sin filtrar el mensaje", async () => {
    const failWith = (message: string) =>
      h.db.on("admin_set_case_status", () => {
        throw new Error(message);
      });
    const run = () => digestOf(caseActions.setCaseStatusAction(form({ case_id: ID, status: "accepted" })));
    failWith("expediente cerrado");
    expect(await run()).toContain("r=cerrado");
    failWith("expediente no encontrado");
    expect(await run()).toContain("r=no-existe");
    failWith("connection refused: password=hunter2");
    const d = await run();
    expect(d).toContain("r=error");
    expect(d).not.toContain("hunter2");
    h.db.on("admin_assign_case", () => {
      throw new Error("personal no válido");
    });
    expect(await digestOf(caseActions.assignCaseAction(form({ case_id: ID, assignee: MSG })))).toContain("r=personal-invalido");
    h.db.on("admin_reply_case", () => {
      throw new Error("expediente cerrado");
    });
    expect(await digestOf(caseActions.replyCaseAction(form({ case_id: ID, body: "hola" })))).toContain("r=cerrado");
  });

  it("cambiar a un estado en el que el expediente ya está dice «sin cambio», no «actualizado»", async () => {
    h.db.on("admin_set_case_status", () => false);
    const d = await digestOf(caseActions.setCaseStatusAction(form({ case_id: ID, status: "accepted" })));
    expect(d).toContain("r=sin-cambio");
    expect(d).not.toContain("estado-ok");
    h.db.on("admin_set_case_status", () => true);
    expect(await digestOf(caseActions.setCaseStatusAction(form({ case_id: ID, status: "accepted" })))).toContain("r=estado-ok");
  });

  it("toda clave de resultado que devuelven las acciones tiene su texto en la ficha del expediente", () => {
    const page = readFileSync(path.resolve(import.meta.dirname, "../../src/app/admin/(panel)/expedientes/[id]/page.tsx"), "utf8");
    const cases = readFileSync(path.resolve(import.meta.dirname, "../../src/server/admin/cases.ts"), "utf8");
    const actions = readFileSync(path.resolve(import.meta.dirname, "../../src/app/admin/(panel)/expedientes/actions.ts"), "utf8");
    const keys = new Set<string>(["cerrado", "no-existe", "personal-invalido", "error", "sin-cambio", "estado-ok", "ok"]);
    for (const m of actions.matchAll(/back\(\w+, "([\w-]+)"\)/g)) keys.add(m[1]);
    for (const m of cases.matchAll(/return "([\w-]+)";/g)) keys.add(m[1]);
    for (const k of keys) expect(page, k).toMatch(new RegExp(String.raw`\n\s+"?${k}"?: \{ tone`));
  });

  it("actualizar un encargo valida estado, enlace de Stripe y nota antes de llamar a la base", async () => {
    h.db.on("admin_update_advisory_request", () => true);
    const ok = { id: ID, status: "encargo_enviado", payment_link: "https://buy.stripe.com/test_abc", admin_note: "nota" };
    expect(await digestOf(requestActions.updateAdvisoryRequestAction(form(ok)))).toContain("r=ok");
    expect(h.db.calls[0].args).toMatchObject({ p_status: "encargo_enviado", p_payment_link: "https://buy.stripe.com/test_abc", p_note: "nota", p_admin: "00000000-0000-4000-8000-0000000000aa" });
    const before = h.db.calls.length;
    expect(await digestOf(requestActions.updateAdvisoryRequestAction(form({ ...ok, status: "borrada" })))).toContain("r=estado");
    expect(await digestOf(requestActions.updateAdvisoryRequestAction(form({ ...ok, payment_link: "https://evil.example/buy.stripe.com/x" })))).toContain("r=enlace");
    expect(await digestOf(requestActions.updateAdvisoryRequestAction(form({ ...ok, admin_note: "x".repeat(2001) })))).toContain("r=nota");
    expect(h.db.calls.length).toBe(before);
  });

  it("cambiar el estado de una solicitud web deja la fila de auditoría ANTES de escribir", async () => {
    await saveLead({ reference: "ECC-20261128-AAAAAA", receivedAt: "2026-11-28T10:00:00Z", status: "nuevo", notification: { team: "enviado", client: "no" }, funnel: "quick", locale: "es", name: "Ana", email: "ana@example.org", markets: [], channels: [], services: [], urgent: false, sourcePage: "/", privacy: true, marketing: false } as never);
    const d = await digestOf(leadActions.setLeadStatus(form({ reference: "ECC-20261128-AAAAAA", status: "contactado" })));
    expect(d).toContain("/admin/solicitudes/ECC-20261128-AAAAAA/?guardado=1");
    const rows = h.db.table("admin_audit_log");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: "lead.status", target_id: "ECC-20261128-AAAAAA", meta: { to: "contactado" }, admin_id: "00000000-0000-4000-8000-0000000000aa" });
  });

  it("si no se puede escribir la auditoría, el cambio de una solicitud web NO se hace", async () => {
    // La solicitud se guarda en ESTA base: una copia de disco que la tabla confirmó y ya no tiene se da por borrada (D-087, M1).
    await saveLead({ reference: "ECC-20261128-AAAAAA", receivedAt: "2026-11-28T10:00:00Z", status: "contactado", notification: { team: "enviado", client: "no" }, funnel: "quick", locale: "es", name: "Ana", email: "ana@example.org", markets: [], channels: [], services: [], urgent: false, sourcePage: "/", privacy: true, marketing: false } as never);
    h.db.failing.add("admin_audit_log");
    const { getLead } = await import("@/lib/leads/store");
    await expect(leadActions.setLeadStatus(form({ reference: "ECC-20261128-AAAAAA", status: "ganado" }))).rejects.toThrow(/auditor/);
    expect((await getLead("ECC-20261128-AAAAAA"))?.status).toBe("contactado");
  });

  it("la exportación de usuarios: solo navegación del propio sitio, con auditoría y sin fórmulas", async () => {
    h.db.on("admin_list_users", () => [{ id: ID, email: "=cmd@example.test", full_name: "Ana; Pérez", company_name: "Nordlicht GmbH", country_of_establishment: "DE", created_at: "2026-11-01T10:00:00Z", last_sign_in_at: null, plan: "control", status: "active", cases: 2 }]);
    const noHeader = await exportRoute.GET(new Request("https://ecc.test/admin/usuarios/export/"));
    expect(noHeader.status).toBe(404);
    const crossSite = await exportRoute.GET(new Request("https://ecc.test/admin/usuarios/export/", { headers: { "sec-fetch-site": "cross-site" } }));
    expect(crossSite.status).toBe(404);
    expect(h.db.table("admin_audit_log")).toHaveLength(0);
    const res = await exportRoute.GET(new Request("https://ecc.test/admin/usuarios/export/?q=ana&plan=control", { headers: { "sec-fetch-site": "same-origin" } }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // BOM de UTF-8 (Response.text() lo descartaría)
    const body = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
    expect(body).toContain("'=cmd@example.test");
    expect(body).toContain('"Ana; Pérez"');
    expect(body).not.toMatch(/NIF|vat/i);
    const audit = h.db.table("admin_audit_log");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: "users.export", meta: { rows: 1, truncated: false, q_len: 3, plan: "control" } });
    expect(JSON.stringify(audit[0])).not.toContain("ana@");
  });
});

// Evita avisos de «sin usar» si el módulo de tipos cambia.
export type { Scenario };
