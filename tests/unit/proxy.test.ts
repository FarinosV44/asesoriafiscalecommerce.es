import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getScriptNonceFromHeader } from "next/dist/server/app-render/get-script-nonce-from-header";
import { basicAuthorized, decideProxy, negotiatesMarkdown, type ProxyEnv, type ProxyInput } from "@/lib/security/proxy-decision";

/** Sesión simulada de Supabase para privateAreaProxy (sin red). */
const session: {
  user: null | { id: string; email?: string; email_confirmed_at?: string; factors?: { id?: string; factor_type: string; status: string }[] };
  aal: string | null;
  amr?: unknown;
  /** Fila de staff del propio usuario (la lee el proxy con su sesión, por RLS); null = sin fila. */
  staff: { role: string; active: boolean; totp_factor_id: string | null } | null;
  /** Veces que se leyó la tabla staff. */
  staffReads: number;
} = { user: null, aal: null, staff: null, staffReads: 0 };
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: session.user } }),
      getClaims: async () => ({ data: session.user ? { claims: { aal: session.aal, amr: session.amr, session_id: "s1" } } : null }),
    },
    from: (table: string) => {
      if (table !== "staff") throw new Error(`el proxy solo debe leer staff, no ${table}`);
      session.staffReads++;
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: session.staff, error: null }) }) }) };
    },
  }),
}));

const { proxy, config } = await import("@/proxy");
const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
// Las utilidades de Next parchean console.warn y, fuera de un servidor Next, ese parche falla («AsyncLocalStorage accessed in
// runtime where it is not available»). limitIp avisa por console.warn sin IP identificable: aquí se silencia.
vi.spyOn(console, "warn").mockImplementation(() => {});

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

describe("decideProxy: /admin (D-086: sin Basic Auth; solo la sesión)", () => {
  it("nunca pide Basic Auth: con o sin ADMIN_*, en staging o con un bloqueo de IP, pasa a la sesión (que da la 404 fija a quien no es admin)", () => {
    for (const p of ["/admin/", "/admin/solicitudes/", "/%61dmin/", "/ADMIN/"]) {
      expect(decideProxy(input(p), ADMIN)).toEqual({ action: "private", area: "admin" });
      expect(decideProxy(input(p), {})).toEqual({ action: "private", area: "admin" });
      expect(decideProxy(input(p), { ...ADMIN, ...STAGING })).toEqual({ action: "private", area: "admin" });
      expect(decideProxy(input(p, { authBlocked: true }), ADMIN)).toEqual({ action: "private", area: "admin" });
    }
  });
});

describe("decideProxy: staging", () => {
  it("todo pide contraseña de staging salvo las exenciones", () => {
    expect(decideProxy(input("/"), STAGING)).toEqual({ action: "challenge", realm: "ECC staging" });
    expect(decideProxy(input("/app/"), STAGING)).toEqual({ action: "challenge", realm: "ECC staging" });
    expect(decideProxy(input("/acceso/"), STAGING)).toEqual({ action: "challenge", realm: "ECC staging" });
    expect(decideProxy(input("/api/leads/", { method: "POST" }), STAGING)).toEqual({ action: "challenge", realm: "ECC staging" });
  });
  it.each(["/api/health/", "/api/health", "/auth/callback/", "/auth/confirm/", "/api/stripe/webhook/", "/api/stripe/reconcile/", "/api/cron/housekeeping/", "/api/cron/housekeeping"])("%s no pide contraseña de staging", (p) => {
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
  it("TEAM: /invitacion/continuar/ (exacta) solo refresca la sesión; el resto de /invitacion/ pasa tal cual", () => {
    for (const p of ["/invitacion/continuar/", "/invitacion/continuar", "/%69nvitacion/continuar/"]) expect(decideProxy(input(p), {}), p).toEqual({ action: "private", area: "invitation" });
    for (const p of ["/invitacion/", `/invitacion/${"k".repeat(43)}/`, "/invitacion/continuar/otra/"]) expect(decideProxy(input(p), {}), p).toEqual({ action: "next" });
  });
  it("OFFERS O3: /oferta/continuar/ (exacta) solo refresca la sesión; /oferta/<token>/ pasa tal cual (la ruta cambia el token por la cookie)", () => {
    for (const p of ["/oferta/continuar/", "/oferta/continuar", "/%6Fferta/continuar/", "/OFERTA/continuar/"]) expect(decideProxy(input(p), {}), p).toEqual({ action: "private", area: "offer" });
    for (const p of ["/oferta/", `/oferta/${"k".repeat(43)}/`, "/oferta/continuar/otra/", "/ofertas/"]) expect(decideProxy(input(p), {}), p).toEqual({ action: "next" });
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

describe("matcher: el webhook de Stripe y las subidas de archivos no pasan por el proxy (tope de cuerpo de 128 KB)", () => {
  const nextConfig = { trailingSlash: true };
  it.each(["/api/stripe/webhook/", "/api/stripe/webhook", "/api/app/upload/documentos/", "/api/app/upload/ventas/", "/_next/static/chunks/a.js", "/brand/logo.svg", "/og.png"])("%s queda fuera", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url, nextConfig })).toBe(false);
  });
  it.each(["/", "/app/", "/admin/", "/api/stripe/reconcile/", "/api/cron/housekeeping/", "/api/stripe/webhooks-test/", "/api/stripe/webhook/x/", "/api/stripe/webhookx/", "/api/app/", "/api/app/uploads/", "/api/app/other/upload/", "/api/app/upload/", "/api/app/upload", "/api/app/upload/otra/", "/api/app/upload/ventas/x/", "/api/app/upload/documentos/x/", "/api/app/upload/ventasx/", "/api/app/upload/documentosx/", "/api/app/upload/ventas/../otra/", "/api/leads/", "/acceso/", "/embed/x/"])("%s pasa por el proxy", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url, nextConfig })).toBe(true);
  });
});

describe("matcher: cada ruta de subida existe, está revisada y está fuera del proxy (D7, B3)", () => {
  const UPLOAD_DIR = path.join(process.cwd(), "src/app/api/app/upload");
  // Lista REVISADA de rutas de subida: añadir una carpeta nueva exige revisar su guarda entera y enumerarla aquí y en el matcher.
  const REVIEWED = ["documentos", "ventas"];
  const found = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? found(path.join(dir, e.name)).map((x) => path.posix.join(e.name, x)) : e.name === "route.ts" ? [""] : []));
  const routes = existsSync(UPLOAD_DIR) ? found(UPLOAD_DIR).map((x) => x.replace(/\/$/, "")) : [];
  it("hay al menos una ruta de subida", () => {
    expect(routes.length).toBeGreaterThan(0);
  });
  it.each(routes)("%s está en la lista revisada y no pasa por el proxy", (name) => {
    expect(REVIEWED, `${name}: ruta de subida nueva sin revisar (guarda propia, matcher y esta lista)`).toContain(name);
    expect(unstable_doesMiddlewareMatch({ config, url: `/api/app/upload/${name}/`, nextConfig: { trailingSlash: true } })).toBe(false);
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
    session.amr = undefined;
    session.staff = null;
    session.staffReads = 0;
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

  it("TEAM: /invitacion/continuar/ no redirige a nadie (anónimo, con sesión o con el segundo factor pendiente) y lleva cabeceras privadas y CSP", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-publica-de-prueba");
    const check = (res: Response) => {
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
      expect(res.headers.get("x-middleware-next")).toBe("1");
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
      expect(getScriptNonceFromHeader(res.headers.get("content-security-policy")!)).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    };
    check(await proxy(req("/invitacion/continuar/")));
    session.user = { id: "u1" };
    session.aal = "aal1";
    check(await proxy(req("/invitacion/continuar/")));
    session.user = { id: "u1", factors: [{ factor_type: "totp", status: "verified" }] };
    check(await proxy(req("/invitacion/continuar/")));
    expect(session.staffReads).toBe(0);
    // Sin Supabase configurado también pasa (la página decide).
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    check(await proxy(req("/invitacion/continuar/")));
  });

  it("OFFERS O3: /oferta/continuar/ y /oferta/<token>/ no redirigen a nadie y llevan noindex, no-store, no-referrer y CSP con nonce", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-publica-de-prueba");
    const check = (res: Response) => {
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
      expect(getScriptNonceFromHeader(res.headers.get("content-security-policy")!)).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    };
    check(await proxy(req("/oferta/continuar/")));
    session.user = { id: "u1", factors: [{ factor_type: "totp", status: "verified" }] };
    session.aal = "aal1";
    check(await proxy(req("/oferta/continuar/")));
    check(await proxy(req(`/oferta/${"k".repeat(43)}/`)));
    expect(session.staffReads).toBe(0);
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

  it("/admin sin sesión: la 404 fija y nunca la ventana de Basic Auth (D-086), con o sin ADMIN_*", async () => {
    for (const user of ["adm", ""]) {
      vi.stubEnv("ADMIN_USER", user);
      const res = await proxy(req("/admin/"));
      expect(res.status).not.toBe(401);
      expect(res.headers.get("www-authenticate")).toBeNull();
      expect(new URL(rewriteOf(res)!).pathname).toBe("/nf-404/");
    }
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

  it("con Supabase configurado: /admin con Basic Auth y sin sesión, 404 fija; con sesión de admin verificado pasa a la guarda del servidor", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-publica-de-prueba");
    const auth = { authorization: basic("adm", "a:pw") };
    expect(new URL(rewriteOf(await proxy(req("/admin/", auth)))!).pathname).toBe("/nf-404/");
    // Administrador activo con su factor vinculado y aal2 con TOTP reciente: pasa.
    const nowS = Math.floor(Date.now() / 1000);
    session.user = { id: "staff-1", email: "admin@example.test", email_confirmed_at: "2026-01-01T00:00:00Z", factors: [{ id: "f1", factor_type: "totp", status: "verified" }] };
    session.staff = { role: "admin", active: true, totp_factor_id: "f1" };
    session.aal = "aal2";
    session.amr = [{ method: "totp", timestamp: nowS - 60 }];
    const res = await proxy(req("/admin/", auth));
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(rewriteOf(res)).toBeNull();
    // Administrador verificado al que solo le falta el segundo factor: el propio proxy lo redirige al desafío con un destino
    // FIJO (/admin/), igual para cualquier ruta /admin/... (no revela cuáles existen). La guarda lo repite como segunda capa.
    session.aal = "aal1";
    session.amr = [];
    for (const p of ["/admin/", "/admin/usuarios/", "/admin/zzz/", "/admin/expedientes/x/?q=1"]) {
      const needsMfa = await proxy(req(p, auth));
      expect(needsMfa.status, p).toBe(307);
      expect(needsMfa.headers.get("x-middleware-next"), p).toBeNull();
      expect(rewriteOf(needsMfa), p).toBeNull();
      const loc = new URL(needsMfa.headers.get("location")!);
      expect(loc.pathname, p).toBe("/acceso/mfa/");
      expect(loc.search, p).toBe("?next=%2Fadmin%2F");
      expect(needsMfa.headers.get("cache-control"), p).toBe("private, no-store");
      expect(needsMfa.headers.get("x-robots-tag"), p).toBe("noindex, nofollow");
    }
  });

  it("/admin con sesión que NO es de un administrador verificado: la misma 404 fija que el anónimo (paridad), no llega al servidor", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-publica-de-prueba");
    const auth = { authorization: basic("adm", "a:pw") };
    const nowS = Math.floor(Date.now() / 1000);
    const confirmed = { email: "u@example.test", email_confirmed_at: "2026-01-01T00:00:00Z" };
    const cases: [string, () => void][] = [
      ["cliente sin fila de staff", () => { session.user = { id: "u1", ...confirmed, factors: [] }; session.staff = null; }],
      ["soporte", () => { session.user = { id: "u1", ...confirmed, factors: [{ id: "f1", factor_type: "totp", status: "verified" }] }; session.staff = { role: "support", active: true, totp_factor_id: "f1" }; }],
      ["profesional", () => { session.user = { id: "u1", ...confirmed, factors: [{ id: "f1", factor_type: "totp", status: "verified" }] }; session.staff = { role: "professional", active: true, totp_factor_id: "f1" }; }],
      ["administrador desactivado", () => { session.user = { id: "u1", ...confirmed, factors: [{ id: "f1", factor_type: "totp", status: "verified" }] }; session.staff = { role: "admin", active: false, totp_factor_id: "f1" }; }],
      ["administrador con correo sin confirmar", () => { session.user = { id: "u1", email: "u@example.test", factors: [{ id: "f1", factor_type: "totp", status: "verified" }] }; session.staff = { role: "admin", active: true, totp_factor_id: "f1" }; }],
      // D-086: el admin con un factor de más o sin vincular ya no recibe la 404: va al desafío (tests/unit/admin-backup-proxy.test.ts).
    ];
    const anonymous = await proxy(req("/admin/usuarios/", auth));
    for (const [name, setup] of cases) {
      session.aal = "aal2";
      session.amr = [{ method: "totp", timestamp: nowS - 60 }];
      setup();
      for (const p of ["/admin/", "/admin/usuarios/", "/admin/zzz/"]) {
        const res = await proxy(req(p, auth));
        expect(new URL(rewriteOf(res)!).pathname, `${name} ${p}`).toBe("/nf-404/");
        expect(res.headers.get("x-middleware-next"), name).toBeNull();
        expect(res.headers.get("cache-control")).toBe(anonymous.headers.get("cache-control"));
        expect(res.headers.get("x-robots-tag")).toBe(anonymous.headers.get("x-robots-tag"));
      }
    }
    expect(session.staffReads).toBeGreaterThan(0);
  });

  it("el anónimo no lee staff; /app con sesión tampoco (la lectura es solo del ramal /admin)", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-publica-de-prueba");
    await proxy(req("/admin/", { authorization: basic("adm", "a:pw") }));
    session.user = { id: "u1", factors: [] };
    session.aal = "aal1";
    await proxy(req("/app/"));
    expect(session.staffReads).toBe(0);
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
    // /en/plans: la misma política que /planes (estricta con nonce, form-action a Stripe, indexable, con analítica); /en/ sigue laxa.
    const plans = await proxy(req("/en/plans/"));
    const csp = plans.headers.get("content-security-policy") ?? "";
    expect(csp).toMatch(/script-src[^;]*'nonce-[A-Za-z0-9+/]+={0,2}'[^;]*'strict-dynamic'/);
    expect(csp).toContain("form-action 'self' https://checkout.stripe.com https://billing.stripe.com");
    expect(csp).toContain("https://www.googletagmanager.com");
    expect(plans.headers.get("x-robots-tag")).toBeNull();
    expect((await proxy(req("/en/"))).headers.get("content-security-policy")).toBeNull();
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

  it("/api/cron/housekeeping/ (unidad CRON): en staging pasa sin Basic Auth, pero solo la ruta exacta; fuera de staging pasa igual", async () => {
    vi.stubEnv("STAGING_USER", "stg");
    vi.stubEnv("STAGING_PASSWORD", "spw");
    for (const p of ["/api/cron/housekeeping/", "/api/cron/housekeeping"]) expect((await proxy(req(p, {}, "POST"))).status, p).toBe(200);
    // Ni subrutas, ni variantes codificadas, ni otras rutas de cron quedan exentas: piden la contraseña de staging.
    for (const p of ["/api/cron/housekeeping/x/", "/api/cron/housekeepin/", "/api/cron/", "/api/%63ron/housekeeping/", "/api/cron/housekeeping%2f"]) {
      expect((await proxy(req(p, {}, "POST"))).status, p).toBe(401);
    }
    vi.unstubAllEnvs();
    expect((await proxy(req("/api/cron/housekeeping/", {}, "POST"))).status).toBe(200);
    // El proxy no la reescribe a Markdown aunque lo pida un agente (es /api/).
    const md = await proxy(req("/api/cron/housekeeping/", { accept: "text/markdown" }, "GET"));
    expect(rewriteOf(md)).toBeFalsy();
  });

  it("/interno autorizado conserva noindex y no-store y ahora lleva CSP estricta sin analítica", async () => {
    const res = await proxy(req("/interno/solicitudes/", { authorization: basic("adm", "a:pw") }));
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const csp = res.headers.get("content-security-policy")!;
    expect(getScriptNonceFromHeader(csp)).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(csp).not.toMatch(/google/);
    expect(res.headers.get("x-middleware-request-content-security-policy")).toBe(csp);
  });

  it("Vary: Accept en las dos variantes de una página pública (HTML y Markdown) y en ninguna otra respuesta", async () => {
    expect((await proxy(req("/servicios/"))).headers.get("vary")).toContain("Accept");
    expect((await proxy(req("/servicios/", { accept: "text/markdown" }))).headers.get("vary")).toContain("Accept");
    expect((await proxy(req("/"))).headers.get("vary")).toContain("Accept");
    for (const p of ["/api/leads/", "/acceso/", "/og.png", "/interno/solicitudes/"]) {
      expect((await proxy(req(p, { authorization: basic("adm", "a:pw") }))).headers.get("vary") ?? "", p).not.toContain("Accept");
    }
  });

  it("CSP estricta con el origen de Supabase de tiempo de ejecución (supabaseConfig), no el del build", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://runtime-ecc.supabase.co/");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-publica-de-prueba");
    expect((await proxy(req("/acceso/"))).headers.get("content-security-policy")).toContain("connect-src 'self' https://runtime-ecc.supabase.co;");
    // Sin anon key Supabase no está configurado (privateAreaProxy tampoco lo usa): connect-src queda en self.
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    expect((await proxy(req("/acceso/"))).headers.get("content-security-policy")).toContain("connect-src 'self';");
  });

  describe("intentos fallidos de Basic Auth", () => {
    const from = (ip: string, auth?: string) => ({ "x-forwarded-for": ip, ...(auth ? { authorization: auth } : {}) });

    it("10 fallos desde una IP: la siguiente petición es 429 aunque traiga la contraseña buena; otra IP sigue entrando", async () => {
      const ip = "203.0.113.10";
      for (let i = 0; i < 10; i++) expect((await proxy(req("/interno/solicitudes/", from(ip, basic("adm", `mala-${i}`))))).status).toBe(401);
      const blocked = await proxy(req("/interno/solicitudes/", from(ip, basic("adm", "a:pw"))));
      expect(blocked.status).toBe(429);
      expect(blocked.headers.get("retry-after")).toBe("600");
      // /admin ya no usa Basic Auth (D-086): el bloqueo de IP no le afecta; sin sesión, la 404 fija.
      expect((await proxy(req("/admin/", from(ip, basic("adm", "a:pw"))))).status).not.toBe(429);
      expect((await proxy(req("/interno/solicitudes/", from("203.0.113.11", basic("adm", "a:pw"))))).status).toBe(200);
      // Las páginas públicas no piden contraseña fuera de staging: no se bloquean.
      expect((await proxy(req("/", from(ip)))).status).toBe(200);
    });

    it("los fallos cuentan en staging también", async () => {
      vi.stubEnv("STAGING_USER", "stg");
      vi.stubEnv("STAGING_PASSWORD", "spw");
      const ip = "203.0.113.20";
      for (let i = 0; i < 10; i++) expect((await proxy(req("/", from(ip, basic("stg", "x"))))).status).toBe(401);
      expect((await proxy(req("/", from(ip, basic("stg", "spw"))))).status).toBe(429);
      // Las exenciones de staging no se ven afectadas.
      expect((await proxy(req("/api/health/", from(ip)))).status).toBe(200);
    });

    it("una petición sin credenciales (el primer 401 del navegador) no cuenta como fallo", async () => {
      const ip = "203.0.113.30";
      for (let i = 0; i < 20; i++) expect((await proxy(req("/interno/solicitudes/", from(ip)))).status).toBe(401);
      expect((await proxy(req("/interno/solicitudes/", from(ip, basic("adm", "a:pw"))))).status).toBe(200);
    });

    it("sin IP identificable (red privada o sin cabecera) no se limita (D-050)", async () => {
      for (let i = 0; i < 15; i++) await proxy(req("/interno/solicitudes/", from("10.0.0.5", basic("adm", "x"))));
      expect((await proxy(req("/interno/solicitudes/", from("10.0.0.5", basic("adm", "a:pw"))))).status).toBe(200);
    });
  });
});

describe("basicAuthorized (resúmenes SHA-256 y timingSafeEqual)", () => {
  it("acepta solo las credenciales exactas; la contraseña puede llevar ':' y caracteres no ASCII", () => {
    expect(basicAuthorized(basic("adm", "a:pw"), "adm", "a:pw")).toBe(true);
    expect(basicAuthorized(`Basic ${Buffer.from("adm:contraseña", "utf8").toString("base64")}`, "adm", "contraseña")).toBe(true);
    for (const bad of [basic("adm", "a:p"), basic("adm", "a:pwx"), basic("Adm", "a:pw"), basic("", ""), "Basic", "Bearer x", "Basic !!!", null, `Basic ${Buffer.from("admsin-dos-puntos").toString("base64")}`]) {
      expect(basicAuthorized(bad, "adm", "a:pw")).toBe(false);
    }
  });
});

describe("negotiatesMarkdown", () => {
  it("solo GET/HEAD de páginas públicas", () => {
    expect(negotiatesMarkdown("/", "GET")).toBe(true);
    expect(negotiatesMarkdown("/servicios/oss/", "HEAD")).toBe(true);
    for (const [p, m] of [["/servicios/", "POST"], ["/api/md/index/", "GET"], ["/acceso/", "GET"], ["/interno/solicitudes/", "GET"], ["/og.png", "GET"], ["/_next/data/x", "GET"]]) {
      expect(negotiatesMarkdown(p, m), `${m} ${p}`).toBe(false);
    }
  });
});
