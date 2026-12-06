import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { servicesCopy } from "@/content/platform/services-copy";
import { CASE_TRANSFER_NOTE, buildServiceTasks, engagementModeView, formatDateTime, formatDay, madridToday, pageParam, parseCase, parseEngagement, parseMessage, type TaskCopy } from "@/server/services/views";

vi.mock("server-only", () => ({}));
const { renderCaseOpenedEmail, teamRecipient, notifyTeamCaseOpened, caseOpenedDedupeKey } = await import("@/server/services/notify");

const ID = "bbbbbbbb-bbbb-4bbb-8bbb-000000000002";
const U = "cccccccc-cccc-4ccc-8ccc-000000000003";
const eng = (over: Record<string, unknown> = {}) => ({ id: ID, reference: "ECC-E-2026-0001", status: "active", scopes: ["oss-returns"], countries: ["DE"], mode: "direct", collaborator_names: [], includes_app: true, engagement_letter_signed_at: "2026-12-01T10:00:00Z", starts_on: "2026-12-01", ends_on: "2027-12-01", recurring_fee_cents: 9000, recurring_unit: "month", payment_link: "https://buy.stripe.com/test_abc123", ...over });
const kase = (over: Record<string, unknown> = {}) => ({ id: ID, service_id: "oss-registration", title: "Alta OSS", status: "waiting_client", client_id: U, created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-02T10:00:00Z", ...over });

describe("parseEngagement", () => {
  it("acepta una fila válida y expone solo lo necesario", () => {
    const e = parseEngagement(eng())!;
    expect(e).toMatchObject({ reference: "ECC-E-2026-0001", status: "active", mode: "direct", includesApp: true, feeCents: 9000, feeUnit: "month", paymentLink: "https://buy.stripe.com/test_abc123" });
  });
  it("descarta filas con estado, modo o referencia fuera de la lista cerrada", () => {
    for (const bad of [{ status: "draft" }, { status: "x" }, { mode: "y" }, { reference: "ECC-X" }, { id: null }]) expect(parseEngagement(eng(bad)), JSON.stringify(bad)).toBeNull();
    expect(parseEngagement(null)).toBeNull();
    expect(parseEngagement("x")).toBeNull();
  });
  it("el enlace de pago solo es de Stripe por https, y solo mientras el encargo puede cobrarse", () => {
    for (const link of ["http://buy.stripe.com/x", "https://evil.example/x", "javascript:alert(1)", "https://buy.stripe.com.evil.com/x", "https://checkout.stripe.com/a b"]) expect(parseEngagement(eng({ payment_link: link }))!.paymentLink, link).toBeNull();
    expect(parseEngagement(eng({ status: "ended" }))!.paymentLink).toBeNull();
    expect(parseEngagement(eng({ status: "sent" }))!.paymentLink).toBeNull();
    expect(parseEngagement(eng({ status: "accepted" }))!.paymentLink).not.toBeNull();
  });
  it("la cuota solo se muestra con importe y unidad", () => {
    expect(parseEngagement(eng({ recurring_unit: null }))).toMatchObject({ feeCents: null, feeUnit: null });
    expect(parseEngagement(eng({ recurring_fee_cents: -1 }))).toMatchObject({ feeCents: null });
  });
  it("un modo con colaborador sin nombre se muestra como directo, nunca como colaborador anónimo", () => {
    expect(engagementModeView({ mode: "collaborator", collaboratorNames: [] })).toEqual({ mode: "direct", names: [] });
    expect(engagementModeView({ mode: "mixed", collaboratorNames: ["Fiscalis SL"] })).toEqual({ mode: "mixed", names: ["Fiscalis SL"] });
  });
});

describe("parseCase y parseMessage", () => {
  it("marca como propio solo lo que abrió la persona", () => {
    expect(parseCase(kase(), U)!.own).toBe(true);
    expect(parseCase(kase({ client_id: "otro" }), U)!.own).toBe(false);
    expect(parseCase(kase({ status: "raro" }), U)).toBeNull();
    expect(parseCase(kase({ id: "no-uuid" }), U)).toBeNull();
  });
  it("mensajes: de la persona o del equipo; descarta los mal formados", () => {
    const row = { id: "m1", author_id: U, body: "Hola", created_at: "2026-12-01T10:00:00Z" };
    expect(parseMessage(row, U)).toMatchObject({ fromYou: true, body: "Hola" });
    expect(parseMessage({ ...row, author_id: "staff" }, U)).toMatchObject({ fromYou: false });
    expect(parseMessage({ ...row, body: "" }, U)).toBeNull();
    expect(parseMessage({ ...row, created_at: "ayer" }, U)).toBeNull();
  });

  it("mensajes de un expediente traspasado al owner: quién escribió sale de author_kind, no de client_id (decisión del 06/12/2026)", () => {
    const row = { id: "m1", author_id: "otra", body: "Hola", created_at: "2026-12-01T10:00:00Z" };
    expect(parseMessage({ ...row, author_id: U, author_kind: "client" }, U)).toMatchObject({ from: "you", fromYou: true });
    expect(parseMessage({ ...row, author_kind: "staff" }, U)).toMatchObject({ from: "team", fromYou: false });
    expect(parseMessage({ ...row, author_kind: "client" }, U)).toMatchObject({ from: "requester" });
    expect(parseMessage({ ...row, author_id: null, author_kind: "system", body: CASE_TRANSFER_NOTE }, U)).toMatchObject({ from: "notice", notice: "transferred" });
    expect(parseMessage({ ...row, author_id: null, author_kind: "system", body: "Otro aviso" }, U)).toMatchObject({ from: "notice", notice: null, body: "Otro aviso" });
    // Sin la columna (respuesta antigua): como hasta ahora, lo que no es tuyo es del equipo.
    expect(parseMessage(row, U)).toMatchObject({ from: "team" });
  });

  it("el aviso de traspaso es el mismo texto que escribe la migración", () => {
    expect(readFileSync(path.join(process.cwd(), "supabase/migrations/20261207160000_services.sql"), "utf8")).toContain(`'${CASE_TRANSFER_NOTE}'`);
  });

  it("fechas con espacios duros: no se parten al final de una línea", () => {
    expect(formatDay("2026-12-06", "es")).toBe("6\u00a0dic\u00a02026");
    expect(formatDay("2026-12-06", "en")).toBe("6\u00a0Dec\u00a02026");
    expect(formatDateTime("2026-12-02T11:00:00Z", "es")).not.toMatch(/ /);
  });
});

describe("tareas de Inicio", () => {
  const c = servicesCopy("en").home;
  const copy: TaskCopy = { waiting: c.taskWaiting, waitingHint: c.taskWaitingHint, proposed: c.taskProposed, proposedHint: c.taskProposedHint, ending: c.taskEnding, endingHint: c.taskEndingHint, profile: c.taskProfile, profileHint: c.taskProfileHint, date: (d) => d };
  const cases = [parseCase(kase(), U)!, parseCase(kase({ id: "dddddddd-dddd-4ddd-8ddd-000000000004", status: "in_progress" }), U)!, parseCase(kase({ id: "eeeeeeee-eeee-4eee-8eee-000000000005", client_id: "otro" }), U)!];
  it("una solicitud propia que espera respuesta, un encargo propuesto y uno que termina pronto", () => {
    const engagements = [parseEngagement(eng({ status: "sent" }))!, parseEngagement(eng({ id: "ffffffff-ffff-4fff-8fff-000000000006", reference: "ECC-E-2026-0002", ends_on: "2026-12-20" }))!, parseEngagement(eng({ id: "ffffffff-ffff-4fff-8fff-000000000007", reference: "ECC-E-2026-0003", ends_on: "2027-12-20" }))!];
    const tasks = buildServiceTasks({ cases, engagements, profileMissing: false, today: "2026-12-06" }, copy);
    expect(tasks.map((t) => t.id)).toEqual([`case:${ID}`, `eng-sent:${ID}`, "eng-end:ffffffff-ffff-4fff-8fff-000000000006"]);
    expect(tasks[0]!.href).toBe(`/app/servicios/expedientes/${ID}/`);
    // La referencia del encargo se pinta sin cortar (verificación visual D9, m-B): la tarea dice qué trozo del título es.
    expect(tasks.map((t) => t.keepTogether)).toEqual([undefined, "ECC-E-2026-0001", "ECC-E-2026-0002"]);
    for (const t of tasks.slice(1)) expect(t.title).toContain(t.keepTogether!);
  });
  it("sin nada pendiente no hay tareas; el perfil vacío es una tarea; las solicitudes ajenas no cuentan", () => {
    expect(buildServiceTasks({ cases: [parseCase(kase({ client_id: "otro" }), U)!], engagements: [], profileMissing: false, today: "2026-12-06" }, copy)).toEqual([]);
    expect(buildServiceTasks({ cases: [], engagements: [], profileMissing: true, today: "2026-12-06" }, copy).map((t) => t.id)).toEqual(["profile"]);
  });
  it("un encargo que ya terminó no genera aviso de fin", () => {
    const e = parseEngagement(eng({ ends_on: "2026-12-01" }))!;
    expect(buildServiceTasks({ cases: [], engagements: [e], profileMissing: false, today: "2026-12-06" }, copy)).toEqual([]);
  });
  it("hoy en Madrid, no en UTC", () => {
    expect(madridToday(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
  });
});

describe("pageParam", () => {
  it("acota la página a lo que existe y rechaza valores raros", () => {
    expect(pageParam("2", 45, 20)).toBe(2);
    expect(pageParam("9", 45, 20)).toBe(3);
    expect(pageParam("0", 45, 20)).toBe(1);
    for (const v of ["-1", "abc", "1e3", "99999", undefined, ["2"], "2 "]) expect(pageParam(v, 10, 20)).toBe(1);
    expect(pageParam("5", 0, 20)).toBe(1);
  });
});

describe("aviso al equipo", () => {
  it("no lleva texto de la persona ni su empresa: solo servicio, identificador corto y enlace al panel", () => {
    const m = renderCaseOpenedEmail({ caseId: ID, serviceId: "oss-registration" });
    expect(m.subject).toBe("Solicitud nueva: Alta en la ventanilla única OSS (bbbbbbbb)");
    expect(m.html + m.text).toContain(`/admin/expedientes/${ID}/`);
    expect(renderCaseOpenedEmail({ caseId: ID, serviceId: "<script>x" }).html).not.toContain("<script>");
  });
  it("destino: EMAIL_TEAM_TO o el correo comercial del sitio", () => {
    expect(teamRecipient({ EMAIL_TEAM_TO: " equipo@example.test " })).toBe("equipo@example.test");
    expect(teamRecipient({})).toBe("comercial@asesoriafiscalecommerce.es");
  });
  it("una reserva por expediente (idempotente) y nunca lanza", async () => {
    const claims: unknown[] = [];
    const deps = { store: { claim: async (r: unknown) => (claims.push(r), { id: "1", outcome: "claimed" as const, attempts: 1, createdAt: new Date() }), finish: async () => {} }, send: async () => ({ status: "sent" as const, id: "r1" }), isConfigured: () => true };
    const out = await notifyTeamCaseOpened(deps as never, { userId: U, caseId: ID, serviceId: "oss-registration" }, { EMAIL_TEAM_TO: "equipo@example.test" });
    expect(out).toBe("sent");
    expect(claims[0]).toMatchObject({ userId: U, kind: "case_opened", dedupeKey: caseOpenedDedupeKey(ID) });
    expect(await notifyTeamCaseOpened({ get store(): never { throw new Error("boom"); } } as never, { userId: U, caseId: ID, serviceId: "general" }, {})).toBe("failed");
  });
});
