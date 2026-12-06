/**
 * Ventas (D7) contra el esquema real (PGlite con todas las migraciones, sin ninguna nueva): lo que las acciones de servidor y la ruta
 * de importación de /app/ventas/ hacen en la base de datos, con los mismos roles que en producción (authenticated bajo RLS y
 * service_role para sales_import_commit).
 *  - Entrada manual: member o superior; viewer, otra empresa y anónimo no escriben; el cliente no puede fabricar filas «de archivo»;
 *    el duplicado por mes y país da 23505 (el servidor lo traduce a «ya hay una fila»).
 *  - Importación: solo service_role; función `csv_generico` del plan (Gratis recibe plan_limit:csv_generico), sustitución por mes sin
 *    tocar lo manual, el mismo archivo es «duplicate», borrar la importación borra sus filas, el cliente no borra filas de archivo.
 *  - El payload que construye `toCommitPayload` (lector real) lo acepta la función tal cual.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { toCommitPayload } from "@/lib/import/commit-rows";
import { readGenericSales } from "@/lib/import/generic-sales";
import { createTestDb, type TestDb } from "./helpers/pglite";

const OWNER = "a0000000-0000-4000-8000-0000000000a1";
const MEMBER = "a0000000-0000-4000-8000-0000000000a2";
const VIEWER = "a0000000-0000-4000-8000-0000000000a3";
const OUTSIDER = "b0000000-0000-4000-8000-0000000000b1";

let t: TestDb;
let EA: string;
let EO: string;

const setEnforce = (on: boolean) => t.db.query(`update public.billing_config set enforce_limits = $1`, [on]);
const subscribe = (user: string, plan: string) =>
  t.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, $2, 'active') on conflict (user_id) do update set plan = excluded.plan, status = 'active'`, [user, plan]);
const addManual = (who: string | null, entity: string, year: number, month: number | null, country: string, cents: number) =>
  t.as(who, "aal1", `insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents) values ($1, $2, $3, $4, $5) returning id`, [entity, year, month, country, cents]);
const rows = (entity: string) => t.db.query<{ id: string; year: number; month: number | null; destination_country: string; net_amount_cents: string; source: string; import_id: string | null }>(
  `select id, year, month, destination_country, net_amount_cents::text, source, import_id from public.oss_sales where entity_id = $1 order by year, month nulls first, destination_country, source`,
  [entity],
);
/** Cupo mensual de importaciones gastado por el propietario de facturación (todas las filas de `usage_counters` de la métrica). */
const importsSpent = async (user: string) => (await t.one<{ n: number }>(`select coalesce(sum(value), 0)::int as n from public.usage_counters where user_id = $1 and metric = 'sales_imports'`, [user])).n;
const visible = async (who: string | null, entity: string) => (await t.as(who, "aal1", `select id from public.oss_sales where entity_id = $1`, [entity])).length;

async function csvPayload(csv: string, ownCountry = "ES") {
  const r = await readGenericSales(csv, { ownCountry });
  if (!r.ok) throw new Error(`reader: ${r.code}`);
  const p = toCommitPayload(r);
  if (!p.ok) throw new Error(`payload: ${p.code}`);
  return p.payload;
}
const commit = (entity: string, user: string, p: Awaited<ReturnType<typeof csvPayload>>) =>
  t.asService<{ import_id: string; outcome: string }>(`select * from public.sales_import_commit($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb)`, [
    entity,
    user,
    p.source,
    p.parserVersion,
    p.fileSha256,
    p.fileBytes,
    p.periods,
    p.rowsRead,
    p.rowsUsed,
    JSON.stringify(p.skipped),
    JSON.stringify(p.rows),
  ]);

beforeAll(async () => {
  t = await createTestDb();
  await t.users(OWNER, MEMBER, VIEWER, OUTSIDER);
  await t.db.query(`update public.profiles set privacy_accepted_at = now()`);
  EA = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Acme GmbH', 'DE') returning id`, [OWNER])).id;
  EO = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Otra SARL', 'FR') returning id`, [OUTSIDER])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member'), ($1, $4, 'viewer'), ($5, $6, 'owner')`, [EA, OWNER, MEMBER, VIEWER, EO, OUTSIDER]);
});

describe("D7: entrada manual (bajo RLS)", () => {
  it("owner y member escriben; el viewer, otra empresa y el anónimo no", async () => {
    await addManual(OWNER, EA, 2026, 1, "FR", 100_000);
    await addManual(MEMBER, EA, 2026, 1, "IT", 50_000);
    await expect(addManual(VIEWER, EA, 2026, 2, "FR", 1)).rejects.toThrow(/row-level security/);
    await expect(addManual(OUTSIDER, EA, 2026, 2, "FR", 1)).rejects.toThrow(/row-level security/);
    await expect(addManual(null, EA, 2026, 2, "FR", 1)).rejects.toThrow();
    expect((await rows(EA)).rows.map((r) => r.destination_country)).toEqual(["FR", "IT"]);
  });

  it("lectura: miembros de la empresa sí (viewer incluido), ajenos y anónimo no", async () => {
    expect(await visible(VIEWER, EA)).toBe(2);
    expect(await visible(OUTSIDER, EA)).toBe(0);
    await expect(visible(null, EA)).rejects.toThrow(/permission denied/); // anon no tiene ni GRANT sobre la tabla
    expect(await visible(OWNER, EO)).toBe(0);
  });

  it("el mismo mes y país dos veces es 23505 (la acción lo muestra como «ya hay una fila»); el total anual (mes nulo) también es único", async () => {
    await expect(addManual(OWNER, EA, 2026, 1, "FR", 5)).rejects.toMatchObject({ code: "23505" });
    await addManual(OWNER, EA, 2026, null, "DE", 700_000);
    await expect(addManual(OWNER, EA, 2026, null, "DE", 1)).rejects.toMatchObject({ code: "23505" });
  });

  it("importes negativos o por encima del máximo los rechaza la base aunque falle la validación del servidor; el cero SÍ lo admite la base (lo rechaza validateSale, no el CHECK)", async () => {
    for (const cents of [-1, 100_000_000_001]) await expect(addManual(OWNER, EA, 2025, 5, "ES", cents)).rejects.toThrow(/check|violates/);
    expect((await addManual(OWNER, EA, 2025, 6, "ES", 0)).length).toBe(1);
    await t.db.query(`delete from public.oss_sales where entity_id = $1 and year = 2025`, [EA]);
  });

  it("el cliente no puede fabricar filas de archivo ni enlazarlas a una importación", async () => {
    await expect(t.as(OWNER, "aal1", `insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents, source) values ($1, 2026, 3, 'FR', 1, 'csv_generic')`, [EA])).rejects.toThrow(/permission denied|row-level security/);
    await expect(t.as(OWNER, "aal1", `insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents, import_id) values ($1, 2026, 3, 'FR', 1, $2)`, [EA, randomUUID()])).rejects.toThrow(/permission denied|row-level security/);
  });

  it("editar: member cambia importe y país de una fila manual; el viewer no; no se cambia la empresa", async () => {
    const id = (await addManual(OWNER, EA, 2026, 4, "BE", 1_000))[0] as { id: string };
    await t.as(MEMBER, "aal1", `update public.oss_sales set net_amount_cents = 2000, destination_country = 'NL' where id = $1`, [id.id]);
    expect((await t.as(VIEWER, "aal1", `update public.oss_sales set net_amount_cents = 5 where id = $1 returning id`, [id.id])).length).toBe(0);
    await expect(t.as(OWNER, "aal1", `update public.oss_sales set entity_id = $2 where id = $1`, [id.id, EO])).rejects.toThrow(/permission denied/);
    const r = await t.one<{ c: string; d: string }>(`select net_amount_cents::text as c, destination_country as d from public.oss_sales where id = $1`, [id.id]);
    expect(r).toEqual({ c: "2000", d: "NL" });
  });

  it("borrar: member borra la suya; el viewer y otra empresa no tocan nada", async () => {
    const id = ((await addManual(OWNER, EA, 2026, 5, "AT", 10))[0] as { id: string }).id;
    expect((await t.as(VIEWER, "aal1", `delete from public.oss_sales where id = $1 returning id`, [id])).length).toBe(0);
    expect((await t.as(OUTSIDER, "aal1", `delete from public.oss_sales where id = $1 returning id`, [id])).length).toBe(0);
    expect((await t.as(MEMBER, "aal1", `delete from public.oss_sales where id = $1 returning id`, [id])).length).toBe(1);
  });
});

describe("D7: importación del CSV genérico (sales_import_commit)", () => {
  const CSV1 = "month,destination_country,net_amount\n2026-01,DE,100.50\n2026-01,DE,20\n2026-01,FR,10\n2026-02,IT,5\n";

  it("solo el servidor puede llamarla: ni el cliente autenticado ni el anónimo", async () => {
    const p = await csvPayload(CSV1);
    for (const who of [OWNER, null]) {
      await expect(t.as(who, "aal1", `select * from public.sales_import_commit($1, $2, 'csv_generic', 'x', $3, 1, '{2026-01}', 1, 1, '{}'::jsonb, '[]'::jsonb)`, [EA, OWNER, p.fileSha256])).rejects.toThrow(/permission denied|not allowed|service/i);
    }
  });

  it("con límites activos, Gratis recibe plan_limit:csv_generico y no se escribe nada; Control importa", async () => {
    await setEnforce(true);
    try {
      const p = await csvPayload(CSV1);
      await expect(commit(EA, OWNER, p)).rejects.toThrow(/plan_limit:csv_generico/);
      expect((await t.one<{ n: number }>(`select count(*)::int as n from public.sales_imports where entity_id = $1`, [EA])).n).toBe(0);
      await subscribe(OWNER, "control");
      const r = await commit(EA, OWNER, p);
      expect(r[0].outcome).toBe("created");
    } finally {
      await setEnforce(false);
    }
  });

  it("las filas importadas suman por mes y país, llevan el origen y la importación, y conviven con lo manual del mismo mes", async () => {
    const all = (await rows(EA)).rows;
    const csv = all.filter((r) => r.source === "csv_generic").map((r) => `${r.year}-${r.month}-${r.destination_country}-${r.net_amount_cents}`);
    expect(csv).toEqual(["2026-1-DE-12050", "2026-1-FR-1000", "2026-2-IT-500"]);
    expect(all.filter((r) => r.source === "csv_generic").every((r) => r.import_id)).toBe(true);
    expect(all.find((r) => r.source === "manual" && r.month === 1 && r.destination_country === "FR")).toBeTruthy();
  });

  it("el mismo archivo otra vez es «duplicate»: ni filas nuevas, ni importación nueva, ni cupo gastado en usage_counters; cualquier miembro con escritura (no el viewer)", async () => {
    const p = await csvPayload(CSV1);
    const before = (await rows(EA)).rows.length;
    const importsBefore = (await t.one<{ n: number }>(`select count(*)::int as n from public.sales_imports where entity_id = $1`, [EA])).n;
    const spentBefore = await importsSpent(OWNER);
    // No es vacuo: las importaciones anteriores de este bloque sí gastaron cupo, y es el del propietario de facturación, no el de quien sube.
    expect(spentBefore).toBeGreaterThanOrEqual(1);
    const r = await commit(EA, MEMBER, p);
    expect(r[0].outcome).toBe("duplicate");
    expect((await rows(EA)).rows.length).toBe(before);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.sales_imports where entity_id = $1`, [EA])).n).toBe(importsBefore);
    expect(await importsSpent(OWNER)).toBe(spentBefore);
    expect(await importsSpent(MEMBER)).toBe(0);
    await expect(commit(EA, VIEWER, p)).rejects.toThrow(/permission denied/);
    await expect(commit(EO, OWNER, p)).rejects.toThrow(/permission denied/);
  });

  it("un archivo corregido de los mismos meses sustituye lo importado de esos meses (no lo manual) y marca la anterior como sustituida", async () => {
    const p = await csvPayload("month,destination_country,net_amount\n2026-01,DE,300\n2026-02,IT,5\n");
    const manualBefore = (await rows(EA)).rows.filter((r) => r.source === "manual").length;
    const r = await commit(EA, OWNER, p);
    expect(r[0].outcome).toBe("created");
    const all = (await rows(EA)).rows;
    expect(all.filter((x) => x.source === "csv_generic").map((x) => `${x.month}-${x.destination_country}-${x.net_amount_cents}`)).toEqual(["1-DE-30000", "2-IT-500"]);
    expect(all.filter((x) => x.source === "manual").length).toBe(manualBefore);
    const st = await t.db.query<{ status: string }>(`select status from public.sales_imports where entity_id = $1 order by created_at, id`, [EA]);
    expect(st.rows.map((x) => x.status).sort()).toEqual(["completed", "superseded"]);
  });

  it("el lector descarta y cuenta el destino igual al país de establecimiento y las ventas B2B: el payload que llega a la base solo lleva el resto", async () => {
    const r = await readGenericSales("month,destination_country,net_amount,customer_type\n2026-03,DE,100,B2C\n2026-03,FR,100,B2B\n2026-03,IT,50,B2C\n", { ownCountry: "DE" });
    expect(r).toMatchObject({ ok: true, rowsUsed: 1, skipped: { own_country: 1, b2b_excluded: 1 } });
    const p = toCommitPayload(r as never);
    expect(p.ok && p.payload.rows.map((x) => x.destination_country)).toEqual(["IT"]);
  });

  it("el cliente no borra filas de archivo (solo sus filas manuales), pero sí la importación, que arrastra sus filas", async () => {
    const csvRow = (await rows(EA)).rows.find((r) => r.source === "csv_generic")!;
    expect((await t.as(OWNER, "aal1", `delete from public.oss_sales where id = $1 returning id`, [csvRow.id])).length).toBe(0);
    expect((await t.as(VIEWER, "aal1", `delete from public.sales_imports where id = $1 returning id`, [csvRow.import_id])).length).toBe(0);
    expect((await t.as(OUTSIDER, "aal1", `delete from public.sales_imports where id = $1 returning id`, [csvRow.import_id])).length).toBe(0);
    expect((await t.as(MEMBER, "aal1", `delete from public.sales_imports where id = $1 returning id`, [csvRow.import_id])).length).toBe(1);
    expect((await rows(EA)).rows.filter((r) => r.import_id === csvRow.import_id)).toEqual([]);
  });

  it("topes de la función: sin meses, meses repetidos o fuera de rango, fila fuera de los meses, otra fuente", async () => {
    const base = await csvPayload("month,destination_country,net_amount\n2026-06,DE,1\n");
    const call = (over: Partial<typeof base>, sha: string) => commit(EA, OWNER, { ...base, ...over, fileSha256: sha.padEnd(64, "0") });
    await expect(call({ periods: [] }, "a1")).rejects.toThrow(/sales_import_invalid_periods/);
    await expect(call({ periods: ["2026-06", "2026-06"] }, "a2")).rejects.toThrow(/sales_import_invalid_periods/);
    await expect(call({ periods: ["2026-13"] }, "a3")).rejects.toThrow(/sales_import_invalid_periods/);
    await expect(call({ periods: ["2026-07"] }, "a4")).rejects.toThrow(/sales_import_row_outside_periods/);
    await expect(call({ source: "amazon_vtr" as never }, "a5")).rejects.toThrow(/sales_import_source_not_supported/);
  });
});
