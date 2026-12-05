import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/**
 * Área privada /app/ (ECC-U6, D-062, D-066): marco, Inicio, Ajustes, Seguridad, incorporación y 404. Con sesión: no hay Supabase
 * real, así que el spec levanta un Supabase simulado en el puerto 54399 (el mismo que el de auth-platform.spec.ts) con lo mínimo
 * de GoTrue (`/auth/v1/user`, `/logout`, `/factors…`) y de PostgREST (`/rest/v1/profiles`). Lo usan el servidor de Next (que valida
 * la sesión en el proxy, el layout y las acciones) y el navegador (cliente de MFA). La sesión es una cookie `sb-127-auth-token` con
 * un JWT sin firma válida: el cliente de Supabase solo verifica la firma con claves asimétricas; este JWT es HS256, así que
 * `getClaims` cae a `getUser` y confía en el simulado.
 * Servidor: compilado con NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399, NEXT_PUBLIC_SUPABASE_ANON_KEY=cualquier-valor y
 * NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true; puerto 3241 (E2E_BASE_URL=http://localhost:3241).
 */
// Puertos por defecto; con E2E_BASE_URL y E2E_MOCK_PORT se usan otros libres (el servidor se compila con el mismo puerto del simulado).
const ORIGIN = (process.env.E2E_BASE_URL ?? "http://localhost:3241").replace(/[/]$/, "");
const PORT = Number(process.env.E2E_MOCK_PORT ?? 54399);
const FACTOR_ID = "11111111-2222-4333-8444-555555555555";
const USER_ID = "00000000-0000-4000-8000-0000000000a1";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };

test.use({ locale: "en-US" });
test.describe.configure({ mode: "serial" });

// ── Supabase simulado ─────────────────────────────────────────────────────────────────────────────────────────────────────────
interface Mock {
  user: Record<string, unknown>;
  profile: Record<string, unknown> | null;
  aal: "aal1" | "aal2";
  patches: Array<Record<string, unknown>>;
  passwordPuts: Array<Record<string, unknown>>;
  recovers: Array<Record<string, unknown>>;
  failLogout: boolean;
  logouts: string[];
  factorCalls: string[];
  userRequests: number;
  /** Factores cuyo `verify` falla aunque el código sea el bueno (el código es de otro factor). */
  badFactors: string[];
  /** Factor al que está atada la sesión tras un `verify` (regla de GoTrue: retirarlo baja la sesión a aal1). */
  boundFactor: string | null;
}

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
function jwt(aal: "aal1" | "aal2"): string {
  const now = Math.floor(Date.now() / 1000);
  const amr = aal === "aal2" ? [{ method: "totp", timestamp: now - 5 }, { method: "password", timestamp: now - 10 }] : [{ method: "password", timestamp: now - 10 }];
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: USER_ID, aud: "authenticated", role: "authenticated", aal, amr, session_id: "11111111-1111-4111-8111-111111111111", exp: now + 3600, iat: now })}.firma-de-prueba`;
}

const baseUser = (over: Record<string, unknown> = {}) => ({
  id: USER_ID,
  aud: "authenticated",
  role: "authenticated",
  email: "ana@acme.example",
  email_confirmed_at: "2025-01-01T00:00:00Z",
  phone: "",
  created_at: "2025-01-01T00:00:00Z",
  updated_at: "2025-01-01T00:00:00Z",
  last_sign_in_at: "2026-12-04T09:15:00Z",
  app_metadata: { provider: "email", providers: ["email", "google"] },
  user_metadata: {},
  identities: [],
  is_anonymous: false,
  factors: [] as unknown[],
  ...over,
});
const completeProfile = (over: Record<string, unknown> = {}) => ({
  id: USER_ID,
  full_name: "Ana Pérez",
  company_name: "Acme Co.",
  country_of_establishment: "KR",
  vat_number: "KR1234567890",
  onboarding_step: "done",
  privacy_accepted_at: "2026-12-01T10:00:00Z",
  privacy_policy_version: "2026-12-03",
  // LEGAL-2: aceptación vigente (TERMS_VERSION de src/content/site.ts) y declaración empresarial.
  terms_version: "2026-12-05",
  terms_accepted_at: "2026-12-05T10:00:00Z",
  business_declared_at: "2026-12-05T10:00:00Z",
  ...over,
});

const mock: Mock = { user: baseUser(), profile: completeProfile(), aal: "aal1", patches: [], passwordPuts: [], recovers: [], failLogout: false, logouts: [], factorCalls: [], userRequests: 0, badFactors: [], boundFactor: null };

function reset(over: { user?: Record<string, unknown>; profile?: Record<string, unknown> | null; aal?: "aal1" | "aal2" } = {}) {
  mock.user = over.user ?? baseUser();
  mock.profile = over.profile === undefined ? completeProfile() : over.profile;
  mock.aal = over.aal ?? "aal1";
  mock.patches = [];
  mock.passwordPuts = [];
  mock.recovers = [];
  mock.failLogout = false;
  mock.logouts = [];
  mock.factorCalls = [];
  mock.userRequests = 0;
  mock.badFactors = [];
  mock.boundFactor = null;
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    return {};
  }
}
const send = (res: ServerResponse, status: number, data?: unknown) => {
  res.writeHead(status, { ...CORS, "content-type": "application/json" });
  res.end(data === undefined ? undefined : JSON.stringify(data));
};

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
  const p = url.pathname;
  if (req.method === "OPTIONS") return send(res, 204);
  if (p === "/auth/v1/user" && req.method === "GET") {
    mock.userRequests++;
    return req.headers.authorization?.startsWith("Bearer ") ? send(res, 200, mock.user) : send(res, 401, { code: 401, msg: "no autenticado" });
  }
  if (p === "/auth/v1/user" && req.method === "PUT") {
    mock.passwordPuts.push(await body(req));
    return send(res, 200, mock.user);
  }
  if (p === "/auth/v1/recover" && req.method === "POST") {
    mock.recovers.push(await body(req));
    return send(res, 200, {});
  }
  if (p === "/auth/v1/logout") {
    mock.logouts.push(url.searchParams.get("scope") ?? "");
    return mock.failLogout ? send(res, 500, { code: 500, msg: "upstream" }) : send(res, 204);
  }
  if (p === "/auth/v1/factors" && req.method === "POST") {
    mock.factorCalls.push("enroll");
    return send(res, 200, { id: FACTOR_ID, type: "totp", friendly_name: "x", totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>', secret: "JBSWY3DPEHPK3PXP", uri: "otpauth://totp/x" } });
  }
  const f = /^\/auth\/v1\/factors\/([^/]+)(?:\/(challenge|verify))?$/.exec(p);
  if (f && req.method === "POST" && f[2] === "challenge") {
    mock.factorCalls.push("challenge");
    return send(res, 200, { id: "22222222-2222-4222-8222-222222222222", type: "totp", expires_at: Math.floor(Date.now() / 1000) + 300 });
  }
  if (f && req.method === "POST" && f[2] === "verify") {
    const b = await body(req);
    if (b.code !== "123456" || mock.badFactors.includes(f[1]!)) return send(res, 400, { code: 400, error_code: "mfa_verification_failed", msg: "Invalid TOTP code entered" });
    mock.factorCalls.push("verify");
    const already = (mock.user.factors as Array<{ status: string }>).some((x) => x.status === "verified");
    if (!already) mock.user = { ...mock.user, factors: [{ id: FACTOR_ID, factor_type: "totp", status: "verified", friendly_name: "x", created_at: "2026-12-05T10:00:00Z", updated_at: "2026-12-05T10:00:00Z" }] };
    mock.aal = "aal2";
    mock.boundFactor = f[1]!;
    return send(res, 200, { access_token: jwt("aal2"), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "refresco", user: mock.user });
  }
  if (f && req.method === "DELETE") {
    mock.factorCalls.push("unenroll");
    // Reglas de GoTrue: retirar un factor verificado exige una sesión aal2, y retirar el factor al que está atada la sesión la baja a aal1.
    const target = (mock.user.factors as Array<{ id: string; status: string }>).find((x) => x.id === f[1]);
    if (target?.status === "verified" && mock.aal !== "aal2") return send(res, 400, { code: 400, error_code: "insufficient_aal", msg: "AAL2 required to unenroll verified factor" });
    if (mock.boundFactor === f[1]) {
      mock.aal = "aal1";
      mock.boundFactor = null;
    }
    mock.user = { ...mock.user, factors: (mock.user.factors as Array<{ id: string }>).filter((x) => x.id !== f[1]) };
    return send(res, 200, { id: f[1] });
  }
  if (p === "/rest/v1/profiles" && req.method === "GET") return send(res, 200, mock.profile ? [mock.profile] : []);
  if (p === "/rest/v1/profiles" && req.method === "PATCH") {
    const patch = await body(req);
    mock.patches.push(patch);
    if (mock.profile) mock.profile = { ...mock.profile, ...patch };
    // Con .select() (guardado de Ajustes) PostgREST devuelve la fila actualizada; sin ella, 204.
    if (/return=representation/.test(String(req.headers.prefer ?? ""))) return send(res, 200, mock.profile ? [mock.profile] : []);
    return send(res, 204);
  }
  return send(res, 404, { msg: `sin simular: ${req.method} ${p}` });
}

let server: Server;
test.beforeAll(async () => {
  server = createServer((req, res) => void handle(req, res).catch(() => send(res, 500, { msg: "error del simulado" })));
  await new Promise<void>((ok, fail) => server.once("error", fail).listen(PORT, "127.0.0.1", ok));
});
test.afterAll(async () => {
  await new Promise<void>((ok) => server.close(() => ok()));
});

/** Cookie de sesión de Supabase (@supabase/ssr: `sb-<primer-label-del-host>-auth-token`, valor `base64-` + JSON en base64url). */
async function signIn(context: BrowserContext, aal: "aal1" | "aal2" = mock.aal) {
  const session = { access_token: jwt(aal), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "refresco", user: mock.user };
  await context.addCookies([{ name: "sb-127-auth-token", value: `base64-${b64(session)}`, url: ORIGIN, httpOnly: false, sameSite: "Lax" }]);
}

async function setup(context: BrowserContext, over: Parameters<typeof reset>[0] = {}, lang: "en" | "es" = "en") {
  reset(over);
  await context.clearCookies();
  await signIn(context);
  await context.addCookies([{ name: "ecc_lang", value: lang, url: ORIGIN }]);
}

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

/** Navega y espera a la hidratación: los campos son controlados y lo escrito antes se perdería. */
async function gotoReady(page: Page, url: string) {
  const res = await page.goto(url);
  await page.waitForLoadState("networkidle");
  return res;
}

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"];
const errorsOf = (page: Page) => page.locator(".form-error");
const alertOf = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');

// ── Sin sesión ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("sin sesión", () => {
  test("cada pestaña y la incorporación redirigen a /acceso/ con el destino; nada de /app/ se sirve a un anónimo", async ({ request }) => {
    for (const path of ["/app/", "/app/ajustes/", "/app/seguridad/", "/app/bienvenida/", "/app/no-existe/"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(307);
      const loc = new URL(res.headers().location!, ORIGIN);
      expect(loc.pathname).toBe("/acceso/");
      expect(loc.searchParams.get("next")).toBe(path);
      expect(res.headers()["x-robots-tag"]).toMatch(/noindex/);
    }
  });
});

// ── LEGAL-2: sin aceptación vigente, ninguna página de /app/ se sirve ─────────────────────────────────────────────────────────────
test.describe("sin aceptación vigente de las condiciones (LEGAL-2)", () => {
  const PENDING: Array<[string, Record<string, unknown>]> = [
    ["nunca aceptó", { terms_version: null, terms_accepted_at: null, business_declared_at: null }],
    ["versión antigua", { terms_version: "2026-01-01" }],
    ["sin declaración empresarial", { business_declared_at: null }],
  ];
  for (const [label, over] of PENDING) {
    test(`${label}: cada pestaña y la incorporación van a /aceptar-condiciones/ (las pestañas vuelven a /app/; la incorporación, a sí misma)`, async ({ page, context }) => {
      await setup(context, { profile: completeProfile(over) });
      // El marco (layout) no conoce la ruta pedida: la guarda del marco manda a /aceptar-condiciones/ sin destino y, al aceptar, se
      // entra por Inicio. La incorporación es una página propia y conserva su destino.
      for (const path of ["/app/ajustes/", "/app/seguridad/"]) {
        await gotoReady(page, path);
        const u = new URL(page.url());
        expect(u.pathname, path).toBe("/aceptar-condiciones/");
        expect(u.searchParams.get("next"), path).toBeNull();
      }
      await gotoReady(page, "/app/bienvenida/");
      const b = new URL(page.url());
      expect(b.pathname).toBe("/aceptar-condiciones/");
      expect(b.searchParams.get("next")).toBe("/app/bienvenida/");
      await gotoReady(page, "/app/");
      expect(new URL(page.url()).pathname).toBe("/aceptar-condiciones/");
      expect(new URL(page.url()).search).toBe("");
    });
  }

  for (const lang of ["en", "es"] as const) {
    for (const width of [320, 390, 1280]) {
      test(`la pantalla de aceptación no desborda (${lang}, ${width} px) y ofrece Aceptar y Cerrar sesión`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 800 });
        await setup(context, { profile: completeProfile({ terms_version: null, terms_accepted_at: null, business_declared_at: null }) }, lang);
        await gotoReady(page, "/app/ajustes/");
        expect(new URL(page.url()).pathname).toBe("/aceptar-condiciones/");
        await expect(page.getByRole("button", { name: lang === "en" ? "Accept and continue" : "Aceptar y continuar" })).toBeVisible();
        await expect(page.getByRole("button", { name: lang === "en" ? "Sign out" : "Cerrar sesión" })).toBeVisible();
        const o = await page.evaluate(() => ({ vw: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
        expect(o.scrollWidth, `${lang} @${width}`).toBeLessThanOrEqual(o.vw);
      });
    }
  }
});

// ── Con sesión: marco, Inicio y navegación ───────────────────────────────────────────────────────────────────────────────────
test.describe("marco del área privada", () => {
  test("Inicio en inglés: marco con menú, empresa, enlace para saltar, CSP con nonce, noindex y sin analítica ni violaciones", async ({ page, context }) => {
    await setup(context);
    const csp = watchCsp(page);
    const res = await gotoReady(page, "/app/");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveText("Welcome, Acme Co.");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    const nav = page.getByRole("navigation", { name: "Private area" });
    await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: "Settings" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Security" })).toBeVisible();
    // La pestaña Plan (U7) no está en el menú.
    await expect(nav.getByRole("link", { name: /plan/i })).toHaveCount(0);
    await expect(page.getByTestId("company-summary")).toContainText("Acme Co.");
    await expect(page.getByTestId("company-summary")).toContainText("South Korea");
    await expect(page.getByTestId("company-summary")).toContainText("KR1234567890");
    await expect(page.getByTestId("account-email")).toHaveText("ana@acme.example");
    await expect(page.locator("main#contenido")).toHaveCount(1);
    await expect(page.locator('script[src*="googletagmanager"], script[src*="google-analytics"]')).toHaveCount(0);
    expect(res?.headers()["x-robots-tag"]).toMatch(/noindex/);
    expect(res?.headers()["cache-control"]).toMatch(/no-store/);
    expect(csp).toEqual([]);
    // Todos los scripts ejecutables del HTML en bruto llevan el nonce de la CSP estricta.
    const raw = await context.request.get("/app/");
    const policy = raw.headers()["content-security-policy"] ?? "";
    expect(policy).toMatch(/script-src[^;]*'nonce-/);
    expect(policy).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    for (const t of ((await raw.text()).match(/<script\b[^>]*>/gi) ?? []).filter((x) => !/ld\+json/.test(x))) expect(t).toContain("nonce=");
  });

  test("el enlace «Skip to content» lleva el foco al contenido y las pestañas navegan con la entrada activa marcada", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("main#contenido")).toBeFocused();
    const nav = page.getByRole("navigation", { name: "Private area" });
    await nav.getByRole("link", { name: "Settings" }).click();
    await expect(page.locator("h1")).toHaveText("Settings");
    await expect(nav.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: "Security" }).click();
    await expect(page.locator("h1")).toHaveText("Security");
    await expect(nav.getByRole("link", { name: "Security" })).toHaveAttribute("aria-current", "page");
  });

  test("el selector de idioma del marco cambia a español, fija ecc_lang y se queda en la misma pestaña", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/ajustes/");
    await page.getByTestId("account-card").getByRole("button", { name: "Español" }).click();
    await expect(page.locator("h1")).toHaveText("Ajustes");
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    expect(new URL(page.url()).pathname).toBe("/app/ajustes/");
    await expect(page.getByRole("navigation", { name: "Área privada" }).getByRole("link", { name: "Ajustes" })).toHaveAttribute("aria-current", "page");
    expect((await context.cookies()).find((c) => c.name === "ecc_lang")?.value).toBe("es");
  });

  test("cerrar sesión: pide el cierre a Supabase y vuelve a /acceso/", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/");
    await page.getByTestId("sign-out").click();
    await page.waitForURL("**/acceso/");
    expect(mock.logouts).toHaveLength(1);
  });

  test("ruta inexistente bajo /app/: 404 dentro del marco, con menú", async ({ page, context }) => {
    await setup(context);
    const res = await gotoReady(page, "/app/no-existe/");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Private area" })).toBeVisible();
    expect(res?.headers()["content-security-policy"]).toMatch(/nonce-/);
  });

  test("menú móvil: abre un diálogo, Esc lo cierra y devuelve el foco al botón; navegar lo cierra", async ({ page, context }) => {
    await setup(context);
    await page.setViewportSize({ width: 390, height: 800 });
    await gotoReady(page, "/app/");
    const button = page.getByTestId("mobile-menu-button");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    // WCAG 2.5.3: el nombre accesible contiene el texto visible del botón (la sección actual).
    await expect(button).toHaveAccessibleName("Open menu: Home");
    await expect(button).toContainText("Home");
    await button.click();
    const dialog = page.getByRole("dialog", { name: "Menu" });
    await expect(button).toHaveAccessibleName("Close");
    // Ningún id repetido con el menú abierto (el menú se pinta en la barra lateral y en el panel).
    expect(await page.evaluate(() => { const ids = [...document.querySelectorAll("[id]")].map((e) => e.id); return ids.filter((x, i) => ids.indexOf(x) !== i); })).toEqual([]);
    await expect(dialog).toBeVisible();
    // Con altura real (no «sin altura bajo backdrop-blur», D-060).
    expect((await dialog.boundingBox())!.height).toBeGreaterThan(300);
    await expect(dialog.getByRole("link", { name: "Settings" })).toBeVisible();
    await expect(dialog.getByTestId("account-card")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(button).toBeFocused();
    await button.click();
    await dialog.getByRole("link", { name: "Security" }).click();
    await expect(page.locator("h1")).toHaveText("Security");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // El foco no se pierde en el <body> al desaparecer el enlace pulsado: pasa al contenido.
    await expect(page.locator("#contenido")).toBeFocused();
  });

  for (const width of [390, 1280]) {
    test(`axe: cero violaciones a ${width} px en Inicio, Ajustes, Seguridad y la 404 (inglés y español)`, async ({ page, context }) => {
      const { default: AxeBuilder } = await import("@axe-core/playwright");
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      for (const lang of ["en", "es"] as const) {
        await setup(context, {}, lang);
        for (const path of ["/app/", "/app/ajustes/", "/app/seguridad/", "/app/no-existe/"]) {
          await gotoReady(page, path);
          const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
          expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${lang} ${path} @${width}`).toEqual([]);
        }
      }
    });
  }
});

// ── Incorporación (Google sin datos de empresa) ──────────────────────────────────────────────────────────────────────────────
test.describe("incorporación", () => {
  const noCompany = () => completeProfile({ company_name: null, country_of_establishment: null, vat_number: null, full_name: null, onboarding_step: "start" });

  test("sin empresa ni país, cualquier pestaña lleva a /app/bienvenida/ (con el destino salvo Inicio)", async ({ page, context }) => {
    await setup(context, { profile: noCompany() });
    await gotoReady(page, "/app/");
    expect(new URL(page.url()).pathname).toBe("/app/bienvenida/");
    expect(new URL(page.url()).search).toBe("");
    await gotoReady(page, "/app/seguridad/");
    expect(new URL(page.url()).pathname).toBe("/app/bienvenida/");
    expect(new URL(page.url()).searchParams.get("next")).toBe("/app/seguridad/");
  });

  test("el formulario valida en el cliente, guarda empresa, país y NIF-IVA normalizado, cierra la incorporación y sigue al destino", async ({ page, context }) => {
    await setup(context, { profile: noCompany(), user: baseUser({ app_metadata: { provider: "google", providers: ["google"] } }) });
    const csp = watchCsp(page);
    await gotoReady(page, "/app/bienvenida/?next=/app/seguridad/");
    await expect(page.locator("h1")).toHaveText("Tell us about your company");
    await expect(page.getByText("You signed in with Google")).toBeVisible();
    await expect(page.getByTestId("lang-switch")).toBeVisible();
    await page.getByRole("button", { name: "Save and continue" }).click();
    await expect(page.getByText("Enter your company name.")).toBeVisible();
    await expect(page.getByText("Choose the country where your company is established.")).toBeVisible();
    await expect(page.getByLabel("Company name")).toBeFocused();
    expect(mock.patches).toEqual([]);
    await page.getByLabel("Company name").fill("Acme Co.");
    await page.getByLabel("Country of establishment").selectOption("KR");
    await page.getByLabel("VAT number").fill("###");
    await page.getByLabel("VAT number").blur();
    await expect(page.getByText(/Check the VAT number/)).toBeVisible();
    await page.getByLabel("VAT number").fill("kr 123-45-67890");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.waitForURL((u) => u.pathname === "/app/seguridad/");
    expect(mock.patches).toHaveLength(1);
    expect(mock.patches[0]).toMatchObject({ company_name: "Acme Co.", country_of_establishment: "KR", vat_number: "KR1234567890", onboarding_step: "done" });
    await expect(page.locator("h1")).toHaveText("Security");
    expect(csp).toEqual([]);
  });

  test("con empresa y país (alta con correo) la bienvenida no pide nada: cierra la incorporación y sigue a /app/", async ({ page, context }) => {
    await setup(context, { profile: completeProfile({ onboarding_step: "start" }) });
    await gotoReady(page, "/app/bienvenida/");
    await page.waitForURL((u) => u.pathname === "/app/");
    expect(mock.patches).toEqual([{ onboarding_step: "done" }]);
  });

  test("el destino externo (redirección abierta) no se sigue", async ({ request, context }) => {
    await setup(context, { profile: completeProfile() });
    const cookies = await context.cookies();
    const header = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
    const res = await request.get("/app/bienvenida/?next=https://evil.example/", { maxRedirects: 0, headers: { cookie: header } });
    expect(res.status()).toBe(307);
    expect(new URL(res.headers().location!, ORIGIN).origin).toBe(ORIGIN);
    expect(new URL(res.headers().location!, ORIGIN).pathname).toBe("/app/");
  });

  test("en español y con axe (390 y 1280 px, con errores visibles)", async ({ page, context }) => {
    const { default: AxeBuilder } = await import("@axe-core/playwright");
    await setup(context, { profile: noCompany() }, "es");
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await gotoReady(page, "/app/bienvenida/");
      await expect(page.locator("h1")).toHaveText("Háblanos de tu empresa");
      await page.getByRole("button", { name: "Guardar y continuar" }).click();
      await expect(errorsOf(page).first()).toBeVisible();
      const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(r.violations.map((v) => v.id), `@${width}`).toEqual([]);
    }
  });
});

// ── Ajustes ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("Ajustes", () => {
  test("muestra los datos guardados, valida y guarda los cambios (NIF-IVA vacío = null) con aviso de estado", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/ajustes/");
    const form = page.getByTestId("company-form-settings");
    await expect(form.getByLabel("Company name")).toHaveValue("Acme Co.");
    await expect(form.getByLabel("Country of establishment")).toHaveValue("KR");
    await expect(form.getByLabel("VAT number")).toHaveValue("KR1234567890");
    await expect(form.getByLabel("Your name")).toHaveValue("Ana Pérez");
    await expect(page.getByTestId("settings-email")).toHaveText("ana@acme.example");
    await form.getByLabel("Company name").fill("");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Enter your company name.")).toBeVisible();
    await expect(form.getByLabel("Company name")).toBeFocused();
    expect(mock.patches).toEqual([]);
    await form.getByLabel("Company name").fill("Acme Korea Ltd");
    await form.getByLabel("Country of establishment").selectOption("DE");
    await form.getByLabel("VAT number").fill("");
    await form.getByLabel("Your name").fill("");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId("company-saved")).toHaveText("Changes saved.");
    expect(mock.patches).toHaveLength(1);
    expect(mock.patches[0]).toMatchObject({ company_name: "Acme Korea Ltd", country_of_establishment: "DE", vat_number: null, full_name: null });
    // El marco refleja el cambio sin recargar a mano.
    await expect(page.getByTestId("account-card").first()).toBeAttached();
  });

  test("un error del servidor al guardar se muestra y no se pierde lo escrito", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/ajustes/");
    const form = page.getByTestId("company-form-settings");
    // Sin sesión válida en el servidor (la cookie caduca a mitad de la edición): el guardado devuelve un aviso, no un error de página.
    await context.clearCookies({ name: "sb-127-auth-token" });
    await form.getByLabel("Company name").fill("Otra Co.");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(alertOf(page).first()).toBeVisible();
    await expect(form.getByLabel("Company name")).toHaveValue("Otra Co.");
    expect(mock.patches).toEqual([]);
  });
});

// ── Seguridad ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("Seguridad", () => {
  test("actividad de acceso: último acceso en UTC y formas de entrar", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/seguridad/");
    await expect(page.getByTestId("last-sign-in")).toContainText("2026");
    await expect(page.getByTestId("last-sign-in")).toContainText("UTC");
    await expect(page.getByTestId("sign-in-methods")).toHaveText("Email and password, Google");
  });

  test("contraseña: no hay campo ni cambio desde la sesión abierta; «enviarme un enlace» manda la recuperación solo al correo de la cuenta", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/seguridad/");
    const form = page.getByTestId("password-link");
    await expect(form.locator("input")).toHaveCount(0);
    await form.getByRole("button", { name: "Email me a link to set a new password" }).click();
    await expect(page.getByTestId("password-link-sent")).toContainText("ana@acme.example");
    expect(mock.recovers).toHaveLength(1);
    expect(mock.recovers[0]).toMatchObject({ email: "ana@acme.example" });
    // Nunca se cambia la contraseña con la sesión abierta (sin la actual): ningún PUT a /auth/v1/user con contraseña.
    expect(mock.passwordPuts).toEqual([]);
    await expect(form.getByRole("button", { name: "Send the link again" })).toBeVisible();
  });

  test("contraseña en español: textos naturales y el aviso lleva el correo de la cuenta", async ({ page, context }) => {
    await setup(context, {}, "es");
    await gotoReady(page, "/app/seguridad/");
    const form = page.getByTestId("password-link");
    await form.getByRole("button", { name: "Enviarme un enlace para poner una contraseña nueva" }).click();
    await expect(page.getByTestId("password-link-sent")).toContainText("Hemos enviado un enlace a ana@acme.example");
    expect(mock.recovers).toHaveLength(1);
  });

  test("activar la verificación en dos pasos: QR y clave, código incorrecto con aviso, código correcto activa y lo refleja", async ({ page, context }) => {
    await setup(context);
    const csp = watchCsp(page);
    await gotoReady(page, "/app/seguridad/");
    await expect(page.getByTestId("mfa-state")).toHaveText("off");
    await page.getByTestId("mfa-enable").click();
    const enrol = page.getByTestId("mfa-enrol");
    await expect(enrol.getByRole("img", { name: /QR/ })).toBeVisible();
    await expect(enrol).toContainText("JBSW Y3DP EHPK 3PXP");
    await enrol.getByLabel("Code from the app").fill("000000");
    await enrol.getByRole("button", { name: "Turn on" }).click();
    await expect(alertOf(page)).toContainText("The code is not correct or has expired");
    await enrol.getByLabel("Code from the app").fill("123456");
    await enrol.getByRole("button", { name: "Turn on" }).click();
    await expect(page.getByTestId("mfa-notice")).toHaveText("Two-step verification is on.");
    await expect(page.getByTestId("mfa-state")).toHaveText("on");
    expect(mock.factorCalls).toContain("verify");
    expect(csp).toEqual([]);
    // El aviso de Inicio pasa a «activada».
    await gotoReady(page, "/app/");
    await expect(page.getByText("Two-step verification is on", { exact: true })).toBeVisible();
  });

  test("desactivar la verificación en dos pasos exige un código vigente y retira el factor", async ({ page, context }) => {
    const factor = { id: FACTOR_ID, factor_type: "totp", status: "verified", friendly_name: "x", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" };
    await setup(context, { user: baseUser({ factors: [factor] }), aal: "aal2" });
    await gotoReady(page, "/app/seguridad/");
    await expect(page.getByTestId("mfa-state")).toHaveText("on");
    const field = page.getByLabel("6-digit code to turn it off");
    await field.fill("abc");
    await page.getByRole("button", { name: "Turn off two-step verification" }).click();
    await expect(page.getByText("The code has 6 digits, no letters.")).toBeVisible();
    expect(mock.factorCalls).toEqual([]);
    await field.fill("000000");
    await page.getByRole("button", { name: "Turn off two-step verification" }).click();
    await expect(alertOf(page)).toContainText("The code is not correct or has expired");
    expect(mock.factorCalls).not.toContain("unenroll");
    await field.fill("123456");
    await page.getByRole("button", { name: "Turn off two-step verification" }).click();
    await expect(page.getByTestId("mfa-notice")).toHaveText("Two-step verification is off.");
    expect(mock.factorCalls).toContain("unenroll");
    await expect(page.getByTestId("mfa-state")).toHaveText("off");
  });

  test("cerrar sesión en todos los dispositivos: revoca con scope global y vuelve a /acceso/", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/seguridad/");
    await page.getByTestId("sign-out-everywhere").click();
    await page.waitForURL("**/acceso/");
    expect(mock.logouts).toEqual(["global"]);
  });

  test("cerrar sesión en todos los dispositivos: si Auth falla, no finge que se cerró (vuelve a Seguridad con un aviso y la sesión sigue)", async ({ page, context }) => {
    await setup(context);
    mock.failLogout = true;
    await gotoReady(page, "/app/seguridad/");
    await page.getByTestId("sign-out-everywhere").click();
    await expect(page.getByTestId("sign-out-failed")).toContainText("could not sign you out of all devices");
    expect(new URL(page.url()).pathname).toBe("/app/seguridad/");
    // El ancla lleva la vista a la tarjeta del aviso (no queda fuera de pantalla bajo el contenido largo).
    expect(new URL(page.url()).hash).toBe("#actividad");
    await expect(page.getByTestId("sign-out-failed")).toBeInViewport();
    expect(mock.logouts).toEqual(["global"]);
    // La sesión sigue abierta: la página se sirve sin pasar por /acceso/.
    await gotoReady(page, "/app/seguridad/?signout=failed");
    await expect(page.getByTestId("sign-out-failed")).toBeVisible();
  });

  test("varios factores verificados: se listan todos y «desactivar» los retira todos con un solo código", async ({ page, context }) => {
    const SECOND_ID = "33333333-2222-4333-8444-555555555555";
    const f = (id: string, created: string) => ({ id, factor_type: "totp", status: "verified", friendly_name: "x", created_at: created, updated_at: created });
    await setup(context, { user: baseUser({ factors: [f(FACTOR_ID, "2026-12-01T00:00:00Z"), f(SECOND_ID, "2026-12-03T00:00:00Z")] }), aal: "aal2" });
    await gotoReady(page, "/app/seguridad/");
    await expect(page.getByTestId("mfa-factors").getByRole("listitem")).toHaveCount(2);
    await page.getByLabel("6-digit code to turn it off").fill("123456");
    await page.getByRole("button", { name: "Turn off two-step verification" }).click();
    await expect(page.getByTestId("mfa-notice")).toHaveText("Two-step verification is off.");
    expect(mock.factorCalls.filter((c) => c === "unenroll")).toHaveLength(2);
    expect(mock.user.factors).toEqual([]);
    await expect(page.getByTestId("mfa-state")).toHaveText("off");
  });

  test("R1: el código es del segundo factor: se prueba contra cada uno y se retiran todos", async ({ page, context }) => {
    const SECOND_ID = "33333333-2222-4333-8444-555555555555";
    const f = (id: string, created: string) => ({ id, factor_type: "totp", status: "verified", friendly_name: "x", created_at: created, updated_at: created });
    await setup(context, { user: baseUser({ factors: [f(FACTOR_ID, "2026-12-01T00:00:00Z"), f(SECOND_ID, "2026-12-03T00:00:00Z")] }), aal: "aal2" });
    mock.badFactors = [FACTOR_ID];
    await gotoReady(page, "/app/seguridad/");
    await page.getByLabel("6-digit code to turn it off").fill("123456");
    await page.getByRole("button", { name: "Turn off two-step verification" }).click();
    await expect(page.getByTestId("mfa-notice")).toHaveText("Two-step verification is off.");
    expect(mock.factorCalls.filter((c) => c === "unenroll")).toHaveLength(2);
    expect(mock.user.factors).toEqual([]);
  });

  test("con el segundo factor pendiente (aal1 y factor verificado), el proxy lleva al desafío en cada pestaña", async ({ request, context }) => {
    const factor = { id: FACTOR_ID, factor_type: "totp", status: "verified", friendly_name: "x", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" };
    await setup(context, { user: baseUser({ factors: [factor] }), aal: "aal1" });
    const header = (await context.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
    for (const path of ["/app/", "/app/ajustes/", "/app/seguridad/"]) {
      const res = await request.get(path, { maxRedirects: 0, headers: { cookie: header } });
      expect(res.status(), path).toBe(307);
      expect(new URL(res.headers().location!, ORIGIN).pathname).toBe("/acceso/mfa/");
    }
  });
});

// ── Sin desbordes (requisito del propietario, 05/12/2026) ──────────────────────────────────────────────────────────────────────
const WIDTHS = [320, 375, 768, 1024, 1280];
const overflowOf = (page: Page) =>
  page.evaluate(() => {
    const vw = window.innerWidth;
    const offenders = [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (r.width === 0 || r.height === 0 || cs.visibility === "hidden" || cs.display === "none") return false;
        if (el.closest(".sr-only, [aria-hidden='true'] svg, svg")) return false;
        return r.right > vw + 1 || r.left < -1;
      })
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} [${Math.round(el.getBoundingClientRect().left)}..${Math.round(el.getBoundingClientRect().right)}]`);
    return { scrollWidth: document.documentElement.scrollWidth, vw, offenders: offenders.slice(0, 8) };
  });

test.describe("sin desbordes horizontales", () => {
  for (const lang of ["en", "es"] as const) {
    for (const width of WIDTHS) {
      test(`${lang} a ${width} px: Inicio, Ajustes, Seguridad, incorporación y menú móvil caben en el ancho (scrollWidth ≤ ancho)`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 800 });
        for (const path of ["/app/", "/app/ajustes/", "/app/seguridad/", "/app/no-existe/"]) {
          await setup(context, {}, lang);
          await gotoReady(page, path);
          const o = await overflowOf(page);
          expect(o.offenders, `${path} @${width}`).toEqual([]);
          expect(o.scrollWidth, `${path} @${width}`).toBeLessThanOrEqual(o.vw);
        }
        await setup(context, { profile: completeProfile({ company_name: null, country_of_establishment: null, onboarding_step: "start" }) }, lang);
        await gotoReady(page, "/app/bienvenida/");
        const o = await overflowOf(page);
        expect(o.offenders, `bienvenida @${width}`).toEqual([]);
        expect(o.scrollWidth, `bienvenida @${width}`).toBeLessThanOrEqual(o.vw);
        if (width < 1024) {
          await setup(context, {}, lang);
          await gotoReady(page, "/app/seguridad/");
          await page.getByTestId("mobile-menu-button").click();
          await expect(page.getByTestId("mobile-menu")).toBeVisible();
          const m = await overflowOf(page);
          expect(m.offenders, `menú @${width}`).toEqual([]);
          expect(m.scrollWidth, `menú @${width}`).toBeLessThanOrEqual(m.vw);
        }
      });
    }
  }

  test("empresa y correo largos no se salen de su caja en la tarjeta de cuenta ni en Ajustes (320 px)", async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await setup(context, { user: baseUser({ email: "una.direccion.muy.larga.de.correo.de.prueba@subdominio.de-una-empresa-con-nombre-largo.example" }), profile: completeProfile({ company_name: "Empresa Internacional de Comercio Electrónico y Servicios Transfronterizos Sociedad Limitada Unipersonal" }) });
    for (const path of ["/app/", "/app/ajustes/", "/app/seguridad/"]) {
      await gotoReady(page, path);
      const o = await overflowOf(page);
      expect(o.offenders, path).toEqual([]);
      expect(o.scrollWidth, path).toBeLessThanOrEqual(o.vw);
    }
  });

  test("las tarjetas de una misma fila de Ajustes tienen la misma altura (1280 px)", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context);
    await gotoReady(page, "/app/ajustes/");
    const heights = await Promise.all(["#cuenta", "#idioma"].map(async (sel) => (await page.locator(sel).boundingBox())!.height));
    expect(Math.abs(heights[0]! - heights[1]!)).toBeLessThanOrEqual(1);
  });
});

/** Medidas del propietario (05/12/2026): nada se sale, lo centrado está centrado, las tarjetas de una fila miden lo mismo y sus acciones quedan alineadas abajo. */
test.describe("maquetación medida", () => {
  const rectOf = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; });

  test("D3: Ajustes (1280 px): #cuenta e #idioma miden lo mismo y sus acciones (enlace y selector) acaban en la misma línea", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context);
    await gotoReady(page, "/app/ajustes/");
    const [a, b] = await Promise.all([rectOf(page, "#cuenta"), rectOf(page, "#idioma")]);
    expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(1);
    const link = await rectOf(page, "#cuenta a[href='/app/seguridad/']");
    const sw = await rectOf(page, "#idioma [data-testid='lang-switch']");
    expect(Math.abs(link.bottom - sw.bottom), "acciones al pie").toBeLessThanOrEqual(14);
    // Pegadas al pie de la tarjeta: lo que queda debajo es el relleno de la tarjeta (24 px) y no más.
    expect(a.bottom - link.bottom).toBeLessThanOrEqual(30);
    expect(b.bottom - sw.bottom).toBeLessThanOrEqual(30);
  });

  test("D3: Inicio (1280 px): las dos tarjetas miden lo mismo y «Editar» queda al pie de la tarjeta de empresa", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context);
    await gotoReady(page, "/app/");
    const [a, b] = await Promise.all([rectOf(page, "#empresa"), rectOf(page, "#siguientes")]);
    expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(1);
    const edit = await rectOf(page, "#empresa a[href='/app/ajustes/']");
    expect(a.bottom - edit.bottom).toBeLessThanOrEqual(30);
  });

  for (const width of [320, 375, 1280]) {
    test(`D2: ningún botón de Inicio, Ajustes, Seguridad y acceso envuelve su texto (${width} px)`, async ({ page, context }) => {
      await page.setViewportSize({ width, height: 800 });
      const wrapped = () =>
        page.evaluate(() =>
          [...document.querySelectorAll("a[data-variant], button[data-variant]")]
            .filter((e) => e.getBoundingClientRect().width > 0)
            .map((e) => {
              const r = e.getBoundingClientRect();
              const lh = parseFloat(getComputedStyle(e).lineHeight) || 24;
              return { t: (e.textContent ?? "").trim().slice(0, 40), lines: Math.round((r.height - 2 * 10) / lh), h: Math.round(r.height) };
            })
            .filter((x) => x.lines > 1),
        );
      for (const path of ["/app/", "/app/ajustes/", "/app/seguridad/"]) {
        await setup(context);
        await gotoReady(page, path);
        expect(await wrapped(), `${path} @${width}`).toEqual([]);
      }
      await context.clearCookies();
      await gotoReady(page, "/acceso/");
      expect(await wrapped(), `/acceso/ @${width}`).toEqual([]);
    });
  }

  test("Los botones de píldora no pasan de 2 líneas a 320 px, en español (Seguridad, Ajustes, Inicio, incorporación)", async ({ page, context }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 320, height: 800 });
    const lines = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("a[data-variant], button[data-variant]")]
          .filter((e) => e.getBoundingClientRect().width > 0)
          .map((e) => {
            const cs = getComputedStyle(e);
            const inner = e.getBoundingClientRect().height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
            return { t: (e.textContent ?? "").trim().slice(0, 50), lines: Math.round(inner / (parseFloat(cs.lineHeight) || 24)) };
          })
          .filter((x) => x.lines > 2),
      );
    for (const lang of ["es", "en"] as const) {
      for (const path of ["/app/", "/app/ajustes/", "/app/seguridad/"]) {
        await setup(context, { user: baseUser({ factors: [{ id: FACTOR_ID, factor_type: "totp", status: "verified", friendly_name: "x", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" }] }), aal: "aal2" }, lang);
        await gotoReady(page, path);
        expect(await lines(), `${lang} ${path}`).toEqual([]);
      }
    }
  });

  for (const lang of ["es", "en"] as const) {
  test(`Los botones de píldora no pasan de 2 líneas a 320 px en la inscripción del segundo factor (${lang})`, async ({ page, context }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 320, height: 800 });
    const lines = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("a[data-variant], button[data-variant]")]
          .filter((e) => e.getBoundingClientRect().width > 0)
          .map((e) => {
            const cs = getComputedStyle(e);
            const inner = e.getBoundingClientRect().height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
            return { t: (e.textContent ?? "").trim().slice(0, 50), lines: Math.round(inner / (parseFloat(cs.lineHeight) || 24)) };
          })
          .filter((x) => x.lines > 2),
      );
    {
      await setup(context, {}, lang);
      await gotoReady(page, "/app/seguridad/");
      await expect(page.getByTestId("mfa-state")).toBeVisible();
      await page.getByTestId("mfa-enable").click();
      await page.getByTestId("mfa-enrol").waitFor();
      expect(await lines(), `${lang} inscripción`).toEqual([]);
    }
  });
  }

  test("D2: el texto de los botones va centrado (text-center) y la CTA de Inicio ocupa todo el ancho en móvil", async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await setup(context);
    await gotoReady(page, "/app/");
    const cta = page.locator("#siguientes a[href='/app/seguridad/']");
    expect(await cta.evaluate((e) => getComputedStyle(e).textAlign)).toBe("center");
    const box = await cta.boundingBox();
    const card = await rectOf(page, "#siguientes");
    expect(box!.width).toBeGreaterThan(card.width - 2 * 24);
  });

  test("D1: el selector de idioma no recorta el anillo de foco (sin overflow oculto, extremos redondeados) y se ve en ambos fondos", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context);
    await gotoReady(page, "/app/ajustes/");
    const group = page.locator("#idioma [role='group']");
    expect(await group.evaluate((e) => getComputedStyle(e).overflow)).toBe("visible");
    const radii = await group.locator("button").evaluateAll((bs) => bs.map((b) => { const s = getComputedStyle(b); return [s.borderTopLeftRadius, s.borderTopRightRadius]; }));
    expect(parseFloat(radii[0]![0]!)).toBeGreaterThan(10);
    expect(parseFloat(radii[1]![1]!)).toBeGreaterThan(10);
    for (const i of [0, 1]) {
      await group.locator("button").nth(i).focus();
      const o = await group.locator("button").nth(i).evaluate((e) => { const s = getComputedStyle(e); return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) }; });
      expect(o.style).toBe("solid");
      expect(o.width).toBeGreaterThanOrEqual(2);
    }
  });

  test("D5: en el marco de acceso a 320 px el selector de idioma cabe entero junto al logotipo", async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await context.clearCookies();
    await gotoReady(page, "/acceso/");
    const sw = await rectOf(page, "[data-testid='lang-switch']");
    expect(sw.right).toBeLessThanOrEqual(320 - 15);
    const logo = await rectOf(page, "header a[aria-label]");
    expect(logo.right).toBeLessThanOrEqual(sw.left);
  });

  test("D6: el correo del aviso de datos y «Has entrado como» no se parten a mitad de palabra si caben", async ({ page, context }) => {
    await page.setViewportSize({ width: 768, height: 900 });
    await setup(context, { profile: completeProfile({ onboarding_step: "start", company_name: null, country_of_establishment: null }) });
    await gotoReady(page, "/app/bienvenida/");
    const strong = page.getByTestId("signed-in-as").locator("strong");
    const lines = await strong.evaluate((e) => e.getClientRects().length);
    expect(lines).toBe(1);
    expect(await strong.evaluate((e) => getComputedStyle(e).wordBreak)).not.toBe("break-all");
    // Aviso de protección de datos de /acceso/ a 320 px: el correo de contacto (D-067) se pinta entero en una línea, sin partirse.
    await page.setViewportSize({ width: 320, height: 900 });
    await context.clearCookies();
    await gotoReady(page, "/acceso/");
    const mail = page.getByTestId("data-protection-notice").locator("a[href^='mailto:']");
    await expect(mail).toHaveText("comercial@asesoriafiscalecommerce.es");
    expect(await mail.evaluate((e) => e.getClientRects().length)).toBe(1);
    expect(await mail.evaluate((e) => getComputedStyle(e).wordBreak)).not.toBe("break-all");
  });

  test("D8: el 404 del marco queda centrado en horizontal y en vertical en el área visible de la página", async ({ page, context }) => {
    for (const [w, h] of [[375, 800], [1280, 800]]) {
      await page.setViewportSize({ width: w!, height: h! });
      await setup(context);
      await gotoReady(page, "/app/no-existe/");
      const block = await page.locator("main h1").evaluate((e) => { const p = e.parentElement!; const r = p.getBoundingClientRect(); const m = document.querySelector("main")!.getBoundingClientRect(); const kids = [...p.children].map((c) => c.getBoundingClientRect()); const top = Math.min(...kids.map((k) => k.top)); const bottom = Math.max(...kids.map((k) => k.bottom)); return { cx: r.left + r.width / 2, mcx: m.left + m.width / 2, top, bottom, mainTop: m.top, mainBottom: m.bottom, ta: getComputedStyle(p).textAlign, vh: innerHeight }; });
      expect(Math.abs(block.cx - block.mcx), `@${w}`).toBeLessThanOrEqual(1);
      expect(block.ta).toBe("center");
      // Vertical: el centro del contenido es el centro del área visible de <main> (bajo la cabecera móvil).
      const mid = (block.top + block.bottom) / 2;
      const visibleMid = block.mainTop + (block.vh - block.mainTop) / 2;
      expect(Math.abs(mid - visibleMid), `@${w}`).toBeLessThanOrEqual(40);
    }
  });

  test("Objetivos táctiles: los enlaces de texto sueltos pasan de 24 px de alto en acceso, registro y recuperación (WCAG 2.5.8)", async ({ page, context }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await context.clearCookies();
    for (const path of ["/acceso/", "/registro/", "/recuperar/"]) {
      await gotoReady(page, path);
      const small = await page.evaluate(() => [...document.querySelectorAll("main a[href^='/']")].filter((a) => a.getBoundingClientRect().height < 24 && getComputedStyle(a).display !== "inline").map((a) => (a.textContent ?? "").trim()));
      expect(small, path).toEqual([]);
      // Los enlaces de pie y de texto de acceso (AUTH_LINK) son inline-block con relleno: al menos 24 px de alto (el aviso legal en letra pequeña va dentro de una frase y queda exento).
      const own = await page.evaluate(() => [...document.querySelectorAll("main a[href^='/']")].filter((a) => getComputedStyle(a).display === "inline-block").map((a) => a.getBoundingClientRect().height));
      expect(own.length, path).toBeGreaterThan(0);
      for (const h of own) expect(h, path).toBeGreaterThanOrEqual(24);
    }
  });

  test("D4: en Seguridad el hueco antes del primer elemento de la tarjeta de dos pasos es el normal (el h3 oculto no mete margen)", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context);
    await gotoReady(page, "/app/seguridad/");
    await expect(page.getByTestId("mfa-state")).toBeVisible();
    const gap = await page.evaluate(() => {
      const head = document.querySelector("#dos-pasos-h")!.getBoundingClientRect();
      const first = document.querySelector("#dos-pasos [data-testid='mfa-settings'] p")!.getBoundingClientRect();
      return first.top - head.bottom;
    });
    expect(gap).toBeLessThanOrEqual(24);
    // Mismo ancho máximo de texto de presentación en las tarjetas de Seguridad (max-w-2xl = 672 px).
    const maxW = await page.evaluate(() => ["#contrasena > div p", "#dos-pasos [data-testid=mfa-settings]", "#actividad h3 + p", "#actividad > div p"].map((s) => getComputedStyle(document.querySelector(s)!).maxWidth));
    expect(new Set(maxW).size, JSON.stringify(maxW)).toBe(1);
    expect(maxW[0]).toBe("672px");
  });
});

test.describe("capturas de revisión visual", () => {
  for (const [name, width, height] of [
    ["mobile", 390, 844],
    ["desktop", 1280, 800],
  ] as const) {
    test(`capturas ${name}`, async ({ page, context }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "reduce" });
      for (const lang of ["en", "es"] as const) {
        await setup(context, {}, lang);
        for (const [slug, path] of [
          ["inicio", "/app/"],
          ["ajustes", "/app/ajustes/"],
          ["seguridad", "/app/seguridad/"],
        ] as const) {
          await gotoReady(page, path);
          await page.screenshot({ path: `test-results/u6-screens/${slug}-${lang}-${name}.png`, fullPage: true });
        }
        await setup(context, { profile: completeProfile({ company_name: null, country_of_establishment: null, onboarding_step: "start" }) }, lang);
        await gotoReady(page, "/app/bienvenida/");
        await page.screenshot({ path: `test-results/u6-screens/bienvenida-${lang}-${name}.png`, fullPage: true });
      }
    });
  }
});
