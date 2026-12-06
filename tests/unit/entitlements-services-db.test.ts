/**
 * Servicios de EPR y de productos contra la base de verdad (PGlite con todas las migraciones) y `enforce_limits` encendido
 * (unidad D3): lo que la pantalla recibe cuando la base aplica el plan. Una cuenta Gratis no da de alta filas
 * (`plan_limit` con la clave en `detail`); tras bajar de plan, la misma cuenta cambia cantidades y campos no identificativos
 * de sus filas antiguas, pero no las reidentifica (D-073, pendiente de confirmar por el propietario).
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { DbError } from "@/server/db-errors";
import { saveEprQuantity, type EprRepo, type QuantityKey } from "@/server/epr/service";
import { createProduct, updateProduct, type ProductsRepo } from "@/server/products/service";
import type { ProductFields } from "@/server/products/validate";
import { createTestDb, type TestDb } from "./helpers/pglite";

const FREE = "e8000000-0000-4000-8000-000000000001"; // nunca ha pagado
const DOWN = "e8000000-0000-4000-8000-000000000002"; // pagó Control y lo canceló
let t: TestDb;
let EF: string;
let ED: string;

const wrap = async <T>(p: Promise<T>): Promise<T> => {
  try {
    return await p;
  } catch (e) {
    const x = e as { code?: string; message?: string };
    throw new DbError(x.code, x.message ?? "");
  }
};
const KEY = `entity_id = $1 and country = $2 and stream = $3 and category = $4 and year = $5 and period = $6`;
const keyParams = (k: QuantityKey) => [k.entity_id, k.country, k.stream, k.category, k.year, k.period];

/** Repositorio de EPR sobre PGlite con la sesión de `who` (authenticated: la RLS decide, como en producción). */
const eprRepo = (who: string): EprRepo => ({
  findQuantity: async (k) => (await wrap(t.as<{ id: string }>(who, "aal2", `select id from public.epr_quantities where ${KEY}`, keyParams(k))))[0] ?? null,
  insertQuantity: async (r) =>
    (await wrap(t.as<{ id: string }>(who, "aal2", `insert into public.epr_quantities (entity_id, country, stream, category, year, period, unit, quantity) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`, [...keyParams(r), r.unit, r.quantity])))[0],
  updateQuantity: async (e, id, p) =>
    (await wrap(t.as<{ id: string }>(who, "aal2", `update public.epr_quantities set unit = $3, quantity = $4 where entity_id = $1 and id = $2 returning id`, [e, id, p.unit, p.quantity])))[0] ?? null,
  deleteQuantity: async () => false,
  listQuantities: async () => [],
  listEprRegistrations: async () => [],
  getEntityProfile: async () => null,
});

/** Repositorio de productos sobre PGlite: el mismo UPDATE que `supabase-repo.ts` (reemplaza todos los campos editables). */
const productsRepo = (who: string): ProductsRepo => ({
  insertProduct: async (entityId, f: ProductFields) => {
    const cols = Object.keys(f);
    const sql = `insert into public.products (entity_id, ${cols.join(", ")}) values ($1, ${cols.map((_, i) => `$${i + 2}`).join(", ")}) returning id`;
    return (await wrap(t.as<{ id: string }>(who, "aal2", sql, [entityId, ...Object.values(f)])))[0];
  },
  updateProduct: async (entityId, id, f: ProductFields) => {
    const cols = Object.keys(f);
    const sql = `update public.products set ${cols.map((c, i) => `${c} = $${i + 3}`).join(", ")} where entity_id = $1 and id = $2 returning id`;
    return (await wrap(t.as<{ id: string }>(who, "aal2", sql, [entityId, id, ...Object.values(f)])))[0] ?? null;
  },
  deleteProduct: async () => false,
  listProducts: async () => [],
  listRpRegistrations: async () => [],
});

const eprDeps = (who: string) => ({ repo: eprRepo(who), today: () => "2026-12-06" });
const prodDeps = (who: string) => ({ repo: productsRepo(who) });
const quantity = (entityId: string, over: Record<string, unknown> = {}) => ({ entityId, country: "IT", stream: "packaging", category: "metal", year: 2026, period: "Y", unit: "kg", quantity: "5", ...over });
const enforce = (on: boolean) => t.db.query(`update public.billing_config set enforce_limits = $1`, [on]);

let product: string;

beforeAll(async () => {
  t = await createTestDb();
  await t.users(FREE, DOWN);
  const entity = async (owner: string) => {
    const id = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Acme', 'DE') returning id`, [owner])).id;
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [id, owner]);
    return id;
  };
  EF = await entity(FREE);
  ED = await entity(DOWN);
  // DOWN da de alta con Control y después cancela.
  await t.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'control', 'active')`, [DOWN]);
  await enforce(true);
  expect(await saveEprQuantity(eprDeps(DOWN), quantity(ED))).toMatchObject({ ok: true, data: { created: true } });
  const created = await createProduct(prodDeps(DOWN), { entityId: ED, name: "Lámpara", sku: "SKU-1", category: "general" });
  if (!created.ok) throw new Error(`alta de producto: ${JSON.stringify(created)}`);
  product = created.data.id;
  await t.db.query(`update public.subscriptions set status = 'canceled' where user_id = $1`, [DOWN]);
}, 60_000);

afterEach(async () => {
  await enforce(true);
});

describe("con enforce_limits encendido", () => {
  it("Gratis: alta de EPR y de producto = plan_limit con la clave (la pantalla enseña planLimitText)", async () => {
    expect(await saveEprQuantity(eprDeps(FREE), quantity(EF))).toEqual({ ok: false, error: "plan_limit", detail: "epr" });
    expect(await createProduct(prodDeps(FREE), { entityId: EF, name: "Juguete", category: "toys" })).toEqual({ ok: false, error: "plan_limit", detail: "productos" });
    expect((await t.one<{ n: number }>(`select (select count(*) from public.epr_quantities where entity_id = $1) + (select count(*) from public.products where entity_id = $1) as n`, [EF])).n).toBe(0);
  });

  it("tras bajar de plan: la cantidad de una clave existente se actualiza; una clave nueva o cambiar la unidad, no", async () => {
    expect(await saveEprQuantity(eprDeps(DOWN), quantity(ED, { quantity: "7,5" }))).toMatchObject({ ok: true, data: { created: false } });
    expect(await saveEprQuantity(eprDeps(DOWN), quantity(ED, { category: "glass" }))).toEqual({ ok: false, error: "plan_limit", detail: "epr" });
    expect(await saveEprQuantity(eprDeps(DOWN), quantity(ED, { stream: "other", unit: "units", quantity: "3" }))).toEqual({ ok: false, error: "plan_limit", detail: "epr" });
    expect(Number((await t.one<{ q: string }>(`select quantity as q from public.epr_quantities where entity_id = $1`, [ED])).q)).toBe(7.5);
  });

  it("tras bajar de plan: la ficha se edita con el mismo nombre, SKU y categoría; cambiarlos es plan_limit", async () => {
    const base = { entityId: ED, id: product, name: "Lámpara", sku: "SKU-1", category: "general" };
    expect(await updateProduct(prodDeps(DOWN), { ...base, notes: "Revisar etiqueta", countries_sold: ["FR"], safety_information: "yes" })).toEqual({ ok: true, data: { id: product } });
    expect(await updateProduct(prodDeps(DOWN), { ...base, name: "Lámpara LED" })).toEqual({ ok: false, error: "plan_limit", detail: "productos" });
    expect(await updateProduct(prodDeps(DOWN), { ...base, sku: "" })).toEqual({ ok: false, error: "plan_limit", detail: "productos" });
    expect(await updateProduct(prodDeps(DOWN), { ...base, category: "toys" })).toEqual({ ok: false, error: "plan_limit", detail: "productos" });
    expect(await t.one(`select name, sku, category, notes from public.products where id = $1`, [product])).toEqual({ name: "Lámpara", sku: "SKU-1", category: "general", notes: "Revisar etiqueta" });
  });

  it("con enforce_limits apagado, todo abierto", async () => {
    await enforce(false);
    expect(await saveEprQuantity(eprDeps(FREE), quantity(EF))).toMatchObject({ ok: true });
    expect(await updateProduct(prodDeps(DOWN), { entityId: ED, id: product, name: "Lámpara LED", category: "general" })).toEqual({ ok: true, data: { id: product } });
  });
});
