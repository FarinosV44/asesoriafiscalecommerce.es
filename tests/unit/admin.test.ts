import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const dir = mkdtempSync(path.join(tmpdir(), "ecc-admin-"));
process.env.LEADS_DIR = dir;

const { leadStats, contentReview } = await import("@/lib/admin/overview");
const { getLead, saveLead, updateStatus, listLeads } = await import("@/lib/leads/store");

const lead = (reference: string, receivedAt: string, extra: Record<string, unknown> = {}) =>
  ({
    reference,
    receivedAt,
    status: "nuevo",
    notification: { team: "enviado", client: "no" },
    funnel: "quick",
    locale: "es",
    name: "Ana Prueba",
    email: "ana@example.org",
    markets: [],
    channels: [],
    services: [],
    urgent: false,
    sourcePage: "/",
    privacy: true,
    marketing: false,
    ...extra,
  }) as never;

beforeAll(async () => {
  await saveLead(lead("ECC-20261128-AAAAAA", "2026-11-28T10:00:00Z", { urgent: true }));
  await saveLead(lead("ECC-20261001-BBBBBB", "2026-10-01T10:00:00Z", { funnel: "tool", notification: { team: "pendiente", client: "no" } }));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("panel de superadmin", () => {
  it("calcula las cifras de solicitudes", async () => {
    const s = leadStats(await listLeads(), Date.parse("2026-11-29T12:00:00Z"));
    expect(s.total).toBe(2);
    expect(s.last7).toBe(1);
    expect(s.open).toBe(2);
    expect(s.urgent).toBe(1);
    expect(s.emailPending).toBe(1);
    expect(new Map(s.byFunnel)).toEqual(new Map([["quick", 1], ["tool", 1]]));
  });
  it("cambia el estado y rechaza referencias o estados no válidos", async () => {
    expect(await updateStatus("ECC-20261128-AAAAAA", "contactado")).toBe(true);
    expect((await getLead("ECC-20261128-AAAAAA"))?.status).toBe("contactado");
    expect(await updateStatus("ECC-20261128-AAAAAA", "borrado" as never)).toBe(false);
    expect(await getLead("../../etc/passwd")).toBeNull();
    expect(await updateStatus("ECC-20261128-ZZZZZZ", "ganado")).toBe(false);
  });
  it("lista el estado de revisión de todas las páginas", () => {
    const c = contentReview();
    expect(c.rows.length).toBeGreaterThan(20);
    expect(c.approved + c.pending).toBe(c.rows.length);
  });
  it("la versión y el estado de revisión de la hoja de ruta de lanzamiento figuran entre las reglas del panel (D-090)", async () => {
    const { ROADMAP_RULES_VERSION, ROADMAP_REVIEW_STATUS } = await import("@/rules/roadmap");
    const row = contentReview().extra.find((e) => e.label.includes("Hoja de ruta"));
    expect(row).toMatchObject({ version: ROADMAP_RULES_VERSION, status: ROADMAP_REVIEW_STATUS });
  });
});
