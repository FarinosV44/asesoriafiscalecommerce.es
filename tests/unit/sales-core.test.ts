import { describe, expect, it } from "vitest";
import { EMPTY_SALE_INPUT, type SaleRow } from "@/lib/app/sales-input";
import type { EntityRole } from "@/server/app/entity-core";
import { classifySaleError, deleteImportCore, deleteSaleCore, saveSaleCore, type SalesDeps } from "@/server/sales/core";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SALE = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

const values = (over: Partial<typeof EMPTY_SALE_INPUT> = {}) => ({ year: "2026", month: "3", country: "DE", amount: "1250.50", ...over });

function deps(over: Partial<SalesDeps> & { roles?: Record<string, EntityRole>; country?: string | null; lang?: "en" | "es" } = {}) {
  const calls = {
    insert: [] as Array<{ entityId: string; row: SaleRow }>,
    update: [] as Array<{ entityId: string; id: string; row: SaleRow }>,
    remove: [] as Array<{ entityId: string; id: string }>,
    removeImport: [] as Array<{ entityId: string; id: string }>,
  };
  const roles: Record<string, EntityRole> = over.roles ?? { [A]: "member" };
  const d: SalesDeps = {
    lang: over.lang ?? "en",
    signedIn: true,
    allow: () => true,
    accessOf: async (id) => (roles[id] ? { role: roles[id], country: over.country === undefined ? "ES" : over.country } : null),
    today: () => "2026-12-06",
    insert: async (entityId, row) => (calls.insert.push({ entityId, row }), { error: null }),
    update: async (entityId, id, row) => (calls.update.push({ entityId, id, row }), { error: null, data: [{ id }] }),
    remove: async (entityId, id) => (calls.remove.push({ entityId, id }), { error: null, data: [{ id }] }),
    removeImport: async (entityId, id) => (calls.removeImport.push({ entityId, id }), { error: null, data: [{ id }] }),
    ...over,
  };
  return { d, calls };
}

describe("saveSaleCore: autorización", () => {
  it("sin sesión, sobre el límite o con una empresa que no es suya no escribe nada", async () => {
    const a = deps({ signedIn: false });
    expect(await saveSaleCore(a.d, { entityId: A, values: values() })).toMatchObject({ ok: false, code: "sign_in" });
    const b = deps({ allow: () => false });
    expect(await saveSaleCore(b.d, { entityId: A, values: values() })).toMatchObject({ ok: false, code: "too_many" });
    const c = deps();
    for (const entityId of [B, "no-uuid", undefined, null, 5]) expect(await saveSaleCore(c.d, { entityId, values: values() })).toMatchObject({ ok: false, code: "not_found" });
    for (const x of [a, b, c]) expect(x.calls.insert).toEqual([]);
  });

  it("no lee las pertenencias si no hay sesión o si se ha superado el límite (el limitador va primero)", async () => {
    let reads = 0;
    const a = deps({ signedIn: false, accessOf: async () => (reads++, null) });
    await saveSaleCore(a.d, { entityId: A, values: values() });
    const b = deps({ allow: () => false, accessOf: async () => (reads++, null) });
    await saveSaleCore(b.d, { entityId: A, values: values() });
    expect(reads).toBe(0);
  });

  it("viewer solo lee: no crea, no edita, no borra ventas ni importaciones", async () => {
    const { d, calls } = deps({ roles: { [A]: "viewer" } });
    expect(await saveSaleCore(d, { entityId: A, values: values() })).toMatchObject({ ok: false, code: "forbidden" });
    expect(await saveSaleCore(d, { entityId: A, id: SALE, values: values() })).toMatchObject({ ok: false, code: "forbidden" });
    expect(await deleteSaleCore(d, { entityId: A, id: SALE })).toMatchObject({ ok: false, code: "forbidden" });
    expect(await deleteImportCore(d, { entityId: A, id: SALE })).toMatchObject({ ok: false, code: "forbidden" });
    expect(calls).toEqual({ insert: [], update: [], remove: [], removeImport: [] });
  });

  it.each(["member", "admin", "owner"] as const)("%s puede crear, editar y borrar", async (role) => {
    const { d, calls } = deps({ roles: { [A]: role } });
    expect(await saveSaleCore(d, { entityId: A, values: values() })).toEqual({ ok: true });
    expect(await saveSaleCore(d, { entityId: A, id: SALE, values: values({ month: "annual" }) })).toEqual({ ok: true });
    expect(await deleteSaleCore(d, { entityId: A, id: SALE })).toEqual({ ok: true });
    expect(await deleteImportCore(d, { entityId: A, id: SALE })).toEqual({ ok: true });
    expect(calls.insert).toEqual([{ entityId: A, row: { year: 2026, month: 3, destination_country: "DE", net_amount_cents: 125050 } }]);
    expect(calls.update).toEqual([{ entityId: A, id: SALE, row: { year: 2026, month: null, destination_country: "DE", net_amount_cents: 125050 } }]);
    expect(calls.remove).toEqual([{ entityId: A, id: SALE }]);
    expect(calls.removeImport).toEqual([{ entityId: A, id: SALE }]);
  });
});

describe("saveSaleCore: validación en el servidor", () => {
  it("repite la validación con el país de ESA empresa y el día de hoy del servidor", async () => {
    const own = deps({ country: "DE" });
    expect(await saveSaleCore(own.d, { entityId: A, values: values({ country: "DE" }) })).toMatchObject({ ok: false, code: "invalid", field: "country" });
    const future = deps();
    expect(await saveSaleCore({ ...future.d, today: () => "2026-02-01" }, { entityId: A, values: values({ month: "3" }) })).toMatchObject({ ok: false, code: "invalid", field: "month" });
    for (const x of [own, future]) expect(x.calls.insert).toEqual([]);
  });

  it("solo escribe las cuatro columnas permitidas: ni empresa, ni origen, ni importación del navegador", async () => {
    const { d, calls } = deps();
    await saveSaleCore(d, { entityId: A, values: { ...values(), entity_id: B, source: "csv_generic", import_id: SALE, id: SALE, created_by: "x" } });
    expect(Object.keys(calls.insert[0].row).sort()).toEqual(["destination_country", "month", "net_amount_cents", "year"]);
    expect(calls.insert[0].entityId).toBe(A);
  });

  it("los mensajes salen en el idioma pedido", async () => {
    const es = deps({ lang: "es" });
    const r = await saveSaleCore(es.d, { entityId: A, values: values({ amount: "" }) });
    expect(r).toMatchObject({ ok: false, field: "amount", message: "Escribe las ventas netas." });
  });

  it("un id de edición mal formado es «no encontrado» y no inserta", async () => {
    const { d, calls } = deps();
    expect(await saveSaleCore(d, { entityId: A, id: "no-uuid", values: values() })).toMatchObject({ ok: false, code: "not_found" });
    expect(calls.insert).toEqual([]);
    expect(calls.update).toEqual([]);
  });
});

describe("saveSaleCore y borrados: resultado de la base de datos", () => {
  it("duplicado, tope y RLS se traducen; el texto de la base no sale", async () => {
    const dup = deps({ insert: async () => ({ error: { code: "23505", message: 'duplicate key value violates unique constraint "oss_sales_unique" (entity_id)=(aaaa)' } }) });
    const r = await saveSaleCore(dup.d, { entityId: A, values: values() });
    expect(r).toMatchObject({ ok: false, code: "duplicate", field: "country" });
    expect(JSON.stringify(r)).not.toContain("oss_sales_unique");
    const cap = deps({ insert: async () => ({ error: { code: "P0001", message: "hard_limit:oss_sales:5000" } }) });
    expect(await saveSaleCore(cap.d, { entityId: A, values: values() })).toMatchObject({ ok: false, code: "limit" });
    const rls = deps({ insert: async () => ({ error: { code: "42501", message: 'new row violates row-level security policy for table "oss_sales"' } }) });
    expect(await saveSaleCore(rls.d, { entityId: A, values: values() })).toMatchObject({ ok: false, code: "forbidden" });
    const other = deps({ insert: async () => ({ error: { code: "XX000", message: "algo interno con datos" } }) });
    const o = await saveSaleCore(other.d, { entityId: A, values: values() });
    expect(o).toMatchObject({ ok: false, code: "failed" });
    expect(JSON.stringify(o)).not.toContain("interno");
    const boom = deps({ insert: async () => { throw new Error("red"); } });
    expect(await saveSaleCore(boom.d, { entityId: A, values: values() })).toMatchObject({ ok: false, code: "failed" });
  });

  it("un UPDATE o DELETE que no toca ninguna fila (importada, ajena o ya borrada) es «no encontrado»", async () => {
    const none = deps({ update: async () => ({ error: null, data: [] }), remove: async () => ({ error: null, data: [] }), removeImport: async () => ({ error: null, data: null }) });
    expect(await saveSaleCore(none.d, { entityId: A, id: SALE, values: values() })).toMatchObject({ ok: false, code: "not_found" });
    expect(await deleteSaleCore(none.d, { entityId: A, id: SALE })).toMatchObject({ ok: false, code: "not_found" });
    expect(await deleteImportCore(none.d, { entityId: A, id: SALE })).toMatchObject({ ok: false, code: "not_found" });
    expect(await deleteSaleCore(none.d, { entityId: A, id: "no-uuid" })).toMatchObject({ ok: false, code: "not_found" });
  });

  it("classifySaleError", () => {
    expect(classifySaleError({ code: "23505" })).toBe("duplicate");
    expect(classifySaleError({ message: "violates unique constraint oss_sales_unique" })).toBe("duplicate");
    expect(classifySaleError({ message: "hard_limit:oss_sales" })).toBe("limit");
    expect(classifySaleError({ code: "42501" })).toBe("denied");
    expect(classifySaleError({ message: "terms_not_accepted" })).toBe("denied");
    expect(classifySaleError(null)).toBe("other");
    expect(classifySaleError("x")).toBe("other");
  });
});
