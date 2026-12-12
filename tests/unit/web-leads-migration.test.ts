/**
 * supabase/migrations/20261207220000_web_leads.sql (D-087) sobre PGlite: solicitudes web en Supabase.
 *  - Tabla `web_leads`: referencia con formato ECC-AAAAMMDD-XXXXXX, estados de leadStatuses, payload y aviso objetos JSON.
 *  - RLS activada y SIN políticas; anon y authenticated sin ningún privilegio (ni siquiera leer); service_role lee y escribe.
 *  - `web_leads_purge()`: SECURITY DEFINER, search_path vacío, solo service_role; 12 meses, salvo lo ganado (y salvo el aviso de apertura).
 *  - `updated_at` lo mantiene el disparador.
 *  - Reversión: quita la función y la tabla; la migración se puede volver a aplicar.
 */
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { leadStatuses } from "@/lib/leads/store";
import { createTestDb, migrationFiles, migrationsDir, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

// El almacén solo se importa por la lista de estados: sin cliente de Supabase (y «server-only» lo resuelve el alias de vitest.config.ts).
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => null }));

const MIGRATION = "20261207220000_web_leads";
const USER = "c1000000-0000-4000-8000-000000000001";
let t: TestDb;


const insert = (ref: string, over: { status?: string; received?: string; funnel?: string } = {}) =>
  t.asService(
    `insert into public.web_leads (reference, received_at, status, payload) values ($1, coalesce($2::timestamptz, now()), coalesce($3, 'nuevo'), jsonb_build_object('funnel', $4::text, 'name', 'Prueba'))`,
    [ref, over.received ?? null, over.status ?? null, over.funnel ?? "quick"],
  );
const exists = async (ref: string) => (await t.one<{ n: number }>(`select count(*)::int as n from public.web_leads where reference = $1`, [ref])).n === 1;

beforeAll(async () => {
  t = await createTestDb();
  await t.users(USER);
}, 60_000);

describe("estructura", () => {
  it("la migración va después de lo último aplicado y tiene su reversión", () => {
    const names = migrationFiles().map((f) => path.basename(f));
    expect(names).toContain(`${MIGRATION}.sql`);
    expect(MIGRATION > "20261207210000").toBe(true);
    // Era la última al escribirse; después han llegado otras (ofertas, seguimiento de altas, VIES), que no la tocan.
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop table if exists public\.web_leads/);
  });

  it("RLS activada y sin ninguna política", async () => {
    const r = await t.one<{ rls: boolean; policies: number }>(
      `select c.relrowsecurity as rls, (select count(*)::int from pg_policies p where p.schemaname = 'public' and p.tablename = 'web_leads') as policies from pg_class c where c.oid = 'public.web_leads'::regclass`,
    );
    expect(r).toEqual({ rls: true, policies: 0 });
  });

  it("anon, authenticated y PUBLIC sin privilegios sobre la tabla; service_role con select, insert, update y delete", async () => {
    for (const role of ["anon", "authenticated", "public"]) {
      const g = await t.one<Record<string, boolean>>(
        `select has_table_privilege($1, 'public.web_leads', 'select') as s, has_table_privilege($1, 'public.web_leads', 'insert') as i, has_table_privilege($1, 'public.web_leads', 'update') as u, has_table_privilege($1, 'public.web_leads', 'delete') as d, has_table_privilege($1, 'public.web_leads', 'truncate') as t, has_table_privilege($1, 'public.web_leads', 'references') as r`,
        [role],
      );
      expect(g, role).toEqual({ s: false, i: false, u: false, d: false, t: false, r: false });
    }
    const g = await t.one<Record<string, boolean>>(
      `select has_table_privilege('service_role', 'public.web_leads', 'select') as s, has_table_privilege('service_role', 'public.web_leads', 'insert') as i, has_table_privilege('service_role', 'public.web_leads', 'update') as u, has_table_privilege('service_role', 'public.web_leads', 'delete') as d`,
    );
    expect(g).toEqual({ s: true, i: true, u: true, d: true });
  });

  it("la función de purga: SECURITY DEFINER, search_path vacío, solo service_role", async () => {
    const r = await t.one<{ def: boolean; cfg: string[] | null; anon: boolean; auth: boolean; pub: boolean; svc: boolean }>(
      `select p.prosecdef as def, p.proconfig as cfg,
              has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as auth,
              has_function_privilege('public', p.oid, 'execute') as pub, has_function_privilege('service_role', p.oid, 'execute') as svc
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'web_leads_purge'`,
    );
    expect(r.def).toBe(true);
    expect((r.cfg ?? []).join(","), "search_path").toMatch(/search_path=""/);
    expect([r.anon, r.auth, r.pub, r.svc]).toEqual([false, false, false, true]);
  });

  it("los estados de la tabla son exactamente los del almacén", async () => {
    const r = await t.one<{ def: string }>(`select pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'public.web_leads'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%status%'`);
    const found = [...r.def.matchAll(/'([a-z]+)'::text/g)].map((m) => m[1]).sort();
    expect(found).toEqual([...leadStatuses].sort());
  });
});

describe("restricciones", () => {
  it("la referencia debe ser ECC-AAAAMMDD-XXXXXX (hexadecimal en mayúsculas)", async () => {
    await insert("ECC-20261207-0A1B2C");
    for (const bad of ["ECC-20261207-0a1b2c", "ECC-2026120-0A1B2C", "ECC-20261207-0A1B2G", "ecc-20261207-0A1B2C", "ECC-20261207-0A1B2C\n", "../../etc/passwd", ""]) {
      await expect(insert(bad), JSON.stringify(bad)).rejects.toThrow(/check constraint|violates/i);
    }
  });

  it("la clave es la referencia: no se admite repetirla", async () => {
    await expect(insert("ECC-20261207-0A1B2C")).rejects.toThrow(/duplicate key|unique/i);
  });

  it("estado válido, payload y aviso objetos JSON", async () => {
    await expect(insert("ECC-20261207-0A1B2D", { status: "inventado" })).rejects.toThrow(/check constraint|violates/i);
    for (const bad of [`'[]'::jsonb`, `'"texto"'::jsonb`, `'null'::jsonb`]) {
      await expect(t.asService(`insert into public.web_leads (reference, received_at, payload) values ('ECC-20261207-0A1B2E', now(), ${bad})`)).rejects.toThrow(/check constraint|violates|null value/i);
    }
    await expect(t.asService(`insert into public.web_leads (reference, received_at, payload, notification) values ('ECC-20261207-0A1B2E', now(), '{}', '[]')`)).rejects.toThrow(/check constraint|violates/i);
    await expect(t.asService(`insert into public.web_leads (reference, received_at, payload) values ('ECC-20261207-0A1B2E', now(), $1::jsonb)`, [JSON.stringify({ x: "a".repeat(70_000) })])).rejects.toThrow(/check constraint|violates/i);
  });

  it("valores por defecto: estado «nuevo» y avisos pendientes", async () => {
    const r = await t.one<{ status: string; notification: unknown }>(`select status, notification from public.web_leads where reference = 'ECC-20261207-0A1B2C'`);
    expect(r).toEqual({ status: "nuevo", notification: { team: "pendiente", client: "pendiente" } });
  });

  it("updated_at lo mantiene el disparador al cambiar el estado", async () => {
    await t.db.query(`update public.web_leads set updated_at = now() - interval '1 day' where reference = 'ECC-20261207-0A1B2C'`);
    await t.asService(`update public.web_leads set status = 'contactado' where reference = 'ECC-20261207-0A1B2C'`);
    const r = await t.one<{ fresh: boolean }>(`select updated_at > now() - interval '1 minute' as fresh from public.web_leads where reference = 'ECC-20261207-0A1B2C'`);
    expect(r.fresh).toBe(true);
  });
});

describe("aislamiento: solo service_role", () => {
  it("anon y authenticated (aal1 y aal2) no leen, no escriben ni borran", async () => {
    for (const who of [null, USER]) for (const aal of ["aal1", "aal2"] as const) {
      const label = `${who ?? "anon"} ${aal}`;
      await expect(t.as(who, aal, `select * from public.web_leads`), label).rejects.toThrow(/permission denied/);
      await expect(t.as(who, aal, `insert into public.web_leads (reference, received_at, payload) values ('ECC-20261207-0A1B2F', now(), '{}')`), label).rejects.toThrow(/permission denied/);
      await expect(t.as(who, aal, `update public.web_leads set status = 'ganado'`), label).rejects.toThrow(/permission denied/);
      await expect(t.as(who, aal, `delete from public.web_leads`), label).rejects.toThrow(/permission denied/);
    }
  });

  it("service_role lee y escribe", async () => {
    const rows = await t.asService<{ reference: string }>(`select reference from public.web_leads`);
    expect(rows.map((r) => r.reference)).toContain("ECC-20261207-0A1B2C");
  });

  it("aunque se concediera el privilegio a authenticated, la RLS sin políticas devolvería cero filas", async () => {
    await t.db.exec(`grant select on public.web_leads to authenticated`);
    try {
      expect(await t.as(USER, "aal2", `select * from public.web_leads`)).toEqual([]);
    } finally {
      await t.db.exec(`revoke select on public.web_leads from authenticated`);
    }
  });

  it("anon, authenticated y un JWT sin rol de servicio no ejecutan la purga", async () => {
    for (const aal of ["aal1", "aal2"] as const) await expect(t.as(USER, aal, `select public.web_leads_purge()`)).rejects.toThrow(/permission denied/);
    await expect(t.as(null, "aal1", `select public.web_leads_purge()`)).rejects.toThrow(/permission denied/);
    await expect(t.db.query(`select public.web_leads_purge()`)).rejects.toThrow(/permission denied/);
  });
});

describe("web_leads_purge", () => {
  it("borra lo de más de 12 meses salvo lo ganado, y el aviso de apertura aunque esté ganado; devuelve cuántas", async () => {
    await t.db.query(`delete from public.web_leads`);
    await insert("ECC-20250101-000001", { received: "2025-01-01T00:00:00Z" }); // caduca
    await insert("ECC-20250101-000002", { received: "2025-01-01T00:00:00Z", status: "perdido" }); // caduca
    await insert("ECC-20250101-000003", { received: "2025-01-01T00:00:00Z", status: "ganado" }); // se conserva (encargo)
    await insert("ECC-20250101-000004", { received: "2025-01-01T00:00:00Z", status: "ganado", funnel: "notify" }); // caduca
    await insert("ECC-20250101-000005", { received: "2025-01-01T00:00:00Z", funnel: "notify" }); // caduca
    await t.db.query(`insert into public.web_leads (reference, received_at, payload) values ('ECC-20261201-000006', now() - interval '11 months', '{"funnel":"quick"}')`); // reciente
    await t.db.query(`insert into public.web_leads (reference, received_at, payload) values ('ECC-20261201-000007', now(), '{"funnel":"quick"}')`);
    const r = await t.asService<{ n: number }>(`select public.web_leads_purge() as n`);
    expect(r[0]!.n).toBe(4);
    const left = (await t.db.query<{ reference: string }>(`select reference from public.web_leads order by 1`)).rows.map((x) => x.reference);
    expect(left).toEqual(["ECC-20250101-000003", "ECC-20261201-000006", "ECC-20261201-000007"]);
    expect(await exists("ECC-20250101-000003")).toBe(true);
  });

  it("es idempotente: una segunda ejecución no borra nada más", async () => {
    const r = await t.asService<{ n: number }>(`select public.web_leads_purge() as n`);
    expect(r[0]!.n).toBe(0);
  });
});

describe("reversión", () => {
  it("quita la función y la tabla, y la migración se puede volver a aplicar", async () => {
    await t.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    const gone = await t.one<{ tbl: string | null; fn: string | null }>(`select to_regclass('public.web_leads')::text as tbl, to_regprocedure('public.web_leads_purge()')::text as fn`);
    expect(gone).toEqual({ tbl: null, fn: null });
    await t.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))); // idempotente
    await t.db.exec(readSql(path.join(migrationsDir, `${MIGRATION}.sql`)));
    await t.db.exec(readSql(path.join(migrationsDir, `${MIGRATION}.sql`))); // y la migración, también
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.web_leads`)).n).toBe(0);
  });
});
