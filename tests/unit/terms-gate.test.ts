/**
 * LEGAL-2: guarda de aceptación en el servidor. Parte pura (src/lib/auth/terms.ts), requireSessionUser de /app y de cada acción
 * (src/server/session.ts), aceptación desde la pantalla (acceptTermsCore), destino tras el retorno de Google (landAfterSession) y
 * subida de TERMS_VERSION. Sin red: Supabase, Next y la sesión son dobles; redirect() lanza como en Next.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRIVACY_POLICY_VERSION, TERMS_VERSION } from "@/content/site";
import { acceptanceDestination, acceptTermsUrl, hasCurrentAcceptance, isAppPath } from "@/lib/auth/terms";
import { landAfterSession } from "@/lib/auth/callback";
import { acceptTermsCore, type AcceptDeps } from "@/server/auth/accept-terms";

const h = vi.hoisted(() => ({
  client: null as unknown,
  state: null as unknown,
}));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: async () => h.client }));
vi.mock("@/lib/supabase/mfa-session", () => ({ sessionMfaState: async () => h.state }));

const { requireSessionUser, requireCurrentAcceptance } = await import("@/server/session");

const OK = { privacy_accepted_at: "2026-12-05T10:00:00Z", terms_version: TERMS_VERSION, business_declared_at: "2026-12-05T10:00:00Z" };

/** Cliente de Supabase doble: solo lo que usa la guarda (select de profiles). */
function client(profile: unknown, opts: { error?: boolean; throws?: boolean } = {}) {
  const maybeSingle = vi.fn(async () => {
    if (opts.throws) throw new Error("red");
    return { data: profile, error: opts.error ? { message: "rls" } : null };
  });
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  return { from, select, eq, maybeSingle };
}
async function redirectOf(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn();
  } catch (e) {
    const to = (e as { to?: string }).to;
    if (to) return to;
    throw e;
  }
  return null;
}

beforeEach(() => {
  h.state = { user: { id: "u1", email: "a@example.test" }, amr: [], sessionId: "s1", blocked: false };
});

describe("hasCurrentAcceptance (parte pura)", () => {
  it("solo con política aceptada, versión de condiciones EXACTAMENTE la vigente y declaración empresarial", () => {
    expect(hasCurrentAcceptance(OK)).toBe(true);
    for (const p of [
      null,
      undefined,
      {},
      { ...OK, privacy_accepted_at: null },
      { ...OK, terms_version: null },
      { ...OK, terms_version: "2026-12-04" },
      { ...OK, terms_version: `${TERMS_VERSION} ` },
      { ...OK, terms_version: "2999-01-01" },
      { ...OK, business_declared_at: null },
    ]) {
      expect(hasCurrentAcceptance(p as never), JSON.stringify(p)).toBe(false);
    }
  });

  it("subir TERMS_VERSION obliga a aceptar de nuevo: la misma fila deja de valer con una versión vigente posterior", () => {
    expect(hasCurrentAcceptance(OK, TERMS_VERSION)).toBe(true);
    expect(hasCurrentAcceptance(OK, "2027-03-01")).toBe(false);
    expect(hasCurrentAcceptance({ ...OK, terms_version: "2027-03-01" }, "2027-03-01")).toBe(true);
  });
});

describe("destinos", () => {
  it("acceptTermsUrl conserva solo destinos de /app (distintos de la entrada por defecto)", () => {
    expect(acceptTermsUrl()).toBe("/aceptar-condiciones/");
    expect(acceptTermsUrl("/app/")).toBe("/aceptar-condiciones/");
    expect(acceptTermsUrl("/app/plan/")).toBe("/aceptar-condiciones/?next=%2Fapp%2Fplan%2F");
    for (const bad of ["https://evil.example/", "//evil.example", "/admin/", "/recuperar/nueva/", "/appx/", "javascript:alert(1)", "", null]) {
      expect(acceptTermsUrl(bad as never), String(bad)).toBe("/aceptar-condiciones/");
    }
  });

  it("acceptanceDestination: tras aceptar, de vuelta a /app/ o a la ruta de /app pedida; nada externo", () => {
    expect(acceptanceDestination(null)).toBe("/app/");
    expect(acceptanceDestination("/app/plan/")).toBe("/app/plan/");
    expect(acceptanceDestination("/app/bienvenida/")).toBe("/app/bienvenida/");
    for (const bad of ["https://evil.example/", "//evil.example", "/\\evil.example", "/admin/", "/acceso/", "/aceptar-condiciones/", 5, {}]) {
      expect(acceptanceDestination(bad as never), String(bad)).toBe("/app/");
    }
  });

  it("TEAM: la pantalla de aceptar condiciones puede volver a EXACTAMENTE /invitacion/continuar/ y a nada más de /invitacion/", () => {
    expect(acceptTermsUrl("/invitacion/continuar/")).toBe("/aceptar-condiciones/?next=%2Finvitacion%2Fcontinuar%2F");
    expect(acceptanceDestination("/invitacion/continuar/")).toBe("/invitacion/continuar/");
    const token = "k".repeat(43);
    for (const bad of [`/invitacion/${token}/`, "/invitacion/", "/invitacion", "/invitacion/continuar", "/invitacion/continuar/otra/", "/invitacion/continuar/?x=1", "/invitacion/continuar/#a", "/invitacion/continuar//", "/invitacion/Continuar/", "/invitacion/continuar/%2e%2e/"]) {
      expect(acceptTermsUrl(bad), bad).toBe("/aceptar-condiciones/");
      expect(acceptanceDestination(bad), bad).toBe("/app/");
    }
  });

  it("OFFERS O3: la pantalla de aceptar condiciones puede volver a EXACTAMENTE /oferta/continuar/ y nunca a la ruta con el token", () => {
    expect(acceptTermsUrl("/oferta/continuar/")).toBe("/aceptar-condiciones/?next=%2Foferta%2Fcontinuar%2F");
    expect(acceptanceDestination("/oferta/continuar/")).toBe("/oferta/continuar/");
    const token = "k".repeat(43);
    for (const bad of [`/oferta/${token}/`, "/oferta/", "/oferta", "/oferta/continuar", "/oferta/continuar/?pago=ok", "/oferta/continuar/#a", "/oferta/Continuar/", "/oferta/continuar/%2e%2e/"]) {
      expect(acceptTermsUrl(bad), bad).toBe("/aceptar-condiciones/");
      expect(acceptanceDestination(bad), bad).toBe("/app/");
    }
  });

  it("isAppPath", () => {
    for (const p of ["/app", "/app/", "/app/plan/", "/app?x=1", "/app/bienvenida/#a"]) expect(isAppPath(p), p).toBe(true);
    for (const p of ["/application/", "/appx", "/", "/acceso/", "/admin/app/", ""]) expect(isAppPath(p), p).toBe(false);
  });
});

describe("requireSessionUser: la guarda de /app/ y de cada acción", () => {
  it("sin aceptación vigente → /aceptar-condiciones/ (con el destino de /app pedido)", async () => {
    for (const profile of [{ ...OK, terms_version: null, business_declared_at: null }, { ...OK, privacy_accepted_at: null }, null]) {
      h.client = client(profile);
      expect(await redirectOf(() => requireSessionUser("/app/plan/")), JSON.stringify(profile)).toBe("/aceptar-condiciones/?next=%2Fapp%2Fplan%2F");
    }
    h.client = client(null);
    expect(await redirectOf(() => requireSessionUser("/app/"))).toBe("/aceptar-condiciones/");
  });

  it("con una versión de condiciones anterior a TERMS_VERSION (subida de versión) → de nuevo a aceptar", async () => {
    h.client = client({ ...OK, terms_version: "2026-11-01" });
    expect(await redirectOf(() => requireSessionUser("/app/"))).toBe("/aceptar-condiciones/");
  });

  it("con la versión vigente devuelve la sesión y consulta solo las columnas de aceptación del propio usuario", async () => {
    const c = client(OK);
    h.client = c;
    const r = await requireSessionUser("/app/");
    expect(r.user).toMatchObject({ id: "u1" });
    expect(c.from).toHaveBeenCalledWith("profiles");
    expect(c.select).toHaveBeenCalledWith("privacy_accepted_at, terms_version, business_declared_at");
    expect(c.eq).toHaveBeenCalledWith("id", "u1");
  });

  it("falla cerrado: un error de lectura o una excepción NO dejan pasar", async () => {
    h.client = client(OK, { error: true });
    expect(await redirectOf(() => requireSessionUser("/app/"))).toBe("/aceptar-condiciones/");
    h.client = client(OK, { throws: true });
    expect(await redirectOf(() => requireSessionUser("/app/"))).toBe("/aceptar-condiciones/");
  });

  it("allowPendingTerms (solo la pantalla de aceptación y la recuperación de contraseña) no consulta el perfil", async () => {
    const c = client(null);
    h.client = c;
    await expect(requireSessionUser("/aceptar-condiciones/", { allowPendingTerms: true })).resolves.toMatchObject({ user: { id: "u1" } });
    expect(c.from).not.toHaveBeenCalled();
  });

  it("sin sesión, /acceso/; con segundo factor pendiente, el desafío, antes de mirar la aceptación", async () => {
    const c = client(null);
    h.client = c;
    h.state = null;
    expect(await redirectOf(() => requireSessionUser("/app/plan/"))).toBe("/acceso/?next=%2Fapp%2Fplan%2F");
    h.state = { user: { id: "u1" }, amr: [], blocked: true };
    expect(await redirectOf(() => requireSessionUser("/app/plan/"))).toMatch(/^\/acceso\/mfa\//);
    expect(c.from).not.toHaveBeenCalled();
    h.client = null;
    expect(await redirectOf(() => requireSessionUser("/app/"))).toBe("/acceso/");
  });

  it("requireCurrentAcceptance (para ofertas y otras rutas que ya tienen cliente): mismo criterio", async () => {
    expect(await redirectOf(() => requireCurrentAcceptance(client(OK) as never, "u1", "/app/ofertas/x/"))).toBeNull();
    expect(await redirectOf(() => requireCurrentAcceptance(client({ ...OK, terms_version: "1999-01-01" }) as never, "u1", "/app/ofertas/x/"))).toBe("/aceptar-condiciones/?next=%2Fapp%2Fofertas%2Fx%2F");
  });
});

describe("retorno de Google (landAfterSession): quien no ha aceptado aterriza en /aceptar-condiciones/", () => {
  const probe = (profile: unknown) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: profile }) }) }) }) }) as never;
  const sessionState = async () => ({ user: { id: "u1" }, blocked: false }) as never;
  const DONE = { onboarding_step: "done", ...OK };

  it("alta con Google (perfil sin aceptación) → pantalla de aceptación, no /app/ ni la bienvenida", async () => {
    expect(await landAfterSession("/app/", { supabase: probe({ onboarding_step: "start", privacy_accepted_at: null, terms_version: null, business_declared_at: null }), sessionState })).toBe("/aceptar-condiciones/");
    expect(await landAfterSession("/app/bienvenida/", { supabase: probe({ onboarding_step: "start", privacy_accepted_at: null, terms_version: null, business_declared_at: null }), sessionState })).toBe("/aceptar-condiciones/?next=%2Fapp%2Fbienvenida%2F");
  });

  it("inicio de sesión de quien aceptó una versión anterior (o ninguna) → aceptación, conservando el destino de /app", async () => {
    expect(await landAfterSession("/app/plan/", { supabase: probe({ ...DONE, terms_version: "2026-01-01" }), sessionState })).toBe("/aceptar-condiciones/?next=%2Fapp%2Fplan%2F");
    expect(await landAfterSession("/app/", { supabase: probe({ ...DONE, business_declared_at: null }), sessionState })).toBe("/aceptar-condiciones/");
  });

  it("falla cerrado: sin perfil legible, a la pantalla de aceptación", async () => {
    expect(await landAfterSession("/app/", { supabase: probe(null), sessionState })).toBe("/aceptar-condiciones/");
  });

  it("con aceptación vigente sigue como antes (incorporación o destino)", async () => {
    expect(await landAfterSession("/app/", { supabase: probe(DONE), sessionState })).toBe("/app/");
    expect(await landAfterSession("/app/", { supabase: probe({ ...DONE, onboarding_step: "start" }), sessionState })).toBe("/app/bienvenida/");
    expect(await landAfterSession("/app/plan/", { supabase: probe(DONE), sessionState })).toBe("/app/plan/");
  });

  it("fuera de /app (recuperación de contraseña) se respeta el destino sin consultar el perfil", async () => {
    const from = vi.fn();
    expect(await landAfterSession("/recuperar/nueva/", { supabase: { from } as never, sessionState })).toBe("/recuperar/nueva/");
    expect(from).not.toHaveBeenCalled();
  });
});

describe("aceptar condiciones (acceptTermsCore)", () => {
  const input = (o: Partial<Record<"terms" | "business" | "privacy", unknown>> = {}) => ({ terms: "1", business: "1", privacy: "1", ...o });
  function deps(over: { profiles?: unknown[]; privacy?: { data?: unknown; error?: unknown }; terms?: { data?: unknown; error?: unknown } } = {}) {
    const profiles = [...(over.profiles ?? [{ privacy_accepted_at: null, terms_version: null, business_declared_at: null }])];
    const rpc = vi.fn(async (fn: string, _a: unknown) => {
      const r = fn === "accept_terms" ? (over.terms ?? { data: true }) : (over.privacy ?? { data: true });
      return { data: r.data ?? null, error: r.error ?? null };
    });
    const first = vi.fn();
    const d: AcceptDeps = { rpc: rpc as AcceptDeps["rpc"], readProfile: async () => (profiles.length > 1 ? profiles.shift()! : profiles[0]) as never, onFirstAcceptance: first };
    return { d, rpc, first };
  }

  it("sin las casillas obligatorias marcadas no llama a la base de datos y dice cuál falta", async () => {
    for (const [o, error] of [
      [{ terms: null }, "terms"],
      [{ terms: "0" }, "terms"],
      [{ terms: "true" }, "terms"],
      [{ business: undefined }, "business"],
      [{ business: "" }, "business"],
      [{ privacy: null }, "privacy"],
    ] as const) {
      const f = deps();
      expect(await acceptTermsCore(f.d, input(o)), JSON.stringify(o)).toEqual({ ok: false, state: { error } });
      expect(f.rpc).not.toHaveBeenCalled();
    }
  });

  it("registra la política (si no constaba) y las condiciones vigentes; la bienvenida solo con la primera aceptación de la política", async () => {
    const f = deps();
    expect(await acceptTermsCore(f.d, input())).toEqual({ ok: true });
    expect(f.rpc).toHaveBeenNthCalledWith(1, "accept_privacy_policy", { p_version: PRIVACY_POLICY_VERSION });
    expect(f.rpc).toHaveBeenNthCalledWith(2, "accept_terms", { p_version: TERMS_VERSION, p_business: true });
    expect(f.first).toHaveBeenCalledTimes(1);
  });

  it("quien ya aceptó la política (subida de TERMS_VERSION) solo acepta las condiciones: ni casilla de política ni segunda bienvenida", async () => {
    const f = deps({ profiles: [{ privacy_accepted_at: "2026-12-04T00:00:00Z", terms_version: "2026-11-01", business_declared_at: "2026-11-01T00:00:00Z" }] });
    expect(await acceptTermsCore(f.d, input({ privacy: null }))).toEqual({ ok: true });
    expect(f.rpc).toHaveBeenCalledTimes(1);
    expect(f.rpc).toHaveBeenCalledWith("accept_terms", { p_version: TERMS_VERSION, p_business: true });
    expect(f.first).not.toHaveBeenCalled();
  });

  it("doble envío (la RPC devuelve false pero ya constaba): adelante, sin segunda bienvenida", async () => {
    const done = { privacy_accepted_at: "2026-12-05T00:00:00Z", terms_version: TERMS_VERSION, business_declared_at: "2026-12-05T00:00:00Z" };
    const f = deps({ profiles: [done], terms: { data: false } });
    expect(await acceptTermsCore(f.d, input())).toEqual({ ok: true });
    expect(f.first).not.toHaveBeenCalled();
  });

  it("rechazada por la base de datos (versión distinta, sesión anónima, aal1), con error, o lanzando: «rejected», sin bienvenida falsa", async () => {
    for (const f of [deps({ terms: { data: false } }), deps({ terms: { error: { message: "x" } } }), deps({ privacy: { data: false } }), deps({ privacy: { error: { message: "x" } } })]) {
      expect(await acceptTermsCore(f.d, input())).toEqual({ ok: false, state: { error: "rejected" } });
    }
    const boom = deps();
    boom.d.rpc = (async () => {
      throw new Error("red");
    }) as AcceptDeps["rpc"];
    expect(await acceptTermsCore(boom.d, input())).toEqual({ ok: false, state: { error: "rejected" } });
  });

  it("sin perfil (no se puede leer): no se da por aceptado", async () => {
    const f = deps({ profiles: [null], terms: { data: false }, privacy: { data: false } });
    expect(await acceptTermsCore(f.d, input())).toEqual({ ok: false, state: { error: "rejected" } });
  });
});
