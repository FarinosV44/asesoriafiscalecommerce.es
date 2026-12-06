/**
 * Acciones de registros (D5) con sus efectos reales (`registration-actions.ts` + `registrations-core.ts` + `entity.ts`) sobre un
 * cliente de sesión falso que anota cada lectura y escritura. Auditoría de D5 (L1): el limitador va ANTES de leer las
 * pertenencias (contrato de D4, a9d1916), la lectura falla cerrada y los registros tienen su propia clave de límite.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"; // member
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"; // viewer
const R = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const h = vi.hoisted(() => ({
  log: [] as string[],
  allowRegistration: true,
  members: [] as unknown[],
  membersError: null as unknown,
  inserts: [] as Record<string, unknown>[],
  deletes: [] as { filters: [string, unknown][] }[],
}));

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/platform-i18n", () => ({ platformLang: async () => "en" }));
vi.mock("@/server/auth/limiters", () => ({
  allowRegistrationWrite: () => {
    h.log.push("limiter:registration");
    return h.allowRegistration;
  },
  allowProfileUpdate: () => {
    h.log.push("limiter:profile");
    return true;
  },
}));

const supabase = {
  from: (t: string) => {
    if (t === "entity_members")
      return {
        select: () => ({
          eq: async () => {
            h.log.push("membersRead");
            return h.membersError ? { data: null, error: h.membersError } : { data: h.members, error: null };
          },
        }),
      };
    if (t === "country_registrations")
      return {
        insert: async (payload: Record<string, unknown>) => {
          h.log.push("write");
          h.inserts.push(payload);
          return { error: null };
        },
        delete: () => {
          const d = { filters: [] as [string, unknown][] };
          h.deletes.push(d);
          const c: Record<string, unknown> = {
            eq: (col: string, val: unknown) => (d.filters.push([col, val]), c),
            select: async () => (h.log.push("write"), { data: [{ id: R }], error: null }),
          };
          return c;
        },
      };
    throw new Error(`unexpected table ${t}`);
  },
};
let session: unknown = { supabase, user: { id: "u1" } };
vi.mock("@/server/app/guard", () => ({
  verifiedAcceptedSession: async () => {
    h.log.push("session");
    return session;
  },
}));

const { saveRegistration, deleteRegistration } = await import("@/app/(plataforma)/app/registration-actions");

const member = (id: string, role: string) => ({ role, entities: { id, legal_name: "Co " + id.slice(0, 4), country_of_establishment: "DE", vat_number: null, created_at: "2026-01-01T00:00:00Z" } });
const VALID = { country: "DE", kind: "vat", stream: "", identifier: "DE123", status: "planned", notRequiredReason: "", requestedOn: "", grantedOn: "", validUntil: "", deregisteredOn: "", managedBy: "client", managedByName: "", representative: "none", representativeName: "", notes: "" };

beforeEach(() => {
  h.log = [];
  h.allowRegistration = true;
  h.members = [member(A, "member"), member(B, "viewer")];
  h.membersError = null;
  h.inserts = [];
  h.deletes = [];
  session = { supabase, user: { id: "u1" } };
});

describe("el limitador va antes de leer las pertenencias", () => {
  it("saveRegistration: quien supera el límite no cuesta una lectura de entity_members", async () => {
    h.allowRegistration = false;
    expect(await saveRegistration({ entityId: A, values: VALID })).toMatchObject({ ok: false, code: "too_many" });
    expect(h.log).not.toContain("membersRead");
    expect(h.log).not.toContain("write");
  });
  it("deleteRegistration: igual", async () => {
    h.allowRegistration = false;
    expect(await deleteRegistration({ entityId: A, id: R })).toMatchObject({ ok: false, code: "too_many" });
    expect(h.log).not.toContain("membersRead");
  });
  it("un entityId que no es un UUID no provoca ninguna lectura de pertenencias", async () => {
    expect(await saveRegistration({ entityId: "no-es-uuid", values: VALID })).toMatchObject({ ok: false, code: "not_found" });
    expect(h.log).not.toContain("membersRead");
  });
  it("sin sesión no se consume límite ni se lee nada", async () => {
    session = null;
    expect(await saveRegistration({ entityId: A, values: VALID })).toMatchObject({ ok: false, code: "sign_in" });
    expect(h.log).toEqual(["session"]);
  });
  it("orden observado cuando se permite: sesión, límite, lectura de pertenencias, escritura", async () => {
    expect(await saveRegistration({ entityId: A, values: VALID })).toEqual({ ok: true });
    expect(h.log).toEqual(["session", "limiter:registration", "membersRead", "write"]);
  });
});

describe("límite propio de los registros", () => {
  it("usa su propia clave (allowRegistrationWrite) y no el de cambios de datos de empresa", async () => {
    await saveRegistration({ entityId: A, values: VALID });
    await deleteRegistration({ entityId: A, id: R });
    expect(h.log).not.toContain("limiter:profile");
    expect(h.log.filter((l) => l === "limiter:registration")).toHaveLength(2);
  });
});

describe("la lectura de pertenencias falla cerrada", () => {
  it("si entity_members falla, la acción contesta «failed» y no escribe", async () => {
    h.membersError = { message: "boom", code: "XX000" };
    expect(await saveRegistration({ entityId: A, values: VALID })).toMatchObject({ ok: false, code: "failed" });
    expect(await deleteRegistration({ entityId: A, id: R })).toMatchObject({ ok: false, code: "failed" });
    expect(h.log).not.toContain("write");
  });
  it("una empresa ajena es «no encontrada» y un viewer, «forbidden», sin escribir", async () => {
    expect(await saveRegistration({ entityId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", values: VALID })).toMatchObject({ ok: false, code: "not_found" });
    expect(await saveRegistration({ entityId: B, values: VALID })).toMatchObject({ ok: false, code: "forbidden" });
    expect(h.log).not.toContain("write");
  });
  it("el DELETE se filtra por id y por la empresa comprobada", async () => {
    await deleteRegistration({ entityId: A, id: R });
    expect(h.deletes[0]!.filters).toEqual([["id", R], ["entity_id", A]]);
  });
});
