/**
 * I1, ronda final de TEAM-UI: el tipo marcado `AcceptedSession` solo protege en compilación (un `as` lo esquiva). `verifiedAcceptedSession`
 * anota cada sesión que emite en un WeakSet privado y `requireEntityAccessFor` lo comprueba en EJECUCIÓN: un objeto forjado con un cast, una
 * copia de la sesión emitida o la sesión de `verifiedSession` (sin comprobar las condiciones) se rechazan lanzando error. Guarda y entidad reales.
 */
import { describe, expect, it, vi } from "vitest";
import { TERMS_VERSION } from "@/content/site";

const ENTITY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ACCEPTED = { privacy_accepted_at: "2026-12-01T00:00:00Z", terms_version: TERMS_VERSION, business_declared_at: "2026-12-05T00:00:00Z" };

const supabase = {
  from: (table: string) => {
    if (table === "profiles") return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: ACCEPTED, error: null }) }) }) };
    if (table === "entity_members") {
      return { select: () => ({ eq: async () => ({ data: [{ role: "owner", entities: { id: ENTITY, legal_name: "Acme", country_of_establishment: "DE", vat_number: null, created_at: "2026-01-01T00:00:00Z" } }], error: null }) }) };
    }
    throw new Error(`consulta inesperada a ${table}`);
  },
};
const user = { id: "u1" };

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: () => undefined, notFound: () => undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T extends (...a: never[]) => unknown>(fn: T) => fn }));
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: async () => supabase }));
vi.mock("@/lib/supabase/mfa-session", () => ({ sessionMfaState: async () => ({ user, blocked: false, aal: "aal1", amr: [], sessionId: "s1" }) }));
vi.mock("@/server/session", () => ({ requireSessionUser: async () => ({ supabase, user }) }));

const { isAcceptedSession, verifiedAcceptedSession, verifiedSession } = await import("@/server/app/guard");
const { requireEntityAccessFor } = await import("@/server/app/entity");
type Accepted = NonNullable<Awaited<ReturnType<typeof verifiedAcceptedSession>>>;

describe("I1: la marca de sesión se comprueba en ejecución", () => {
  it("la sesión que emite verifiedAcceptedSession se acepta", async () => {
    const s = await verifiedAcceptedSession();
    expect(s && isAcceptedSession(s)).toBe(true);
    const r = await requireEntityAccessFor(s!, ENTITY, "owner");
    expect(r?.entity.id).toBe(ENTITY);
  });
  it("un objeto forjado con un cast se rechaza (lanza) aunque tenga la forma", async () => {
    const forged = { supabase, user } as unknown as Accepted;
    expect(isAcceptedSession(forged)).toBe(false);
    await expect(requireEntityAccessFor(forged, ENTITY)).rejects.toThrow(/accepted_session_required/);
  });
  it("una copia de la sesión emitida no hereda la marca", async () => {
    const s = (await verifiedAcceptedSession())!;
    await expect(requireEntityAccessFor({ ...s } as Accepted, ENTITY)).rejects.toThrow(/accepted_session_required/);
  });
  it("la sesión de verifiedSession (sin comprobar condiciones) tampoco pasa", async () => {
    const v = (await verifiedSession())!;
    await expect(requireEntityAccessFor(v as unknown as Accepted, ENTITY)).rejects.toThrow(/accepted_session_required/);
  });
  it("la sesión emitida está congelada: no se puede cambiar el usuario ni el cliente de una sesión ya marcada", async () => {
    const s = (await verifiedAcceptedSession())! as { supabase: unknown; user: { id: string } };
    expect(Object.isFrozen(s)).toBe(true);
    expect(() => {
      s.user = { id: "otro" };
    }).toThrow(TypeError);
    expect(() => Object.assign(s, { supabase: {} })).toThrow(TypeError);
    expect(() => {
      (s as Record<string, unknown>).extra = 1;
    }).toThrow(TypeError);
    expect(s.user.id).toBe("u1");
    expect(s.supabase).toBe(supabase);
    // Sigue marcada y sigue sirviendo a la guarda.
    expect(isAcceptedSession(s)).toBe(true);
    expect((await requireEntityAccessFor(s as Accepted, ENTITY, "owner"))?.entity.id).toBe(ENTITY);
  });
  it("valores que no son objetos se rechazan", () => {
    for (const x of [null, undefined, "x", 1, true]) expect(isAcceptedSession(x)).toBe(false);
  });
});
