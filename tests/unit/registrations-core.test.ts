import { describe, expect, it, vi } from "vitest";
import { EMPTY_REGISTRATION_INPUT, type RegistrationRow } from "@/lib/app/registration-input";
import type { EntityRole } from "@/server/app/entity-core";
import { classifyRegistrationError, deleteRegistrationCore, saveRegistrationCore, type SaveRegistrationDeps } from "@/server/app/registrations-core";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const REG = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

const values = (over: Partial<typeof EMPTY_REGISTRATION_INPUT> = {}) => ({ ...EMPTY_REGISTRATION_INPUT, country: "DE", kind: "vat", ...over });

function deps(over: Partial<SaveRegistrationDeps> & { roles?: Record<string, EntityRole> } = {}) {
  const calls = { insert: [] as Array<{ entityId: string; row: RegistrationRow }>, update: [] as Array<{ entityId: string; id: string; row: RegistrationRow }>, remove: [] as Array<{ entityId: string; id: string }> };
  const roles: Record<string, EntityRole> = over.roles ?? { [A]: "member" };
  const d: SaveRegistrationDeps = {
    lang: "en",
    signedIn: true,
    allow: () => true,
    roleOf: async (id) => roles[id] ?? null,
    insert: async (entityId, row) => (calls.insert.push({ entityId, row }), { error: null }),
    update: async (entityId, id, row) => (calls.update.push({ entityId, id, row }), { error: null, data: [{ id }] }),
    remove: async (entityId, id) => (calls.remove.push({ entityId, id }), { error: null, data: [{ id }] }),
    ...over,
  };
  return { d, calls };
}

describe("saveRegistrationCore: autorización", () => {
  it("sin sesión no escribe nada", async () => {
    const { d, calls } = deps({ signedIn: false });
    expect(await saveRegistrationCore(d, { entityId: A, values: values() })).toMatchObject({ ok: false, code: "sign_in" });
    expect(calls.insert).toEqual([]);
  });

  it("sobre el límite de cambios, responde «demasiados» y no escribe", async () => {
    const { d, calls } = deps({ allow: () => false });
    expect(await saveRegistrationCore(d, { entityId: A, values: values() })).toMatchObject({ ok: false, code: "too_many" });
    expect(calls.insert).toEqual([]);
  });

  it("una empresa de la que no es miembro es «no encontrada», sin distinguirla de una inexistente", async () => {
    const { d, calls } = deps();
    expect(await saveRegistrationCore(d, { entityId: B, values: values() })).toMatchObject({ ok: false, code: "not_found" });
    expect(await saveRegistrationCore(d, { entityId: "no-uuid", values: values() })).toMatchObject({ ok: false, code: "not_found" });
    expect(await saveRegistrationCore(d, { values: values() })).toMatchObject({ ok: false, code: "not_found" });
    expect(calls.insert).toEqual([]);
  });

  it("viewer solo lee: no crea, no edita, no borra", async () => {
    const { d, calls } = deps({ roles: { [A]: "viewer" } });
    expect(await saveRegistrationCore(d, { entityId: A, values: values() })).toMatchObject({ ok: false, code: "forbidden" });
    expect(await saveRegistrationCore(d, { entityId: A, id: REG, values: values() })).toMatchObject({ ok: false, code: "forbidden" });
    expect(await deleteRegistrationCore(d, { entityId: A, id: REG })).toMatchObject({ ok: false, code: "forbidden" });
    expect(calls).toEqual({ insert: [], update: [], remove: [] });
  });

  it.each(["member", "admin", "owner"] as const)("%s puede crear, editar y borrar", async (role) => {
    const { d, calls } = deps({ roles: { [A]: role } });
    expect(await saveRegistrationCore(d, { entityId: A, values: values() })).toEqual({ ok: true });
    expect(await saveRegistrationCore(d, { entityId: A, id: REG, values: values({ identifier: "DE123456789" }) })).toEqual({ ok: true });
    expect(await deleteRegistrationCore(d, { entityId: A, id: REG })).toEqual({ ok: true });
    expect(calls.insert).toHaveLength(1);
    expect(calls.update[0]).toMatchObject({ entityId: A, id: REG });
    expect(calls.remove).toEqual([{ entityId: A, id: REG }]);
  });

  it("el id de empresa se normaliza a minúsculas antes de buscar la pertenencia", async () => {
    const { d, calls } = deps();
    expect(await saveRegistrationCore(d, { entityId: A.toUpperCase(), values: values() })).toEqual({ ok: true });
    expect(calls.insert[0]!.entityId).toBe(A);
  });

  it("un error al leer el rol es un fallo, no una autorización", async () => {
    const { d, calls } = deps({ roleOf: async () => Promise.reject(new Error("boom")) });
    expect(await saveRegistrationCore(d, { entityId: A, values: values() })).toMatchObject({ ok: false, code: "failed" });
    expect(calls.insert).toEqual([]);
  });
});

describe("saveRegistrationCore: validación en el servidor", () => {
  it("lo no válido no llega a la base de datos y señala el campo", async () => {
    const { d, calls } = deps();
    const r = await saveRegistrationCore(d, { entityId: A, values: values({ kind: "epr" }) });
    expect(r).toMatchObject({ ok: false, code: "invalid", field: "stream" });
    expect(await saveRegistrationCore(d, { entityId: A, values: values({ country: "XX" }) })).toMatchObject({ ok: false, field: "country" });
    expect(calls.insert).toEqual([]);
  });

  it("no acepta que el cliente se declare gestionado o representado por ECC aunque fuerce la acción", async () => {
    const { d, calls } = deps();
    for (const over of [{ managedBy: "ecc" }, { managedBy: "ecc_collaborator", managedByName: "X" }, { representative: "ecc" }, { representative: "ecc_collaborator", representativeName: "X" }]) {
      expect(await saveRegistrationCore(d, { entityId: A, values: values(over) })).toMatchObject({ ok: false, code: "invalid" });
    }
    expect(calls.insert).toEqual([]);
  });

  it("no deja pasar columnas fuera de la lista: solo escribe las del GRANT", async () => {
    const { d, calls } = deps();
    await saveRegistrationCore(d, { entityId: A, values: { ...values(), engagement_id: REG, entity_id: B, created_by: "x", id: REG, engagementId: REG } });
    expect(Object.keys(calls.insert[0]!.row).sort()).toEqual(
      ["country", "deregistered_on", "granted_on", "identifier", "kind", "managed_by", "managed_by_name", "not_required_reason", "notes", "representative", "representative_name", "requested_on", "status", "stream", "valid_until"].sort(),
    );
    expect(calls.insert[0]!.entityId).toBe(A);
  });

  it("el mensaje de error sale en el idioma pedido", async () => {
    const en = await saveRegistrationCore(deps().d, { entityId: A, values: values({ country: "XX" }) });
    const es = await saveRegistrationCore(deps({ lang: "es" }).d, { entityId: A, values: values({ country: "XX" }) });
    expect(en).toMatchObject({ message: "Choose a country from the list." });
    expect(es).toMatchObject({ message: "Elige un país de la lista." });
  });
});

describe("saveRegistrationCore: base de datos", () => {
  it("editar una fila que gestiona ECC (o inexistente) no toca nada: not_editable", async () => {
    const { d } = deps({ update: async () => ({ error: null, data: [] }) });
    expect(await saveRegistrationCore(d, { entityId: A, id: REG, values: values() })).toMatchObject({ ok: false, code: "not_editable" });
    const { d: d2 } = deps({ update: async () => ({ error: null, data: null }) });
    expect(await saveRegistrationCore(d2, { entityId: A, id: REG, values: values() })).toMatchObject({ ok: false, code: "not_editable" });
  });

  it("un id de registro mal formado al editar es «no encontrado» y no se convierte en alta", async () => {
    const { d, calls } = deps();
    expect(await saveRegistrationCore(d, { entityId: A, id: "no-uuid", values: values() })).toMatchObject({ ok: false, code: "not_found" });
    expect(calls.insert).toEqual([]);
    expect(calls.update).toEqual([]);
  });

  it("duplicado, tope de 200 y nombre reservado se explican; lo demás es un fallo genérico", async () => {
    const dup = deps({ insert: async () => ({ error: { code: "23505", message: 'duplicate key value violates unique constraint "reg_unique"' } }) });
    expect(await saveRegistrationCore(dup.d, { entityId: A, values: values() })).toMatchObject({ ok: false, code: "duplicate", field: "kind" });
    const cap = deps({ insert: async () => ({ error: { code: "P0001", message: "hard_limit:country_registrations" } }) });
    expect(await saveRegistrationCore(cap.d, { entityId: A, values: values() })).toMatchObject({ ok: false, code: "limit" });
    const name = deps({ insert: async () => ({ error: { code: "23514", message: 'new row violates check constraint "reg_names_not_ecc"' } }) });
    expect(await saveRegistrationCore(name.d, { entityId: A, values: values({ managedBy: "third_party", managedByName: "Acme" }) })).toMatchObject({ ok: false, code: "invalid", field: "managedByName" });
    const rls = deps({ insert: async () => ({ error: { code: "42501", message: 'new row violates row-level security policy for table "country_registrations"' } }) });
    expect(await saveRegistrationCore(rls.d, { entityId: A, values: values() })).toMatchObject({ ok: false, code: "forbidden" });
    const other = deps({ insert: async () => ({ error: { code: "XX000", message: "algo con datos internos" } }) });
    const r = await saveRegistrationCore(other.d, { entityId: A, values: values() });
    expect(r).toMatchObject({ ok: false, code: "failed" });
    expect(JSON.stringify(r)).not.toMatch(/internos/);
  });

  it("una excepción en la base de datos es un fallo genérico", async () => {
    const { d } = deps({ insert: async () => Promise.reject(new Error("red caída")) });
    expect(await saveRegistrationCore(d, { entityId: A, values: values() })).toMatchObject({ ok: false, code: "failed" });
  });

  it("classifyRegistrationError", () => {
    expect(classifyRegistrationError({ code: "23505", message: "x" })).toBe("duplicate");
    expect(classifyRegistrationError({ message: "reg_unique" })).toBe("duplicate");
    expect(classifyRegistrationError({ message: "hard_limit:country_registrations" })).toBe("limit");
    expect(classifyRegistrationError({ code: "P0001", message: "registration_has_evidence_documents" })).toBe("has_documents");
    expect(classifyRegistrationError(null)).toBe("other");
    expect(classifyRegistrationError("x")).toBe("other");
  });
});

describe("deleteRegistrationCore: documentos probatorios", () => {
  it("un registro con documentos de ECC o probatorios (el disparador de la base de datos) se explica con un texto fijo, sin el mensaje de la base", async () => {
    const { d } = deps({ remove: async () => ({ error: { code: "P0001", message: "registration_has_evidence_documents" }, data: null }) });
    const r = await deleteRegistrationCore(d, { entityId: A, id: REG });
    expect(r).toMatchObject({ ok: false, code: "has_documents" });
    if (!r.ok) {
      expect(r.message).toMatch(/documents that ECC uploaded or that are kept as evidence/);
      expect(r.message).not.toMatch(/registration_has_evidence_documents/);
    }
  });
});

describe("deleteRegistrationCore", () => {
  it("borra por empresa e id; una fila de ECC (sin fila afectada) no se borra y se explica", async () => {
    const { d, calls } = deps();
    expect(await deleteRegistrationCore(d, { entityId: A, id: REG })).toEqual({ ok: true });
    expect(calls.remove).toEqual([{ entityId: A, id: REG }]);
    const locked = deps({ remove: async () => ({ error: null, data: [] }) });
    expect(await deleteRegistrationCore(locked.d, { entityId: A, id: REG })).toMatchObject({ ok: false, code: "not_editable" });
  });
  it("id mal formado, empresa ajena y error de la base de datos", async () => {
    const { d, calls } = deps();
    expect(await deleteRegistrationCore(d, { entityId: A, id: "x" })).toMatchObject({ ok: false, code: "not_found" });
    expect(await deleteRegistrationCore(d, { entityId: B, id: REG })).toMatchObject({ ok: false, code: "not_found" });
    expect(calls.remove).toEqual([]);
    const err = deps({ remove: async () => ({ error: { code: "XX000", message: "x" }, data: null }) });
    expect(await deleteRegistrationCore(err.d, { entityId: A, id: REG })).toMatchObject({ ok: false, code: "failed" });
    const boom = deps({ remove: vi.fn(async () => Promise.reject(new Error("x"))) });
    expect(await deleteRegistrationCore(boom.d, { entityId: A, id: REG })).toMatchObject({ ok: false, code: "failed" });
  });
});
