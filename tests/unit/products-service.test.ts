import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { DbError } from "@/server/db-errors";
import { createProduct, deleteProduct, getProductChecklists, listProducts, updateProduct, type ProductRow, type ProductsDeps, type ProductsRepo } from "@/server/products/service";
import { supabaseProductsRepo, type SupabaseLike } from "@/server/products/supabase-repo";
import type { RpRegistrationInput } from "@/rules/gpsr-checklist";
import type { ProductFields } from "@/server/products/validate";


// Control de tipos: la fábrica acepta el cliente real de Supabase (y no solo el doble de las pruebas).
export const _acceptsSessionClient = (c: SupabaseClient) => supabaseProductsRepo(c);

const E1 = "11111111-1111-4111-8111-111111111111";
const E2 = "22222222-2222-4222-8222-222222222222";
const REG = "33333333-3333-4333-8333-333333333333";
const base = { entityId: E1, name: "  Auriculares  ", sku: " AUR-1 ", category: "electronics", countries_sold: ["es", "fr", "ES"] };

class MemRepo implements ProductsRepo {
  rows: ProductRow[] = [];
  registrations: RpRegistrationInput[] = [];
  failWith: DbError | null = null;
  private seq = 0;
  private maybeFail() {
    if (this.failWith) throw this.failWith;
  }
  async insertProduct(entityId: string, f: ProductFields) {
    this.maybeFail();
    if (f.sku && this.rows.some((r) => r.entity_id === entityId && r.sku === f.sku)) throw new DbError("23505", 'duplicate key value violates unique constraint "products_sku_unique"');
    const row = { id: `00000000-0000-4000-8000-${String(++this.seq).padStart(12, "0")}`, entity_id: entityId, ...f } as unknown as ProductRow;
    this.rows.push(row);
    return { id: row.id };
  }
  async updateProduct(entityId: string, id: string, f: ProductFields) {
    this.maybeFail();
    const r = this.rows.find((x) => x.id === id && x.entity_id === entityId);
    if (!r) return null;
    Object.assign(r, f);
    return { id };
  }
  async deleteProduct(entityId: string, id: string) {
    this.maybeFail();
    const n = this.rows.length;
    this.rows = this.rows.filter((x) => !(x.id === id && x.entity_id === entityId));
    return this.rows.length < n;
  }
  async listProducts(entityId: string, filter?: { id?: string }) {
    this.maybeFail();
    return this.rows.filter((r) => r.entity_id === entityId && (!filter?.id || r.id === filter.id));
  }
  async listRpRegistrations() {
    this.maybeFail();
    return this.registrations;
  }
}

const mk = () => {
  const repo = new MemRepo();
  const logs: unknown[] = [];
  const deps: ProductsDeps = { repo, log: (e) => logs.push(e) };
  return { repo, deps, logs };
};

describe("products/validate y createProduct", () => {
  it("normaliza nombre, SKU y países (mayúsculas, sin repetidos, Grecia como GR) y guarda los tres valores", async () => {
    const { repo, deps } = mk();
    const r = await createProduct(deps, { ...base, countries_sold: ["es", "fr", "ES", "el"], own_brand: "yes", manufacturer_in_eu: "no", safety_information: false, traceability: "", technical_documentation: "unknown" });
    expect(r.ok).toBe(true);
    expect(repo.rows[0]).toMatchObject({
      name: "Auriculares",
      sku: "AUR-1",
      countries_sold: ["ES", "FR", "GR"],
      own_brand: true,
      manufacturer_in_eu: false,
      has_eu_responsible_person: null,
      safety_information: false,
      traceability: null,
      technical_documentation: null,
      listing_information: null,
      notes: null,
      responsible_person_registration_id: null,
    });
  });

  it("SKU y notas vacíos pasan a null; sin países, lista vacía", async () => {
    const { repo, deps } = mk();
    await createProduct(deps, { entityId: E1, name: "X", category: "general", sku: "   ", notes: "  ", countries_sold: undefined });
    expect(repo.rows[0]).toMatchObject({ sku: null, notes: null, countries_sold: [] });
  });

  it("rechaza cada campo mal formado nombrando solo el campo", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ entityId: "x" }, "entityId"],
      [{ name: "" }, "name"],
      [{ name: "   " }, "name"],
      [{ name: "x".repeat(161) }, "name"],
      [{ name: "con\nsalto" }, "name"],
      [{ name: 5 }, "name"],
      [{ sku: "x".repeat(65) }, "sku"],
      [{ sku: "a\tb" }, "sku"],
      [{ category: "digital" }, "category"],
      [{ category: "compliant" }, "category"],
      [{ countries_sold: ["ESP"] }, "countries_sold"],
      [{ countries_sold: ["EU"] }, "countries_sold"],
      [{ countries_sold: "ES" }, "countries_sold"],
      [{ countries_sold: Array.from({ length: 41 }, (_, i) => String.fromCharCode(65 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26))) }, "countries_sold"],
      [{ own_brand: "maybe" }, "own_brand"],
      [{ safety_information: 1 }, "safety_information"],
      [{ responsible_person_registration_id: "no-uuid" }, "responsible_person_registration_id"],
      [{ notes: "x".repeat(1001) }, "notes"],
      [{ notes: "a\u0000b" }, "notes"],
    ];
    for (const [patch, field] of cases) {
      const { repo, deps } = mk();
      const r = await createProduct(deps, { ...base, ...patch });
      expect(r, JSON.stringify(patch).slice(0, 80)).toMatchObject({ ok: false, error: "invalid" });
      expect((r as { fields?: string[] }).fields, JSON.stringify(patch).slice(0, 80)).toContain(field);
      expect(JSON.stringify(r)).not.toMatch(/compliant|no-uuid/);
      expect(repo.rows).toEqual([]);
    }
  });

  it("no admite campos de estado, conformidad ni revisión (esquema estricto), ni created_by, ni id", async () => {
    const { deps } = mk();
    for (const extra of [{ status: "compliant" }, { compliant: true }, { conformity: "ok" }, { reviewed_by_ecc: true }, { created_by: E2 }, { id: E2 }, { entity_id: E2 }]) {
      expect(await createProduct(deps, { ...base, ...extra }), JSON.stringify(extra)).toMatchObject({ ok: false, error: "invalid" });
    }
    for (const raw of [null, undefined, "x", 5, []]) expect(await createProduct(deps, raw)).toMatchObject({ ok: false, error: "invalid" });
  });

  it("el registro de persona responsable exige «sí tiene persona responsable»", async () => {
    const { repo, deps } = mk();
    for (const has of [false, null, undefined]) {
      expect(await createProduct(deps, { ...base, has_eu_responsible_person: has, responsible_person_registration_id: REG })).toEqual({ ok: false, error: "invalid", fields: ["responsible_person_registration_id"] });
    }
    expect(await createProduct(deps, { ...base, has_eu_responsible_person: true, responsible_person_registration_id: REG })).toMatchObject({ ok: true });
    expect(repo.rows[0].responsible_person_registration_id).toBe(REG);
  });

  it("errores de la base: SKU repetido, tope, denegado, registro ajeno y caída, sin filtrar el mensaje", async () => {
    const cases: [DbError, string, string | undefined][] = [
      [new DbError("23505", 'violates unique constraint "products_sku_unique" Key (entity_id, sku)=(abc, AUR-1)'), "conflict", "duplicate"],
      [new DbError("P0001", "hard_limit:products"), "limit", "products"],
      [new DbError("42501", "new row violates row-level security policy"), "forbidden", undefined],
      [new DbError("P0001", "cross_entity_reference:responsible_person_registration_id"), "invalid", "cross_entity_reference"],
      [new DbError("P0001", "product_registration_kind"), "invalid", "registration_kind"],
      [new DbError("57P01", "terminating connection due to administrator command"), "unavailable", undefined],
    ];
    for (const [err, error, detail] of cases) {
      const { repo, deps, logs } = mk();
      repo.failWith = err;
      const r = await createProduct(deps, base);
      expect(r).toMatchObject({ ok: false, error });
      expect((r as { detail?: string }).detail).toBe(detail);
      expect(JSON.stringify(r) + JSON.stringify(logs)).not.toMatch(/row-level|constraint|Key \(|AUR-1|administrator|abc/);
      expect(logs).toEqual([{ op: "products.create", error, code: err.code }]);
    }
  });

  it("el SKU repetido en la misma empresa da conflicto; el mismo SKU en otra empresa, no", async () => {
    const { deps } = mk();
    expect(await createProduct(deps, base)).toMatchObject({ ok: true });
    expect(await createProduct(deps, base)).toMatchObject({ ok: false, error: "conflict", detail: "duplicate" });
    expect(await createProduct(deps, { ...base, entityId: E2 })).toMatchObject({ ok: true });
  });
});

describe("products/service: updateProduct, deleteProduct y listProducts", () => {
  it("reemplaza los campos editables (idempotente) y un id ajeno es not_found", async () => {
    const { repo, deps } = mk();
    const created = await createProduct(deps, base);
    const id = created.ok ? created.data.id : "";
    const patch = { ...base, id, name: "Nuevo nombre", safety_information: true };
    expect(await updateProduct(deps, patch)).toEqual({ ok: true, data: { id } });
    expect(await updateProduct(deps, patch)).toEqual({ ok: true, data: { id } });
    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0]).toMatchObject({ name: "Nuevo nombre", safety_information: true });
    expect(await updateProduct(deps, { ...patch, entityId: E2 })).toEqual({ ok: false, error: "not_found" });
    expect(repo.rows[0].name).toBe("Nuevo nombre");
  });

  it("borra una vez y repetirlo no falla; no borra el de otra empresa", async () => {
    const { repo, deps } = mk();
    const created = await createProduct(deps, base);
    const id = created.ok ? created.data.id : "";
    expect(await deleteProduct(deps, { entityId: E2, id })).toEqual({ ok: true, data: { deleted: false } });
    expect(repo.rows).toHaveLength(1);
    expect(await deleteProduct(deps, { entityId: E1, id })).toEqual({ ok: true, data: { deleted: true } });
    expect(await deleteProduct(deps, { entityId: E1, id })).toEqual({ ok: true, data: { deleted: false } });
    expect(await deleteProduct(deps, { entityId: "x", id: "y" })).toMatchObject({ ok: false, error: "invalid", fields: expect.arrayContaining(["entityId", "id"]) });
  });

  it("lista los de la empresa", async () => {
    const { deps } = mk();
    await createProduct(deps, base);
    await createProduct(deps, { ...base, entityId: E2, sku: "OTRO" });
    const r = await listProducts(deps, { entityId: E1 });
    expect(r.ok && r.data.map((p) => p.sku)).toEqual(["AUR-1"]);
    expect(await listProducts(deps, { entityId: "x" })).toMatchObject({ ok: false, error: "invalid" });
  });
});

describe("products/service: getProductChecklists", () => {
  it("da la lista de cada producto con el estado del registro enlazado, en inglés por defecto y en español si se pide", async () => {
    const { repo, deps } = mk();
    repo.registrations = [{ id: REG, country: "DE", status: "planned" }];
    await createProduct(deps, { ...base, has_eu_responsible_person: true, responsible_person_registration_id: REG, manufacturer_identified: true });
    await createProduct(deps, { ...base, sku: "B", name: "Otro" });
    const en = await getProductChecklists(deps, { entityId: E1 });
    expect(en.ok && en.data).toHaveLength(2);
    if (!en.ok) return;
    expect(en.data[0].checklist.lang).toBe("en");
    expect(en.data[0].checklist.reviewStatus).toBe("pending");
    expect(en.data[0].checklist.items.find((i) => i.id === "eu_operator")).toMatchObject({ state: "present", via: "responsible_person" });
    expect(en.data[0].checklist.items.find((i) => i.id === "eu_operator")!.note).toContain("Planned");
    expect(en.data[1].checklist.counts.unanswered).toBe(6);
    const es = await getProductChecklists(deps, { entityId: E1, lang: "es" });
    expect(es.ok && es.data[1].checklist.headline).toBe("6 de 6 puntos aún no constan como presentes.");
  });

  it("de un solo producto; un id que no existe o no se ve es not_found", async () => {
    const { deps } = mk();
    const created = await createProduct(deps, base);
    const id = created.ok ? created.data.id : "";
    const one = await getProductChecklists(deps, { entityId: E1, productId: id });
    expect(one.ok && one.data).toHaveLength(1);
    expect(await getProductChecklists(deps, { entityId: E2, productId: id })).toEqual({ ok: false, error: "not_found" });
  });

  it("nunca devuelve palabras de conformidad en ningún idioma, ni aunque el nombre del producto las lleve", async () => {
    const { deps } = mk();
    await createProduct(deps, { ...base, name: "Safe compliant conforme producto seguro", manufacturer_identified: true, safety_information: true, traceability: true, technical_documentation: true, listing_information: true, manufacturer_in_eu: true });
    for (const lang of ["en", "es"] as const) {
      const r = await getProductChecklists(deps, { entityId: E1, lang });
      if (!r.ok) throw new Error("fallo");
      const c = r.data[0].checklist;
      const visible = [c.headline, c.notice, ...c.items.flatMap((i) => [i.label, i.stateLabel, i.step ?? "", i.note ?? ""])].join(" ");
      expect(visible).not.toMatch(/\b(compliant|conform\w*|safe|certified|approved|conforme\w*|cumple\w*|seguro|segura|certificado|aprobado)\b/i);
    }
  });

  it("valida la entrada y traduce los errores de la base", async () => {
    const { repo, deps } = mk();
    expect(await getProductChecklists(deps, { entityId: E1, lang: "fr" })).toMatchObject({ ok: false, error: "invalid" });
    expect(await getProductChecklists(deps, { entityId: E1, productId: "x" })).toMatchObject({ ok: false, error: "invalid" });
    repo.failWith = new DbError("42501", "x");
    expect(await getProductChecklists(deps, { entityId: E1 })).toMatchObject({ ok: false, error: "forbidden" });
  });
});

/** Doble del constructor de consultas de Supabase. */
function stubClient(responses: Record<string, unknown[]>) {
  const calls: string[] = [];
  const builder = (table: string, op: string, filters: [string, unknown][] = [], payload?: unknown): Record<string, unknown> => {
    const b: Record<string, unknown> = {
      eq: (c: string, v: unknown) => builder(table, op, [...filters, [c, v]], payload),
      order: () => b,
      range: (a: number, z: number) => {
        calls.push(`${table}.${op}.range(${a},${z})`);
        return b;
      },
      select: () => b,
      single: () => Promise.resolve({ data: (responses[`${table}.${op}`] ?? [])[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown) => {
        calls.push(`${table}.${op}${filters.map(([c, v]) => `[${c}=${String(v)}]`).join("")}${payload ? ` ${JSON.stringify(payload)}` : ""}`);
        return Promise.resolve({ data: responses[`${table}.${op}`] ?? [], error: null }).then(ok);
      },
    };
    return b;
  };
  const client = {
    from: (table: string) => ({
      select: () => builder(table, "select"),
      insert: (p: unknown) => builder(table, "insert", [], p),
      update: (p: unknown) => builder(table, "update", [], p),
      delete: () => builder(table, "delete"),
    }),
  };
  return { client: client as unknown as SupabaseLike, calls };
}

describe("products/supabase-repo", () => {
  const fields = { name: "N", sku: null, category: "general", countries_sold: [], own_brand: null, manufacturer_in_eu: null, has_eu_responsible_person: null, responsible_person_registration_id: null, manufacturer_identified: null, safety_information: null, traceability: null, technical_documentation: null, listing_information: null, notes: null } as ProductFields;

  it("lista por páginas y se detiene en el tope duro de 2.000", async () => {
    const page = Array.from({ length: 1000 }, (_, i) => ({ id: String(i) }));
    const { client, calls } = stubClient({ "products.select": page });
    const rows = await supabaseProductsRepo(client).listProducts(E1);
    expect(rows).toHaveLength(2000);
    expect(calls.filter((c) => c.includes("range"))).toEqual(["products.select.range(0,999)", "products.select.range(1000,1999)"]);
  });

  it("cambios y borrados filtran siempre por empresa y por id; el alta lleva la empresa", async () => {
    const { client, calls } = stubClient({ "products.update": [{ id: "a" }], "products.delete": [], "products.insert": [{ id: "n" }] });
    const repo = supabaseProductsRepo(client);
    expect(await repo.updateProduct(E1, "a", fields)).toEqual({ id: "a" });
    expect(await repo.deleteProduct(E1, "a")).toBe(false);
    expect(await repo.insertProduct(E1, fields)).toEqual({ id: "n" });
    expect(calls.find((c) => c.startsWith("products.update"))).toContain(`[entity_id=${E1}][id=a]`);
    expect(calls).toContain(`products.delete[entity_id=${E1}][id=a]`);
  });

  it("un error de PostgREST se lanza como DbError con su código", async () => {
    const client = { from: () => ({ insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: null, error: { code: "23505", message: "dup" } }) }) }) }) } as unknown as SupabaseLike;
    await expect(supabaseProductsRepo(client).insertProduct(E1, fields)).rejects.toMatchObject({ code: "23505" });
  });
});
