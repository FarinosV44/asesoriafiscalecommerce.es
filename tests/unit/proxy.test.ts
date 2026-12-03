import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { getScriptNonceFromHeader } from "next/dist/server/app-render/get-script-nonce-from-header";
import { decideProxy, type ProxyEnv, type ProxyInput } from "@/lib/security/proxy-decision";

/** Sesión simulada de Supabase para privateAreaProxy (sin red). */
const session: { user: null | { id: string; factors?: { factor_type: string; status: string }[] }; aal: string | null } = { user: null, aal: null };
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: session.user } }),
      getClaims: async () => ({ data: session.user ? { claims: { aal: session.aal, session_id: "s1" } } : null }),
    },
  }),
}));

const { proxy, config } = await import("@/proxy");

const basic = (u: string, p: string) => `Basic ${Buffer.from(`${u}:${p}`).toString("base64")}`;
const ADMIN: ProxyEnv = { adminUser: "adm", adminPassword: "a:pw" };
const STAGING: ProxyEnv = { stagingUser: "stg", stagingPassword: "spw" };
const input = (pathname: string, over: Partial<ProxyInput> = {}): ProxyInput => ({ pathname, method: "GET", accept: "text/html", authorization: null, ...over });

describe("decideProxy: /interno (D-028, sin cambios)", () => {
  it("sin ADMIN_* configurado, desactivado (404)", () => {
    expect(decideProxy(input("/interno/solicitudes/"), {})).toEqual({ action: "internal-disabled" });
  });
  it("sin credenciales o con otras, pide Basic Auth; con las buenas, pasa", () => {
    expect(decideProxy(input("/interno/solicitudes/"), ADMIN)).toEqual({ action: "challenge", realm: "ECC interno" });
    expect(decideProxy(input("/interno/solicitudes/", { authorization: basic("adm", "otra") }), ADMIN)).toEqual({ action: "challenge", realm: "ECC interno" });
    expect(decideProxy(input("/interno/solicitudes/", { authorization: basic("adm", "a:pw") }), ADMIN)).toEqual({ action: "next" });
  });
  it("una ruta codificada (/%69nterno/) también pide contraseña (Next la decodifica antes de enrutar)", () => {
    expect(decideProxy(input("/%69nterno/solicitudes/"), ADMIN)).toEqual({ action: "challenge", realm: "ECC interno" });
  });
});

describe("decideProxy: /admin (doble guarda D-054: Basic Auth y después sesión)", () => {
  it("sin ADMIN_* configurado, la 404 fija (falla cerrado), también con la contraseña de staging", () => {
    expect(decideProxy(input("/admin/"), {})).toEqual({ action: "admin-not-found" });
    expect(decideProxy(input("/admin/", { authorization: basic("stg", "spw") }), STAGING)).toEqual({ action: "admin-not-found" });
  });
  it("sin Basic Auth válida, 401", () => {
    for (const p of ["/admin/", "/admin/solicitudes/", "/%61dmin/", "/ADMIN/"]) expect(decideProxy(input(p), ADMIN)).toEqual({ action: "challenge", realm: "ECC interno" });
  });
  it("con Basic Auth válida, pasa a la sesión (privateAreaProxy sin redirección)", () => {
    expect(decideProxy(input("/admin/seo/", { authorization: basic("adm", "a:pw") }), ADMIN)).toEqual({ action: "private", area: "admin" });
  });
  it("en staging, /admin usa las credenciales del panel, no las de staging (el navegador envía una sola)", () => {
    const env = { ...ADMIN, ...STAGING };
    expect(decideProxy(input("/admin/", { authorization: basic("adm", "a:pw") }), env)).toEqual({ action: "private", area: "admin" });
    expect(decideProxy(input("/admin/", { authorization: basic("stg", "spw") }), env)).toEqual({ action: "challenge", realm: "ECC interno" });
  });
});

describe("decideProxy: staging", () => {
  it("todo pide contraseña de staging salvo las exenciones", () => {
    expect(decideProxy(input("/"), STAGING)).toEqual({ action: "challenge", realm: "ECC staging" });
    expect(decideProxy(input("/app/"), STAGING)).toEqual({ action: "challenge", realm: "ECC staging" });
    expect(decideProxy(input("/acceso/"), STAGING)).toEqual({ action: "challenge", realm: "ECC staging" });
    expect(decideProxy(input("/api/leads/", { method: "POST" }), STAGING)).toEqual({ action: "challenge", realm: "ECC staging" });
  });
  it.each(["/api/health/", "/api/health", "/auth/callback/", "/auth/confirm/", "/api/stripe/webhook/", "/api/stripe/reconcile/"])("%s no pide contraseña de staging", (p) => {
    expect(decideProxy(input(p, { method: "POST" }), STAGING)).toEqual({ action: "next" });
  });
  it("con la contraseña de staging, /app sigue pidiendo sesión", () => {
    expect(decideProxy(input("/app/", { authorization: basic("stg", "spw") }), STAGING)).toEqual({ action: "private", area: "app" });
  });
  it("sin STAGING_* (producción), el sitio público pasa", () => {
    expect(decideProxy(input("/"), {})).toEqual({ action: "next" });
  });
});

describe("decideProxy: /app y Markdown", () => {
  it("/app y sus variantes codificadas van a la sesión", () => {
    for (const p of ["/app/", "/app/paises/", "/%61pp/"]) expect(decideProxy(input(p), {})).toEqual({ action: "private", area: "app" });
    expect(decideProxy(input("/applet/"), {})).toEqual({ action: "next" });
  });
  it("Markdown por Accept en páginas públicas, igual que antes", () => {
    const md = { accept: "text/markdown, text/html;q=0.5" };
    expect(decideProxy(input("/", md), {})).toEqual({ action: "markdown", target: "/api/md/index/" });
    expect(decideProxy(input("/servicios/oss/", md), {})).toEqual({ action: "markdown", target: "/api/md/servicios/oss/" });
    expect(decideProxy(input("/servicios/oss/", { ...md, method: "POST" }), {})).toEqual({ action: "next" });
    expect(decideProxy(input("/api/leads/", md), {})).toEqual({ action: "next" });
    expect(decideProxy(input("/og.png", md), {})).toEqual({ action: "next" });
  });
  it("nunca Markdown en las rutas de la plataforma", () => {
    const md = { accept: "text/markdown" };
    for (const p of ["/acceso/", "/registro/", "/auth/confirm/", "/nf-404/"]) expect(decideProxy(input(p, md), {})).toEqual({ action: "next" });
  });
});

describe("matcher: el webhook de Stripe no pasa por el proxy (tope de cuerpo de 128 KB)", () => {
  const nextConfig = { trailingSlash: true };
  it.each(["/api/stripe/webhook/", "/api/stripe/webhook", "/_next/static/chunks/a.js", "/brand/logo.svg", "/og.png"])("%s queda fuera", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url, nextConfig })).toBe(false);
  });
  it.each(["/", "/app/", "/admin/", "/api/stripe/reconcile/", "/api/stripe/webhooks-test/", "/api/leads/", "/acceso/", "/embed/x/"])("%s pasa por el proxy", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url, nextConfig })).toBe(true);
  });
});

describe("proxy() de punta a punta (NextRequest)", () => {
  beforeEach(() => {
    vi.stubEnv("ADMIN_USER", "adm");
    vi.stubEnv("ADMIN_PASSWORD", "a:pw");
    vi.stubEnv("STAGING_USER", "");
    vi.stubEnv("STAGING_PASSWORD", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    session.user = null;
    session.aal = null;
  });
  afterEach(() => vi.unstubAllEnvs());

  const req = (path: string, headers: Record<string, string> = {}, method = "GET") => new NextRequest(`https://ecc.test${path}`, { headers, method });
  const rewriteOf = (res: Response) => res.headers.get("x-middleware-rewrite");

  it("/app anónimo: 307 a /acceso/?next=, con noindex, private no-store y CSP con nonce", async () => {
    const res = await proxy(req("/app/paises/"));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname + new URL(res.headers.get("location")!).search).toBe(`/acceso/?next=${encodeURIComponent("/app/paises/")}`);
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(getScriptNonceFromHeader(res.headers.get("content-security-policy")!)).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });

  it("/admin anónimo con Basic Auth: reescritura a la 404 fija, igual para cualquier subruta", async () => {
    for (const p of ["/admin/", "/admin/solicitudes/ECC-1/", "/admin/no-existe/?x=1"]) {
      const res = await proxy(req(p, { authorization: basic("adm", "a:pw") }));
      expect(new URL(rewriteOf(res)!).pathname, p).toBe("/nf-404/");
      expect(new URL(rewriteOf(res)!).search).toBe("");
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("content-security-policy")).toContain("'strict-dynamic'");
    }
  });

  it("/admin sin Basic Auth: 401; sin ADMIN_* configurado: la misma 404 fija", async () => {
    expect((await proxy(req("/admin/"))).status).toBe(401);
    vi.stubEnv("ADMIN_USER", "");
    const res = await proxy(req("/admin/"));
    expect(new URL(rewriteOf(res)!).pathname).toBe("/nf-404/");
  });

  it("con Supabase configurado: /app sin sesión redirige; con TOTP y aal1, a /acceso/mfa/; con aal2 pasa", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-publica-de-prueba");
    expect(new URL((await proxy(req("/app/"))).headers.get("location")!).pathname).toBe("/acceso/");

    session.user = { id: "u1", factors: [{ factor_type: "totp", status: "verified" }] };
    session.aal = "aal1";
    const mfa = await proxy(req("/app/plan/?x=1"));
    expect(mfa.status).toBe(307);
    const loc = new URL(mfa.headers.get("location")!);
    expect(loc.pathname).toBe("/acceso/mfa/");
    expect(loc.searchParams.get("next")).toBe("/app/plan/?x=1");

    session.aal = "aal2";
    const ok = await proxy(req("/app/plan/"));
    expect(ok.headers.get("x-middleware-next")).toBe("1");
    expect(ok.headers.get("cache-control")).toBe("private, no-store");
    expect(ok.headers.get("content-security-policy")).toContain("connect-src 'self' https://proyecto.supabase.co");
  });

  it("con Supabase configurado: /admin con Basic Auth y sin sesión, 404 fija; con sesión pasa a la guarda del servidor", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-publica-de-prueba");
    const auth = { authorization: basic("adm", "a:pw") };
    expect(new URL(rewriteOf(await proxy(req("/admin/", auth)))!).pathname).toBe("/nf-404/");
    session.user = { id: "staff-1", factors: [] };
    session.aal = "aal1";
    const res = await proxy(req("/admin/", auth));
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(rewriteOf(res)).toBeNull();
  });

  it("descarta la CSP y el nonce que envía el cliente y pone uno propio en la petición", async () => {
    const res = await proxy(req("/acceso/", { "content-security-policy": "script-src 'nonce-AAAA'", "x-nonce": "AAAA", "content-security-policy-report-only": "x" }));
    const csp = res.headers.get("content-security-policy")!;
    expect(getScriptNonceFromHeader(csp)).not.toBe("AAAA");
    // La CSP que viaja a la página (cabecera de petición reescrita) es la misma que la de la respuesta.
    expect(res.headers.get("x-middleware-request-content-security-policy")).toBe(csp);
    expect(res.headers.get("x-middleware-request-x-nonce")).toBeNull();
    expect(res.headers.get("x-middleware-request-content-security-policy-report-only")).toBeNull();
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("las páginas públicas no cambian: sin CSP del proxy (queda la de next.config), sin noindex, Markdown por Accept", async () => {
    const home = await proxy(req("/"));
    expect(home.headers.get("x-middleware-next")).toBe("1");
    expect(home.headers.get("content-security-policy")).toBeNull();
    expect(home.headers.get("x-robots-tag")).toBeNull();
    expect(home.headers.get("cache-control")).toBeNull();
    const md = await proxy(req("/servicios/", { accept: "text/markdown" }));
    expect(new URL(rewriteOf(md)!).pathname).toBe("/api/md/servicios/");
    // /planes: CSP estricta pero indexable y con analítica permitida.
    const planes = await proxy(req("/planes/"));
    expect(planes.headers.get("content-security-policy")).toContain("https://www.googletagmanager.com");
    expect(planes.headers.get("x-robots-tag")).toBeNull();
  });

  it("/auth/callback y /auth/confirm: noindex y private aunque no lleven sesión; en staging, sin contraseña", async () => {
    vi.stubEnv("STAGING_USER", "stg");
    vi.stubEnv("STAGING_PASSWORD", "spw");
    for (const p of ["/auth/callback/?code=x", "/auth/confirm/?token_hash=x&type=email"]) {
      const res = await proxy(req(p));
      expect(res.status, p).toBe(200);
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      expect(res.headers.get("cache-control")).toBe("private, no-store");
    }
    expect((await proxy(req("/"))).status).toBe(401);
    expect((await proxy(req("/api/stripe/reconcile/", {}, "POST"))).status).toBe(200);
  });

  it("/interno autorizado conserva noindex y no-store", async () => {
    const res = await proxy(req("/interno/solicitudes/", { authorization: basic("adm", "a:pw") }));
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
