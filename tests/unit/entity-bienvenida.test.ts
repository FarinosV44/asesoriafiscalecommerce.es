import { beforeEach, describe, expect, it, vi } from "vitest";

class Redirect extends Error {
  constructor(readonly to: string) {
    super(`redirect:${to}`);
  }
}
const OTHER = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const MINE = "ffffffff-ffff-4fff-8fff-ffffffffffff";

const h = vi.hoisted(() => ({
  members: [] as unknown[],
  profile: null as unknown,
  profileError: null as unknown,
  profileUpdates: [] as Array<{ patch: unknown; nulls: string[] }>,
  updateRows: [{ id: "u1" }] as unknown[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
  notFound: () => {
    throw new Error("notFound");
  },
  useRouter: () => ({}),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined }), headers: async () => new Headers() }));
vi.mock("@/lib/platform-i18n", () => ({ platformLang: async () => "en" }));
vi.mock("@/server/auth/profile-sync", () => ({ syncProfileFromSignup: async () => "unchanged" }));
const supabase = {
  from: (table: string) => {
    if (table === "entity_members") return { select: () => ({ eq: async () => ({ data: h.members, error: null }) }) };
    if (table === "profiles") {
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.profile, error: h.profileError }) }) }),
        update: (patch: unknown) => ({
          eq: () => {
            const rec = { patch, nulls: [] as string[] };
            h.profileUpdates.push(rec);
            const b = {
              is: (col: string) => {
                rec.nulls.push(col);
                return b;
              },
              select: () => b,
              then: (resolve: (v: unknown) => unknown) => resolve({ error: null, data: h.updateRows }),
            };
            return b;
          },
        }),
      };
    }
    throw new Error(`tabla inesperada ${table}`);
  },
};
vi.mock("@/server/session", () => ({
  requireSessionUser: async () => ({ supabase, user: { id: "u1", app_metadata: { providers: ["google"] } }, amr: [], sessionId: null }),
  requirePrivacyAccepted: async () => undefined,
}));

const { default: Page } = await import("@/app/(plataforma)/app/bienvenida/page");
const row = (id: string, createdAt: string, role: string, name: string, vat: string | null) => ({ role, entities: { id, legal_name: name, country_of_establishment: "NL", vat_number: vat, created_at: createdAt } });
const go = async (next?: string) => {
  try {
    const out = await Page({ searchParams: Promise.resolve(next === undefined ? {} : { next }) });
    return { rendered: out };
  } catch (e) {
    if (e instanceof Redirect) return { to: e.to };
    throw e;
  }
};
const BLANK = { company_name: null, country_of_establishment: null, vat_number: null, full_name: null, onboarding_step: "start" };

beforeEach(() => {
  h.profileUpdates = [];
  h.profileError = null;
  h.updateRows = [{ id: "u1" }];
  h.profile = { ...BLANK };
});

describe("bienvenida: los datos de la cuenta solo salen de una empresa propia (owner)", () => {
  it("la membresía más antigua es de VISOR en una empresa ajena: no se copia; se pide la empresa", async () => {
    h.members = [row(OTHER, "2026-01-01T00:00:00Z", "viewer", "Other Company BV", "NL000000000B01")];
    const r = await go();
    expect(r.to).toBeUndefined();
    expect(r.rendered).toBeTruthy();
    expect(h.profileUpdates).toEqual([]);
  });
  it("con una empresa ajena (admin) y otra propia, se usa la propia", async () => {
    h.members = [row(OTHER, "2026-01-01T00:00:00Z", "admin", "Other Company BV", "NL000000000B01"), row(MINE, "2026-03-01T00:00:00Z", "owner", "My Own Ltd", null)];
    expect(await go()).toEqual({ to: "/app/" });
    expect(h.profileUpdates).toEqual([{ patch: { company_name: "My Own Ltd", country_of_establishment: "NL", onboarding_step: "done" }, nulls: ["company_name", "country_of_establishment"] }]);
  });
  it("con un perfil de cuenta que ya tiene empresa, nunca la sobrescribe (solo cierra la incorporación)", async () => {
    h.members = [row(MINE, "2026-03-01T00:00:00Z", "owner", "My Own Ltd", null)];
    h.profile = { ...BLANK, company_name: "Acme Ltd", country_of_establishment: "GB" };
    expect(await go()).toEqual({ to: "/app/" });
    expect(h.profileUpdates.map((u) => u.patch)).toEqual([{ onboarding_step: "done" }]);
  });
  it("un error al leer el perfil no se toma por una cuenta vacía: falla sin escribir", async () => {
    h.members = [row(MINE, "2026-03-01T00:00:00Z", "owner", "My Own Ltd", null)];
    h.profile = null;
    h.profileError = { message: "upstream timeout" };
    await expect(go()).rejects.toThrow("profile_unavailable");
    expect(h.profileUpdates).toEqual([]);
  });
  it("si la escritura condicional no toca ninguna fila (otra pestaña ya la rellenó) falla en vez de entrar en bucle", async () => {
    h.members = [row(MINE, "2026-03-01T00:00:00Z", "owner", "My Own Ltd", null)];
    h.updateRows = [];
    await expect(go()).rejects.toThrow("profile_unavailable");
  });
});

describe("bienvenida: next se mantiene en el mismo origen", () => {
  beforeEach(() => {
    h.members = [row(MINE, "2026-03-01T00:00:00Z", "owner", "My Own Ltd", null)];
    h.profile = { ...BLANK, company_name: "My Own Ltd", country_of_establishment: "NL", onboarding_step: "done" };
  });
  it.each([
    ["https://evil.example/", "/app/"],
    ["//evil.example/", "/app/"],
    ["/app/bienvenida/?next=//evil", "/app/"],
    ["javascript:alert(1)", "/app/"],
    ["/app/paises/?x=1#h", "/app/paises/?x=1#h"],
  ])("next=%s -> %s", async (input, expected) => {
    expect(await go(input)).toEqual({ to: expected });
  });
});
