import { beforeEach, describe, expect, it, vi } from "vitest";

class Redirect extends Error {
  constructor(readonly to: string) {
    super(`redirect:${to}`);
  }
}
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const FOREIGN = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const NEW = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const h = vi.hoisted(() => ({
  lang: "en" as "en" | "es",
  session: true,
  allow: true,
  allowSwitch: true,
  order: [] as string[],
  members: [] as unknown[],
  cookieSets: [] as Array<{ name: string; value: string; opts: Record<string, unknown> }>,
  revalidated: [] as unknown[],
  rpcCalls: [] as Array<{ fn: string; args: unknown }>,
  rpcResult: { data: null as unknown, error: null as unknown },
  entityUpdates: [] as Array<{ patch: unknown; id: string }>,
  entityUpdateRows: [{ id: "x" }] as unknown[],
  profileRow: { company_name: "Acme", country_of_establishment: "DE", vat_number: null, full_name: null, onboarding_step: "done" } as Record<string, unknown> | null,
  profileError: null as unknown,
  profileUpdates: [] as unknown[],
  profileNulls: [] as string[][],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => void h.revalidated.push(a) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: (name: string, value: string, opts: Record<string, unknown>) => void h.cookieSets.push({ name, value, opts }) }) }));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T extends (...a: never[]) => unknown>(fn: T) => fn }));
vi.mock("@/lib/platform-i18n", () => ({ platformLang: async () => h.lang }));
vi.mock("@/server/auth/limiters", () => ({
  allowProfileUpdate: () => {
    h.order.push("limiter");
    return h.allow;
  },
  allowEntitySwitch: () => {
    h.order.push("limiter-switch");
    return h.allowSwitch;
  },
}));

const membersQuery = {
  select: () => ({
    eq: async () => {
      h.order.push("members-read");
      return { data: h.members, error: null };
    },
  }),
};
const supabase = {
  rpc: async (fn: string, args: unknown) => {
    h.rpcCalls.push({ fn, args });
    return h.rpcResult;
  },
  from: (table: string) => {
    if (table === "entity_members") return membersQuery;
    if (table === "entities") {
      return {
        update: (patch: unknown) => ({
          eq: (_c: string, id: string) => {
            h.entityUpdates.push({ patch, id });
            return { select: async () => ({ data: h.entityUpdateRows, error: null }) };
          },
        }),
      };
    }
    if (table === "profiles") {
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.profileRow, error: h.profileError }) }) }),
        update: (patch: unknown) => ({
          eq: () => {
            h.profileUpdates.push(patch);
            const nulls: string[] = [];
            h.profileNulls.push(nulls);
            const b = {
              is: (col: string) => {
                nulls.push(col);
                return b;
              },
              select: () => b,
              then: (resolve: (v: unknown) => unknown) => resolve({ error: null, data: [{ id: "u1" }] }),
            };
            return b;
          },
        }),
      };
    }
    throw new Error(`tabla inesperada ${table}`);
  },
};
vi.mock("@/server/app/guard", () => ({ verifiedAcceptedSession: async () => (h.session ? { supabase, user: { id: "u1" } } : null) }));

const { createEntity, updateEntity, selectEntity, selectEntityInPlace } = await import("@/app/(plataforma)/app/entity-actions");

const row = (id: string, createdAt: string, role: string) => ({ role, entities: { id, legal_name: id.slice(0, 4), country_of_establishment: "DE", vat_number: null, created_at: createdAt } });
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const redirectOf = async (p: Promise<unknown>) => {
  try {
    await p;
    return null;
  } catch (e) {
    if (e instanceof Redirect) return e.to;
    throw e;
  }
};
const PROFILE = { markets: ["ES"], stockMarkets: ["ES"], channels: [], crossBorderB2C: "none", importsLowValue: false, products: ["general"], ownBrand: false, manufacturerOutsideEU: false };

beforeEach(() => {
  h.lang = "en";
  h.session = true;
  h.allow = true;
  h.allowSwitch = true;
  h.order = [];
  h.members = [row(A, "2026-01-01T00:00:00Z", "owner"), row(B, "2026-02-01T00:00:00Z", "member")];
  h.cookieSets = [];
  h.revalidated = [];
  h.rpcCalls = [];
  h.rpcResult = { data: NEW, error: null };
  h.entityUpdates = [];
  h.entityUpdateRows = [{ id: "x" }];
  h.profileRow = { company_name: "Acme", country_of_establishment: "DE", vat_number: null, full_name: null, onboarding_step: "done" };
  h.profileError = null;
  h.profileUpdates = [];
  h.profileNulls = [];
});

describe("selectEntity", () => {
  it("una empresa propia: guarda la cookie (httpOnly, bajo /app) y sigue al destino permitido", async () => {
    expect(await redirectOf(selectEntity(form({ entityId: B, redirectTo: "/app/ajustes/empresa/" })))).toBe("/app/ajustes/empresa/");
    expect(h.cookieSets).toHaveLength(1);
    expect(h.cookieSets[0]).toMatchObject({ name: "ecc_entity", value: B, opts: { path: "/app", httpOnly: true, sameSite: "lax" } });
    expect(h.revalidated).toEqual([["/app", "layout"]]);
  });
  it("un id AJENO no cambia nada y va a la lista con aviso", async () => {
    expect(await redirectOf(selectEntity(form({ entityId: FOREIGN, redirectTo: "/app/" })))).toBe("/app/equipo/?switch=failed");
    expect(h.cookieSets).toEqual([]);
  });
  it("sin sesión tampoco", async () => {
    h.session = false;
    expect(await redirectOf(selectEntity(form({ entityId: A })))).toBe("/app/equipo/?switch=failed");
    expect(h.cookieSets).toEqual([]);
  });
  it("el destino sale de una lista cerrada: una URL del formulario se descarta", async () => {
    expect(await redirectOf(selectEntity(form({ entityId: A, redirectTo: "https://evil.example/" })))).toBe("/app/");
    expect(await redirectOf(selectEntity(form({ entityId: A })))).toBe("/app/");
  });
  it("la variante del selector no redirige, y con un id ajeno no guarda nada", async () => {
    await selectEntityInPlace(form({ entityId: B }));
    expect(h.cookieSets.map((c) => c.value)).toEqual([B]);
    await selectEntityInPlace(form({ entityId: FOREIGN }));
    expect(h.cookieSets).toHaveLength(1);
  });
});

describe("updateEntity", () => {
  const input = { legalName: "Acme", vatNumber: "", intraEu: "no", intrastat: "no" };
  it("el titular de la empresa guarda en ESA empresa, filtrando por su id", async () => {
    expect(await updateEntity({ ...input, entityId: A })).toEqual({ ok: true });
    expect(h.entityUpdates).toEqual([{ id: A, patch: expect.objectContaining({ legal_name: "Acme" }) }]);
    expect(h.revalidated).toEqual([["/app", "layout"]]);
  });
  it("una empresa ajena se rechaza sin llegar a la base de datos", async () => {
    expect(await updateEntity({ ...input, entityId: FOREIGN })).toMatchObject({ ok: false, code: "not_found" });
    expect(h.entityUpdates).toEqual([]);
  });
  it("un miembro (no admin) de otra empresa de la misma cuenta no puede editarla", async () => {
    expect(await updateEntity({ ...input, entityId: B })).toMatchObject({ ok: false, code: "forbidden" });
    expect(h.entityUpdates).toEqual([]);
  });
  it("sin sesión o con el límite agotado, nada", async () => {
    h.session = false;
    expect(await updateEntity({ ...input, entityId: A })).toMatchObject({ ok: false, code: "sign_in" });
    h.session = true;
    h.allow = false;
    expect(await updateEntity({ ...input, entityId: A })).toMatchObject({ ok: false, code: "too_many" });
    expect(h.entityUpdates).toEqual([]);
  });
});

describe("limitadores", () => {
  const input = { legalName: "Acme", vatNumber: "", intraEu: "no", intrastat: "no" };
  it("updateEntity: el limitador va antes de leer las pertenencias", async () => {
    await updateEntity({ ...input, entityId: A });
    expect(h.order.slice(0, 2)).toEqual(["limiter", "members-read"]);
  });
  it("updateEntity: con el límite agotado no se lee ninguna pertenencia", async () => {
    h.allow = false;
    expect(await updateEntity({ ...input, entityId: A })).toMatchObject({ ok: false, code: "too_many" });
    expect(h.order).toEqual(["limiter"]);
  });
  it("selectEntity: con el límite agotado no lee pertenencias, no guarda cookie y va a la lista con aviso", async () => {
    h.allowSwitch = false;
    expect(await redirectOf(selectEntity(form({ entityId: A })))).toBe("/app/equipo/?switch=failed");
    expect(h.cookieSets).toEqual([]);
    expect(h.order).toEqual(["limiter-switch"]);
  });
  it("selectEntityInPlace: con el límite agotado no cambia nada", async () => {
    h.allowSwitch = false;
    await selectEntityInPlace(form({ entityId: A }));
    expect(h.cookieSets).toEqual([]);
    expect(h.order).toEqual(["limiter-switch"]);
  });
  it("selectEntity: el limitador va antes de leer las pertenencias también cuando pasa", async () => {
    await redirectOf(selectEntity(form({ entityId: A })));
    expect(h.order.slice(0, 2)).toEqual(["limiter-switch", "members-read"]);
  });
});

describe("createEntity", () => {
  const input = { legalName: "New Co", country: "FR", vatNumber: "fr 12 345", profile: null };
  it("crea con create_entity (nombre, país y NIF normalizados, sin id de propietario), activa la nueva y refresca", async () => {
    expect(await createEntity(input)).toEqual({ ok: true, entityId: NEW, profileSaved: false });
    expect(h.rpcCalls).toEqual([{ fn: "create_entity", args: { p_legal_name: "New Co", p_country: "FR", p_vat_number: "FR12345" } }]);
    expect(h.cookieSets.map((c) => c.value)).toEqual([NEW]);
    expect(h.revalidated).toEqual([["/app", "layout"]]);
  });
  it("con perfil lo guarda en la empresa nueva", async () => {
    expect(await createEntity({ ...input, profile: PROFILE })).toMatchObject({ ok: true, profileSaved: true });
    expect(h.entityUpdates).toEqual([{ id: NEW, patch: expect.objectContaining({ compliance_profile: expect.objectContaining({ markets: ["ES"] }) }) }]);
  });
  it("el límite del plan llega como plan_limit y no activa ninguna empresa", async () => {
    h.rpcResult = { data: null, error: { message: "plan_limit:entities", code: "P0001" } };
    expect(await createEntity(input)).toMatchObject({ ok: false, code: "plan_limit" });
    expect(h.cookieSets).toEqual([]);
    expect(h.revalidated).toEqual([]);
  });
  it("sin sesión no llama a la base de datos", async () => {
    h.session = false;
    expect(await createEntity(input)).toMatchObject({ ok: false, code: "sign_in" });
    expect(h.rpcCalls).toEqual([]);
  });
  it("si la cuenta no tenía datos de empresa (alta con Google), los completa con la primera empresa", async () => {
    h.profileRow = { company_name: null, country_of_establishment: null, vat_number: null, full_name: null, onboarding_step: "start" };
    await createEntity(input);
    expect(h.profileUpdates).toEqual([{ company_name: "New Co", country_of_establishment: "FR", vat_number: "FR12345", onboarding_step: "done" }]);
    expect(h.profileNulls).toEqual([["company_name", "country_of_establishment", "vat_number"]]);
  });
  it("si no se puede leer el perfil de la cuenta, no se escribe nada (un error de lectura no es una cuenta vacía)", async () => {
    h.profileRow = null;
    h.profileError = { message: "upstream timeout" };
    expect(await createEntity(input)).toMatchObject({ ok: true });
    expect(h.profileUpdates).toEqual([]);
  });
  it("con la empresa de la cuenta ya escrita y el país vacío, solo añade el país", async () => {
    h.profileRow = { company_name: "Acme Ltd", country_of_establishment: null, vat_number: "GB1", full_name: null, onboarding_step: "start" };
    await createEntity(input);
    expect(h.profileUpdates).toEqual([{ country_of_establishment: "FR", onboarding_step: "done" }]);
    expect(h.profileNulls).toEqual([["country_of_establishment"]]);
  });
  it("el NIF-IVA de la cuenta sale de la empresa validada: sin NIF-IVA en la entrada no se escribe vat_number ni texto como UNDEFINED o NULL", async () => {
    h.profileRow = { company_name: null, country_of_establishment: null, vat_number: null, full_name: null, onboarding_step: "start" };
    await createEntity({ legalName: "New Co", country: "FR", profile: null } as never);
    await createEntity({ legalName: "New Co", country: "FR", vatNumber: null, profile: null } as never);
    expect(h.profileUpdates).toEqual([
      { company_name: "New Co", country_of_establishment: "FR", onboarding_step: "done" },
      { company_name: "New Co", country_of_establishment: "FR", onboarding_step: "done" },
    ]);
  });
  it("la respuesta al navegador no lleva los datos de la cuenta", async () => {
    expect(await createEntity(input)).toEqual({ ok: true, entityId: NEW, profileSaved: false });
  });
  it("si la cuenta ya los tenía, no los toca", async () => {
    await createEntity(input);
    expect(h.profileUpdates).toEqual([]);
  });
  it("si la cuenta los tenía pero la incorporación no estaba cerrada, la cierra", async () => {
    h.profileRow = { company_name: "Acme", country_of_establishment: "DE", vat_number: null, full_name: null, onboarding_step: "start" };
    await createEntity(input);
    expect(h.profileUpdates).toEqual([{ onboarding_step: "done" }]);
  });
});
