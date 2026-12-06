import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STATUS_VERSION } from "@/rules/status";
import {
  SALES_ROUTE_READY,
  UPCOMING_DAYS,
  buildStatusView,
  countryHref,
  customDeadlines,
  displayRegistrations,
  daysBetween,
  documentSnapshots,
  lightLabel,
  markSnapshots,
  ossSaleRows,
  registrationSnapshots,
  requirementState,
  statusForRoute,
  type StatusViewInput,
  paginate,
} from "@/server/app/status-core";
import { profileOf, reg } from "./status-fixtures";

const detail = (profile: unknown = profileOf(), over: Partial<StatusViewInput["detail"]> = {}) => ({ complianceProfile: profile, intraEuOperations: null, intrastatObliged: null, ...over });
const view = (over: Partial<StatusViewInput> = {}) =>
  buildStatusView({
    entity: { country: "DE", vatNumber: null, createdAt: "2026-01-01T00:00:00Z" },
    detail: detail(profileOf({ markets: ["DE", "FR"], stockMarkets: ["DE"], crossBorderB2C: "gt10k" })),
    registrations: [],
    today: "2026-12-05",
    lang: "en",
    ...over,
  });

describe("buildStatusView", () => {
  it("un perfil vacío deja el estado en gris «sin datos» y lo marca como incompleto", () => {
    const v = view({ detail: detail({}) });
    expect(v.profileComplete).toBe(false);
    expect(v.statuses.length).toBeGreaterThan(0);
    for (const s of v.statuses) {
      expect(s.light).toBe("grey");
      expect(lightLabel(s)).toBe("no_data");
    }
  });

  it("con perfil completo hay una fila por mercado y por establecimiento, y las versiones salen de status.ts", () => {
    const v = view();
    expect(v.profileComplete).toBe(true);
    expect(v.statuses.map((s) => s.country)).toEqual(expect.arrayContaining(["DE", "FR"]));
    expect(v.versions.status).toBe(STATUS_VERSION);
    expect(v.threshold.estimate).toBe(true);
  });

  it("el semáforo lo calcula D2: un registro concedido no es lo mismo que ninguno", () => {
    const without = view().statuses.find((s) => s.country === "DE")!;
    const withReg = view({ registrations: [reg("DE", "vat", "granted")] }).statuses.find((s) => s.country === "DE")!;
    const vatCovered = (s: typeof without) => s.requirements.find((r) => r.req.kind === "vat")?.satisfied;
    expect(vatCovered(without)).toBe(false);
    expect(vatCovered(withReg)).toBe(true);
    expect(without.reasons.some((r) => r.code === "missing_identified" || r.code === "missing_possible")).toBe(true);
  });

  it("umbral: ventas introducidas a mano cuentan; una empresa de fuera de la UE no tiene umbral", () => {
    const v = view({ sales: [{ year: 2026, month: 3, destination_country: "FR", net_amount_cents: 850_000, source: "manual" }] });
    expect(v.threshold.currentYearCents).toBe(850_000);
    expect(v.threshold.state).toBe("near");
    const kr = view({ entity: { country: "KR", vatNumber: null, createdAt: "" } });
    expect(kr.threshold.state).toBe("not_applicable");
  });

  it("los gises con perfil completo se distinguen del «sin datos»", () => {
    const base = { reasons: [], tracked: true, light: "grey" as const };
    expect(lightLabel(base)).toBe("nothing_to_track");
    expect(lightLabel({ ...base, tracked: false })).toBe("not_tracked");
    expect(lightLabel({ ...base, reasons: [{ code: "profile_incomplete", severity: "grey" }] })).toBe("no_data");
    expect(lightLabel({ ...base, light: "green" })).toBe("green");
    expect(lightLabel({ ...base, light: "red" })).toBe("red");
  });
});

describe("próximos plazos (45 días)", () => {
  // Empresa establecida en España con IVA español y OSS concedida: plazos de la OSS (trimestral, día 30 del mes siguiente).
  const es = (today: string, over: Partial<StatusViewInput> = {}) =>
    buildStatusView({
      entity: { country: "ES", vatNumber: "B12345678", createdAt: "2025-01-01T00:00:00Z" },
      detail: detail(profileOf({ markets: ["ES", "FR"], stockMarkets: ["ES"], crossBorderB2C: "gt10k" }), { intraEuOperations: true, intrastatObliged: true }),
      registrations: [reg("ES", "oss_union", "granted", { granted_on: "2025-01-01" })],
      today,
      lang: "en",
      ...over,
    });

  it("solo entran los plazos de 0 a 45 días, ordenados por fecha, con sus días", () => {
    const v = es("2026-12-05");
    expect(v.upcoming.length).toBeGreaterThan(0);
    for (const d of v.upcoming) {
      expect(d.daysLeft).toBeGreaterThanOrEqual(0);
      expect(d.daysLeft).toBeLessThanOrEqual(UPCOMING_DAYS);
      expect(daysBetween("2026-12-05", d.date)).toBe(d.daysLeft);
    }
    expect([...v.upcoming].sort((a, b) => a.date.localeCompare(b.date)).map((d) => d.id)).toEqual(v.upcoming.map((d) => d.id));
  });

  it("cruza el fin de año: desde diciembre aparecen los de enero", () => {
    const v = es("2026-12-20");
    expect(v.upcoming.some((d) => d.date.startsWith("2027-01"))).toBe(true);
  });

  it("un plazo marcado como presentado no sale", () => {
    const before = es("2026-12-20").upcoming.find((d) => d.source === "calendar")!;
    const after = es("2026-12-20", { marks: [{ deadline_key: before.id, state: "filed" }] });
    expect(after.upcoming.some((d) => d.id === before.id)).toBe(false);
  });

  it("recordatorios propios: dentro de la ventana, sin hacer y con su país; fuera o hechos, no", () => {
    const custom = [
      { id: "c-in", due_on: "2026-12-30", title: "Renew mandate", country: "FR", done_at: null },
      { id: "c-edge", due_on: "2027-01-19", title: "Edge", country: null, done_at: null },
      { id: "c-late", due_on: "2027-01-20", title: "Too far", country: null, done_at: null },
      { id: "c-past", due_on: "2026-12-04", title: "Past", country: null, done_at: null },
      { id: "c-done", due_on: "2026-12-10", title: "Done", country: null, done_at: "2026-12-06T10:00:00Z" },
      { id: "c-bad", due_on: "2026-13-40", title: "Bad date", country: null, done_at: null },
    ];
    const v = es("2026-12-05", { custom });
    const ids = v.upcoming.filter((d) => d.source === "custom").map((d) => d.id);
    expect(ids).toEqual(["c-in", "c-edge"]);
    expect(v.upcoming.find((d) => d.id === "c-in")).toMatchObject({ country: "FR", daysLeft: 25, soon: false, title: "Renew mandate" });
    expect(v.upcoming.find((d) => d.id === "c-edge")?.daysLeft).toBe(45);
  });

  it("sin registros que generen plazos no hay plazos del calendario (no se inventan)", () => {
    const v = buildStatusView({ entity: { country: "DE", vatNumber: null, createdAt: "" }, detail: detail(), registrations: [], today: "2026-12-05", lang: "en" });
    expect(v.upcoming).toEqual([]);
  });
});

describe("filas de la base de datos", () => {
  it("registrationSnapshots descarta lo malformado y conserva lo válido", () => {
    const ok = { id: "r1", country: "DE", kind: "epr", stream: "packaging", status: "granted", granted_on: "2026-01-01", valid_until: null, representative: "none" };
    const out = registrationSnapshots([ok, { ...ok, id: "r2", kind: "x" }, { ...ok, id: "r3", status: "?" }, { ...ok, id: "r4", stream: "paper" }, { ...ok, id: "r5", country: "de" }, { ...ok, id: 5 }, null, "x", { ...ok, id: "r6", stream: null, kind: "vat" }]);
    expect(out.map((r) => r.id)).toEqual(["r1", "r6"]);
    expect(registrationSnapshots(null)).toEqual([]);
    expect(registrationSnapshots({})).toEqual([]);
  });
  it("marcas, recordatorios, ventas y documentos", () => {
    expect(markSnapshots([{ deadline_key: "oss-2026-3", state: "filed" }, { deadline_key: "x", state: "filed" }, { deadline_key: "303-2026-1", state: "done" }])).toEqual([{ deadline_key: "oss-2026-3", state: "filed" }]);
    expect(customDeadlines([{ id: "a", due_on: "2026-12-10", title: "T", country: null, done_at: null }, { id: "b", due_on: 5, title: "T" }])).toHaveLength(1);
    expect(ossSaleRows([{ year: 2026, month: null, destination_country: "FR", net_amount_cents: 100, source: "manual" }, { year: 2026, month: 1, destination_country: "FR", net_amount_cents: 1, source: "amazon" }])).toHaveLength(1);
    expect(documentSnapshots([{ id: "d", category: "mandate", country: "ES", registration_id: null, expires_on: "2027-01-01" }, { id: "e", category: "nope" }])).toHaveLength(1);
  });
});

describe("requirementState y displayRegistrations", () => {
  const entry = (satisfied: boolean | "user_says_not_required", registration?: ReturnType<typeof reg>, via?: "entity_vat_number") =>
    ({ req: { findingId: "f", level: "identified" as const, country: "DE", kind: "vat" as const }, satisfied, registration, via }) as Parameters<typeof requirementState>[0];
  it("una sola clave por situación", () => {
    expect(requirementState(entry(true), "2026-12-05")).toBe("covered");
    expect(requirementState(entry(true, undefined, "entity_vat_number"), "2026-12-05")).toBe("covered_by_vat");
    expect(requirementState(entry("user_says_not_required", reg("DE", "vat", "not_required")), "2026-12-05")).toBe("not_required");
    expect(requirementState(entry(false), "2026-12-05")).toBe("missing");
    expect(requirementState(entry(false, reg("DE", "vat", "planned")), "2026-12-05")).toBe("planned");
    expect(requirementState(entry(false, reg("DE", "vat", "requested")), "2026-12-05")).toBe("pending");
    expect(requirementState(entry(false, reg("DE", "vat", "in_progress")), "2026-12-05")).toBe("pending");
    expect(requirementState(entry(false, reg("DE", "vat", "suspended")), "2026-12-05")).toBe("suspended");
    expect(requirementState(entry(false, reg("DE", "vat", "deregistered")), "2026-12-05")).toBe("deregistered");
    expect(requirementState(entry(false, reg("DE", "vat", "granted", { valid_until: "2026-12-04" })), "2026-12-05")).toBe("expired");
    expect(requirementState(entry(false, reg("DE", "vat", "granted", { valid_until: "2026-12-05" })), "2026-12-05")).toBe("representative_missing");
  });

  const row = (over: Record<string, unknown> = {}) => ({ id: "r1", country: "DE", kind: "vat", stream: null, identifier: "DE1", status: "granted", not_required_reason: null, requested_on: null, granted_on: "2026-01-01", valid_until: "2026-06-30", deregistered_on: null, managed_by: "client", managed_by_name: null, representative: "none", representative_name: null, notes: null, engagement_id: null, ...over });
  it("las filas que lleva o representa ECC no son editables; las del cliente y las de terceros, sí", () => {
    const out = displayRegistrations([row(), row({ id: "r2", kind: "oss_union", managed_by: "third_party", managed_by_name: "Acme" }), row({ id: "r3", kind: "eori", managed_by: "ecc" }), row({ id: "r4", kind: "ioss", representative: "ecc_collaborator" })], "2026-12-05", "en");
    expect(Object.fromEntries(out.map((r) => [r.id, r.editable]))).toEqual({ r1: true, r2: true, r3: false, r4: false });
  });
  it("una fila del cliente vinculada a un encargo (engagement_id) no es editable: la base de datos la bloquea; sin la columna, tampoco", () => {
    const linked = "11111111-2222-4333-8444-555555555555";
    const out = displayRegistrations([row({ id: "r1", engagement_id: linked }), row({ id: "r2", kind: "eori", engagement_id: undefined }), row({ id: "r3", kind: "ioss", engagement_id: null })], "2026-12-05", "en");
    expect(Object.fromEntries(out.map((r) => [r.id, r.editable]))).toEqual({ r1: false, r2: false, r3: true });
    expect(JSON.stringify(out)).not.toContain(linked);
  });
  it("marca la validez vencida solo en los concedidos y descarta lo malformado", () => {
    const out = displayRegistrations([row(), row({ id: "r2", kind: "eori", valid_until: "2027-01-01" }), row({ id: "r3", kind: "oss_union", status: "planned", valid_until: "2026-01-01" }), row({ id: "r4", managed_by: "x" }), row({ id: 5 })], "2026-12-05", "en");
    expect(out.map((r) => [r.id, r.expired])).toEqual([["r1", true], ["r3", false], ["r2", false]]);
  });
  it("orden estable: país, tipo y flujo", () => {
    const out = displayRegistrations([row({ id: "b", country: "FR", kind: "epr", stream: "weee" }), row({ id: "a", country: "FR", kind: "epr", stream: "packaging" }), row({ id: "c", country: "DE", kind: "vat" })], "2026-12-05", "en");
    // Por el nombre en inglés: France antes que Germany; dentro de Francia, envases antes que RAEE.
    expect(out.map((r) => r.id)).toEqual(["a", "b", "c"]);
  });
});

describe("paginate", () => {
  const rows = Array.from({ length: 23 }, (_, i) => i + 1);
  it("diez por página, con el rango legible y el recuento total", () => {
    expect(paginate(rows, "1")).toMatchObject({ page: 1, pages: 3, from: 1, to: 10, total: 23 });
    expect(paginate(rows, "3")).toMatchObject({ page: 3, pages: 3, from: 21, to: 23, items: [21, 22, 23] });
  });
  it("lo que no es un entero positivo va a la primera página y un número pasado del final, a la última", () => {
    for (const bad of [undefined, "", "0", "-1", "1.5", "abc", "1e3", ["2"], 2, null]) expect(paginate(rows, bad).page, String(bad)).toBe(1);
    expect(paginate(rows, "999").page).toBe(3);
  });
  it("una lista vacía tiene una página y rango 0", () => {
    expect(paginate([], "5")).toEqual({ items: [], page: 1, pages: 1, from: 0, to: 0, total: 0 });
  });
});

describe("rutas de país", () => {
  const statuses = view().statuses;
  it("countryHref y statusForRoute", () => {
    expect(countryHref("DE")).toBe("/app/paises/DE/");
    expect(countryHref("OTHER_EU")).toBe("/app/paises/OTHER_EU/");
    expect(statusForRoute(statuses, "de")?.country).toBe("DE");
    expect(statusForRoute(statuses, "FR")?.country).toBe("FR");
    expect(statusForRoute(statuses, "ZZ")).toBeUndefined();
    expect(statusForRoute(statuses, "%E0%A4%A")).toBeUndefined();
    expect(statusForRoute(statuses, "../etc")).toBeUndefined();
  });
});

describe("enlace al contador de ventas", () => {
  it("solo se enlaza cuando D7 haya creado la pantalla", () => {
    if (SALES_ROUTE_READY) expect(existsSync(join(process.cwd(), "src/app/(plataforma)/app/(shell)/ventas/page.tsx"))).toBe(true);
    else expect(existsSync(join(process.cwd(), "src/app/(plataforma)/app/(shell)/ventas/page.tsx"))).toBe(false);
  });
});
