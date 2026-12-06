import { beforeEach, describe, expect, it, vi } from "vitest";
import { TERMS_VERSION } from "@/content/site";

/** `redirect` de Next lanza; el doble hace lo mismo para poder comprobar el destino. */
class Redirect extends Error {
  constructor(readonly to: string) {
    super(`redirect:${to}`);
  }
}
const state = vi.hoisted(() => ({
  session: null as null | { supabase: object; user: { id: string; user_metadata?: Record<string, unknown> }; amr: unknown; sessionId: string | null },
  profile: null as Record<string, unknown> | null,
  acceptedRedirect: false,
  syncResult: "skipped" as "updated" | "skipped",
  profileReads: 0,
  profileSeq: [] as Array<Record<string, unknown> | null>,
}));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T extends (...a: never[]) => unknown>(fn: T) => fn }));
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: async () => state.session?.supabase ?? null }));
vi.mock("@/lib/supabase/mfa-session", () => ({
  sessionMfaState: async () => (state.session ? { user: state.session.user, blocked: false, aal: "aal1", amr: [], sessionId: "s1" } : null),
}));
vi.mock("@/server/session", () => ({
  requireSessionUser: async (next: string) => {
    if (!state.session) throw new Redirect(`/acceso/?next=${encodeURIComponent(next)}`);
    // La guarda única (LEGAL-2) también desvía a quien no tiene aceptación vigente; su lógica se prueba en terms-gate.test.ts.
    if (state.acceptedRedirect) throw new Redirect("/aceptar-condiciones/");
    return state.session;
  },
}));
vi.mock("@/server/auth/profile-sync", () => ({ syncProfileFromSignup: async () => state.syncResult }));
vi.mock("@/server/app/profile", async (orig) => {
  const real = await orig<typeof import("@/server/app/profile")>();
  return {
    ...real,
    loadProfile: async () => {
      state.profileReads++;
      return state.profileSeq.length ? state.profileSeq.shift()! : state.profile;
    },
  };
});

const { requireAppSession, requireAppUser, verifiedAcceptedSession, verifiedSession } = await import("@/server/app/guard");

const complete = { full_name: null, company_name: "Acme", country_of_establishment: "KR", vat_number: null, onboarding_step: "done" };
const incomplete = { full_name: null, company_name: null, country_of_establishment: null, vat_number: null, onboarding_step: "start" };
const to = async (p: Promise<unknown>) => {
  try {
    await p;
    return null;
  } catch (e) {
    if (e instanceof Redirect) return e.to;
    throw e;
  }
};

beforeEach(() => {
  state.session = { supabase: {}, user: { id: "u1" }, amr: [], sessionId: "s1" };
  state.profile = complete;
  state.acceptedRedirect = false;
  state.syncResult = "skipped";
  state.profileReads = 0;
  state.profileSeq = [];
});

describe("requireAppUser", () => {
  it("sin sesión → /acceso/ con el destino", async () => {
    state.session = null;
    expect(await to(requireAppUser("/app/ajustes/"))).toBe("/acceso/?next=%2Fapp%2Fajustes%2F");
  });
  it("con las condiciones sin aceptar → /aceptar-condiciones/ antes de mirar la empresa", async () => {
    state.acceptedRedirect = true;
    state.profile = incomplete;
    expect(await to(requireAppUser("/app/"))).toBe("/aceptar-condiciones/");
    expect(state.profileReads).toBe(0);
  });
  it("perfil completo → devuelve usuario, perfil, amr y sesión (el layout los usa)", async () => {
    const r = await requireAppUser("/app/");
    expect(r.user.id).toBe("u1");
    expect(r.profile).toEqual(complete);
    expect(r.sessionId).toBe("s1");
  });
  it("sin empresa ni país (alta con Google) → /app/bienvenida/, con el destino salvo el de por defecto", async () => {
    state.profile = incomplete;
    expect(await to(requireAppUser("/app/"))).toBe("/app/bienvenida/");
    expect(await to(requireAppUser("/app/seguridad/"))).toBe("/app/bienvenida/?next=%2Fapp%2Fseguridad%2F");
  });
  it("sin fila de perfil también va a la incorporación", async () => {
    state.profile = null;
    expect(await to(requireAppUser("/app/"))).toBe("/app/bienvenida/");
  });
  it("solo país o solo empresa no basta", async () => {
    state.profile = { ...incomplete, company_name: "Acme" };
    expect(await to(requireAppUser("/app/"))).toBe("/app/bienvenida/");
    state.profile = { ...incomplete, country_of_establishment: "KR" };
    expect(await to(requireAppUser("/app/"))).toBe("/app/bienvenida/");
  });
  it("si los metadatos del alta se copian al perfil, no hay desvío (y se relee el perfil)", async () => {
    state.syncResult = "updated";
    // Primera lectura: incompleto; tras la copia, la segunda devuelve el perfil ya completo.
    state.profileSeq = [incomplete, complete];
    const r = await requireAppUser("/app/");
    expect(r.profile).toEqual(complete);
    expect(state.profileReads).toBe(2);
  });
});

describe("requireAppSession (marco)", () => {
  it("exige sesión y condiciones, pero NO redirige a la incorporación (lo hace cada página, que conoce el destino)", async () => {
    state.profile = incomplete;
    const r = await requireAppSession("/app/");
    expect(r.profile).toEqual(incomplete);
    state.session = null;
    expect(await to(requireAppSession("/app/"))).toBe("/acceso/?next=%2Fapp%2F");
    state.session = { supabase: {}, user: { id: "u1" }, amr: [], sessionId: "s1" };
    state.acceptedRedirect = true;
    expect(await to(requireAppSession("/app/"))).toBe("/aceptar-condiciones/");
  });
});

describe("verifiedSession", () => {
  it("sin sesión → null (la acción responde con un mensaje, sin redirigir)", async () => {
    state.session = null;
    expect(await verifiedSession()).toBeNull();
  });
  it("con sesión → cliente y usuario", async () => {
    const s = await verifiedSession();
    expect(s?.user.id).toBe("u1");
  });
});

describe("verifiedAcceptedSession (acciones de servidor)", () => {
  const withProfile = (row: Record<string, unknown> | null) => {
    state.session = { supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row }) }) }) }) }, user: { id: "u1" }, amr: [], sessionId: "s1" };
  };
  const ACCEPTED = { privacy_accepted_at: "2026-12-01T00:00:00Z", terms_version: TERMS_VERSION, business_declared_at: "2026-12-05T00:00:00Z" };
  it("aceptación vigente (privacidad, condiciones en TERMS_VERSION y declaración) → la sesión", async () => {
    withProfile(ACCEPTED);
    expect((await verifiedAcceptedSession())?.user.id).toBe("u1");
  });
  it("LEGAL-2: falla cerrado: sin fila de perfil, privacidad sin aceptar, condiciones antiguas o ausentes, o sin declaración → null, sin redirigir", async () => {
    for (const row of [null, { ...ACCEPTED, privacy_accepted_at: null }, { ...ACCEPTED, terms_version: "2026-01-01" }, { ...ACCEPTED, terms_version: null }, { ...ACCEPTED, business_declared_at: null }]) {
      withProfile(row);
      expect(await verifiedAcceptedSession(), JSON.stringify(row)).toBeNull();
    }
  });
  it("LEGAL-2: un error al leer el perfil (devuelto o lanzado) NO deja pasar la acción", async () => {
    state.session = { supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: ACCEPTED, error: { message: "rls" } }) }) }) }) }, user: { id: "u1" }, amr: [], sessionId: "s1" };
    expect(await verifiedAcceptedSession()).toBeNull();
    state.session = {
      supabase: {
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => {
                throw new Error("red");
              },
            }),
          }),
        }),
      },
      user: { id: "u1" },
      amr: [],
      sessionId: "s1",
    };
    expect(await verifiedAcceptedSession()).toBeNull();
  });
  it("sin sesión verificada → null", async () => {
    state.session = null;
    expect(await verifiedAcceptedSession()).toBeNull();
  });
});
