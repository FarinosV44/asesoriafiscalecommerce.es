import { beforeEach, describe, expect, it, vi } from "vitest";

class Redirect extends Error {
  constructor(readonly to: string) {
    super(`redirect:${to}`);
  }
}
class NotFound extends Error {}

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const FOREIGN = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const h = vi.hoisted(() => ({
  cookie: undefined as string | undefined,
  member: [] as unknown[],
  memberError: null as unknown,
  memberQueries: [] as Array<{ cols: string; col: string; value: string }>,
  session: true,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
  notFound: () => {
    throw new NotFound();
  },
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (name === "ecc_entity" && h.cookie !== undefined ? { name, value: h.cookie } : undefined) }) }));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T extends (...a: never[]) => unknown>(fn: T) => fn }));

/** El cliente de sesión: solo `entity_members`, que es lo único que debe consultar la empresa activa. */
const supabase = {
  from: (table: string) => {
    if (table !== "entity_members") throw new Error(`consulta inesperada a ${table}`);
    return {
      select: (cols: string) => ({
        eq: async (col: string, value: string) => {
          h.memberQueries.push({ cols, col, value });
          return { data: h.memberError ? null : h.member, error: h.memberError };
        },
      }),
    };
  },
};
const appUser = { supabase, user: { id: "u1" }, amr: [], sessionId: "s1", profile: { company_name: "Acme", country_of_establishment: "DE" } };

vi.mock("@/server/app/guard", () => ({
  requireAppUser: async (next: string) => {
    if (!h.session) throw new Redirect(`/acceso/?next=${encodeURIComponent(next)}`);
    return appUser;
  },
  verifiedAcceptedSession: async () => (h.session ? { supabase, user: appUser.user } : null),
  // La marca de ejecución (y que la sesión emitida está congelada) la prueba tests/unit/accepted-session-runtime.test.ts con la guarda real.
  isAcceptedSession: () => true,
}));

const { requireEntity, requireEntityAccess, listMyEntities, loadEntityState } = await import("@/server/app/entity");

const row = (id: string, createdAt: string, role: string, name = "Acme") => ({ role, entities: { id, legal_name: name, country_of_establishment: "DE", vat_number: null, created_at: createdAt } });
const to = async (p: Promise<unknown>) => {
  try {
    await p;
    return null;
  } catch (e) {
    if (e instanceof Redirect) return e.to;
    if (e instanceof NotFound) return "404";
    throw e;
  }
};

beforeEach(() => {
  h.cookie = undefined;
  h.member = [row(A, "2026-01-01T00:00:00Z", "owner", "First"), row(B, "2026-02-01T00:00:00Z", "viewer", "Second")];
  h.memberError = null;
  h.memberQueries = [];
  h.session = true;
});

describe("requireEntity", () => {
  it("sin sesión pasa por la guarda de /app/ (acceso con destino)", async () => {
    h.session = false;
    expect(await to(requireEntity("/app/paises/"))).toBe("/acceso/?next=%2Fapp%2Fpaises%2F");
  });
  it("sin ninguna empresa, redirige al alta conservando el destino", async () => {
    h.member = [];
    expect(await to(requireEntity("/app/"))).toBe("/app/bienvenida/");
    expect(await to(requireEntity("/app/paises/"))).toBe("/app/bienvenida/?next=%2Fapp%2Fpaises%2F");
  });
  it("sin cookie, la primera empresa por antigüedad", async () => {
    const c = await requireEntity("/app/");
    expect(c.entity.id).toBe(A);
    expect(c.role).toBe("owner");
    expect(c.canManage).toBe(true);
    expect(c.canEdit).toBe(true);
    expect(c.entities.map((e) => e.id)).toEqual([A, B]);
  });
  it("cookie con una empresa propia: esa es la activa y el rol es el de ESA empresa", async () => {
    h.cookie = B;
    const c = await requireEntity("/app/");
    expect(c.entity.id).toBe(B);
    expect(c.role).toBe("viewer");
    expect(c.canManage).toBe(false);
    expect(c.canEdit).toBe(false);
  });
  it("cookie con el id de una empresa AJENA: se ignora, nunca se usa", async () => {
    h.cookie = FOREIGN;
    const c = await requireEntity("/app/");
    expect(c.entity.id).toBe(A);
    expect(c.entities.some((e) => e.id === FOREIGN)).toBe(false);
  });
  it("cookie basura: se ignora", async () => {
    h.cookie = "'; drop table entities; --";
    expect((await requireEntity("/app/")).entity.id).toBe(A);
  });
  it("minRole: con rol insuficiente en la empresa activa, 404; con rol suficiente, pasa", async () => {
    h.cookie = B;
    expect(await to(requireEntity("/app/", { minRole: "member" }))).toBe("404");
    expect(await to(requireEntity("/app/", { minRole: "viewer" }))).toBeNull();
    h.cookie = A;
    expect(await to(requireEntity("/app/", { minRole: "admin" }))).toBeNull();
  });
  it("un error de lectura NO es «sin empresas»: no manda a crear una duplicada", async () => {
    h.memberError = { message: "boom" };
    await expect(requireEntity("/app/")).rejects.toThrow("entities_unavailable");
  });
  it("consulta solo las pertenencias de la sesión (user_id), con la empresa incrustada y sin el perfil", async () => {
    await requireEntity("/app/");
    expect(h.memberQueries).toEqual([{ cols: expect.stringContaining("entities(id,legal_name,country_of_establishment,vat_number,created_at)"), col: "user_id", value: "u1" }]);
    expect(h.memberQueries[0]!.cols).not.toContain("compliance_profile");
  });
});

describe("loadEntityState (selector del marco)", () => {
  it("sin empresas no hay activa y no redirige", async () => {
    h.member = [];
    expect(await loadEntityState(supabase as never, "u1")).toEqual({ entities: [], active: null });
  });
  it("aplica la misma validación de la cookie", async () => {
    h.cookie = FOREIGN;
    expect((await loadEntityState(supabase as never, "u1")).active?.id).toBe(A);
  });
});

describe("listMyEntities", () => {
  it("devuelve las empresas con su rol", async () => {
    expect((await listMyEntities(supabase as never, "u1")).map((e) => [e.id, e.role])).toEqual([[A, "owner"], [B, "viewer"]]);
  });
});

describe("requireEntityAccess (acciones de servidor)", () => {
  it("una empresa propia con rol suficiente", async () => {
    const r = await requireEntityAccess(B, "viewer");
    expect(r?.entity.id).toBe(B);
    expect(r?.role).toBe("viewer");
  });
  it("una empresa ajena es null aunque la cookie la nombre", async () => {
    h.cookie = FOREIGN;
    expect(await requireEntityAccess(FOREIGN, "viewer")).toBeNull();
  });
  it("la cookie no sustituye al entityId: pedir A con la cookie en B da A, no B", async () => {
    h.cookie = B;
    expect((await requireEntityAccess(A, "owner"))?.entity.id).toBe(A);
    expect(await requireEntityAccess(B, "owner")).toBeNull();
  });
  it("rol insuficiente, id mal formado o de otro tipo y sin sesión: null", async () => {
    expect(await requireEntityAccess(B, "member")).toBeNull();
    expect(await requireEntityAccess("nope", "viewer")).toBeNull();
    expect(await requireEntityAccess(undefined, "viewer")).toBeNull();
    expect(await requireEntityAccess({ id: A }, "viewer")).toBeNull();
    h.session = false;
    expect(await requireEntityAccess(A, "viewer")).toBeNull();
  });
  it("un error de lectura es null (no concede nada)", async () => {
    h.memberError = { message: "boom" };
    expect(await requireEntityAccess(A, "viewer")).toBeNull();
  });
  it("el id en mayúsculas es la misma empresa", async () => {
    expect((await requireEntityAccess(A.toUpperCase(), "owner"))?.entity.id).toBe(A);
  });
});
