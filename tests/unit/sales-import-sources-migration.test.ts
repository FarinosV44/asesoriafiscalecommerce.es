/**
 * IMPORT-UI: migración 20261207195000_sales_import_sources.sql sobre PGlite. `sales_import_commit` admite las tres fuentes (CSV genérico,
 * Amazon, Shopify), cada una con su función de pago (D3: `csv_generico` / `csv_marketplaces`), y `oss_sales` guarda su origen. El reemplazo por
 * periodo es por fuente. Solo `service_role` escribe importaciones: el cliente no puede insertar filas de archivo.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { parseImportNotes } from "@/lib/app/import-notes";
import { parseSkipped } from "@/lib/app/sales-uncounted";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261207195000_sales_import_sources";
const FREE = "e7000000-0000-4000-8000-000000000001";
const PRO = "e7000000-0000-4000-8000-000000000002";

let t: TestDb;
let EF: string;
let EP: string;
let seq = 0;
const sha = () => (++seq).toString(16).padStart(64, "0");

async function entityFor(owner: string): Promise<string> {
  const id = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Empresa', 'ES') returning id`, [owner])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [id, owner]);
  return id;
}
const rows = (r: Array<[number, number, string, number]>) => JSON.stringify(r.map(([year, month, c, cents]) => ({ year, month, destination_country: c, net_amount_cents: cents })));
const commit = (entity: string, user: string, source: string, periods: string[], r: string, file = sha()) =>
  t.asService<{ import_id: string; outcome: string }>(`select * from public.sales_import_commit($1, $2, $3, 'p1', $4, 100, $5, 3, 3, '{"b2b_excluded": 1}'::jsonb, $6::jsonb)`, [entity, user, source, file, periods, r]);
const sales = async (entity: string) =>
  (await t.db.query<{ k: string; v: number }>(`select year || '-' || month || '-' || destination_country || '-' || source as k, net_amount_cents::int as v from public.oss_sales where entity_id = $1 order by 1`, [entity])).rows;
const setEnforce = (on: boolean) => t.db.query(`update public.billing_config set enforce_limits = $1`, [on]);

beforeAll(async () => {
  t = await createTestDb();
  await t.users(FREE, PRO);
  await t.db.query(`update public.profiles set privacy_accepted_at = now()`);
  await t.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'control', 'active')`, [PRO]);
  EF = await entityFor(FREE);
  EP = await entityFor(PRO);
}, 60_000);

describe("migración de las fuentes de importación", () => {
  it("va después de la de derechos por plan y tiene su reversión", () => {
    const names = migrationFiles().map((f) => path.basename(f, ".sql"));
    expect(names.indexOf(MIGRATION)).toBeGreaterThan(names.indexOf("20261207120000_app_entitlements"));
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/oss_sales_source_check/);
  });

  it("sales_import_commit sigue siendo solo de service_role, con search_path fijo", async () => {
    const fn = await t.one<{ cfg: string[]; definer: boolean; auth: boolean; anon: boolean; svc: boolean }>(
      `select p.proconfig as cfg, p.prosecdef as definer, has_function_privilege('authenticated', p.oid, 'execute') as auth,
              has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('service_role', p.oid, 'execute') as svc
         from pg_proc p where p.oid = 'public.sales_import_commit(uuid, uuid, text, text, text, integer, text[], integer, integer, jsonb, jsonb)'::regprocedure`,
    );
    expect(fn).toMatchObject({ cfg: ["search_path=public, pg_temp"], definer: true, auth: false, anon: false, svc: true });
  });
});

describe("guardado por fuente", () => {
  it("Amazon y Shopify se guardan con su origen en oss_sales y en sales_imports", async () => {
    const a = await commit(EP, PRO, "amazon_vtr", ["2026-01"], rows([[2026, 1, "DE", 13_000], [2026, 1, "FR", 500]]));
    expect(a[0]?.outcome).toBe("created");
    const s = await commit(EP, PRO, "shopify_orders", ["2026-01"], rows([[2026, 1, "DE", 700]]));
    expect(s[0]?.outcome).toBe("created");
    expect(await sales(EP)).toEqual([
      { k: "2026-1-DE-amazon_vtr", v: 13_000 },
      { k: "2026-1-DE-shopify_orders", v: 700 },
      { k: "2026-1-FR-amazon_vtr", v: 500 },
    ]);
    expect((await t.db.query<{ source: string; skipped: Record<string, number> }>(`select source, skipped from public.sales_imports where entity_id = $1 order by source`, [EP])).rows).toEqual([
      { source: "amazon_vtr", skipped: { b2b_excluded: 1 } },
      { source: "shopify_orders", skipped: { b2b_excluded: 1 } },
    ]);
  });

  it("el reemplazo por periodo es por fuente: un informe nuevo de Amazon sustituye a Amazon y deja intactos el CSV genérico y Shopify", async () => {
    await commit(EP, PRO, "csv_generic", ["2026-01"], rows([[2026, 1, "DE", 111]]));
    const before = await sales(EP);
    expect(before.map((x) => x.k)).toContain("2026-1-DE-csv_generic");
    await commit(EP, PRO, "amazon_vtr", ["2026-01"], rows([[2026, 1, "DE", 20_000]]));
    const after = await sales(EP);
    expect(after.find((x) => x.k === "2026-1-DE-amazon_vtr")?.v).toBe(20_000);
    expect(after.find((x) => x.k === "2026-1-FR-amazon_vtr")).toBeUndefined(); // lo que decía el informe anterior sobre el mes se sustituye
    expect(after.find((x) => x.k === "2026-1-DE-csv_generic")?.v).toBe(111);
    expect(after.find((x) => x.k === "2026-1-DE-shopify_orders")?.v).toBe(700);
    const imports = (await t.db.query<{ source: string; status: string }>(`select source, status from public.sales_imports where entity_id = $1 order by created_at, source`, [EP])).rows;
    expect(imports.filter((i) => i.source === "amazon_vtr").map((i) => i.status).sort()).toEqual(["completed", "superseded"]);
    expect(imports.filter((i) => i.source !== "amazon_vtr").every((i) => i.status === "completed")).toBe(true);
  });

  it("el mismo archivo otra vez, en cualquier fuente, es un duplicado y no gasta cupo", async () => {
    const file = sha();
    const first = await commit(EP, PRO, "amazon_vtr", ["2026-02"], rows([[2026, 2, "IT", 5]]), file);
    const used = async () => (await t.one<{ v: number }>(`select value::int as v from public.usage_counters where user_id = $1`, [PRO])).v;
    const n = await used();
    const again = await commit(EP, PRO, "amazon_vtr", ["2026-02"], rows([[2026, 2, "IT", 5]]), file);
    expect(again[0]).toEqual({ import_id: first[0]!.import_id, outcome: "duplicate" });
    expect(await used()).toBe(n);
  });

  it("una fuente que no existe, o el origen manual, se rechaza sin dejar nada", async () => {
    const count = async () => (await t.one<{ n: number }>(`select (select count(*) from public.sales_imports)::int + (select count(*) from public.oss_sales)::int as n`)).n;
    const before = await count();
    for (const source of ["manual", "ebay", ""]) {
      await expect(commit(EP, PRO, source, ["2026-03"], rows([]))).rejects.toThrow(/sales_import_source_not_supported/);
    }
    expect(await count()).toBe(before);
  });

  it("el cliente (authenticated) no puede escribir filas de archivo en oss_sales: la RLS solo deja las manuales", async () => {
    for (const source of ["amazon_vtr", "shopify_orders", "csv_generic"]) {
      await expect(
        t.as(PRO, "aal1", `insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents, source) values ($1, 2026, 5, 'DE', 1, $2)`, [EP, source]),
      ).rejects.toThrow(/permission denied|row-level security|violates|oss_import_link/i);
    }
  });

  it("el origen de oss_sales solo admite los cuatro valores", async () => {
    await expect(t.db.query(`insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents, source, import_id) values ($1, 2026, 6, 'DE', 1, 'ebay', null)`, [EP])).rejects.toThrow(/oss_sales_source_check|violates check/i);
  });
});

describe("función de pago de cada fuente en la base (D3)", () => {
  it("Gratis con el cobro activo: Amazon y Shopify reciben plan_limit:csv_marketplaces y el CSV, plan_limit:csv_generico, sin gastar cupo; Control pasa", async () => {
    await setEnforce(true);
    try {
      await expect(commit(EF, FREE, "amazon_vtr", ["2026-01"], rows([]))).rejects.toThrow(/plan_limit:csv_marketplaces/);
      await expect(commit(EF, FREE, "shopify_orders", ["2026-01"], rows([]))).rejects.toThrow(/plan_limit:csv_marketplaces/);
      await expect(commit(EF, FREE, "csv_generic", ["2026-01"], rows([]))).rejects.toThrow(/plan_limit:csv_generico/);
      expect((await t.one<{ n: number }>(`select count(*)::int as n from public.usage_counters where user_id = $1`, [FREE])).n).toBe(0);
      expect((await commit(EP, PRO, "amazon_vtr", ["2026-04"], rows([[2026, 4, "DE", 1]])))[0]?.outcome).toBe("created");
    } finally {
      await setEnforce(false);
    }
  });
});

describe("avisos de la importación en el mismo jsonb de recuentos", () => {
  it("los avisos que no descartan filas se guardan junto a los descartes y parseImportNotes / parseSkipped los separan", async () => {
    const file = sha();
    await t.asService(`select * from public.sales_import_commit($1, $2, $3, 'p1', $4, 100, $5, 3, 3, $6::jsonb, $7::jsonb)`, [EP, PRO, "amazon_vtr", file, ["2026-07"], JSON.stringify({ b2b_excluded: 1, departure_other_eu: 2, collection_unknown: 3 }), rows([[2026, 7, "DE", 100]])]);
    const saved = await t.one<{ skipped: unknown }>(`select skipped from public.sales_imports where file_sha256 = $1`, [file]);
    expect(parseImportNotes(saved.skipped)).toEqual({ departure_other_eu: 2, collection_unknown: 3 });
    expect(parseSkipped(saved.skipped)).toEqual({ b2b_excluded: 1 });
  });
});
