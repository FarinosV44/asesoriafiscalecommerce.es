/**
 * Lecturas del backoffice de ofertas (src/server/admin/offers.ts): paginación por clave estable, filtros que llegan a la función SQL
 * sin texto libre sin acotar, traza de acciones (solo lo que importa, sin las lecturas de la ficha) y resumen de metadatos con claves conocidas.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { AdminContext } from "@/server/admin/guard";
import { listAdminOffers, offerActor, offerAuditTrail, trailActionLabel, trailDetail } from "@/server/admin/offers";

const row = (n: number) => ({
  id: `e2000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  reference: `ECC-O-2026-${String(n).padStart(4, "0")}`,
  recipient_email: "a@b.test",
  recipient_name: null,
  title: "T",
  amount_cents: 100,
  billing_interval: "one_off",
  grants_plan: null,
  status: "draft",
  effective_status: "draft",
  created_at: `2026-12-0${(n % 9) + 1}T10:00:00Z`,
  sent_at: null,
  expires_at: null,
  settling_overdue: false,
});

function ctx(rpcRows: unknown[], trailRows: unknown[] = []) {
  const calls: { rpc?: string; args?: Record<string, unknown>; chain?: unknown[][] }[] = [];
  const db = {
    rpc: async (fn: string, args: Record<string, unknown>) => (calls.push({ rpc: fn, args }), { data: rpcRows, error: null }),
    from: (table: string) => {
      const chain: unknown[][] = [["from", table]];
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "like", "neq", "order", "limit"]) q[m] = (...a: unknown[]) => (chain.push([m, ...a]), q);
      q.then = (res: (v: unknown) => unknown) => (calls.push({ chain }), res({ data: trailRows, error: null }));
      return q;
    },
  };
  const admin = { db, user: { id: "e2000000-0000-4000-8000-0000000000aa", email: "admin@ecc.test" } } as unknown as AdminContext;
  return { admin, calls };
}

describe("listAdminOffers", () => {
  it("pide una fila de más, devuelve el límite y un cursor con la clave de la última fila mostrada", async () => {
    const rows = Array.from({ length: 4 }, (_, i) => row(i + 1));
    const { admin, calls } = ctx(rows);
    const page = await listAdminOffers(admin, { status: "sent", q: "acme", after: null, limit: 3 });
    expect(page.rows).toHaveLength(3);
    expect(page.next).toEqual({ ts: rows[2]!.created_at, id: rows[2]!.id });
    expect(calls[0]!.rpc).toBe("admin_offer_list");
    expect(calls[0]!.args).toMatchObject({ p_status: "sent", p_search: "acme", p_limit: 4, p_admin: "e2000000-0000-4000-8000-0000000000aa" });
  });

  it("sin más filas no hay cursor; el filtro vacío viaja como null y la página siguiente lleva su cursor", async () => {
    const { admin, calls } = ctx([row(1)]);
    const page = await listAdminOffers(admin, { status: null, q: "", after: { ts: "2026-12-01T00:00:00Z", id: row(9).id }, limit: 50 });
    expect(page.next).toBeNull();
    expect(calls[0]!.args).toMatchObject({ p_status: null, p_search: null, p_after_created: "2026-12-01T00:00:00Z", p_after_id: row(9).id, p_limit: 51 });
  });

  it("el actor usa el correo del administrador o cadena vacía, nunca undefined", () => {
    expect(offerActor({ user: { id: "x", email: null } } as unknown as AdminContext)).toEqual({ id: "x", email: "" });
  });
});

describe("offerAuditTrail", () => {
  it("filtra por la oferta, solo acciones offer.* y sin offer.detail, de la más reciente a la más antigua y con tope", async () => {
    const id = row(1).id;
    const { admin, calls } = ctx([], [{ id: "7", at: "2026-12-06T10:00:00Z", admin_email: "a@ecc.test", action: "offer.send", meta: { send_count: 1 } }]);
    const trail = await offerAuditTrail(admin, id, 5000);
    expect(trail).toEqual([{ id: 7, at: "2026-12-06T10:00:00Z", admin_email: "a@ecc.test", action: "offer.send", meta: { send_count: 1 } }]);
    const chain = calls[0]!.chain!;
    expect(chain).toContainEqual(["eq", "target_id", id]);
    expect(chain).toContainEqual(["like", "action", "offer.%"]);
    expect(chain).toContainEqual(["neq", "action", "offer.detail"]);
    expect(chain).toContainEqual(["order", "id", { ascending: false }]);
    expect(chain).toContainEqual(["limit", 200]);
  });

  it("una fila con forma inesperada es un error (no se pinta a medias)", async () => {
    const { admin } = ctx([], [{ nope: true }]);
    await expect(offerAuditTrail(admin, row(1).id)).rejects.toThrow();
  });
});

describe("trailActionLabel y trailDetail", () => {
  it("etiquetas conocidas y la acción tal cual si es desconocida", () => {
    expect(trailActionLabel("offer.send")).toBe("Enviada");
    expect(trailActionLabel("offer.resend")).toMatch(/Reenviada/);
    expect(trailActionLabel("offer.otra")).toBe("offer.otra");
  });

  it("resume solo claves conocidas con valores simples; nunca vuelca el JSON ni correos", () => {
    const d = trailDetail({ action: "offer.cancel", meta: { from: "accepted", reason_chars: 12, open_sessions: 2, settling_payment: true, recipient_email: "ana@acme.test", secreto: "x" } });
    expect(d).toContain("desde «accepted»");
    expect(d).toContain("con pago en curso");
    expect(d).toContain("2 sesión(es)");
    expect(d).toContain("con motivo");
    expect(d).not.toContain("ana@");
    expect(d).not.toContain("secreto");
    expect(trailDetail({ action: "offer.send", meta: null })).toBe("");
    expect(trailDetail({ action: "offer.update", meta: { fields: ["title", 3, "items"] } })).toBe("campos: title, items");
    expect(trailDetail({ action: "offer.refund_requested", meta: { reference: "ECC-O-1", outcome: "already", count: 1 } })).toBe("resultado: ya estaba hecho");
    expect(trailDetail({ action: "offer.session_expired", meta: { outcome: "ok", count: 3 } })).toBe("resultado: hecho (3)");
    expect(trailDetail({ action: "offer.session_expired", meta: { outcome: "sk_live_x" } })).toBe("");
    // N3: nombres heredados del prototipo no son resultados (con «in» salían como texto de una función)
    for (const outcome of ["toString", "constructor", "__proto__", "hasOwnProperty", "valueOf"]) expect(trailDetail({ action: "offer.refund_requested", meta: { outcome } }), outcome).toBe("");
  });
});
