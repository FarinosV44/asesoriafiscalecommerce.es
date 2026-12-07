import { expect, test, type APIResponse, type Page, type Response } from "@playwright/test";

/**
 * Proxy y CSP de la plataforma (ECC-U3, D-062). Servidor con ADMIN_USER / ADMIN_PASSWORD (como en CI).
 * - E2E_STAGING=1: el servidor tiene además STAGING_USER / STAGING_PASSWORD (exenciones de staging).
 * - E2E_NO_ADMIN=1: el servidor NO tiene ADMIN_* (la 404 fija de /admin sin Basic Auth configurada).
 * Las páginas de acceso (/acceso, /registro...) llegan con U4: aquí solo se comprueban las cabeceras que pone el proxy.
 * Los navegadores ocultan el nonce a getAttribute: se comprueba en el HTML en bruto.
 */
const STAGING = !!process.env.E2E_STAGING;
const NO_ADMIN = !!process.env.E2E_NO_ADMIN;
const adminAuth = { Authorization: "Basic " + Buffer.from(`${process.env.ADMIN_USER ?? "t"}:${process.env.ADMIN_PASSWORD ?? "t"}`).toString("base64") };
const stagingAuth = { Authorization: "Basic " + Buffer.from(`${process.env.STAGING_USER ?? "s"}:${process.env.STAGING_PASSWORD ?? "s"}`).toString("base64") };
/** Cabeceras para el sitio público: en staging hace falta la contraseña de staging. */
const publicAuth = STAGING ? stagingAuth : {};

async function cspHeaders(res: Response | APIResponse): Promise<string[]> {
  return (await res.headersArray()).filter((h) => h.name.toLowerCase() === "content-security-policy").map((h) => h.value);
}

function nonceOf(csp: string): string {
  const m = csp.match(/script-src[^;]*'nonce-([A-Za-z0-9+/]+={0,2})'/);
  if (!m) throw new Error(`Sin nonce en script-src: ${csp}`);
  return m[1];
}

/** Etiquetas <script> ejecutables del HTML en bruto (sin JSON-LD, que son datos). */
function executableScriptTags(html: string): string[] {
  return (html.match(/<script\b[^>]*>/gi) ?? []).filter((t) => !/type=["']application\/ld\+json["']/i.test(t));
}

/** Violaciones de CSP (consola y errores) durante la navegación. */
function watchCsp(page: Page) {
  const found: string[] = [];
  page.on("console", (m) => {
    if (/content security policy|violates the following/i.test(m.text())) found.push(m.text().slice(0, 200));
  });
  page.on("pageerror", (e) => {
    if (/content security policy/i.test(e.message)) found.push(e.message.slice(0, 200));
  });
  return found;
}

test.describe("/admin: doble guarda (Basic Auth y sesión)", () => {
  test("D-086: sin Basic Auth, la 404 fija y sin ventana del navegador", async ({ request }) => {
    const res = await request.get("/admin/", { maxRedirects: 0 });
    expect(res.status()).toBe(404);
    expect(res.headers()["www-authenticate"]).toBeUndefined();
  });

  test("con Basic Auth y sin sesión: la misma 404 noindex y privada en cualquier subruta, con CSP estricta", async ({ request }) => {
    test.skip(NO_ADMIN, "servidor sin ADMIN_*");
    const bodies = new Set<string>();
    for (const p of ["/admin/", "/admin/solicitudes/", "/admin/seo/", "/admin/no-existe/"]) {
      const res = await request.get(p, { headers: adminAuth, maxRedirects: 0 });
      expect(res.status(), p).toBe(404);
      expect(res.headers()["x-robots-tag"], p).toContain("noindex");
      expect(res.headers()["cache-control"], p).toContain("no-store");
      expect(res.headers()["cache-control"], p).toContain("private");
      const policies = await cspHeaders(res);
      expect(policies, "una sola CSP").toHaveLength(1);
      expect(policies[0]).toContain("'strict-dynamic'");
      const html = await res.text();
      expect(html).toContain("Página no encontrada");
      // La 404 vive fuera de /admin: el flujo RSC no nombra las secciones del panel (solo repite la URL pedida).
      if (p === "/admin/") expect(html).not.toMatch(/solicitudes|contenido|ajustes|seo/i);
      // Quitando el nonce y el eco de la URL pedida ("c":[...] del flujo RSC), la respuesta es idéntica.
      bodies.add(html.replaceAll(nonceOf(policies[0]), "NONCE").replace(/\\"c\\":\[[^\]]*\]/, "C"));
    }
    expect(bodies.size, "misma respuesta para cualquier ruta de /admin").toBe(1);
  });

  test("la 404 de /admin carga bajo la CSP estricta: scripts con nonce y sin violaciones", async ({ browser }) => {
    test.skip(NO_ADMIN, "servidor sin ADMIN_*");
    const ctx = await browser.newContext({ httpCredentials: { username: process.env.ADMIN_USER ?? "t", password: process.env.ADMIN_PASSWORD ?? "t" } });
    const page = await ctx.newPage();
    const violations = watchCsp(page);
    const res = await page.goto("/admin/");
    expect(res?.status()).toBe(404);
    const nonce = nonceOf((await cspHeaders(res!))[0]);
    const scripts = executableScriptTags(await res!.text());
    expect(scripts.length).toBeGreaterThan(0);
    for (const tag of scripts) expect(tag, `script sin nonce: ${tag}`).toContain(`nonce="${nonce}"`);
    await page.waitForFunction(() => "next" in window);
    expect(violations).toEqual([]);
    await ctx.close();
  });

  test("servidor sin ADMIN_* configurado: 404 fija, sin pedir contraseña", async ({ request }) => {
    test.skip(!NO_ADMIN, "solo con E2E_NO_ADMIN (servidor sin ADMIN_*)");
    const res = await request.get("/admin/", { maxRedirects: 0 });
    expect(res.status()).toBe(404);
    expect(res.headers()["www-authenticate"]).toBeUndefined();
    expect(await res.text()).toContain("Página no encontrada");
  });
});

test.describe("/interno (datos personales de los leads)", () => {
  test("CSP estricta con nonce, sin analítica, scripts con nonce y sin violaciones", async ({ browser }) => {
    test.skip(NO_ADMIN, "servidor sin ADMIN_*");
    const ctx = await browser.newContext({ httpCredentials: { username: process.env.ADMIN_USER ?? "t", password: process.env.ADMIN_PASSWORD ?? "t" } });
    const page = await ctx.newPage();
    const violations = watchCsp(page);
    const res = await page.goto("/interno/solicitudes/");
    expect(res?.status()).toBe(200);
    const policies = await cspHeaders(res!);
    expect(policies).toHaveLength(1);
    expect(policies[0]).not.toMatch(/google/);
    const nonce = nonceOf(policies[0]);
    for (const tag of executableScriptTags(await res!.text())) expect(tag, `script sin nonce: ${tag}`).toContain(`nonce="${nonce}"`);
    expect(res!.headers()["x-robots-tag"]).toContain("noindex");
    await page.waitForFunction(() => "next" in window);
    expect(violations).toEqual([]);
    await ctx.close();
  });

  test("10 contraseñas erróneas desde una IP: 429, también con la buena; otra IP entra", async ({ request }) => {
    test.skip(NO_ADMIN, "servidor sin ADMIN_*");
    // IP de documentación (RFC 5737) distinta en cada ejecución: el límite vive en memoria del servidor 10 minutos.
    const ip = `198.51.100.${Math.floor(Math.random() * 250) + 1}`;
    const bad = { Authorization: "Basic " + Buffer.from("x:y").toString("base64"), "X-Forwarded-For": ip };
    for (let i = 0; i < 10; i++) expect((await request.get("/interno/solicitudes/", { headers: bad })).status()).toBe(401);
    const blocked = await request.get("/interno/solicitudes/", { headers: { ...adminAuth, "X-Forwarded-For": ip } });
    expect(blocked.status()).toBe(429);
    expect(blocked.headers()["retry-after"]).toBe("600");
    expect((await request.get("/interno/solicitudes/", { headers: { ...adminAuth, "X-Forwarded-For": "203.0.113.200" } })).status()).toBe(200);
  });
});

test("CSP estricta con el origen de Supabase del entorno de ejecución", async ({ request }) => {
  const runtime = process.env.E2E_RUNTIME_SUPABASE_URL;
  test.skip(!runtime, "solo con E2E_RUNTIME_SUPABASE_URL (servidor arrancado con otro NEXT_PUBLIC_SUPABASE_URL que el del build)");
  const res = await request.get("/acceso/", { headers: publicAuth, maxRedirects: 0 });
  expect((await cspHeaders(res))[0]).toContain(`connect-src 'self' ${new URL(runtime!).origin};`);
});

test("/app sin sesión: redirige a /acceso/?next= sin cachear ni indexar", async ({ request }) => {
  const res = await request.get("/app/", { headers: publicAuth, maxRedirects: 0 });
  expect(res.status()).toBe(307);
  const loc = new URL(res.headers()["location"], "http://x");
  expect(loc.pathname).toBe("/acceso/");
  expect(loc.searchParams.get("next")).toBe("/app/");
  expect(res.headers()["x-robots-tag"]).toContain("noindex");
  expect(res.headers()["cache-control"]).toContain("no-store");
  const deep = await request.get("/app/paises/", { headers: publicAuth, maxRedirects: 0 });
  expect(new URL(deep.headers()["location"], "http://x").searchParams.get("next")).toBe("/app/paises/");
});

test("/acceso/: una sola CSP, estricta, con nonce, Supabase y Stripe; noindex y privada", async ({ request }) => {
  const res = await request.get("/acceso/", { headers: publicAuth, maxRedirects: 0 });
  const policies = await cspHeaders(res);
  expect(policies).toHaveLength(1);
  const csp = policies[0];
  expect(nonceOf(csp)).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  expect(csp).toContain("'strict-dynamic'");
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  expect(csp).toContain("form-action 'self' https://checkout.stripe.com https://billing.stripe.com");
  expect(csp).toContain("font-src 'self' data:");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toMatch(/google/);
  expect(res.headers()["x-robots-tag"]).toContain("noindex");
  expect(res.headers()["cache-control"]).toContain("no-store");
  // Nonce nuevo por petición.
  const again = await request.get("/acceso/", { headers: publicAuth, maxRedirects: 0 });
  expect(nonceOf((await cspHeaders(again))[0])).not.toBe(nonceOf(csp));
});

test.describe("sitio público sin cambios", () => {
  test("portada: 200, una CSP laxa sin nonce, sin violaciones y sin noindex del proxy", async ({ page }) => {
    test.skip(STAGING, "en staging la portada pide contraseña");
    await page.addInitScript(() => localStorage.setItem("ecc-consent-v1", "{}"));
    const violations = watchCsp(page);
    const res = await page.goto("/");
    expect(res?.status()).toBe(200);
    const policies = await cspHeaders(res!);
    expect(policies).toHaveLength(1);
    expect(policies[0]).toMatch(/script-src 'self' 'unsafe-inline'/);
    expect(policies[0]).not.toContain("nonce-");
    expect(policies[0]).toContain("frame-ancestors 'none'");
    expect(res!.headers()["x-frame-options"]).toBe("DENY");
    expect(res!.headers()["cache-control"] ?? "").not.toContain("private");
    await page.waitForFunction(() => "next" in window);
    // Interacción real (hidratación): el presupuesto rápido avanza de paso.
    const card = page.locator("#presupuesto");
    await card.getByText("España", { exact: true }).first().click();
    await card.getByRole("button", { name: "Continuar" }).click();
    await expect(card.getByText("Indica al menos un país")).toBeVisible();
    expect(violations).toEqual([]);
  });

  test("Markdown por Accept sigue funcionando", async ({ request }) => {
    const res = await request.get("/", { headers: { ...publicAuth, accept: "text/markdown" } });
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/markdown");
    expect(res.headers()["vary"]).toMatch(/\bAccept\b/);
    expect(await res.text()).toMatch(/^# /m);
    // La variante HTML no lleva Vary: Accept aunque el proxy lo ponga: Next 16 sobrescribe el Vary de las páginas
    // (docs/PLATFORM-PORT.md, U3). El proxy sí lo añade (tests/unit/proxy.test.ts).
  });

  test("/embed/: frame-ancestors *, sin X-Frame-Options y sin violaciones", async ({ page, request }) => {
    const res = await request.get("/embed/evaluador-oss-ioss/", { headers: publicAuth });
    expect(res.status()).toBe(200);
    const policies = await cspHeaders(res);
    expect(policies).toHaveLength(1);
    expect(policies[0]).toContain("frame-ancestors *");
    expect(res.headers()["x-frame-options"]).toBeUndefined();
    test.skip(STAGING, "la navegación con contraseña de staging se cubre arriba");
    const violations = watchCsp(page);
    await page.goto("/embed/evaluador-oss-ioss/");
    await page.waitForFunction(() => "next" in window);
    expect(violations).toEqual([]);
  });

  test("robots.txt responde y /api/health no pide contraseña", async ({ request }) => {
    expect((await request.get("/robots.txt", { headers: publicAuth })).status()).toBe(200);
    expect((await request.get("/api/health/")).status()).toBe(200);
  });
});

test.describe("staging: exenciones de Basic Auth", () => {
  test.skip(!STAGING, "solo con STAGING_USER configurado (E2E_STAGING=1)");

  test("el sitio pide contraseña; webhook, conciliación y vueltas de Supabase no", async ({ request }) => {
    expect((await request.get("/", { maxRedirects: 0 })).status()).toBe(401);
    expect((await request.get("/app/", { maxRedirects: 0 })).status()).toBe(401);
    // El webhook no pasa por el proxy (matcher). Hasta que exista la ruta (U7) responde 404; nunca 401.
    const webhook = await request.post("/api/stripe/webhook/", { data: "x".repeat(300 * 1024), headers: { "content-type": "application/json" }, maxRedirects: 0 });
    expect(webhook.status()).not.toBe(401);
    expect(webhook.headers()["www-authenticate"]).toBeUndefined();
    for (const p of ["/api/stripe/reconcile/", "/auth/callback/", "/auth/confirm/", "/api/health/"]) {
      const r = await request.get(p, { maxRedirects: 0 });
      expect(r.status(), p).not.toBe(401);
    }
  });

  test("Stripe debe llamar al webhook con barra final: sin ella, 308 (Stripe no sigue redirecciones)", async ({ request }) => {
    const res = await request.post("/api/stripe/webhook", { data: "{}", maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(res.headers()["location"]).toMatch(/\/api\/stripe\/webhook\/$/);
  });
});
