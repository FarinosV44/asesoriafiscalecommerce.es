import { describe, expect, it, vi } from "vitest";
import { TERMS_VERSION } from "@/content/site";
import { landAfterSession, resolveAuthCallback, type CallbackDeps, type CallbackParams, type CallbackSupabase, type ProfileProbe } from "@/lib/auth/callback";

const params = (over: Partial<CallbackParams> = {}): CallbackParams => ({ code: "abc", next: null, error: null, errorCode: null, ...over });

/** Doble de Supabase: canje del código y lectura del perfil. */
function fake(opts: { exchangeError?: boolean; throws?: boolean; profile?: ProfileProbe | null; blocked?: boolean; noUser?: boolean; syncThrows?: boolean } = {}) {
  const exchange = vi.fn(async () => {
    if (opts.throws) throw new Error("red");
    return { error: opts.exchangeError ? { message: "invalid flow state" } : null };
  });
  const profileQuery = vi.fn(() => ({ eq: () => ({ maybeSingle: async () => ({ data: opts.profile ?? null }) }) }));
  const supabase = { auth: { exchangeCodeForSession: exchange }, from: vi.fn(() => ({ select: profileQuery })) } as unknown as CallbackSupabase;
  const syncProfile = vi.fn(async () => {
    if (opts.syncThrows) throw new Error("rls");
  });
  const deps: CallbackDeps = {
    supabase,
    sessionState: async () => (opts.noUser ? null : ({ user: { id: "u1" }, blocked: !!opts.blocked } as never)),
    syncProfile,
  };
  return { deps, exchange, profileQuery, syncProfile };
}
// Con la aceptación vigente de condiciones (LEGAL-2): sin ella el retorno lleva a /aceptar-condiciones/ (tests/unit/terms-gate.test.ts).
const ACCEPTED = { privacy_accepted_at: "2026-12-05T10:00:00Z", terms_version: TERMS_VERSION, business_declared_at: "2026-12-05T10:00:00Z" };
const DONE: ProfileProbe = { onboarding_step: "done", ...ACCEPTED };
const NEW: ProfileProbe = { onboarding_step: "start", ...ACCEPTED };

describe("/auth/callback: canje del código", () => {
  it("canjea el código y lleva a /app/ a un usuario ya incorporado", async () => {
    const f = fake({ profile: DONE });
    expect(await resolveAuthCallback(params({ code: "el-codigo" }), f.deps)).toBe("/app/");
    expect(f.exchange).toHaveBeenCalledWith("el-codigo");
  });

  it("sin código, sin Supabase o con error del canje → /acceso/?error=enlace (sin consultar el perfil)", async () => {
    const f = fake({ exchangeError: true });
    expect(await resolveAuthCallback(params(), f.deps)).toBe("/acceso/?error=enlace");
    expect(f.profileQuery).not.toHaveBeenCalled();
    expect(await resolveAuthCallback(params({ code: null }), fake().deps)).toBe("/acceso/?error=enlace");
    expect(await resolveAuthCallback(params(), { ...fake().deps, supabase: null })).toBe("/acceso/?error=enlace");
  });

  it("una excepción en el canje (red) no revienta: error de enlace", async () => {
    expect(await resolveAuthCallback(params(), fake({ throws: true }).deps)).toBe("/acceso/?error=enlace");
  });

  it("si tras el canje no hay usuario verificable, no se inicia sesión", async () => {
    expect(await resolveAuthCallback(params(), fake({ noUser: true }).deps)).toBe("/acceso/?error=enlace");
  });

  it("errores del proveedor, sin intentar canjear", async () => {
    const f = fake();
    expect(await resolveAuthCallback(params({ code: null, error: "server_error", errorCode: "unexpected_failure" }), f.deps)).toBe("/acceso/?error=google");
    expect(await resolveAuthCallback(params({ error: "invalid_request", errorCode: "bad_oauth_callback" }), f.deps)).toBe("/acceso/?error=google");
    expect(f.exchange).not.toHaveBeenCalled();
  });

  it("«cancelado» solo con access_denied y sin error_code; con cualquier código es un fallo", async () => {
    const f = fake();
    for (const errorCode of [null, ""]) expect(await resolveAuthCallback(params({ code: null, error: "access_denied", errorCode }), f.deps)).toBe("/acceso/?error=google_cancelado");
    for (const errorCode of ["server_error", "provider_email_needs_verification", "access_denied"]) {
      expect(await resolveAuthCallback(params({ code: null, error: "access_denied", errorCode }), f.deps), errorCode).toBe("/acceso/?error=google");
    }
    expect(await resolveAuthCallback(params({ code: null, error: "server_error", errorCode: null }), f.deps)).toBe("/acceso/?error=google");
  });
});

describe("/auth/callback: destino (sin redirección abierta)", () => {
  it("respeta un destino interno", async () => {
    expect(await resolveAuthCallback(params({ next: "/app/paises/?y=2026" }), fake({ profile: DONE }).deps)).toBe("/app/paises/?y=2026");
    expect(await resolveAuthCallback(params({ next: "/recuperar/nueva/" }), fake({ profile: DONE }).deps)).toBe("/recuperar/nueva/");
  });

  it.each(["https://evil.example/", "//evil.example/", "/\\evil.example", "javascript:alert(1)", "evil.example"])("descarta el destino %s", async (next) => {
    expect(await resolveAuthCallback(params({ next }), fake({ profile: DONE }).deps)).toBe("/app/");
  });

  it("un destino externo con MFA pendiente tampoco se cuela en el desafío", async () => {
    expect(await resolveAuthCallback(params({ next: "https://evil.example/" }), fake({ blocked: true }).deps)).toBe("/acceso/mfa/?next=%2Fapp%2F");
  });
});

describe("/auth/callback: segundo factor", () => {
  it("con factor TOTP verificado y sesión aal1 → desafío con el destino codificado, sin tocar el perfil", async () => {
    const f = fake({ blocked: true });
    expect(await resolveAuthCallback(params({ next: "/app/paises/?a=1&b=2" }), f.deps)).toBe("/acceso/mfa/?next=%2Fapp%2Fpaises%2F%3Fa%3D1%26b%3D2");
    // La RLS exige aal2 para leer el perfil: ni se consulta ni se escribe.
    expect(f.profileQuery).not.toHaveBeenCalled();
    expect(f.syncProfile).not.toHaveBeenCalled();
  });

  it("sin factor (o ya aal2) va directa al destino", async () => {
    expect(await resolveAuthCallback(params({ next: "/app/paises/" }), fake({ profile: DONE, blocked: false }).deps)).toBe("/app/paises/");
  });
});

describe("/auth/callback: alta nueva, datos de empresa y bienvenida", () => {
  it("perfil sin terminar la incorporación, entrando por /app/ (o sin next) → /app/bienvenida/", async () => {
    expect(await resolveAuthCallback(params(), fake({ profile: NEW }).deps)).toBe("/app/bienvenida/");
    expect(await resolveAuthCallback(params({ next: "/app/" }), fake({ profile: NEW }).deps)).toBe("/app/bienvenida/");
    expect(await resolveAuthCallback(params({ next: "/app/bienvenida/" }), fake({ profile: NEW }).deps)).toBe("/app/bienvenida/");
  });

  it("sin fila de perfil legible → /aceptar-condiciones/ (falla cerrado: sin perfil no hay aceptación)", async () => {
    expect(await resolveAuthCallback(params(), fake({ profile: null }).deps)).toBe("/aceptar-condiciones/");
  });

  it("un destino concreto (incluida la recuperación de contraseña) nunca se pisa con la bienvenida", async () => {
    for (const next of ["/app/paises/", "/app/ajustes/seguridad/"]) {
      expect(await resolveAuthCallback(params({ next }), fake({ profile: NEW }).deps), next).toBe(next);
    }
    for (const next of ["/recuperar/nueva/", "/planes/"]) {
      const f = fake({ profile: NEW });
      expect(await resolveAuthCallback(params({ next }), f.deps), next).toBe(next);
      expect(f.profileQuery, next).not.toHaveBeenCalled();
    }
  });

  it("copia los datos de empresa del alta al perfil con la sesión verificada, antes de decidir el destino", async () => {
    const f = fake({ profile: NEW });
    await resolveAuthCallback(params(), f.deps);
    expect(f.syncProfile).toHaveBeenCalledTimes(1);
    expect(f.syncProfile).toHaveBeenCalledWith({ id: "u1" });
  });

  it("si la copia falla, el acceso sigue (la bienvenida vuelve a pedir los datos)", async () => {
    expect(await resolveAuthCallback(params(), fake({ profile: NEW, syncThrows: true }).deps)).toBe("/app/bienvenida/");
  });

  it("el perfil se lee por la incorporación y por la aceptación de condiciones (LEGAL-2); el callback no escribe ninguna aceptación", async () => {
    const f = fake({ profile: NEW });
    await resolveAuthCallback(params(), f.deps);
    expect(f.profileQuery).toHaveBeenCalledWith("onboarding_step, privacy_accepted_at, terms_version, business_declared_at");
  });

  it("alta con Google (sin aceptación): a /aceptar-condiciones/ antes que a la bienvenida; con destino de /app, lo conserva", async () => {
    const none: ProfileProbe = { onboarding_step: "start", privacy_accepted_at: null, terms_version: null, business_declared_at: null };
    expect(await resolveAuthCallback(params(), fake({ profile: none }).deps)).toBe("/aceptar-condiciones/");
    expect(await resolveAuthCallback(params({ next: "/app/plan/" }), fake({ profile: none }).deps)).toBe("/aceptar-condiciones/?next=%2Fapp%2Fplan%2F");
    expect(await resolveAuthCallback(params({ next: "/app/" }), fake({ profile: { ...DONE, terms_version: "2026-01-01" } }).deps)).toBe("/aceptar-condiciones/");
  });
});

describe("/auth/continue: tras confirmar el correo con nuestro enlace", () => {
  it("landAfterSession lleva a la bienvenida si falta la incorporación, y sincroniza", async () => {
    const f = fake({ profile: NEW });
    expect(await landAfterSession("/app/", { supabase: f.deps.supabase!, sessionState: f.deps.sessionState, syncProfile: f.deps.syncProfile })).toBe("/app/bienvenida/");
    expect(f.syncProfile).toHaveBeenCalled();
  });
  it("sin sesión → /acceso/?error=enlace", async () => {
    const f = fake({ noUser: true });
    expect(await landAfterSession("/app/", { supabase: f.deps.supabase!, sessionState: f.deps.sessionState, syncProfile: f.deps.syncProfile })).toBe("/acceso/?error=enlace");
  });
});
