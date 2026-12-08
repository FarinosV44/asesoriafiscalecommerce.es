/**
 * OFFERS D-089: 20261208120000_offers_suplidos_discounts.sql sobre PGlite con todas las anteriores.
 *  - Partidas con tipo: honorario (por defecto), suplido (informativo, fuera del importe) y descuento (de paquete o precio de entrada).
 *  - El importe cobrado es honorarios menos el descuento de paquete; los suplidos y el precio de entrada nunca entran.
 *  - El descuento se liga a la periodicidad con una restricción; las reglas de partidas valen también para quien escriba directo.
 *  - La huella/inmutabilidad y la anonimización cubren los tipos; admin_offer_send devuelve las partidas.
 *  - Reversión: se niega si hay partidas con tipo; si no, restaura las funciones anteriores; idempotente.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { generateLinkToken } from "@/lib/security/link-token";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261208120000_offers_suplidos_discounts";
const ADMIN = "d5000000-0000-4000-8000-000000000001";
const CLIENT = "d5000000-0000-4000-8000-000000000002";

const fee = (cents: number, description = "Honorario") => ({ description, quantity: 1, unit_amount_cents: cents });
const suplido = (cents: number, description = "Certificado de la FNMT") => ({ description, quantity: 1, unit_amount_cents: cents, kind: "suplido" });
const discount = (cents: number, periods?: number) => ({ description: "Descuento", quantity: 1, unit_amount_cents: cents, kind: "discount", ...(periods === undefined ? {} : { periods }) });

let t: TestDb;
const svc = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => t.asService<T>(sql, params);
const create = async (items: unknown[], interval = "one_off") =>
  (await svc<{ r: { id: string } }>(`select public.admin_offer_create($1, 'admin@ecc.test', $2::jsonb) as r`, [ADMIN, JSON.stringify({ recipient_email: "ana@acme.test", title: "Oferta", items, billing_interval: interval })]))[0]!.r.id;
const amountOf = async (id: string) => Number((await t.db.query<{ a: number }>(`select amount_cents as a from public.offers where id = $1`, [id])).rows[0]!.a);
const send = async (id: string) => {
  const tok = generateLinkToken();
  const r = (await svc<{ r: Record<string, unknown> }>(`select public.admin_offer_send($1, 'admin@ecc.test', $2, $3, 'v1') as r`, [ADMIN, id, tok.hash]))[0]!.r;
  return { r, hash: tok.hash };
};

beforeAll(async () => {
  t = await createTestDb();
  for (const [id, email] of [[ADMIN, "admin@ecc.test"], [CLIENT, "ana@acme.test"]] as const)
    await t.db.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin')`, [ADMIN]);
  await t.db.query(`update public.profiles set privacy_accepted_at = now()`);
}, 120_000);

describe("la migración", () => {
  it("existe, va después de la de O2 y tiene su reversión", () => {
    const names = migrationFiles().map((f) => path.basename(f, ".sql"));
    expect(names).toContain(MIGRATION);
    for (const before of ["20261206110000_offers", "20261206167000_offers_o2"]) expect(names.indexOf(MIGRATION)).toBeGreaterThan(names.indexOf(before));
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/rollback_blocked/);
  });
});

describe("importe cobrado: honorarios menos descuento de paquete, sin suplidos", () => {
  it("las partidas sin tipo de siempre siguen valiendo y suman todas", async () => {
    const id = await create([fee(90_000), { description: "Declaración", quantity: 4, unit_amount_cents: 15_000 }]);
    expect(await amountOf(id)).toBe(150_000);
  });
  it("un suplido NO suma al importe ni lleva descuento", async () => {
    const id = await create([fee(100_000), suplido(15_000), { ...suplido(2_500, "Tasa"), quantity: 2 }]);
    expect(await amountOf(id)).toBe(100_000);
  });
  it("un descuento de paquete resta de los honorarios (y solo de ellos)", async () => {
    const id = await create([fee(100_000), fee(50_000), suplido(30_000), discount(15_000)]);
    expect(await amountOf(id)).toBe(135_000);
  });
  it("el precio de entrada (con periodos) no cambia el importe de la cuota normal", async () => {
    const id = await create([fee(12_000), discount(5_000, 3)], "month");
    expect(await amountOf(id)).toBe(12_000);
    const q = await create([fee(36_000), discount(10_000, 4)], "quarter");
    expect(await amountOf(q)).toBe(36_000);
  });
  it("al editar el borrador el importe se recalcula con las reglas nuevas", async () => {
    const id = await create([fee(100_000)]);
    await svc(`select public.admin_offer_update($1, 'admin@ecc.test', $2, $3::jsonb)`, [ADMIN, id, JSON.stringify({ items: [fee(100_000), suplido(9_000), discount(10_000)] })]);
    expect(await amountOf(id)).toBe(90_000);
  });
});

describe("reglas de las partidas (valen también para quien escriba directo)", () => {
  const rejects = (items: unknown[], interval = "one_off") => expect(create(items, interval)).rejects.toThrow();
  it("sin honorarios, dos descuentos, descuento igual o mayor que los honorarios", async () => {
    await rejects([suplido(5_000)]);
    await rejects([fee(100_000), discount(1_000), discount(2_000)]);
    await rejects([fee(100_000), discount(100_000)]);
    await rejects([fee(100_000), suplido(900_000), discount(200_000)]); // los suplidos no cuentan como base
  });
  it("tipo desconocido o nulo, periods fuera de un descuento o fuera de 1 a 12, descuento de cantidad distinta de 1, claves extra", async () => {
    await rejects([{ ...fee(100), kind: "otro" }]);
    await rejects([{ ...fee(100), kind: null }]);
    await rejects([{ ...fee(100_000), periods: 2 }], "month");
    await rejects([fee(100_000), discount(10, 0)], "month");
    await rejects([fee(100_000), discount(10, 13)], "month");
    await rejects([fee(100_000), { ...discount(10), quantity: 2 }]);
    await rejects([{ ...fee(100), extra: 1 }]);
  });
  it("el descuento de paquete solo en pago único; el precio de entrada solo en cuota mensual (hasta 12) o trimestral (hasta 4)", async () => {
    await expect(create([fee(100_000), discount(10_000)], "month")).rejects.toThrow(/offers_items_fit_interval/);
    await expect(create([fee(100_000), discount(10_000, 3)], "one_off")).rejects.toThrow(/offers_items_fit_interval/);
    await expect(create([fee(100_000), discount(10_000, 3)], "year")).rejects.toThrow(/offers_items_fit_interval/);
    await expect(create([fee(100_000), discount(10_000, 5)], "quarter")).rejects.toThrow(/offers_items_fit_interval/);
    await expect(create([fee(100_000), discount(10_000, 13)], "month")).rejects.toThrow();
    await expect(create([fee(100_000), discount(10_000, 12)], "month")).resolves.toBeTruthy();
    await expect(create([fee(100_000), discount(10_000, 4)], "quarter")).resolves.toBeTruthy();
  });
  it("los honorarios BRUTOS (antes del descuento) también caben en el tope de una oferta", async () => {
    await expect(create([fee(99_999_999), fee(99_999_999), discount(99_999_999)])).rejects.toThrow();
    await expect(create([fee(100_000_001)])).rejects.toThrow();
    await expect(create([fee(99_999_999), fee(1), discount(5)])).resolves.toBeTruthy();
  });
  it("cambiar la periodicidad de un borrador con descuento de paquete a una cuota se rechaza", async () => {
    const id = await create([fee(100_000), discount(10_000)]);
    await expect(svc(`select public.admin_offer_update($1, 'admin@ecc.test', $2, $3::jsonb)`, [ADMIN, id, JSON.stringify({ billing_interval: "month" })])).rejects.toThrow(/offers_items_fit_interval/);
  });
  it("el importe guardado debe ser el cálculo de la base: no se puede colar un suplido en el total", async () => {
    const id = await create([fee(100_000), suplido(15_000)]);
    await expect(t.db.query(`update public.offers set amount_cents = 115000 where id = $1`, [id])).rejects.toThrow(/offer_amount_mismatch/);
  });
});

describe("congelado al enviar, lectura pública y anonimización", () => {
  it("admin_offer_send devuelve las partidas con sus tipos (el correo se arma con ellas) y el importe sin suplidos", async () => {
    const id = await create([fee(100_000), suplido(15_000), discount(10_000)]);
    const { r } = await send(id);
    expect(r).toMatchObject({ amount_cents: 90_000, billing_interval: "one_off" });
    expect(r.items).toEqual([fee(100_000), suplido(15_000), discount(10_000)]);
  });
  it("no se envía una oferta con huecos {{nombre}} sin rellenar (condiciones, título o partidas); rellenados, sí", async () => {
    const withConditions = async (conditions: string) => {
      const id = await create([fee(100_000)]);
      await svc(`select public.admin_offer_update($1, 'admin@ecc.test', $2, $3::jsonb)`, [ADMIN, id, JSON.stringify({ conditions })]);
      return id;
    };
    const bad = await withConditions("Hola {{client_name}}");
    await expect(send(bad)).rejects.toMatchObject({ message: expect.stringMatching(/offer_invalid_data/), hint: "placeholders" });
    const badItem = await create([fee(100_000, "Alta en {{pais}}")]);
    await expect(send(badItem)).rejects.toThrow(/offer_invalid_data/);
    const ok = await withConditions("Hola Ana, {a la firma}");
    await expect(send(ok)).resolves.toBeTruthy();
  });
  it("tras enviar, ni las partidas ni el importe cambian (la huella los cubre), ni siquiera escribiendo directo", async () => {
    const id = await create([fee(100_000), suplido(15_000)]);
    await send(id);
    await expect(svc(`select public.admin_offer_update($1, 'admin@ecc.test', $2, $3::jsonb)`, [ADMIN, id, JSON.stringify({ items: [fee(100_000)] })])).rejects.toThrow(/offer_not_editable/);
    await expect(t.db.query(`update public.offers set items = $2::jsonb where id = $1`, [id, JSON.stringify([fee(100_000)])])).rejects.toThrow(/offer_immutable/);
    await expect(t.db.query(`update public.offers set items = $2::jsonb where id = $1`, [id, JSON.stringify([fee(100_000), suplido(99_000)])])).rejects.toThrow(/offer_immutable/);
  });
  it("quien tiene el enlace ve los suplidos como partidas aparte y el importe cobrado, sin más", async () => {
    const id = await create([fee(100_000), suplido(15_000), discount(10_000)]);
    const { hash } = await send(id);
    const o = (await svc<{ o: { items: unknown[]; amount_cents: number } }>(`select public.offer_lookup($1) as o`, [hash]))[0]!.o;
    expect(o.amount_cents).toBe(90_000);
    expect(o.items).toEqual([fee(100_000), suplido(15_000), discount(10_000)]);
  });
  it("anonimizar conserva tipos, periodos e importes (el total sigue cuadrando) y borra el texto", async () => {
    const id = await create([fee(12_000), suplido(1_000), discount(5_000, 3)], "month");
    await svc(`select public.admin_offer_cancel($1, 'admin@ecc.test', $2, 'prueba')`, [ADMIN, id]);
    await svc(`select public.admin_offer_anonymise($1, 'admin@ecc.test', $2)`, [ADMIN, id]);
    const row = (await t.db.query<{ items: unknown[]; amount_cents: number }>(`select items, amount_cents from public.offers where id = $1`, [id])).rows[0]!;
    expect(row.amount_cents).toBe(12_000);
    expect(row.items).toEqual([
      { description: "[erased]", quantity: 1, unit_amount_cents: 12_000 },
      { description: "[erased]", quantity: 1, unit_amount_cents: 1_000, kind: "suplido" },
      { description: "[erased]", quantity: 1, unit_amount_cents: 5_000, kind: "discount", periods: 3 },
    ]);
  });
  it("sin acceso para clientes ni anónimos: la función ampliada conserva sus privilegios", async () => {
    await expect(t.as(CLIENT, "aal2", `select public.admin_offer_send($1, 'a@b.test', $2, $3, 'v1')`, [ADMIN, "00000000-0000-4000-8000-000000000000", "a".repeat(64)])).rejects.toThrow(/permission denied/);
    await expect(t.as(null, "aal1", `select app_private.offer_items_fit_interval('[]'::jsonb, 'one_off')`)).rejects.toThrow(/permission denied/);
  });
});

describe("reversión", () => {
  it("se niega si hay partidas con tipo; sin ellas restaura las funciones anteriores y es idempotente", async () => {
    const down = readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`));
    await expect(t.db.exec(down)).rejects.toThrow(/rollback_blocked/);
    // La reversión abre su propia transacción: al fallar hay que cerrarla (en el editor SQL de Supabase se haría con ROLLBACK).
    await t.db.exec("rollback");
    // No deja nada a medias: las reglas nuevas siguen vigentes.
    expect((await t.db.query<{ ok: boolean }>(`select app_private.valid_offer_items('[{"description":"x","quantity":1,"unit_amount_cents":5,"kind":"suplido"},{"description":"y","quantity":1,"unit_amount_cents":5}]'::jsonb) as ok`)).rows[0]!.ok).toBe(true);

    await t.db.exec(`set session_replication_role = replica`);
    await t.db.exec(`delete from public.offers where exists (select 1 from jsonb_array_elements(items) e where e ? 'kind' or e ? 'periods')`);
    await t.db.exec(`reset session_replication_role`);
    await t.db.exec(down);
    await t.db.exec(down);

    const valid = async (items: unknown[]) => (await t.db.query<{ ok: boolean }>(`select app_private.valid_offer_items($1::jsonb) as ok`, [JSON.stringify(items)])).rows[0]!.ok;
    expect(await valid([fee(100)])).toBe(true);
    expect(await valid([fee(100), suplido(5)])).toBe(false);
    expect((await t.db.query(`select 1 from pg_constraint where conname = 'offers_items_fit_interval'`)).rows).toEqual([]);
    expect((await t.db.query(`select 1 from pg_proc where proname = 'offer_items_fit_interval'`)).rows).toEqual([]);
    // admin_offer_send vuelve a no devolver las partidas
    const id = await create([fee(100_000)]);
    const { r } = await send(id);
    expect(r).not.toHaveProperty("items");
    expect(r).toMatchObject({ amount_cents: 100_000 });
  }, 120_000);
});
