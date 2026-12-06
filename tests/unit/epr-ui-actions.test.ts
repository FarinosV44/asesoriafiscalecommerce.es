import { describe, expect, it } from "vitest";
import { removeQuantityCore, saveMaterialsCore, type EprActionDeps } from "@/server/epr/actions-core";
import { DbError } from "@/server/db-errors";
import type { EprQuantityRow, EprRepo, QuantityKey } from "@/server/epr/service";
import type { EntityRole } from "@/server/app/entity-core";

const E1 = "11111111-1111-4111-8111-111111111111";

/** Repositorio en memoria: clave única y un solape año/trimestre como el de la base de datos. Cuenta cada llamada. */
class Repo implements EprRepo {
  rows: EprQuantityRow[] = [];
  calls: string[] = [];
  failOn: { op: "insert" | "update"; error: DbError } | null = null;
  private seq = 0;
  private same = (a: QuantityKey, r: EprQuantityRow) => a.entity_id === r.entity_id && a.country === r.country && a.stream === r.stream && a.category === r.category && a.year === r.year && a.period === r.period;
  async findQuantity(k: QuantityKey) {
    this.calls.push("find");
    const r = this.rows.find((x) => this.same(k, x));
    return r ? { id: r.id } : null;
  }
  async insertQuantity(row: QuantityKey & { unit: string; quantity: number }) {
    this.calls.push("insert");
    if (this.failOn?.op === "insert") throw this.failOn.error;
    if (row.period === "Y" ? this.rows.some((x) => x.category === row.category && x.year === row.year && x.period !== "Y") : this.rows.some((x) => x.category === row.category && x.year === row.year && x.period === "Y")) throw new DbError("P0001", "epr_period_overlap");
    const r = { id: `00000000-0000-4000-8000-${String(++this.seq).padStart(12, "0")}`, ...row } as unknown as EprQuantityRow;
    this.rows.push(r);
    return { id: r.id };
  }
  async updateQuantity(entityId: string, id: string, patch: { unit: string; quantity: number }) {
    this.calls.push("update");
    const r = this.rows.find((x) => x.id === id && x.entity_id === entityId);
    if (!r) return null;
    Object.assign(r, patch);
    return { id };
  }
  async deleteQuantity(entityId: string, id: string) {
    this.calls.push("delete");
    const n = this.rows.length;
    this.rows = this.rows.filter((x) => !(x.id === id && x.entity_id === entityId));
    return this.rows.length < n;
  }
  async listQuantities() {
    this.calls.push("list");
    return this.rows;
  }
  async listEprRegistrations() {
    return [];
  }
  async getEntityProfile() {
    return null;
  }
}

function mk(over: Partial<Omit<EprActionDeps, "epr">> & { repo?: Repo } = {}) {
  const repo = over.repo ?? new Repo();
  const calls = { allow: 0, role: 0, plan: 0 };
  const deps: EprActionDeps = {
    lang: "en",
    signedIn: true,
    allow: () => (calls.allow++, true),
    roleOf: async () => (calls.role++, "owner" as EntityRole),
    planAllowsEpr: async () => (calls.plan++, true),
    epr: () => ({ repo, today: () => "2026-12-06" }),
    ...over,
  };
  return { deps, repo, calls };
}

const save = (items: unknown, extra: Record<string, unknown> = {}) => ({ entityId: E1, year: 2026, period: "Y", items, ...extra });

describe("saveMaterialsCore: guardas antes de tocar el repositorio", () => {
  it("sin sesión: sign_in, sin límite, sin rol, sin plan y sin repositorio", async () => {
    const { deps, repo, calls } = mk({ signedIn: false });
    const r = await saveMaterialsCore(deps, save([{ category: "paper", quantity: "10" }]));
    expect(r).toMatchObject({ ok: false, code: "sign_in" });
    expect(repo.calls).toEqual([]);
    expect(calls).toEqual({ allow: 0, role: 0, plan: 0 });
  });

  it("por encima del límite del titular: too_many, sin leer pertenencias", async () => {
    const { deps, repo, calls } = mk({ allow: () => false });
    expect(await saveMaterialsCore(deps, save([{ category: "paper", quantity: "1" }]))).toMatchObject({ ok: false, code: "too_many" });
    expect(calls.role).toBe(0);
    expect(repo.calls).toEqual([]);
  });

  it("id de empresa no válido o sin pertenencia: not_found (no distingue «no existe» de «no es tuya»)", async () => {
    for (const entityId of ["no-uuid", 42, undefined]) {
      const { deps, repo } = mk();
      expect(await saveMaterialsCore(deps, { ...save([{ category: "paper", quantity: "1" }]), entityId })).toMatchObject({ ok: false, code: "not_found" });
      expect(repo.calls).toEqual([]);
    }
    const { deps, repo } = mk({ roleOf: async () => null });
    expect(await saveMaterialsCore(deps, save([{ category: "paper", quantity: "1" }]))).toMatchObject({ ok: false, code: "not_found" });
    expect(repo.calls).toEqual([]);
  });

  it("viewer y member no escriben (como la RLS de epr_quantities): forbidden y sin repositorio", async () => {
    for (const role of ["viewer", "member"] as const) {
      const { deps, repo, calls } = mk({ roleOf: async () => role });
      expect(await saveMaterialsCore(deps, save([{ category: "paper", quantity: "1" }]))).toMatchObject({ ok: false, code: "forbidden" });
      expect(repo.calls, role).toEqual([]);
      expect(calls.plan, role).toBe(0);
    }
  });

  it("plan sin derecho a EPR: plan con el texto del plan y NINGUNA llamada al repositorio (APP-DESIGN §2.12, F6)", async () => {
    for (const lang of ["en", "es"] as const) {
      const { deps, repo } = mk({ lang, planAllowsEpr: async () => false });
      const r = await saveMaterialsCore(deps, save([{ category: "paper", quantity: "1" }]));
      expect(r).toMatchObject({ ok: false, code: "plan", saved: 0 });
      expect(r.ok ? "" : r.message).toMatch(lang === "en" ? /Control plan/ : /plan Control/);
      expect(repo.calls).toEqual([]);
    }
  });

  it("si no se puede leer el plan, falla cerrado (plan), también sin repositorio", async () => {
    const { deps, repo } = mk({
      planAllowsEpr: async () => {
        throw new Error("rpc caído");
      },
    });
    expect(await saveMaterialsCore(deps, save([{ category: "paper", quantity: "1" }]))).toMatchObject({ ok: false, code: "plan" });
    expect(repo.calls).toEqual([]);
  });

  it("si no se puede leer la pertenencia: failed, sin plan ni repositorio", async () => {
    const { deps, repo, calls } = mk({
      roleOf: async () => {
        throw new Error("caído");
      },
    });
    expect(await saveMaterialsCore(deps, save([{ category: "paper", quantity: "1" }]))).toMatchObject({ ok: false, code: "failed" });
    expect(calls.plan).toBe(0);
    expect(repo.calls).toEqual([]);
  });
});

describe("saveMaterialsCore: validación y escritura", () => {
  it("valida todas las líneas antes de escribir ninguna (una mala no deja a medias a las demás)", async () => {
    const { deps, repo } = mk();
    const r = await saveMaterialsCore(deps, save([{ category: "paper", quantity: "10" }, { category: "plastic", quantity: "abc" }]));
    expect(r).toMatchObject({ ok: false, code: "invalid", field: "plastic", saved: 0 });
    expect(repo.calls).toEqual([]);
  });

  it("rechaza categorías que no son materiales, repetidas, sin líneas o con más de seis", async () => {
    for (const items of [[], [{ category: "weee", quantity: "1" }], [{ category: "paper", quantity: "1" }, { category: "paper", quantity: "2" }], "paper", Array.from({ length: 7 }, () => ({ category: "paper", quantity: "1" }))]) {
      const { deps, repo } = mk();
      expect(await saveMaterialsCore(deps, save(items)), JSON.stringify(items)).toMatchObject({ ok: false, code: "invalid" });
      expect(repo.calls).toEqual([]);
    }
  });

  it("año o periodo fuera de rango: invalid con el campo", async () => {
    const { deps } = mk();
    expect(await saveMaterialsCore(deps, save([{ category: "paper", quantity: "1" }], { year: 1999 }))).toMatchObject({ ok: false, code: "invalid", field: "year" });
    expect(await saveMaterialsCore(deps, save([{ category: "paper", quantity: "1" }], { period: "Q9" }))).toMatchObject({ ok: false, code: "invalid", field: "period" });
  });

  it("un texto ambiguo (1,234) no se adivina: invalid con ambiguous y el material; un número JSON sí vale", async () => {
    const { deps, repo } = mk();
    expect(await saveMaterialsCore(deps, save([{ category: "glass", quantity: "1,234" }]))).toMatchObject({ ok: false, code: "invalid", field: "glass", ambiguous: true });
    expect(await saveMaterialsCore(deps, save([{ category: "glass", quantity: "1.234" }]))).toMatchObject({ ok: false, ambiguous: true });
    expect(repo.calls).toEqual([]);
    const ok = await saveMaterialsCore(deps, save([{ category: "glass", quantity: 1.234 }, { category: "metal", quantity: "1234" }]));
    expect(ok).toEqual({ ok: true, saved: 2 });
    expect(repo.rows.map((r) => [r.category, r.quantity])).toEqual([["glass", 1.234], ["metal", 1234]]);
  });

  it("escribe siempre España, envases y kilos con la empresa recibida, y repetir deja las mismas filas", async () => {
    const { deps, repo } = mk();
    const items = [{ category: "paper", quantity: "12,5" }, { category: "plastic", quantity: "0" }];
    expect(await saveMaterialsCore(deps, save(items))).toEqual({ ok: true, saved: 2 });
    expect(await saveMaterialsCore(deps, save(items))).toEqual({ ok: true, saved: 2 });
    expect(repo.rows).toHaveLength(2);
    for (const r of repo.rows) expect(r).toMatchObject({ entity_id: E1, country: "ES", stream: "packaging", unit: "kg", year: 2026, period: "Y" });
    expect(repo.rows[0]).toMatchObject({ category: "paper", quantity: 12.5 });
  });

  it("no acepta que el cliente cambie país, flujo, unidad o categoría fuera de la lista: los campos extra se ignoran", async () => {
    const { deps, repo } = mk();
    const r = await saveMaterialsCore(deps, { ...save([{ category: "paper", quantity: "5", country: "FR", stream: "weee", unit: "units" }]), country: "FR", stream: "weee", unit: "units" });
    expect(r).toEqual({ ok: true, saved: 1 });
    expect(repo.rows[0]).toMatchObject({ country: "ES", stream: "packaging", unit: "kg" });
  });

  it("un año completo choca con un trimestre guardado: overlap, con el recuento de lo ya guardado", async () => {
    const { deps, repo } = mk();
    expect(await saveMaterialsCore(deps, save([{ category: "glass", quantity: "5" }], { period: "Q1" }))).toEqual({ ok: true, saved: 1 });
    const r = await saveMaterialsCore(deps, save([{ category: "paper", quantity: "5" }, { category: "glass", quantity: "6" }]));
    expect(r).toMatchObject({ ok: false, code: "overlap", saved: 1 });
    expect(r.ok ? "" : r.message).toMatch(/overlaps/);
    expect(repo.rows.filter((x) => x.period === "Y")).toHaveLength(1);
  });

  it("topes de la base de datos: limit; un fallo cualquiera: failed (el mensaje original no sale)", async () => {
    const a = mk();
    a.repo.failOn = { op: "insert", error: new DbError("P0001", "hard_limit:epr_quantities secreto") };
    const lim = await saveMaterialsCore(a.deps, save([{ category: "paper", quantity: "1" }]));
    expect(lim).toMatchObject({ ok: false, code: "limit" });
    const b = mk();
    b.repo.failOn = { op: "insert", error: new DbError("XX000", "detalle interno con datos") };
    const bad = await saveMaterialsCore(b.deps, save([{ category: "paper", quantity: "1" }]));
    expect(bad).toMatchObject({ ok: false, code: "failed" });
    expect(JSON.stringify(bad)).not.toMatch(/detalle interno|secreto/);
  });

  it("un plan_limit que llega de la base (cuenta que bajó de plan entre la comprobación y la escritura) se enseña como plan", async () => {
    const a = mk();
    a.repo.failOn = { op: "insert", error: new DbError("P0001", "plan_limit:epr") };
    expect(await saveMaterialsCore(a.deps, save([{ category: "paper", quantity: "1" }]))).toMatchObject({ ok: false, code: "plan" });
  });

  it("mensajes en español de España", async () => {
    const { deps } = mk({ lang: "es", roleOf: async () => "viewer" as EntityRole });
    const r = await saveMaterialsCore(deps, save([{ category: "paper", quantity: "1" }]));
    expect(r.ok ? "" : r.message).toMatch(/propietarios y administradores/);
  });
});

describe("removeQuantityCore", () => {
  const ID = "22222222-2222-4222-8222-222222222222";
  it("mismas guardas: viewer, member y plan sin derecho no tocan el repositorio", async () => {
    for (const over of [{ roleOf: async () => "viewer" as EntityRole }, { roleOf: async () => "member" as EntityRole }, { planAllowsEpr: async () => false }, { signedIn: false }]) {
      const { deps, repo } = mk(over);
      expect(await removeQuantityCore(deps, { entityId: E1, id: ID })).toMatchObject({ ok: false });
      expect(repo.calls).toEqual([]);
    }
  });

  it("quita la fila de esa empresa; repetir no falla; un id mal formado es invalid", async () => {
    const { deps, repo } = mk();
    await saveMaterialsCore(deps, save([{ category: "paper", quantity: "3" }]));
    const id = repo.rows[0]!.id;
    expect(await removeQuantityCore(deps, { entityId: E1, id })).toEqual({ ok: true });
    expect(repo.rows).toHaveLength(0);
    expect(await removeQuantityCore(deps, { entityId: E1, id })).toEqual({ ok: true });
    expect(await removeQuantityCore(deps, { entityId: E1, id: "x" })).toMatchObject({ ok: false, code: "invalid" });
  });
});
