/**
 * eraseWebLead (M1, D-087): borrado definitivo de una solicitud web de los DOS almacenes. Solo con casilla de confirmación, referencia real
 * (validada contra el almacén ANTES de auditar), fila de auditoría `lead.erase` (solo referencia y estado, nunca datos de la solicitud)
 * escrita ANTES del borrado, y sin rastro si no se puede auditar. El arnés de sesión es el de las demás pruebas del panel.
 */
import { existsSync, mkdtempSync, rmSync } from "node:fs";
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

const dir = mkdtempSync(path.join(tmpdir(), "ecc-admin-lead-erase-"));
process.env.LEADS_DIR = dir;
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const { eraseWebLead } = await import("@/app/admin/(panel)/actions");
const { saveLead, getLead } = await import("@/lib/leads/store");
type StoredLead = import("@/lib/leads/store").StoredLead;

const REF = "ECC-20261207-ABC123";
const PII = { name: "Marta Pérez Ruiz", email: "marta.perez@example.test" };
const digestOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return String((e as { digest?: string }).digest ?? (e as Error).message ?? e);
  }
  return "ok";
};
const form = (reference: string, confirm?: string) => {
  const f = new FormData();
  f.set("reference", reference);
  if (confirm !== undefined) f.set("confirm", confirm);
  return f;
};
const seed = () =>
  saveLead({ reference: REF, receivedAt: "2026-12-07T10:00:00.000Z", status: "contactado", notification: { team: "enviado", client: "no" }, funnel: "quick", locale: "es", ...PII, markets: [], channels: [], services: [], urgent: false, sourcePage: "/", privacy: true, marketing: false } as StoredLead);

beforeEach(async () => {
  h = harness(ADMIN_OK);
  await seed();
});

describe("eraseWebLead", () => {
  it("con confirmación: audita (sin datos personales) y borra tabla y disco", async () => {
    expect(h.db.table("web_leads")).toHaveLength(1);
    expect(existsSync(path.join(dir, `${REF}.json`))).toBe(true);
    const d = await digestOf(eraseWebLead(form(REF, "borrar")));
    expect(d).toContain("/admin/solicitudes/?borrada=1");
    const audit = h.db.table("admin_audit_log");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: "lead.erase", target_id: REF, meta: { status: "contactado" } });
    expect(JSON.stringify(audit)).not.toContain(PII.email);
    expect(JSON.stringify(audit)).not.toContain(PII.name);
    expect(h.db.table("web_leads")).toHaveLength(0);
    expect(existsSync(path.join(dir, `${REF}.json`))).toBe(false);
    expect(await getLead(REF)).toBeNull();
  });

  it("sin la casilla de confirmación no borra ni audita", async () => {
    for (const confirm of [undefined, "", "on", "si"]) {
      const d = await digestOf(eraseWebLead(form(REF, confirm)));
      expect(d, String(confirm)).toContain("sin_confirmar=1");
    }
    expect(h.db.table("admin_audit_log")).toHaveLength(0);
    expect(await getLead(REF)).not.toBeNull();
  });

  it("una referencia inventada es la 404, sin fila de auditoría y sin borrar nada", async () => {
    for (const ref of ["ECC-20261207-FFFFFF", "../../etc/passwd", "", `${REF}.json`]) {
      const d = await digestOf(eraseWebLead(form(ref, "borrar")));
      expect(d.startsWith("NEXT_HTTP_ERROR_FALLBACK;404"), `${ref}: ${d}`).toBe(true);
    }
    expect(h.db.table("admin_audit_log")).toHaveLength(0);
    expect(await getLead(REF)).not.toBeNull();
  });

  it("si no se puede escribir la auditoría, no se borra", async () => {
    h.db.failing.add("admin_audit_log");
    await expect(eraseWebLead(form(REF, "borrar"))).rejects.toThrow(/auditor/);
    expect(await getLead(REF)).not.toBeNull();
  });

  it("si un almacén falla vuelve a la ficha con el aviso y se puede repetir", async () => {
    h.db.failingWrites.add("web_leads");
    expect(await digestOf(eraseWebLead(form(REF, "borrar")))).toContain(`/admin/solicitudes/${REF}/?no_borrada=1`);
    h.db.failingWrites.delete("web_leads");
    expect(await digestOf(eraseWebLead(form(REF, "borrar")))).toContain("?borrada=1");
  });
});
