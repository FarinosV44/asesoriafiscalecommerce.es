import { describe, expect, it } from "vitest";
import { removeProductCore, saveProductCore, type ProductActionDeps } from "@/server/products/actions-core";
import { DbError } from "@/server/db-errors";
import type { ProductRow, ProductsRepo } from "@/server/products/service";
import type { ProductFields } from "@/server/products/validate";
import type { EntityRole } from "@/server/app/entity-core";
import { productPayload, emptyProductForm } from "@/lib/app/product-input";

const E1 = "11111111-1111-4111-8111-111111111111";
const E2 = "33333333-3333-4333-8333-333333333333";
const P1 = "44444444-4444-4444-8444-444444444444";
const RP = "22222222-2222-4222-8222-222222222222";

/** Repositorio en memoria con SKU único por empresa. Cuenta cada llamada. */
class Repo implements ProductsRepo {
  rows: ProductRow[] = [];
  calls: string[] = [];
  lastFields: ProductFields | null = null;
  lastEntity: string | null = null;
  failOn: { op: "insert" | "update" | "delete"; error: DbError } | null = null;
  private seq = 0;
  async insertProduct(entityId: string, fields: ProductFields) {
    this.calls.push("insert");
    this.lastEntity = entityId;
    this.lastFields = fields;
    if (this.failOn?.op === "insert") throw this.failOn.error;
    if (fields.sku && this.rows.some((r) => r.entity_id === entityId && r.sku === fields.sku)) throw new DbError("23505", "duplicate key");
    const row = { id: `00000000-0000-4000-8000-${String(++this.seq).padStart(12, "0")}`, entity_id: entityId, ...fields } as ProductRow;
    this.rows.push(row);
    return { id: row.id };
  }
  async updateProduct(entityId: string, id: string, fields: ProductFields) {
    this.calls.push("update");
    this.lastEntity = entityId;
    this.lastFields = fields;
    if (this.failOn?.op === "update") throw this.failOn.error;
    const r = this.rows.find((x) => x.id === id && x.entity_id === entityId);
    if (!r) return null;
    Object.assign(r, fields);
    return { id };
  }
  async deleteProduct(entityId: string, id: string) {
    this.calls.push("delete");
    if (this.failOn?.op === "delete") throw this.failOn.error;
    const n = this.rows.length;
    this.rows = this.rows.filter((x) => !(x.id === id && x.entity_id === entityId));
    return this.rows.length < n;
  }
  async listProducts() {
    this.calls.push("list");
    return this.rows;
  }
  async listRpRegistrations() {
    this.calls.push("rp");
    return [];
  }
}

function mk(over: Partial<Omit<ProductActionDeps, "products">> & { repo?: Repo } = {}) {
  const repo = over.repo ?? new Repo();
  const calls = { allow: 0, role: 0, plan: 0 };
  const deps: ProductActionDeps = {
    lang: "en",
    signedIn: true,
    allow: () => (calls.allow++, true),
    roleOf: async () => (calls.role++, "owner" as EntityRole),
    planAllowsProducts: async () => (calls.plan++, true),
    products: () => ({ repo }),
    ...over,
  };
  return { deps, repo, calls };
}

const values = (over: Record<string, unknown> = {}) => ({ ...productPayload({ ...emptyProductForm(), name: "Sneaker", category: "general", countries: ["ES"] }), ...over });
const save = (extra: Record<string, unknown> = {}) => ({ entityId: E1, values: values(), ...extra });

describe("saveProductCore: guardas antes de tocar el repositorio", () => {
  it("sin sesión: sign_in, sin límite, sin rol, sin plan y sin repositorio", async () => {
    const { deps, repo, calls } = mk({ signedIn: false });
    expect(await saveProductCore(deps, save())).toMatchObject({ ok: false, code: "sign_in" });
    expect(repo.calls).toEqual([]);
    expect(calls).toEqual({ allow: 0, role: 0, plan: 0 });
  });

  it("por encima del límite del titular: too_many, sin leer pertenencias", async () => {
    const { deps, repo, calls } = mk({ allow: () => false });
    expect(await saveProductCore(deps, save())).toMatchObject({ ok: false, code: "too_many" });
    expect(calls.role).toBe(0);
    expect(repo.calls).toEqual([]);
  });

  it("id de empresa no válido o sin pertenencia: not_found (no distingue «no existe» de «no es tuya»)", async () => {
    for (const entityId of ["no-uuid", 42, undefined, null]) {
      const { deps, repo } = mk();
      expect(await saveProductCore(deps, { ...save(), entityId })).toMatchObject({ ok: false, code: "not_found" });
      expect(repo.calls).toEqual([]);
    }
    const { deps, repo } = mk({ roleOf: async () => null });
    expect(await saveProductCore(deps, save())).toMatchObject({ ok: false, code: "not_found" });
    expect(repo.calls).toEqual([]);
    // Entrada que no es un objeto.
    for (const raw of [null, undefined, "x", 3, []]) expect(await saveProductCore(mk().deps, raw)).toMatchObject({ ok: false, code: "not_found" });
  });

  it("viewer y member no escriben (como la RLS de products): forbidden y sin plan ni repositorio", async () => {
    for (const role of ["viewer", "member"] as const) {
      const { deps, repo, calls } = mk({ roleOf: async () => role });
      expect(await saveProductCore(deps, save())).toMatchObject({ ok: false, code: "forbidden" });
      expect(repo.calls, role).toEqual([]);
      expect(calls.plan, role).toBe(0);
    }
  });

  it("plan sin derecho a productos: plan con el texto del plan y NINGUNA llamada al repositorio (APP-DESIGN §2.12, F6)", async () => {
    for (const lang of ["en", "es"] as const) {
      const { deps, repo } = mk({ lang, planAllowsProducts: async () => false });
      const r = await saveProductCore(deps, save());
      expect(r).toMatchObject({ ok: false, code: "plan" });
      expect(r.ok ? "" : r.message).toMatch(lang === "en" ? /Control plan/ : /plan Control/);
      expect(repo.calls).toEqual([]);
    }
  });

  it("si no se puede leer el plan, falla cerrado (plan), también sin repositorio", async () => {
    const { deps, repo } = mk({
      planAllowsProducts: async () => {
        throw new Error("rpc caído");
      },
    });
    expect(await saveProductCore(deps, save())).toMatchObject({ ok: false, code: "plan" });
    expect(repo.calls).toEqual([]);
  });

  it("si no se puede leer la pertenencia, falla (failed) sin leer el plan ni tocar el repositorio", async () => {
    const { deps, repo, calls } = mk({
      roleOf: async () => {
        throw new Error("caído");
      },
    });
    expect(await saveProductCore(deps, save())).toMatchObject({ ok: false, code: "failed" });
    expect(calls.plan).toBe(0);
    expect(repo.calls).toEqual([]);
  });

  it("un administrador sí pasa todas las guardas", async () => {
    const { deps, repo } = mk({ roleOf: async () => "admin" });
    expect(await saveProductCore(deps, save())).toMatchObject({ ok: true });
    expect(repo.calls).toEqual(["insert"]);
  });
});

describe("saveProductCore: alta y edición", () => {
  it("crea con la empresa del servidor y devuelve el id; en minúsculas aunque llegue en mayúsculas", async () => {
    const { deps, repo } = mk();
    const r = await saveProductCore(deps, save({ entityId: E1.toUpperCase() }));
    expect(r).toMatchObject({ ok: true });
    expect(repo.lastEntity).toBe(E1);
    expect(repo.lastFields).toMatchObject({ name: "Sneaker", category: "general", countries_sold: ["ES"], own_brand: null });
  });

  it("lo que venga dentro de `values` no puede cambiar la empresa ni el id", async () => {
    const { deps, repo } = mk();
    repo.rows.push({ id: P1, entity_id: E1, name: "Old", category: "general", countries_sold: [] } as unknown as ProductRow);
    // Con entityId y id dentro de `values`, el esquema estricto lo vería como campo desconocido si no se sobrescribiera: se sobrescriben.
    const r = await saveProductCore(deps, { entityId: E1, id: P1, values: values({ entityId: E2, id: "00000000-0000-4000-8000-000000000999" }) });
    expect(r).toMatchObject({ ok: true, id: P1 });
    expect(repo.lastEntity).toBe(E1);
    expect(repo.rows[0]!.name).toBe("Sneaker");
  });

  it("con id edita: el repositorio recibe update y no insert", async () => {
    const { deps, repo } = mk();
    repo.rows.push({ id: P1, entity_id: E1, name: "Old", category: "general", countries_sold: [] } as unknown as ProductRow);
    expect(await saveProductCore(deps, { entityId: E1, id: P1, values: values({ name: "New" }) })).toMatchObject({ ok: true, id: P1 });
    expect(repo.calls).toEqual(["update"]);
  });

  it("editar un producto que no se ve (de otra empresa o inexistente) da not_found", async () => {
    const { deps, repo } = mk();
    repo.rows.push({ id: P1, entity_id: E2, name: "Ajeno", category: "general", countries_sold: [] } as unknown as ProductRow);
    expect(await saveProductCore(deps, { entityId: E1, id: P1, values: values() })).toMatchObject({ ok: false, code: "not_found" });
    expect(repo.rows[0]!.name).toBe("Ajeno");
  });

  it("un id mal formado es not_found y no llega al repositorio", async () => {
    for (const id of ["no-uuid", 7, {}]) {
      const { deps, repo } = mk();
      expect(await saveProductCore(deps, { entityId: E1, id, values: values() })).toMatchObject({ ok: false, code: "not_found" });
      expect(repo.calls).toEqual([]);
    }
  });

  it("el esquema es estricto: un campo de estado o de conformidad se rechaza", async () => {
    for (const extra of [{ status: "approved" }, { compliant: true }, { reviewed_by_ecc: true }, { entity_id: E2 }]) {
      const { deps, repo } = mk();
      expect(await saveProductCore(deps, { entityId: E1, values: values(extra) }), JSON.stringify(extra)).toMatchObject({ ok: false, code: "invalid" });
      expect(repo.calls).toEqual([]);
    }
  });

  it("valores que la forma no admite: invalid con el campo del formulario, sin repetir el valor", async () => {
    const { deps, repo } = mk();
    const r = await saveProductCore(deps, { entityId: E1, values: values({ countries_sold: ["ZZZZ"] }) });
    expect(r).toMatchObject({ ok: false, code: "invalid", field: "countries" });
    expect(JSON.stringify(r)).not.toContain("ZZZZ");
    expect(repo.calls).toEqual([]);
    expect(await saveProductCore(deps, { entityId: E1, values: values({ name: "" }) })).toMatchObject({ ok: false, code: "invalid", field: "name" });
    expect(await saveProductCore(deps, { entityId: E1, values: values({ responsible_person_registration_id: RP, has_eu_responsible_person: "no" }) })).toMatchObject({ ok: false, code: "invalid", field: "rp_registration" });
  });

  it("SKU repetido: conflict sobre el campo sku, con el texto de la pantalla", async () => {
    const { deps } = mk();
    expect(await saveProductCore(deps, { entityId: E1, values: values({ sku: "A-1" }) })).toMatchObject({ ok: true });
    const r = await saveProductCore(deps, { entityId: E1, values: values({ sku: "A-1" }) });
    expect(r).toMatchObject({ ok: false, code: "conflict", field: "sku" });
    expect(r.ok ? "" : r.message).toMatch(/SKU/);
  });

  it("registro enlazado que la base rechaza (clave foránea): invalid sobre rp_registration", async () => {
    const { deps, repo } = mk();
    repo.failOn = { op: "insert", error: new DbError("23503", "fk") };
    expect(await saveProductCore(deps, { entityId: E1, values: values({ has_eu_responsible_person: "yes", responsible_person_registration_id: RP }) })).toMatchObject({ ok: false, code: "invalid", field: "rp_registration" });
  });

  it("tope de productos de la empresa: limit", async () => {
    const { deps, repo } = mk();
    repo.failOn = { op: "insert", error: new DbError("P0001", "hard_limit:products") };
    expect(await saveProductCore(deps, save())).toMatchObject({ ok: false, code: "limit" });
  });

  it("plan_limit de la base de datos (carrera con un cambio de plan): plan con el texto del plan", async () => {
    const { deps, repo } = mk();
    repo.failOn = { op: "insert", error: new DbError("P0001", "plan_limit:productos") };
    const r = await saveProductCore(deps, save());
    expect(r).toMatchObject({ ok: false, code: "plan" });
    expect(r.ok ? "" : r.message).toMatch(/Control plan/);
  });

  it("RLS (42501) en el alta: forbidden; cualquier otro error inesperado: failed, sin el mensaje de la base", async () => {
    const a = mk();
    a.repo.failOn = { op: "insert", error: new DbError("42501", 'violates row-level security policy for table "products"') };
    const r = await saveProductCore(a.deps, save());
    expect(r).toMatchObject({ ok: false, code: "forbidden" });
    const b = mk();
    b.repo.failOn = { op: "insert", error: new DbError("XX000", "relation products secret detail") };
    const f = await saveProductCore(b.deps, save());
    expect(f).toMatchObject({ ok: false, code: "failed" });
    expect(JSON.stringify(f)).not.toMatch(/secret|relation/);
  });
});

describe("removeProductCore", () => {
  it("mismas guardas: sin sesión, límite, pertenencia, rol y plan, y sin repositorio en ninguno", async () => {
    const input = { entityId: E1, id: P1 };
    const cases: Array<[string, Partial<Omit<ProductActionDeps, "products">>, string]> = [
      ["sin sesión", { signedIn: false }, "sign_in"],
      ["límite", { allow: () => false }, "too_many"],
      ["sin pertenencia", { roleOf: async () => null }, "not_found"],
      ["viewer", { roleOf: async () => "viewer" }, "forbidden"],
      ["member", { roleOf: async () => "member" }, "forbidden"],
      ["plan", { planAllowsProducts: async () => false }, "plan"],
    ];
    for (const [name, over, code] of cases) {
      const { deps, repo } = mk(over);
      expect(await removeProductCore(deps, input), name).toMatchObject({ ok: false, code });
      expect(repo.calls, name).toEqual([]);
    }
  });

  it("sin derecho de plan, quitar dice que no se puede desde aquí (no «cambia de plan para añadir»)", async () => {
    const { deps } = mk({ planAllowsProducts: async () => false });
    const r = await removeProductCore(deps, { entityId: E1, id: P1 });
    expect(r.ok ? "" : r.message).toMatch(/cannot be removed/);
    const es = await removeProductCore(mk({ lang: "es", planAllowsProducts: async () => false }).deps, { entityId: E1, id: P1 });
    expect(es.ok ? "" : es.message).toMatch(/no se pueden quitar/);
  });

  it("quita el producto de la empresa y repetirlo no falla; no toca el de otra empresa", async () => {
    const { deps, repo } = mk();
    repo.rows.push({ id: P1, entity_id: E1, name: "A", category: "general", countries_sold: [] } as unknown as ProductRow);
    repo.rows.push({ id: "55555555-5555-4555-8555-555555555555", entity_id: E2, name: "B", category: "general", countries_sold: [] } as unknown as ProductRow);
    expect(await removeProductCore(deps, { entityId: E1, id: P1 })).toEqual({ ok: true });
    expect(await removeProductCore(deps, { entityId: E1, id: P1 })).toEqual({ ok: true });
    expect(await removeProductCore(deps, { entityId: E1, id: "55555555-5555-4555-8555-555555555555" })).toEqual({ ok: true });
    expect(repo.rows.map((r) => r.entity_id)).toEqual([E2]);
  });

  it("un id mal formado es not_found y no llega al repositorio", async () => {
    for (const id of ["x", undefined, 4]) {
      const { deps, repo } = mk();
      expect(await removeProductCore(deps, { entityId: E1, id })).toMatchObject({ ok: false, code: "not_found" });
      expect(repo.calls).toEqual([]);
    }
  });

  it("RLS en el borrado: forbidden", async () => {
    const { deps, repo } = mk();
    repo.failOn = { op: "delete", error: new DbError("42501", "rls") };
    expect(await removeProductCore(deps, { entityId: E1, id: P1 })).toMatchObject({ ok: false, code: "forbidden" });
  });
});
