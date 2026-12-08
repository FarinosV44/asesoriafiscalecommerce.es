import { describe, expect, it } from "vitest";
import { getScriptNonceFromHeader } from "next/dist/server/app-render/get-script-nonce-from-header";
import { buildCsp, createNonce, cspOrigin, isAnalyticsExcludedPath, isNoindexPath, isPrivateAreaPath, isStrictCspPath } from "@/lib/security/csp";
import { isStagingExemptPath } from "@/lib/security/private-paths";

// Portado de AFD (tests/unit/csp.test.ts) con las rutas de ECC (ECC-U3, D-062).
const directive = (csp: string, name: string) => csp.split(";").map((d) => d.trim()).find((d) => d.split(" ")[0] === name);
const SUPABASE = "https://proyecto.supabase.co";

describe("createNonce", () => {
  it("son 16 bytes en base64 (24 caracteres con relleno)", () => {
    const n = createNonce();
    expect(n).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(Buffer.from(n, "base64")).toHaveLength(16);
  });
  it("es distinto en cada llamada", () => {
    const all = new Set(Array.from({ length: 500 }, () => createNonce()));
    expect(all.size).toBe(500);
  });
});

describe("buildCsp estricta (con nonce)", () => {
  const nonce = createNonce();
  const csp = buildCsp({ nonce, dev: false, production: false, supabaseUrl: SUPABASE });

  it("script-src: self, nonce y strict-dynamic, sin unsafe-inline ni unsafe-eval", () => {
    expect(directive(csp, "script-src")).toBe(`script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`);
  });
  it("style-src sigue con unsafe-inline y SIN nonce (un nonce anularía unsafe-inline)", () => {
    expect(directive(csp, "style-src")).toBe("style-src 'self' 'unsafe-inline'");
    expect(csp.match(/nonce-/g)).toHaveLength(1);
  });
  it("sin handlers en línea, formularios a self y Stripe, fuentes propias, Supabase en connect-src y sin marcos", () => {
    expect(directive(csp, "script-src-attr")).toBe("script-src-attr 'none'");
    expect(directive(csp, "form-action")).toBe("form-action 'self' https://checkout.stripe.com https://billing.stripe.com");
    expect(directive(csp, "default-src")).toBe("default-src 'self'");
    expect(directive(csp, "font-src")).toBe("font-src 'self' data:");
    expect(directive(csp, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(csp, "object-src")).toBe("object-src 'none'");
    expect(directive(csp, "base-uri")).toBe("base-uri 'none'");
    expect(directive(csp, "connect-src")).toBe(`connect-src 'self' ${SUPABASE}`);
  });
  it("unsafe-eval solo en desarrollo", () => {
    expect(directive(buildCsp({ nonce, dev: true, production: false }), "script-src")).toContain("'unsafe-eval'");
    expect(csp).not.toContain("unsafe-eval");
  });
  it("rechaza un nonce que pueda inyectar fuentes en la cabecera", () => {
    for (const bad of ["a' 'unsafe-inline", 'a"b', "a b", "a;b", ""]) {
      expect(() => buildCsp({ nonce: bad, dev: false, production: false })).toThrow();
    }
  });
  it("el extractor de Next (get-script-nonce-from-header) devuelve exactamente nuestro nonce", () => {
    // Fija el contrato con Next: si una actualización cambia cómo lee el nonce, esta prueba falla antes que producción.
    expect(getScriptNonceFromHeader(csp)).toBe(nonce);
    expect(csp.indexOf("script-src ")).toBeLessThan(csp.indexOf("script-src-attr"));
  });
});

describe("origen de Supabase en connect-src", () => {
  it("solo el origen de una URL http(s); nada más entra en la cabecera", () => {
    expect(cspOrigin("https://proyecto.supabase.co/rest/v1/")).toBe(SUPABASE);
    expect(cspOrigin("http://127.0.0.1:54321")).toBe("http://127.0.0.1:54321");
    for (const bad of [undefined, "", "no es url", "javascript:alert(1)", "https://x.supabase.co; script-src *"]) {
      const origin = cspOrigin(bad);
      expect(origin).not.toMatch(/[;\s']/);
    }
    expect(cspOrigin("javascript:alert(1)")).toBe("");
  });
  it("sin URL configurada, connect-src queda en self", () => {
    expect(directive(buildCsp({ dev: false, production: false, supabaseUrl: "" }), "connect-src")).toBe("connect-src 'self'");
    expect(directive(buildCsp({ dev: false, production: false, supabaseUrl: "x; script-src *" }), "connect-src")).toBe("connect-src 'self'");
  });
});

describe("buildCsp laxa (sitio público, next.config)", () => {
  const csp = buildCsp({ dev: false, production: false, supabaseUrl: SUPABASE, analytics: true });
  it("script-src con unsafe-inline (hidratación de páginas estáticas) y gtag; sin nonce", () => {
    expect(directive(csp, "script-src")).toBe("script-src 'self' 'unsafe-inline' https://www.googletagmanager.com");
    expect(csp).not.toContain("nonce-");
    expect(getScriptNonceFromHeader(csp)).toBeUndefined();
  });
  it("orígenes de Google Analytics en connect-src e img-src (el cargador solo los usa tras el consentimiento)", () => {
    expect(directive(csp, "connect-src")).toBe(
      `connect-src 'self' ${SUPABASE} https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com`,
    );
    expect(directive(csp, "img-src")).toBe("img-src 'self' data: blob: https://www.googletagmanager.com https://*.google-analytics.com");
  });
  it("mantiene script-src-attr none, form-action de Stripe y frame-ancestors none; sin frame-src", () => {
    expect(directive(csp, "script-src-attr")).toBe("script-src-attr 'none'");
    expect(directive(csp, "form-action")).toContain("https://checkout.stripe.com");
    expect(directive(csp, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(csp, "frame-src")).toBeUndefined();
  });
  it("/embed/: frame-ancestors * y sin orígenes de analítica", () => {
    const embed = buildCsp({ dev: false, production: false, frameAncestors: "*" });
    expect(directive(embed, "frame-ancestors")).toBe("frame-ancestors *");
    expect(embed).not.toMatch(/google/);
  });
  it("la foto de la cuenta de Google solo se abre con avatars (páginas públicas), nunca por defecto ni en /embed/", () => {
    const on = buildCsp({ dev: false, production: false, avatars: true });
    expect(directive(on, "img-src")).toBe("img-src 'self' data: blob: https://*.googleusercontent.com");
    expect(directive(buildCsp({ dev: false, production: false }), "img-src")).toBe("img-src 'self' data: blob:");
  });
  it("por defecto no se abre ningún origen de Google", () => {
    expect(buildCsp({ nonce: createNonce(), dev: false, production: false })).not.toMatch(/google/);
  });
});

describe("upgrade-insecure-requests", () => {
  it("solo en producción (D-027: sin SITE_ENV, un build es producción)", () => {
    expect(directive(buildCsp({ dev: false, production: true }), "upgrade-insecure-requests")).toBeDefined();
    expect(buildCsp({ dev: false, production: false })).not.toContain("upgrade-insecure-requests");
    expect(buildCsp({ nonce: createNonce(), dev: false, production: true })).toContain("upgrade-insecure-requests");
  });
});

describe("isStrictCspPath", () => {
  it.each(["/app/", "/app", "/app/paises/", "/admin/", "/admin/solicitudes/", "/interno/solicitudes/", "/%69nterno/", "/acceso/", "/acceso/mfa/", "/registro/", "/recuperar/", "/aceptar-condiciones/", "/invitacion/", "/invitacion/continuar/", "/oferta/", "/oferta/continuar/", "/%6Fferta/continuar/", "/auth/confirm/", "/planes/", "/planes", "/en/plans/", "/en/plans", "/EN/Plans/", "/en/%70lans/"])(
    "%s es estricta",
    (p) => expect(isStrictCspPath(p)).toBe(true),
  );
  it.each([
    "/", "/herramientas/", "/tarifas/", "/presupuesto/", "/embed/calendario-fiscal-ecommerce/", "/api/leads/",
    "/applet/", "/application/", "/ofertas/", "/oferta-especial/", "/administracion/", "/acceso-denegado/", "/planes-de-precios/", "/auth/callback/", "/x/app/", "/nf-404/", "/en/", "/en/plansx/", "/fr/plans/", "/en/tools/",
  ])("%s es laxa", (p) => expect(isStrictCspPath(p)).toBe(false));
});

describe("rutas codificadas, con mayúsculas o con barras repetidas (falla cerrado)", () => {
  it.each(["/%61cceso/", "/acce%73o/", "/%41cceso/", "/ACCESO/", "//acceso/", "/%61pp/paises/", "/%70lanes/", "/Registro/", "/%61dmin/"])("%s es estricta", (p) =>
    expect(isStrictCspPath(p)).toBe(true),
  );
  it("una secuencia % mal formada no lanza y se evalúa en bruto", () => {
    expect(isStrictCspPath("/acceso/%E0%A4%A/")).toBe(true);
    expect(isStrictCspPath("/herramientas/%E0%A4%A/")).toBe(false);
  });
  it("isPrivateAreaPath cubre /app y /admin en todas sus variantes y nada más", () => {
    for (const p of ["/app", "/app/", "/admin/x/", "/%61pp/", "/%41dmin/", "//app/"]) expect(isPrivateAreaPath(p)).toBe(true);
    for (const p of ["/", "/applet/", "/acceso/", "/planes/", "/administracion/"]) expect(isPrivateAreaPath(p)).toBe(false);
  });
});

describe("rutas sin indexar y sin analítica", () => {
  it.each(["/app/", "/admin/", "/acceso/", "/registro/", "/recuperar/", "/aceptar-condiciones/", "/invitacion/", "/invitacion/continuar/", "/oferta/", "/oferta/continuar/", "/auth/callback/", "/auth/confirm/", "/nf-404/", "/%61uth/callback/"])(
    "%s: noindex y sin analítica",
    (p) => {
      expect(isNoindexPath(p)).toBe(true);
      expect(isAnalyticsExcludedPath(p)).toBe(true);
    },
  );
  it("/interno (datos personales de los leads): sin analítica; su noindex lo pone el proxy y robots.txt ya la excluye", () => {
    for (const p of ["/interno/solicitudes/", "/%69nterno/solicitudes/"]) expect(isAnalyticsExcludedPath(p)).toBe(true);
    expect(isAnalyticsExcludedPath("/internos/")).toBe(false);
  });
  it.each(["/", "/planes/", "/tarifas/", "/herramientas/", "/embed/x/", "/authors/", "/apps/"])("%s se puede indexar y medir", (p) => {
    expect(isNoindexPath(p)).toBe(false);
    expect(isAnalyticsExcludedPath(p)).toBe(false);
  });
});

describe("exenciones de staging", () => {
  it.each(["/api/health", "/api/health/", "/auth/callback/", "/auth/confirm/", "/api/stripe/webhook/", "/api/stripe/reconcile/", "/api/stripe/reconcile"])("%s exenta", (p) =>
    expect(isStagingExemptPath(p)).toBe(true),
  );
  it.each(["/", "/auth/", "/auth/callback/x/", "/api/stripe/", "/api/stripe/webhookx/", "/auth/%63onfirm/", "/api/health/../leads/", "/app/"])("%s pide contraseña", (p) =>
    expect(isStagingExemptPath(p)).toBe(false),
  );
});
