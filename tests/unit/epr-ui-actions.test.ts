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
  async listQuantities(_entityId?: string, _filter?: { year?: number }) {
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

  it("un año completo choca con un trimestre guardado: overlap en el material que choca y NADA escrito (antes guardaba la primera línea)", async () => {
    const { deps, repo } = mk();
    expect(await saveMaterialsCore(deps, save([{ category: "glass", quantity: "5" }], { period: "Q1" }))).toEqual({ ok: true, saved: 1 });
    const r = await saveMaterialsCore(deps, save([{ category: "paper", quantity: "5" }, { category: "glass", quantity: "6" }]));
    expect(r).toMatchObject({ ok: false, code: "overlap", field: "glass", saved: 0 });
    expect(r.ok ? "" : r.message).toMatch(/overlaps/);
    expect(repo.rows.filter((x) => x.period === "Y")).toHaveLength(0);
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

  it("quita la fila de esa empresa; repetir no falla; un id mal formado es not_found", async () => {
    const { deps, repo } = mk();
    await saveMaterialsCore(deps, save([{ category: "paper", quantity: "3" }]));
    const id = repo.rows[0]!.id;
    expect(await removeQuantityCore(deps, { entityId: E1, id })).toEqual({ ok: true });
    expect(repo.rows).toHaveLength(0);
    expect(await removeQuantityCore(deps, { entityId: E1, id })).toEqual({ ok: true });
    expect(await removeQuantityCore(deps, { entityId: E1, id: "x" })).toMatchObject({ ok: false, code: "not_found" });
  });
});

describe("saveMaterialsCore: todo o nada comprobable antes de escribir, y recuento claro si falla a mitad (auditoría M1)", () => {
  const three = [{ category: "paper", quantity: "10" }, { category: "plastic", quantity: "20" }, { category: "glass", quantity: "30" }];

  it("un solape con lo guardado a mitad del lote rechaza el lote ENTERO, sin escribir ninguna línea, y señala el material", async () => {
    const { deps, repo } = mk();
    expect(await saveMaterialsCore(deps, save([{ category: "glass", quantity: "5" }], { period: "Q1" }))).toEqual({ ok: true, saved: 1 });
    const before = repo.rows.map((r) => ({ ...r }));
    repo.calls.length = 0;
    const r = await saveMaterialsCore(deps, save(three));
    expect(r).toMatchObject({ ok: false, code: "overlap", field: "glass", saved: 0 });
    expect(r.ok ? "" : r.message).toMatch(/overlaps/);
    expect(repo.calls.filter((c) => c === "insert" || c === "update")).toEqual([]);
    expect(repo.rows).toEqual(before);
  });

  it("el solape se calcula por meses como el disparador: un trimestre choca con uno de sus meses y con el año, no con otro trimestre", async () => {
    const { deps, repo } = mk();
    await saveMaterialsCore(deps, save([{ category: "paper", quantity: "1" }], { period: "M02" }));
    expect(await saveMaterialsCore(deps, save([{ category: "paper", quantity: "1" }], { period: "Q1" }))).toMatchObject({ ok: false, code: "overlap", field: "paper", saved: 0 });
    expect(await saveMaterialsCore(deps, save([{ category: "paper", quantity: "1" }], { period: "Q2" }))).toEqual({ ok: true, saved: 1 });
    expect(await saveMaterialsCore(deps, save([{ category: "paper", quantity: "1" }], { period: "Y" }))).toMatchObject({ ok: false, code: "overlap", field: "paper" });
    // Otro material, otro año y el mismo periodo (se actualiza) no son solape.
    expect(await saveMaterialsCore(deps, save([{ category: "glass", quantity: "1" }], { period: "Y" }))).toEqual({ ok: true, saved: 1 });
    expect(await saveMaterialsCore(deps, save([{ category: "paper", quantity: "2" }], { period: "Q2" }))).toEqual({ ok: true, saved: 1 });
    expect(await saveMaterialsCore(deps, save([{ category: "paper", quantity: "1" }], { period: "Y", year: 2025 }))).toEqual({ ok: true, saved: 1 });
    expect(repo.rows).toHaveLength(4);
  });

  it("solo mira España y envases del año pedido (la lectura se limita a ese año) y falla cerrado si no puede leer", async () => {
    const { deps, repo } = mk();
    const seen: unknown[] = [];
    const list = repo.listQuantities.bind(repo);
    repo.listQuantities = async (entityId: string, filter?: { year?: number }) => (seen.push([entityId, filter]), list(entityId, filter));
    expect(await saveMaterialsCore(deps, save([{ category: "paper", quantity: "1" }]))).toEqual({ ok: true, saved: 1 });
    expect(seen).toEqual([[E1, { year: 2026 }]]);
    repo.rows.push({ id: "00000000-0000-4000-8000-0000000000aa", entity_id: E1, country: "FR", stream: "weee", category: "paper", year: 2026, period: "Q1", unit: "units", quantity: 3 } as never);
    expect(await saveMaterialsCore(deps, save([{ category: "plastic", quantity: "1" }], { period: "Q1" }))).toEqual({ ok: true, saved: 1 });
    repo.listQuantities = async () => {
      throw new Error("lectura caída");
    };
    const calls = repo.calls.length;
    expect(await saveMaterialsCore(deps, save([{ category: "metal", quantity: "1" }]))).toMatchObject({ ok: false, code: "failed", saved: 0 });
    expect(repo.calls.slice(calls).filter((c) => c === "insert" || c === "update")).toEqual([]);
  });

  it("el tope de filas a mitad del lote: señala el material que falló y dice cuántas se guardaron y la causa", async () => {
    for (const lang of ["en", "es"] as const) {
      const { deps, repo } = mk({ lang });
      const insert = repo.insertQuantity.bind(repo);
      let n = 0;
      repo.insertQuantity = async (row) => {
        if (++n === 3) throw new DbError("P0001", "hard_limit:epr_quantities");
        return insert(row);
      };
      const r = await saveMaterialsCore(deps, save(three));
      expect(r).toMatchObject({ ok: false, code: "limit", field: "glass", saved: 2 });
      const msg = r.ok ? "" : r.message;
      expect(msg).toMatch(/\b2\b/);
      expect(msg).toContain(lang === "en" ? "maximum number of quantities" : "máximo de cantidades");
      expect(repo.rows.map((x) => x.category)).toEqual(["paper", "plastic"]);
    }
  });

  it("un solape que aparece durante la escritura (carrera) también señala el material y cuenta lo guardado", async () => {
    const { deps, repo } = mk();
    const insert = repo.insertQuantity.bind(repo);
    let n = 0;
    repo.insertQuantity = async (row) => {
      if (++n === 2) throw new DbError("P0001", "epr_period_overlap");
      return insert(row);
    };
    const r = await saveMaterialsCore(deps, save(three));
    expect(r).toMatchObject({ ok: false, code: "overlap", field: "plastic", saved: 1 });
    expect(r.ok ? "" : r.message).toMatch(/Saved 1 of 3/);
  });

  it("sin nada guardado antes del fallo, el mensaje es el de la causa (sin recuento)", async () => {
    const { deps, repo } = mk();
    repo.failOn = { op: "insert", error: new DbError("P0001", "hard_limit:epr_quantities") };
    const r = await saveMaterialsCore(deps, save(three));
    expect(r).toMatchObject({ ok: false, code: "limit", field: "paper", saved: 0 });
    expect(r.ok ? "" : r.message).toMatch(/^You have reached the maximum/);
  });
});

describe("textos de error (I1, I10, I11)", () => {
  const ID = "22222222-2222-4222-8222-222222222222";
  it("I1: borrar con un id mal formado es not_found (no habla de números ni de decimales)", async () => {
    const { deps, repo } = mk();
    for (const id of ["x", "", 5, undefined, null, "22222222-2222-4222-8222-22222222222"]) {
      const r = await removeQuantityCore(deps, { entityId: E1, id });
      expect(r, String(id)).toMatchObject({ ok: false, code: "not_found" });
      expect(r.ok ? "" : r.message).not.toMatch(/decimal/i);
    }
    expect(repo.calls).toEqual([]);
  });

  it("I10: el error de número dice que no se aceptan separadores de miles, en inglés y en español", async () => {
    const en = await saveMaterialsCore(mk().deps, save([{ category: "paper", quantity: "abc" }]));
    expect(en.ok ? "" : en.message).toMatch(/thousands separators/);
    const es = await saveMaterialsCore(mk({ lang: "es" }).deps, save([{ category: "paper", quantity: "abc" }]));
    expect(es.ok ? "" : es.message).toMatch(/separador de miles/);
  });

  it("I11: quitar sin el derecho del plan no dice «Upgrade to add quantities» ni «para añadir cantidades»", async () => {
    for (const lang of ["en", "es"] as const) {
      const { deps, repo } = mk({ lang, planAllowsEpr: async () => false });
      const r = await removeQuantityCore(deps, { entityId: E1, id: ID });
      expect(r).toMatchObject({ ok: false, code: "plan" });
      const msg = r.ok ? "" : r.message;
      expect(msg).not.toMatch(/add quantities|añadir cantidades/i);
      expect(msg).toMatch(lang === "en" ? /Control plan/ : /plan Control/);
      expect(repo.calls).toEqual([]);
    }
    // Guardar sí conserva el texto del plan.
    const s = await saveMaterialsCore(mk({ planAllowsEpr: async () => false }).deps, save([{ category: "paper", quantity: "1" }]));
    expect(s.ok ? "" : s.message).toMatch(/add quantities/);
  });

  it("I11: un plan_limit que llega de la base al quitar usa el texto de quitar", async () => {
    const { deps, repo } = mk();
    repo.deleteQuantity = async () => {
      throw new DbError("P0001", "plan_limit:epr");
    };
    const r = await removeQuantityCore(deps, { entityId: E1, id: ID });
    expect(r).toMatchObject({ ok: false, code: "plan" });
    expect(r.ok ? "" : r.message).not.toMatch(/add quantities/);
  });
});
