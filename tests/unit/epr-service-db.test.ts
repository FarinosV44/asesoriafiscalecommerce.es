/**
 * `saveEprQuantity` contra la base de verdad (PGlite con la migración de EPR), no solo contra un doble en memoria: la carrera entre
 * dos altas de la misma clave tiene que acabar en 23505 (índice único) para que el reintento actualice la fila ganadora (F5 de la
 * auditoría: antes el disparador de solapes respondía primero con `epr_period_overlap` y el reintento nunca se activaba).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { DbError } from "@/server/db-errors";
import { saveEprQuantity, type EprDeps, type EprRepo, type QuantityKey } from "@/server/epr/service";
import { createTestDb, type TestDb } from "./helpers/pglite";

const OWNER = "e7000000-0000-4000-8000-000000000001";
let t: TestDb;
let E: string;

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

/** Repositorio sobre PGlite como el owner; `staleFirstFind` simula que la otra petición confirmó justo después de nuestra búsqueda. */
function pgRepo(opts: { staleFirstFind?: boolean } = {}): EprRepo {
  let first = true;
  return {
    findQuantity: async (k) => {
      if (opts.staleFirstFind && first) {
        first = false;
        return null;
      }
      return (await wrap(t.as<{ id: string }>(OWNER, "aal2", `select id from public.epr_quantities where ${KEY}`, keyParams(k))))[0] ?? null;
    },
    insertQuantity: async (r) =>
      (await wrap(t.as<{ id: string }>(OWNER, "aal2",
        `insert into public.epr_quantities (entity_id, country, stream, category, year, period, unit, quantity) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
        [...keyParams(r), r.unit, r.quantity])))[0],
    updateQuantity: async (e, id, p) =>
      (await wrap(t.as<{ id: string }>(OWNER, "aal2", `update public.epr_quantities set unit = $3, quantity = $4 where entity_id = $1 and id = $2 returning id`, [e, id, p.unit, p.quantity])))[0] ?? null,
    deleteQuantity: async () => false,
    listQuantities: async () => [],
    listEprRegistrations: async () => [],
    getEntityProfile: async () => null,
  };
}
const deps = (repo: EprRepo, logs: unknown[] = []): EprDeps => ({ repo, today: () => "2026-12-05", log: (e) => logs.push(e) });
const input = (over: Record<string, unknown> = {}) => ({ entityId: E, country: "IT", stream: "packaging", category: "metal", year: 2026, period: "M03", unit: "kg", quantity: "5", ...over });
const stored = async (period: string) => (await t.db.query<{ quantity: string }>(`select quantity from public.epr_quantities where entity_id = $1 and country = 'IT' and category = 'metal' and period = $2`, [E, period])).rows.map((r) => Number(r.quantity));

beforeAll(async () => {
  t = await createTestDb();
  await t.users(OWNER);
  E = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Acme', 'DE') returning id`, [OWNER])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [E, OWNER]);
}, 60_000);

describe("F5: alta repetida de la misma clave contra PGlite", () => {
  it("el reintento tras la carrera actualiza la fila ganadora (created: false) en lugar de dar conflicto", async () => {
    const winner = await saveEprQuantity(deps(pgRepo()), input({ quantity: "5" }));
    expect(winner).toMatchObject({ ok: true, data: { created: true } });
    const loser = await saveEprQuantity(deps(pgRepo({ staleFirstFind: true })), input({ quantity: "9" }));
    expect(loser).toMatchObject({ ok: true, data: { created: false } });
    expect(loser.ok && winner.ok && loser.data.id).toBe(winner.ok && winner.data.id);
    expect(await stored("M03")).toEqual([9]);
  });

  it("repetir exactamente la misma petición es idempotente (una sola fila)", async () => {
    for (let i = 0; i < 3; i++) expect(await saveEprQuantity(deps(pgRepo()), input({ period: "M07", quantity: "2,5" }))).toMatchObject({ ok: true });
    expect(await stored("M07")).toEqual([2.5]);
  });

  it("un solape real (mes dentro de un trimestre ya guardado) sigue siendo conflicto period_overlap", async () => {
    await saveEprQuantity(deps(pgRepo()), input({ period: "Q4", quantity: "1" }));
    const logs: unknown[] = [];
    const r = await saveEprQuantity(deps(pgRepo(), logs), input({ period: "M11", quantity: "1" }));
    expect(r).toEqual({ ok: false, error: "conflict", detail: "period_overlap" });
    expect(JSON.stringify(logs)).not.toMatch(/IT|metal|Acme/);
  });
});
