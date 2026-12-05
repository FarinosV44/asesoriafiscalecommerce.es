import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Acceso a la plataforma (ECC-U4, D-062, D-066): /acceso, /registro, /recuperar, /auth/confirm, /aceptar-condiciones,
 * selector de idioma, CSP, accesibilidad. No necesita Supabase real: el servidor se arranca con valores falsos
 * (NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399, NEXT_PUBLIC_SUPABASE_ANON_KEY=cualquier-valor,
 * NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true; compilado asÃ­) y el navegador habla con un GoTrue simulado con page.route.
 * El servidor lo fija E2E_BASE_URL (el mismo valor que playwright.config.ts); sin ella, http://localhost:3100.
 */
const BASE_URL = (process.env.E2E_BASE_URL ?? "http://localhost:3100").replace(/[/]$/, "");
const SUPABASE = "http://127.0.0.1:54399";
const HASH = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };

test.use({ locale: "en-US" });

/** Violaciones de CSP (consola y errores) durante la navegaciÃ³n. */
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

/** GoTrue simulado: responde a `handler` y al preflight CORS. */
async function mockGoTrue(page: Page, pattern: string, handler: (route: Route) => Promise<void> | void) {
  await page.route(pattern, async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    return handler(route);
  });
}

const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, headers: { ...CORS, "content-type": "application/json" }, body: JSON.stringify(body) });

/** Navega y espera a la hidrataciÃ³n: los campos son controlados y lo escrito antes se perderÃ­a. */
async function gotoReady(page: Page, url: string) {
  const res = await page.goto(url);
  await page.waitForLoadState("networkidle");
  return res;
}

const errorsOf = (page: Page) => page.locator(".form-error");
/** Avisos de la pantalla (role=alert), sin el anunciador de rutas de Next, que tambiÃ©n lo lleva. */
const alertOf = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');

test.describe("pantallas de acceso", () => {
  const pages: Array<{ path: string; h1: string }> = [
    { path: "/acceso/", h1: "Sign in" },
    { path: "/registro/", h1: "Create your account" },
    { path: "/recuperar/", h1: "Reset your password" },
    { path: `/auth/confirm/?type=signup&token_hash=${HASH}&next=/auth/continue/`, h1: "Confirm your account" },
    { path: `/auth/confirm/?type=recovery&token_hash=${HASH}`, h1: "Choose a new password" },
    { path: "/auth/confirm/?type=signup&token_hash=corto", h1: "Link not valid" },
  ];

  for (const p of pages) {
    test(`${p.path.split("?")[0]} (${p.h1}): se renderiza en inglÃ©s, sin cabecera comercial, banner ni analÃ­tica, y sin violaciones de CSP`, async ({ page }) => {
      const csp = watchCsp(page);
      const res = await gotoReady(page, p.path);
      expect(res?.status()).toBe(200);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("h1")).toHaveText(p.h1);
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      // RaÃ­z propia: ni menÃº comercial, ni banner de cookies, ni gtag.
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.getByRole("navigation")).toHaveCount(0);
      await expect(page.locator('script[src*="googletagmanager"], script[src*="google-analytics"]')).toHaveCount(0);
      await expect(page.locator("main#contenido")).toHaveCount(1);
      await page.waitForLoadState("networkidle");
      expect(csp).toEqual([]);
      // Cabeceras de ruta privada.
      expect(res?.headers()["x-robots-tag"]).toMatch(/noindex/);
      expect(res?.headers()["cache-control"]).toMatch(/no-store/);
    });
  }

  test("CSP estricta con nonce y todos los scripts ejecutables lo llevan", async ({ request }) => {
    for (const path of ["/acceso/", "/registro/", "/recuperar/", "/auth/confirm/"]) {
      const res = await request.get(path);
      const csp = res.headers()["content-security-policy"] ?? "";
      const nonce = /script-src[^;]*'nonce-([A-Za-z0-9+/]+={0,2})'/.exec(csp)?.[1];
      expect(nonce, path).toBeTruthy();
      expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
      expect(csp).toContain("connect-src 'self' http://127.0.0.1:54399");
      const html = await res.text();
      const scripts = (html.match(/<script\b[^>]*>/gi) ?? []).filter((t) => !/application\/ld\+json/i.test(t));
      expect(scripts.length, path).toBeGreaterThan(0);
      for (const t of scripts) expect(t, `${path} ${t}`).toContain("nonce=");
    }
  });

  for (const width of [390, 1280]) {
    test(`axe: cero violaciones a ${width} px en todas las pantallas (inglÃ©s y espaÃ±ol)`, async ({ page, context }) => {
      const { default: AxeBuilder } = await import("@axe-core/playwright");
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      const targets = ["/acceso/", "/registro/", "/recuperar/", `/auth/confirm/?type=signup&token_hash=${HASH}`, "/auth/confirm/?type=nope"];
      for (const lang of ["en", "es"]) {
        await context.addCookies([{ name: "ecc_lang", value: lang, url: BASE_URL }]);
        for (const path of targets) {
          await gotoReady(page, path);
          await expect(page.locator("h1")).toHaveCount(1);
          const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
          expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${lang} ${path} @${width}`).toEqual([]);
        }
      }
    });
  }

  test("axe con errores de validaciÃ³n visibles (alta con el formulario vacÃ­o)", async ({ page }) => {
    const { default: AxeBuilder } = await import("@axe-core/playwright");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await gotoReady(page, "/registro/");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(errorsOf(page).first()).toBeVisible();
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
    expect(r.violations.map((v) => v.id)).toEqual([]);
  });
});

test.describe("validaciÃ³n de los formularios (sin tocar la red)", () => {
  test("acceso: campos vacÃ­os â†’ errores enlazados con aria-describedby, aria-invalid y foco en el primero", async ({ page }) => {
    await gotoReady(page, "/acceso/");
    await page.getByRole("button", { name: "Sign in" }).click();
    const email = page.getByLabel("Email address");
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await expect(email).toBeFocused();
    const describedBy = await email.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    await expect(page.locator(`#${describedBy!.split(" ").pop()}`)).toHaveText("Enter your email address.");
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("aria-invalid", "true");
    // Se corrige en cuanto el valor es vÃ¡lido, sin salir del campo.
    await email.fill("ana@empresa.com");
    await expect(email).not.toHaveAttribute("aria-invalid", "true");
  });

  test("alta: empresa, paÃ­s, correo, contraseÃ±a y consentimiento obligatorios; NIF-IVA opcional", async ({ page }) => {
    await gotoReady(page, "/registro/");
    await expect(page.getByLabel("VAT number")).not.toHaveAttribute("required", "");
    await expect(page.getByText("(optional)")).toBeVisible();
    await page.getByRole("button", { name: "Create account" }).click();
    for (const msg of ["Enter your company name.", "Choose the country where your company is established.", "Enter your email address.", "Choose a password.", "To create your account you need to accept the legal notice and the privacy notice.", "To create your account you need to accept the terms of use and the data processing agreement.", "To create your account you need to confirm that you use the platform for a business or professional activity."]) {
      await expect(page.getByText(msg)).toBeVisible();
    }
    await expect(page.getByLabel("Company name")).toBeFocused();
    await page.getByLabel("Company name").fill("Acme Co.");
    await page.getByLabel("Country of establishment").selectOption("KR");
    await page.getByLabel("VAT number").fill("###");
    await page.getByLabel("VAT number").blur();
    await expect(page.getByText(/Check the VAT number/)).toBeVisible();
    await page.getByLabel("VAT number").fill("kr 123-45-67890");
    await expect(page.getByText(/Check the VAT number/)).toHaveCount(0);
    await page.getByLabel("Password", { exact: true }).fill("corta");
    await page.getByLabel("Password", { exact: true }).blur();
    await expect(page.getByText(/at least 10 characters \(it has 5\)/)).toBeVisible();
    await page.getByLabel("Password", { exact: true }).fill("una frase larga y segura");
    await expect(page.getByText("Long enough")).toBeVisible();
    // El selector de paÃ­ses incluye los mercados clave en inglÃ©s.
    await expect(page.getByLabel("Country of establishment").locator("option", { hasText: "Germany" })).toHaveCount(1);
    await expect(page.getByLabel("Country of establishment").locator("option", { hasText: "South Korea" })).toHaveCount(1);
  });

  test("el botÃ³n de mostrar contraseÃ±a y los textos del formulario siguen el idioma", async ({ page, context }) => {
    await gotoReady(page, "/acceso/");
    await expect(page.getByRole("button", { name: "Show password" })).toBeVisible();
    await context.addCookies([{ name: "ecc_lang", value: "es", url: BASE_URL }]);
    await gotoReady(page, "/registro/");
    await expect(page.getByRole("button", { name: "Mostrar contraseÃ±a" })).toBeVisible();
    await expect(page.getByText("(opcional)")).toBeVisible();
    await page.getByRole("button", { name: "Crear cuenta" }).click();
    await expect(page.getByText("Escribe el nombre de tu empresa.")).toBeVisible();
  });

  test("recuperar: correo mal escrito â†’ error; correo vÃ¡lido â†’ misma respuesta genÃ©rica", async ({ page }) => {
    await mockGoTrue(page, `${SUPABASE}/auth/v1/recover**`, (r) => json(r, 200, {}));
    await gotoReady(page, "/recuperar/");
    await page.getByLabel("Email address").fill("ana");
    await page.getByRole("button", { name: "Send the link" }).click();
    await expect(page.getByText(/Check the email address/)).toBeVisible();
    await page.getByLabel("Email address").fill("nadie@example.com");
    await page.getByRole("button", { name: "Send the link" }).click();
    await expect(page.getByRole("status")).toContainText("If an account exists for that address");
  });
});

test.describe("flujos con GoTrue simulado", () => {
  test("inicio de sesiÃ³n con credenciales errÃ³neas: mensaje genÃ©rico, sin revelar si existe la cuenta", async ({ page }) => {
    await mockGoTrue(page, `${SUPABASE}/auth/v1/token**`, (r) => json(r, 400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }));
    await gotoReady(page, "/acceso/");
    await page.getByLabel("Email address").fill("ana@empresa.com");
    await page.getByLabel("Password", { exact: true }).fill("una frase larga y segura");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(alertOf(page)).toContainText("The email address or the password is not correct.");
    expect(page.url()).toContain("/acceso/");
  });

  test("alta (modo Supabase, sin Resend): envÃ­a empresa, paÃ­s y NIF-IVA normalizados en los metadatos y muestra Â«Check your emailÂ»", async ({ page }) => {
    let body: { email?: string; data?: Record<string, unknown> } = {};
    await mockGoTrue(page, `${SUPABASE}/auth/v1/signup**`, (r) => {
      body = r.request().postDataJSON();
      return json(r, 200, { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", email: body.email, confirmation_sent_at: new Date().toISOString(), user_metadata: body.data });
    });
    await gotoReady(page, "/registro/");
    await page.getByLabel("Company name").fill("Acme Co.");
    await page.getByLabel("Country of establishment").selectOption("KR");
    await page.getByLabel("VAT number").fill("kr 123-45-67890");
    await page.getByLabel("Email address").fill("ana@acme.example");
    await page.getByLabel("Password", { exact: true }).fill("una frase larga y segura");
    await page.getByRole("checkbox", { name: /legal notice/ }).check();
    // LEGAL-2: condiciones de uso, encargo de tratamiento y declaraciÃ³n de uso empresarial, sin marcar por defecto.
    await expect(page.getByRole("checkbox", { name: /terms of use/ })).not.toBeChecked();
    await expect(page.getByRole("checkbox", { name: /business or professional activity/ })).not.toBeChecked();
    await page.getByRole("checkbox", { name: /terms of use/ }).check();
    await page.getByRole("checkbox", { name: /business or professional activity/ }).check();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByTestId("verify-email")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeFocused();
    await expect(page.getByTestId("verify-email")).toContainText("ana@acme.example");
    expect(body.data).toMatchObject({ privacy_accepted: true, privacy_policy_version: "2026-12-03", terms_accepted: true, terms_version: "2026-12-05", business_declared: true, company_name: "Acme Co.", country_of_establishment: "KR", vat_number: "KR1234567890", lang: "en" });
    // El reenvÃ­o estÃ¡ en espera de 60 s: el botÃ³n estÃ¡ desactivado.
    await expect(page.getByTestId("resend")).toBeDisabled();
  });

  test("Â«Continue with GoogleÂ» navega a Supabase (PKCE) sin violaciones de CSP", async ({ page }) => {
    const csp = watchCsp(page);
    let authorize = "";
    await page.route(`${SUPABASE}/auth/v1/authorize**`, (r) => {
      authorize = r.request().url();
      return r.fulfill({ status: 200, contentType: "text/html", body: "<h1>supabase authorize</h1>" });
    });
    await gotoReady(page, "/acceso/?next=/app/paises/");
    await page.getByTestId("google-auth").click();
    await expect(page.getByRole("heading", { name: "supabase authorize" })).toBeVisible();
    const u = new URL(authorize);
    expect(u.searchParams.get("provider")).toBe("google");
    expect(u.searchParams.get("code_challenge")).toBeTruthy();
    expect(new URL(u.searchParams.get("redirect_to")!).pathname).toBe("/auth/callback/");
    expect(new URL(u.searchParams.get("redirect_to")!).searchParams.get("next")).toBe("/app/paises/");
    expect(csp).toEqual([]);
  });

  test("/auth/confirm/: la pÃ¡gina no gasta el enlace al cargar; verifyOtp solo al pulsar el botÃ³n", async ({ page }) => {
    const calls: string[] = [];
    await mockGoTrue(page, `${SUPABASE}/auth/v1/verify**`, (r) => {
      calls.push(r.request().postData() ?? "");
      return json(r, 403, { code: 403, error_code: "otp_expired", msg: "Email link is invalid or has expired" });
    });
    await gotoReady(page, `/auth/confirm/?type=recovery&token_hash=${HASH}`);
    await page.waitForLoadState("networkidle");
    expect(calls).toEqual([]);
    await page.getByRole("button", { name: "Continue to change my password" }).click();
    await expect(alertOf(page)).toContainText("The link has expired or has already been used");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain(HASH);
    await expect(page.getByRole("link", { name: "Request another link" })).toHaveAttribute("href", "/recuperar/");
  });
});

test.describe("idioma de la plataforma (D-066)", () => {
  test("sin cookie: Accept-Language espaÃ±ol â†’ espaÃ±ol; cualquier otro â†’ inglÃ©s", async ({ browser }) => {
    for (const [locale, h1, lang] of [
      ["es-ES", "Entra en tu cuenta", "es"],
      ["fr-FR", "Sign in", "en"],
      ["en-GB", "Sign in", "en"],
    ] as const) {
      const ctx = await browser.newContext({ locale, baseURL: BASE_URL });
      const page = await ctx.newPage();
      await gotoReady(page, "/acceso/");
      await expect(page.locator("h1")).toHaveText(h1);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await ctx.close();
    }
  });

  test("el selector cambia el idioma, fija la cookie ecc_lang, vuelve a la misma pÃ¡gina (con la consulta) y persiste", async ({ page, context }) => {
    await gotoReady(page, "/registro/?next=%2Fapp%2Fpaises%2F");
    const sw = page.getByTestId("lang-switch");
    await expect(sw.getByRole("button", { name: "English" })).toHaveAttribute("aria-pressed", "true");
    await sw.getByRole("button", { name: "EspaÃ±ol" }).click();
    await expect(page.locator("h1")).toHaveText("Crea tu cuenta");
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    expect(page.url()).toContain("/registro/?next=%2Fapp%2Fpaises%2F");
    const cookie = (await context.cookies()).find((c) => c.name === "ecc_lang");
    expect(cookie?.value).toBe("es");
    expect(cookie?.httpOnly).toBe(true);
    await page.reload();
    await expect(page.locator("h1")).toHaveText("Crea tu cuenta");
    await gotoReady(page, "/recuperar/");
    await expect(page.locator("h1")).toHaveText("Recupera tu contraseÃ±a");
    await sw.getByRole("button", { name: "English" }).click();
    await expect(page.locator("h1")).toHaveText("Reset your password");
  });

  test("la cookie manda sobre Accept-Language y un valor invÃ¡lido se ignora", async ({ browser }) => {
    const ctx = await browser.newContext({ locale: "es-ES", baseURL: BASE_URL });
    await ctx.addCookies([{ name: "ecc_lang", value: "en", url: BASE_URL }]);
    const page = await ctx.newPage();
    await gotoReady(page, "/acceso/");
    await expect(page.locator("h1")).toHaveText("Sign in");
    await ctx.clearCookies();
    await ctx.addCookies([{ name: "ecc_lang", value: "fr", url: BASE_URL }]);
    await gotoReady(page, "/acceso/");
    await expect(page.locator("h1")).toHaveText("Entra en tu cuenta");
    await ctx.close();
  });

  test("el selector no admite un destino externo (redirecciÃ³n abierta)", async ({ page }) => {
    await gotoReady(page, "/acceso/");
    await page.evaluate(() => {
      (document.querySelector('input[name="next"]') as HTMLInputElement).value = "https://evil.example/";
    });
    await page.getByTestId("lang-switch").getByRole("button", { name: "EspaÃ±ol" }).click();
    await expect(page.locator("h1")).toHaveText("Entra en tu cuenta");
    expect(new URL(page.url()).origin).toBe(BASE_URL);
  });

  test("funciona sin JavaScript (formulario con acciÃ³n de servidor)", async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, locale: "en-US", baseURL: BASE_URL });
    const page = await ctx.newPage();
    await gotoReady(page, "/acceso/");
    await page.getByTestId("lang-switch").getByRole("button", { name: "EspaÃ±ol" }).click();
    await expect(page.locator("h1")).toHaveText("Entra en tu cuenta");
    await ctx.close();
  });
});

test.describe("rutas protegidas y retorno de Supabase (servidor)", () => {
  const noFollow = { maxRedirects: 0 };

  test("sin sesiÃ³n, /aceptar-condiciones/, /recuperar/nueva/ y /acceso/mfa/ redirigen a /acceso/ con el destino", async ({ request }) => {
    for (const [path, next] of [
      ["/aceptar-condiciones/", "/aceptar-condiciones/"],
      ["/recuperar/nueva/", "/recuperar/nueva/"],
      ["/acceso/mfa/", "/app/"],
      ["/acceso/mfa/activar/", "/app/"],
    ] as const) {
      const res = await request.get(path, noFollow);
      expect(res.status(), path).toBe(307);
      const loc = new URL(res.headers().location!, BASE_URL);
      expect(loc.pathname).toBe("/acceso/");
      expect(loc.searchParams.get("next")).toBe(next);
    }
  });

  test("el destino externo del 2FA no se sigue", async ({ request }) => {
    const res = await request.get("/acceso/mfa/?next=https://evil.example/", noFollow);
    expect(new URL(res.headers().location!, BASE_URL).searchParams.get("next")).toBe("/app/");
  });

  test("/auth/callback/ sin cÃ³digo, con error del proveedor o con destino externo: vuelve a /acceso/ con un cÃ³digo conocido, sin cachÃ©", async ({ request }) => {
    for (const [qs, error] of [
      ["", "enlace"],
      ["?code=x&next=//evil.example/", "enlace"],
      ["?error=access_denied", "google_cancelado"],
      ["?error=server_error&error_code=unexpected_failure", "google"],
    ] as const) {
      const res = await request.get(`/auth/callback/${qs}`, noFollow);
      expect(res.status(), qs).toBe(307);
      const loc = new URL(res.headers().location!);
      expect(loc.pathname).toBe("/acceso/");
      expect(loc.searchParams.get("error")).toBe(error);
      expect(res.headers()["cache-control"]).toBe("private, no-store");
    }
  });

  test("/auth/continue/ sin sesiÃ³n â†’ /acceso/?error=enlace, sin cachÃ©", async ({ request }) => {
    const res = await request.get("/auth/continue/", noFollow);
    expect(res.status()).toBe(307);
    expect(new URL(res.headers().location!).search).toBe("?error=enlace");
    expect(res.headers()["cache-control"]).toBe("private, no-store");
  });

  test("/acceso/?error=â€¦: solo cÃ³digos conocidos muestran mensaje; la cuenta borrada, su aviso", async ({ page }) => {
    await gotoReady(page, "/acceso/?error=google");
    await expect(alertOf(page)).toContainText("We could not sign you in with Google");
    await gotoReady(page, "/acceso/?error=<script>alert(1)</script>");
    await expect(alertOf(page)).toHaveCount(0);
    await gotoReady(page, "/acceso/?cuenta=borrada");
    await expect(page.getByTestId("cuenta-borrada")).toContainText("Your account has been deleted");
  });

  test("rutas inexistentes bajo la plataforma: 404 propia (sin cabecera comercial) con la CSP estricta", async ({ page }) => {
    const res = await gotoReady(page, "/acceso/no-existe/");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    expect(res?.headers()["content-security-policy"]).toMatch(/nonce-/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});

test.describe("fuera de buscadores y de los catÃ¡logos", () => {
  test("robots.txt excluye las rutas de acceso y sitemap, llms.txt y Markdown no las listan", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    for (const p of ["/acceso/", "/registro/", "/recuperar/", "/aceptar-condiciones/", "/auth/"]) expect(robots, p).toContain(`Disallow: ${p}`);
    const sitemap = await (await request.get("/sitemap.xml")).text();
    const llms = await (await request.get("/llms.txt")).text();
    for (const p of ["/acceso/", "/registro/", "/recuperar/", "/aceptar-condiciones/", "/auth/"]) {
      expect(sitemap, p).not.toContain(p);
      expect(llms, p).not.toContain(p);
    }
  });

  test("las pantallas de acceso nunca devuelven Markdown aunque se pida", async ({ request }) => {
    const res = await request.get("/acceso/", { headers: { Accept: "text/markdown" } });
    expect(res.headers()["content-type"]).toMatch(/text\/html/);
  });
});

test.describe("capturas de revisiÃ³n visual", () => {
  for (const [name, width, height] of [
    ["mobile", 390, 844],
    ["desktop", 1280, 800],
  ] as const) {
    test(`capturas ${name}`, async ({ page, context }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "reduce" });
      for (const lang of ["en", "es"]) {
        await context.addCookies([{ name: "ecc_lang", value: lang, url: BASE_URL }]);
        for (const [slug, path] of [
          ["acceso", "/acceso/"],
          ["registro", "/registro/"],
          ["recuperar", "/recuperar/"],
          ["confirmar", `/auth/confirm/?type=signup&token_hash=${HASH}`],
        ] as const) {
          await gotoReady(page, path);
          await page.screenshot({ path: `test-results/u4-screens/${slug}-${lang}-${name}.png`, fullPage: true });
        }
      }
    });
  }
});

test.describe("LEGAL-2: casillas de condiciones en el alta", () => {
  for (const lang of ["en", "es"] as const) {
    test(`alta a 320 px (${lang}): sin desbordamiento, casillas sin marcar y enlaces a condiciones y encargo`, async ({ page, context }) => {
      await context.addCookies([{ name: "ecc_lang", value: lang, url: BASE_URL }]);
      await page.setViewportSize({ width: 320, height: 800 });
      await gotoReady(page, "/registro/");
      const checks = page.getByRole("checkbox");
      await expect(checks).toHaveCount(3);
      for (let i = 0; i < 3; i++) await expect(checks.nth(i)).not.toBeChecked();
      const terms = lang === "en" ? "/en/terms/" : "/condiciones/";
      const dpa = lang === "en" ? "/en/dpa/" : "/encargo-tratamiento/";
      await expect(page.locator(`form a[href="${terms}"]`)).toHaveCount(1);
      await expect(page.locator(`form a[href="${dpa}"]`)).toHaveCount(1);
      const overflow = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth, form: document.querySelector("main form")!.scrollWidth, formBox: document.querySelector("main form")!.clientWidth }));
      expect(overflow.doc).toBeLessThanOrEqual(overflow.win);
      expect(overflow.form).toBeLessThanOrEqual(overflow.formBox);
      await page.screenshot({ path: `test-results/legal2/registro-${lang}-320.png`, fullPage: true });
    });
  }
});
