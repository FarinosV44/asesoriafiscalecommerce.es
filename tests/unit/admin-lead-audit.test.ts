/**
 * setLeadStatus (U8, revisión): la referencia que manda el navegador se valida contra el fichero ANTES de escribir la fila de
 * auditoría. Sin solicitud, 404 y sin rastro fantasma; con solicitud, la fila lleva el estado anterior y el nuevo.
 */
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_OK, harness, type Harness } from "./helpers/admin-session";

vi.mock("server-only", () => ({}));
let h: Harness;
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: () => h.createSessionClient(), createServiceClient: () => h.createServiceClient() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ origin: "https://ecc.test", host: "ecc.test" }), cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));

const dir = mkdtempSync(path.join(tmpdir(), "ecc-admin-lead-audit-"));
process.env.LEADS_DIR = dir;
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const { setLeadStatus } = await import("@/app/admin/(panel)/actions");
const { saveLead } = await import("@/lib/leads/store");

const digestOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return String((e as { digest?: string }).digest ?? e);
  }
  return "ok";
};
const form = (reference: string, status: string) => {
  const f = new FormData();
  f.set("reference", reference);
  f.set("status", status);
  return f;
};

beforeEach(() => {
  h = harness(ADMIN_OK);
});

describe("setLeadStatus valida la referencia antes de auditar", () => {
  it("una referencia inventada es la 404 y no deja fila de auditoría", async () => {
    for (const ref of ["ECC-20250101-0000AA", "ECC-20250101-0000AA approved by owner, see ticket 42", "../../etc/passwd", ""]) {
      const d = await digestOf(setLeadStatus(form(ref, "ganado")));
      expect(d.startsWith("NEXT_HTTP_ERROR_FALLBACK;404"), `${ref}: ${d}`).toBe(true);
    }
    expect(h.db.table("admin_audit_log")).toHaveLength(0);
    expect(readdirSync(dir)).toHaveLength(0);
  });

  it("con una solicitud real, la fila lleva el estado anterior y el nuevo", async () => {
    await saveLead({ reference: "ECC-20261128-BBBBBB", receivedAt: "2026-11-28T10:00:00Z", status: "nuevo", notification: { team: "enviado", client: "no" }, funnel: "quick", locale: "es", name: "Ana", email: "ana@example.org", markets: [], channels: [], services: [], urgent: false, sourcePage: "/", privacy: true, marketing: false } as never);
    expect(await digestOf(setLeadStatus(form("ECC-20261128-BBBBBB", "contactado")))).toContain("?guardado=1");
    const rows = h.db.table("admin_audit_log");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: "lead.status", target_id: "ECC-20261128-BBBBBB", meta: { from: "nuevo", to: "contactado", changed: true } });
  });

  it("un estado fuera de la lista no escribe nada", async () => {
    expect(await digestOf(setLeadStatus(form("ECC-20261128-BBBBBB", "inventado")))).toBe("ok");
    expect(h.db.table("admin_audit_log")).toHaveLength(0);
  });
});
