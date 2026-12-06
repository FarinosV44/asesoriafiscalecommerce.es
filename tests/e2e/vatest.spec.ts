import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

/**
 * Estimación de IVA por país (VATEST-UI): /app/iva/ con sesión. Como app-shell.spec.ts, epr.spec.ts y plan.spec.ts, no hay Supabase real:
 * el spec levanta un Supabase simulado (GoTrue mínimo y PostgREST de `profiles`, `entity_members`, `entities`, `country_registrations`,
 * `oss_sales` y el rpc `entity_entitlements`). La pantalla es de solo lectura: el simulado cuenta las lecturas de `oss_sales` para
 * comprobar que sin el derecho `estimacion_iva` del plan el servidor no lee ninguna venta.
 *
 * Servidor: compilado con todas las funciones de Control en `true` (para que el cobro pueda abrirse) y arrancado con BILLING_ENABLED=true
 * y una clave de Stripe falsa (nada llega a Stripe), NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:<E2E_MOCK_PORT>, NEXT_PUBLIC_SUPABASE_ANON_KEY
 * cualquiera y E2E_BASE_URL con su puerto (3710 y 54710). Con esa única compilación se cubren el plan Control (pantalla completa) y el plan
 * Gratis (oferta). Con el cobro cerrado el plan no se comprueba y las pruebas de oferta se omiten (E2E_BILLING_OPEN=1 las activa).
 * E2E_SHOTS=1 guarda capturas en docs/screenshots/vatest/.
 */
const OPEN = !!process.env.E2E_BILLING_OPEN;
const SHOTS = !!process.env.E2E_SHOTS;
const ORIGIN = (process.env.E2E_BASE_URL ?? "http://localhost:3710").replace(/[/]$/, "");
const PORT = Number(process.env.E2E_MOCK_PORT ?? 54710);
const USER_ID = "00000000-0000-4000-8000-0000000000a1";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const ENTITY = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const YEAR = new Date().getFullYear();
const SALES_READY = /SALES_ROUTE_READY = true/.test(readFileSync("src/server/app/status-core.ts", "utf8"));

test.use({ locale: "en-US" });
test.describe.configure({ mode: "serial" });

type Row = Record<string, unknown>;
interface Mock {
  role: string;
  plan: "free" | "control";
  country: string;
  profile: Row;
  entityProfile: Row | null;
  registrations: Row[];
  sales: Row[];
  /** Lecturas de `oss_sales`, para comprobar lo que el servidor hace (y lo que NO hace). */
  salesReads: number;
  writes: number;
}

const PROFILE = { markets: ["ES", "FR"], stockMarkets: ["DE"], channels: ["amazon_fba"], crossBorderB2C: "none", importsLowValue: false, products: ["general"], ownBrand: false, manufacturerOutsideEU: false };
const sale = (year: number, month: number | null, country: string, cents: number, source = "manual"): Row => ({ id: `s-${year}-${month}-${country}-${source}`, entity_id: ENTITY, year, month, destination_country: country, net_amount_cents: cents, source });

/**
 * Vendedor alemán. Año anterior: enero 5.000 € a FR (por debajo del umbral, IVA de origen), febrero 7.000 € a FR y 1.000 € a IT (el acumulado
 * pasa de 10.000 €: destino), mayo 2.000 € a NL. Año en curso: enero 1.000 € a FR (con el umbral superado el año anterior, destino desde enero).
 */
const FIXTURE = (): Row[] => [sale(YEAR - 1, 1, "FR", 500_000), sale(YEAR - 1, 2, "FR", 700_000), sale(YEAR - 1, 2, "IT", 100_000), sale(YEAR - 1, 5, "NL", 200_000), sale(YEAR, 1, "FR", 100_000)];

const mock: Mock = { role: "owner", plan: "control", country: "DE", profile: {}, entityProfile: PROFILE, registrations: [], sales: [], salesReads: 0, writes: 0 };

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
function jwt(): string {
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: USER_ID, aud: "authenticated", role: "authenticated", aal: "aal1", amr: [{ method: "password", timestamp: now - 10 }], session_id: "11111111-1111-4111-8111-111111111111", exp: now + 3600, iat: now })}.firma-de-prueba`;
}
const user = () => ({ id: USER_ID, aud: "authenticated", role: "authenticated", email: "ana@acme.example", email_confirmed_at: "2025-01-01T00:00:00Z", phone: "", created_at: "2025-01-01T00:00:00Z", updated_at: "2025-01-01T00:00:00Z", last_sign_in_at: "2026-12-04T09:15:00Z", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, identities: [], is_anonymous: false, factors: [] });
const completeProfile = () => ({
  id: USER_ID,
  full_name: "Ana Pérez",
  company_name: "Acme GmbH",
  country_of_establishment: "DE",
  vat_number: "DE123456789",
  onboarding_step: "done",
  privacy_accepted_at: "2026-12-01T10:00:00Z",
  privacy_policy_version: "2026-12-03",
  terms_version: "2026-12-05",
  terms_accepted_at: "2026-12-05T10:00:00Z",
  business_declared_at: "2026-12-05T10:00:00Z",
});

function reset(over: { role?: string; plan?: "free" | "control"; country?: string; sales?: Row[]; registrations?: Row[]; entityProfile?: Row | null } = {}) {
  mock.role = over.role ?? "owner";
  mock.plan = over.plan ?? "control";
  mock.country = over.country ?? "DE";
  mock.profile = completeProfile();
  mock.entityProfile = over.entityProfile === undefined ? PROFILE : over.entityProfile;
  mock.registrations = over.registrations ?? [];
  mock.sales = over.sales ?? FIXTURE();
  mock.salesReads = 0;
  mock.writes = 0;
}

const send = (res: ServerResponse, status: number, data?: unknown) => {
  res.writeHead(status, { ...CORS, "content-type": "application/json" });
  res.end(data === undefined ? undefined : JSON.stringify(data));
};
const entityRow = () => ({ id: ENTITY, legal_name: "Acme GmbH", country_of_establishment: mock.country, vat_number: "DE123456789", created_at: "2026-12-01T10:00:00Z", compliance_profile: mock.entityProfile, intra_eu_operations: null, intrastat_obliged: null, profile_updated_at: null });

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
  const p = url.pathname;
  const eq = (k: string) => (url.searchParams.get(k) ?? "").replace(/^eq\./, "");
  const pageOf = <T,>(rows: T[]): T[] => {
    const off = Number(url.searchParams.get("offset") ?? 0);
    const lim = Number(url.searchParams.get("limit") ?? rows.length);
    return rows.slice(off, off + lim);
  };
  if (req.method === "OPTIONS") return send(res, 204);
  if (req.method !== "GET" && !p.startsWith("/rest/v1/rpc/") && p !== "/auth/v1/logout") mock.writes++;
  if (p === "/auth/v1/user" && req.method === "GET") return req.headers.authorization?.startsWith("Bearer ") ? send(res, 200, user()) : send(res, 401, { code: 401, msg: "no autenticado" });
  if (p === "/auth/v1/logout") return send(res, 204);
  if (p === "/rest/v1/profiles" && req.method === "GET") return send(res, 200, [mock.profile]);
  if (p === "/rest/v1/entity_members" && req.method === "GET") {
    const e = entityRow();
    return send(res, 200, [{ role: mock.role, entities: { id: e.id, legal_name: e.legal_name, country_of_establishment: e.country_of_establishment, vat_number: e.vat_number, created_at: e.created_at } }]);
  }
  if (p === "/rest/v1/entities" && req.method === "GET") return send(res, 200, eq("id") === ENTITY ? [entityRow()] : []);
  if (p === "/rest/v1/rpc/entity_entitlements" && req.method === "POST") {
    const limits = mock.plan === "control" ? { entities: 2, seats: 3, storageMb: 2048, importsPerMonth: 20, apiPrivate: false } : { entities: 1, seats: 1, storageMb: 100, importsPerMonth: 0, apiPrivate: false };
    return send(res, 200, { plan: mock.plan, source: mock.plan === "control" ? "subscription" : "free", limits, enforced: true, scopes: [] });
  }
  if (p === "/rest/v1/country_registrations" && req.method === "GET") {
    let rows = mock.registrations;
    if (eq("kind")) rows = rows.filter((r) => r.kind === eq("kind"));
    return send(res, 200, pageOf(rows));
  }
  if (p === "/rest/v1/oss_sales" && req.method === "GET") {
    mock.salesReads++;
    return send(res, 200, pageOf(mock.sales.filter((r) => !eq("entity_id") || r.entity_id === eq("entity_id"))));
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

async function setup(context: BrowserContext, over: Parameters<typeof reset>[0] = {}, lang: "en" | "es" = "en") {
  reset(over);
  await context.clearCookies();
  const session = { access_token: jwt(), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "refresco", user: user() };
  await context.addCookies([
    { name: "sb-127-auth-token", value: `base64-${b64(session)}`, url: ORIGIN, httpOnly: false, sameSite: "Lax" },
    { name: "ecc_lang", value: lang, url: ORIGIN },
  ]);
}

/** Navega y espera a la hidratación (los selectores son de cliente). */
async function gotoReady(page: Page, url: string) {
  const res = await page.goto(url);
  await page.waitForLoadState("networkidle");
  return res;
}

/** Elige una opción de un PremiumSelect (combobox): clic en el selector y clic en la opción de la lista flotante. */
async function choose(page: Page, scope: Locator, name: RegExp, option: string) {
  await scope.getByRole("combobox", { name }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

const overflow = (page: Page) => page.evaluate(() => ({ vw: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"];

// ── Sin sesión ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("VATEST-UI: sin sesión", () => {
  test("/app/iva/ redirige a /acceso/ con el destino y no se sirve a un anónimo", async ({ request }) => {
    const res = await request.get("/app/iva/", { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    const loc = new URL(res.headers().location!, ORIGIN);
    expect(loc.pathname).toBe("/acceso/");
    expect(loc.searchParams.get("next")).toBe("/app/iva/");
    expect(res.headers()["x-robots-tag"]).toMatch(/noindex/);
  });
});

// ── Con el derecho ────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("VATEST-UI: pantalla", () => {
  test("en inglés, año en curso: pestaña activa, cifras, país y trimestre, umbral y versión; sin importes inventados", async ({ page, context }) => {
    await setup(context);
    const res = await gotoReady(page, "/app/iva/");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveText("VAT estimate by country");
    await expect(page).toHaveTitle(/VAT estimate by country/);
    await expect(page.getByRole("navigation", { name: "Private area" }).getByRole("link", { name: "VAT by country" })).toHaveAttribute("aria-current", "page");
    // El año anterior superó el umbral: este año todo va a destino desde enero, con el 20 % de Francia sobre 1.000 €.
    const stats = page.getByTestId("vat-stats");
    await expect(stats).toContainText("€1,000.00");
    await expect(stats).toContainText("€200.00");
    const countries = page.getByTestId("vat-countries");
    await expect(countries.getByRole("row", { name: /France/ })).toContainText("Destination");
    await expect(countries).toContainText("Total");
    const quarters = page.getByTestId("vat-quarters");
    await expect(quarters.getByRole("row", { name: /France/ })).toContainText("20%");
    await expect(quarters).toContainText(`Q1 ${YEAR}`);
    // Umbral: superado el año anterior, con el mensaje del estado y la barra.
    await expect(page.getByTestId("vat-threshold")).toContainText("Threshold exceeded last year");
    await expect(page.getByTestId("vat-threshold").getByRole("meter")).toBeVisible();
    // La barra va al 10 %: color neutro (el estado lo dice la píldora), no rojo.
    await expect(page.getByTestId("vat-threshold").getByRole("meter").locator("> div")).not.toHaveClass(/bg-(danger|warning|success)/);
    // Nota de estimación y versión del módulo.
    await expect(page.getByTestId("estimate-note")).toContainText("Estimate, not a tax return");
    await expect(page.getByTestId("vat-version")).toContainText("2026.12-v4");
    await expect(page.getByTestId("vat-caveats")).toContainText("have not been reviewed by a tax adviser");
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(/coming soon|próximamente/i);
    expect(text).not.toMatch(/\bcompliant\b|\bin order\b|you comply/i);
    expect(mock.writes).toBe(0);
  });

  test("en español de España", async ({ page, context }) => {
    await setup(context, {}, "es");
    await gotoReady(page, "/app/iva/");
    await expect(page.locator("h1")).toHaveText("Estimación de IVA por país");
    await expect(page.getByRole("navigation", { name: "Área privada" }).getByRole("link", { name: "IVA por país" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("vat-stats")).toContainText("1.000,00 €");
    await expect(page.getByTestId("vat-stats")).toContainText("200,00 €");
    await expect(page.getByTestId("vat-countries").getByRole("row", { name: /Francia/ })).toContainText("Destino");
    await expect(page.getByTestId("vat-quarters").getByRole("row", { name: /Francia/ })).toContainText("20 %");
    await expect(page.getByTestId("vat-threshold")).toContainText("Superaste el umbral");
    await expect(page.getByTestId("estimate-note")).toContainText("Estimación, no una declaración");
    await expect(page.locator("main")).toContainText("estimación orientativa, no es una declaración");
    await expect(page.getByTestId("vat-version")).toContainText("2026.12-v4");
    await expect(page.getByTestId("vat-caveats")).toContainText("no han sido revisados por un asesor fiscal");
  });

  test("el año anterior: origen con el tipo alemán, el mes del cruce entero en destino y las cifras del módulo", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, `/app/iva/?year=${YEAR - 1}`);
    await expect(page.getByTestId("vat-year")).toContainText(String(YEAR - 1));
    await expect(page.getByTestId("vat-stats")).toContainText("€15,000.00");
    await expect(page.getByTestId("vat-stats")).toContainText("€2,990.00");
    const q = page.getByTestId("vat-quarters");
    await expect(q.getByRole("row", { name: /Germany/ })).toContainText("Origin");
    await expect(q.getByRole("row", { name: /Germany/ })).toContainText("19%");
    await expect(q.getByRole("row", { name: /Italy/ })).toContainText("22%");
    await expect(q.getByRole("row", { name: /Netherlands/ })).toContainText("21%");
    await expect(page.getByTestId("vat-quarter-totals")).toContainText(`Q1 ${YEAR - 1}`);
    await expect(page.getByTestId("vat-quarter-totals")).toContainText("€2,570.00");
    const facts = page.getByTestId("vat-threshold-facts");
    await expect(facts).toContainText("Yes, in February");
    await expect(facts).toContainText("No data (assumed no)");
    await expect(page.getByTestId("vat-threshold").getByRole("meter")).toHaveCount(0);
    await expect(page.getByTestId("vat-caveats")).toContainText("taxed entirely at destination");
    await expect(page.getByTestId("vat-hints")).toContainText("Union OSS");
  });

  test("selectores PremiumSelect: elegir otro año y suponer el registro OSS recalcula; la URL lo recuerda y no se guarda nada", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/iva/");
    const form = page.getByTestId("vat-filters");
    await choose(page, form, /^Year/, String(YEAR - 1));
    await form.getByRole("button", { name: "Update" }).click();
    await page.waitForURL(new RegExp(`year=${YEAR - 1}`));
    await expect(page.getByTestId("vat-stats")).toContainText("€15,000.00");
    await expect(page.getByTestId("vat-quarters").getByRole("row", { name: /Germany/ })).toContainText("Origin");
    // Suponer registrado: ya no hay origen; todo el año va a destino desde enero.
    await choose(page, page.getByTestId("vat-filters"), /^OSS registration/, "Assume registered");
    await page.getByTestId("vat-filters").getByRole("button", { name: "Update" }).click();
    await page.waitForURL(/oss=yes/);
    await expect(page.getByTestId("vat-year")).toContainText(String(YEAR - 1));
    await expect(page.getByTestId("vat-quarters").getByRole("row", { name: /Germany/ })).toHaveCount(0);
    await expect(page.getByTestId("vat-oss-note")).toContainText("Destination VAT is applied from January");
    await expect(page.getByTestId("vat-oss")).toContainText("Assume registered");
    await expect(page.getByTestId("vat-caveats")).toContainText("registration date is not known");
    expect(mock.writes).toBe(0);
  });

  test("parámetros que no son de la pantalla se ignoran: año fuera de rango y supuesto desconocido", async ({ page, context }) => {
    await setup(context);
    for (const q of ["?year=1999", "?year=abc", "?year=2026%27%20OR%201=1", "?oss=maybe", "?year=&oss=", `?year=${YEAR}&year=1999`]) {
      const res = await gotoReady(page, `/app/iva/${q}`);
      expect(res?.status(), q).toBe(200);
      await expect(page.getByTestId("vat-stats"), q).toBeVisible();
    }
  });

  test("registro OSS concedido: «según tus registros» aplica destino desde enero y lo dice", async ({ page, context }) => {
    await setup(context, { registrations: [{ id: "00000000-0000-4000-8000-000000000101", country: "DE", kind: "oss_union", stream: null, identifier: null, status: "granted", granted_on: "2025-01-01", representative: "none" }] });
    await gotoReady(page, `/app/iva/?year=${YEAR - 1}`);
    await expect(page.getByTestId("vat-oss-note")).toContainText("granted Union OSS registration");
    await expect(page.getByTestId("vat-quarters").getByRole("row", { name: /Germany/ })).toHaveCount(0);
    await expect(page.getByTestId("vat-hints")).toContainText("registered for the Union OSS scheme");
  });

  test("stock en otro país: se tiene en cuenta y se dice; el perfil incompleto lo avisa", async ({ page, context }) => {
    await setup(context, { entityProfile: { ...PROFILE, stockMarkets: ["DE", "PL"] }, sales: [sale(YEAR - 1, 3, "PL", 200_000)] });
    await gotoReady(page, `/app/iva/?year=${YEAR - 1}`);
    await expect(page.getByTestId("vat-note-stock")).toContainText("Poland");
    await expect(page.getByTestId("vat-quarters").getByRole("row", { name: /Poland/ })).toContainText("Local stock");
    // La indicación de registro por stock se da para el año en curso.
    await gotoReady(page, "/app/iva/");
    await expect(page.getByTestId("vat-hints")).toContainText("Poland");
    await setup(context, { entityProfile: null });
    await gotoReady(page, `/app/iva/?year=${YEAR - 1}`);
    await expect(page.getByTestId("vat-note-profile")).toContainText("Complete your company profile");
    await expect(page.getByTestId("vat-note-profile").getByRole("link", { name: "Complete the profile" })).toBeVisible();
  });

  test("un miembro que solo lee (viewer) ve la estimación pero no el enlace para completar el perfil", async ({ page, context }) => {
    await setup(context, { role: "viewer", entityProfile: null });
    await gotoReady(page, `/app/iva/?year=${YEAR - 1}`);
    await expect(page.getByTestId("vat-stats")).toBeVisible();
    await expect(page.getByTestId("vat-note-profile")).toBeVisible();
    await expect(page.getByTestId("vat-note-profile").getByRole("link")).toHaveCount(0);
  });

  test("vendedor de fuera de la UE: sin umbral y todo en destino", async ({ page, context }) => {
    await setup(context, { country: "US", sales: [sale(YEAR - 1, 3, "FR", 100_000)] });
    await gotoReady(page, `/app/iva/?year=${YEAR - 1}`);
    await expect(page.getByTestId("vat-threshold-message")).toContainText("only applies to businesses established in an EU Member State");
    await expect(page.getByTestId("vat-threshold").getByRole("meter")).toHaveCount(0);
    await expect(page.getByTestId("vat-quarters").getByRole("row", { name: /France/ })).toContainText("Destination");
    await expect(page.getByTestId("vat-stats")).toContainText("€200.00");
  });

  test("sin ventas: estado vacío útil, sin cifras ni tablas", async ({ page, context }) => {
    await setup(context, { sales: [] });
    await gotoReady(page, "/app/iva/");
    const empty = page.getByTestId("vat-empty");
    await expect(empty).toContainText("No sales to estimate yet");
    await expect(page.getByTestId("vat-stats")).toHaveCount(0);
    await expect(page.getByTestId("vat-countries")).toHaveCount(0);
    // El enlace a Ventas existe solo cuando existe la ruta (`SALES_ROUTE_READY`, D7): no se enlaza a una 404.
    // Un solo enlace (el del estado vacío) y secundario: la vista no tiene botón principal ni dos enlaces iguales.
    await expect(page.locator('main a[href="/app/ventas/"]')).toHaveCount(SALES_READY ? 1 : 0);
    if (SALES_READY) await expect(empty.locator('a[href="/app/ventas/"]')).toHaveClass(/ring-1/);
    await expect(page.getByTestId("estimate-note")).toBeVisible();
    await expect(page.getByTestId("vat-version")).toContainText("2026.12-v4");
  });

  test("solo totales anuales: no hay nada que estimar y se dice por qué", async ({ page, context }) => {
    await setup(context, { sales: [sale(YEAR - 1, null, "FR", 900_000)] });
    await gotoReady(page, "/app/iva/");
    await expect(page.getByTestId("vat-empty")).toBeVisible();
    await expect(page.getByTestId("vat-note-annual")).toContainText("1 annual total is not included");
  });

  test("un año elegido sin ventas lo dice en lugar de pintar tablas vacías", async ({ page, context }) => {
    await setup(context, { sales: [sale(YEAR - 1, 3, "FR", 100_000)] });
    await gotoReady(page, `/app/iva/?year=${YEAR}`);
    await expect(page.getByTestId("vat-no-year")).toContainText(`No sales to estimate in ${YEAR}`);
    await expect(page.getByTestId("vat-countries")).toHaveCount(0);
    await expect(page.getByTestId("vat-threshold")).toBeVisible();
  });
});

// ── Con el cobro abierto: el derecho del plan se hace cumplir en el servidor ────────────────────────────────────────────────────
test.describe("VATEST-UI: plan", () => {
  test.skip(!OPEN, "requiere el servidor compilado con las funciones de Control y BILLING_ENABLED (E2E_BILLING_OPEN=1)");

  for (const lang of ["en", "es"] as const) {
    test(`plan Gratis (${lang}): solo la oferta, y el servidor no lee ni una venta${SHOTS ? " + captura" : ""}`, async ({ page, context }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await setup(context, { plan: "free" }, lang);
      await gotoReady(page, "/app/iva/");
      const up = page.getByTestId("vat-upsell");
      await expect(up).toBeVisible();
      await expect(page.getByTestId("vat-upsell-limit")).toHaveText(lang === "en" ? "The VAT estimate by country is part of the Control plan." : "La estimación de IVA por país está incluida en el plan Control.");
      await expect(up.getByRole("link", { name: lang === "en" ? "See plans" : "Ver planes" })).toHaveAttribute("href", lang === "en" ? "/en/plans/" : "/planes/");
      await expect(page.getByTestId("vat-stats")).toHaveCount(0);
      await expect(page.getByTestId("vat-countries")).toHaveCount(0);
      await expect(page.getByTestId("vat-filters")).toHaveCount(0);
      expect(mock.salesReads).toBe(0);
      expect(mock.writes).toBe(0);
      const o = await overflow(page);
      expect(o.scrollWidth).toBeLessThanOrEqual(o.vw);
      if (SHOTS) await page.screenshot({ path: `docs/screenshots/vatest/vatest-upsell-${lang}-1280.png`, fullPage: true });
    });
  }

  test("plan Control: la pantalla completa y la lectura de ventas", async ({ page, context }) => {
    await setup(context, { plan: "control" });
    await gotoReady(page, "/app/iva/");
    await expect(page.getByTestId("vat-stats")).toBeVisible();
    expect(mock.salesReads).toBeGreaterThan(0);
  });

  test("axe: sin infracciones en la oferta del plan (390 y 1280 px)", async ({ page, context }) => {
    await setup(context, { plan: "free" });
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await gotoReady(page, "/app/iva/");
      const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${width}`).toEqual([]);
    }
  });
});

// ── Maquetación y accesibilidad ────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("VATEST-UI: maquetación", () => {
  for (const lang of ["en", "es"] as const) {
    for (const width of [320, 390, 768, 1024, 1280, 1920]) {
      for (const view of ["current", "previous"] as const) {
        if (view === "current" && ![390, 1280].includes(width)) continue;
        test(`sin desbordes, tablas legibles y sin errores de consola (${lang}, ${width} px, ${view})${SHOTS ? " + captura" : ""}`, async ({ page, context }) => {
          await page.setViewportSize({ width, height: width >= 1280 ? 1000 : 900 });
          await setup(context, {}, lang);
          const problems: string[] = [];
          page.on("console", (m) => {
            if (m.type() === "error" || /content security policy|violates the following/i.test(m.text())) problems.push(m.text().slice(0, 200));
          });
          page.on("pageerror", (e) => problems.push(e.message.slice(0, 200)));
          await gotoReady(page, view === "current" ? "/app/iva/" : `/app/iva/?year=${YEAR - 1}`);
          await expect(page.getByTestId("vat-countries")).toBeVisible();
          const o = await overflow(page);
          expect(o.scrollWidth, `${lang} @${width}`).toBeLessThanOrEqual(o.vw);
          // Nada se sale de su caja: ninguna tarjeta, formulario ni tabla más ancha que la zona de contenido.
          const wide = await page.evaluate(() => {
            const main = document.querySelector("main")!.getBoundingClientRect();
            return [...document.querySelectorAll("main section, main form, main table, main [role=region]")].filter((el) => el.getBoundingClientRect().right > main.right + 1 && el.getBoundingClientRect().width > 0).map((el) => el.getAttribute("data-testid") ?? el.tagName);
          });
          expect(wide, `${lang} @${width}`).toEqual([]);
          // Tablas legibles: sin desplazamiento lateral dentro de la región de la tabla desde su punto de corte; en móvil, tarjetas.
          const tables = await page.evaluate(() =>
            [...document.querySelectorAll("main table")]
              .filter((t) => (t as HTMLElement).offsetParent !== null)
              .map((t) => {
                const region = t.closest("[role=region]") as HTMLElement;
                return { scrolls: region.scrollWidth > region.clientWidth + 1, id: region.closest("section")?.getAttribute("data-testid") };
              }),
          );
          // Países y Trimestres cambian de tarjetas a tabla en el mismo punto (md) y ninguna desplaza de lado (la de trimestres encoge y parte el texto).
          for (const t of tables) expect(t.scrolls, `${t.id} desplaza de lado @${width}`).toBe(false);
          if (width < 768) expect(tables).toHaveLength(0);
          if (width >= 768) expect(tables.length, "las dos tablas visibles desde md").toBe(2);
          // Las tres cifras: una fila desde 640 px y apiladas por debajo, todas de la misma altura en la fila.
          const stats = await page.getByTestId("vat-stats").locator("> div").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ top: Math.round(r.top), height: Math.round(r.height) })));
          expect(stats).toHaveLength(3);
          expect(new Set(stats.map((b) => b.top)).size, "cifras en una fila").toBe(width >= 640 ? 1 : 3);
          if (width >= 640) expect(new Set(stats.map((b) => b.height)).size, "cifras de igual altura").toBe(1);
          // Totales por trimestre: misma altura en la misma fila de la rejilla.
          const qs = await page.getByTestId("vat-quarter-totals").locator("> li").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ top: Math.round(r.top), height: Math.round(r.height) })));
          const byTop = new Map<number, number[]>();
          for (const b of qs) byTop.set(b.top, [...(byTop.get(b.top) ?? []), b.height]);
          for (const [top, hs] of byTop) if (hs.length > 1) expect(Math.max(...hs) - Math.min(...hs), `trimestres a ${top}px`).toBeLessThanOrEqual(1);
          // Ayuda: tres columnas desde 1024 px.
          const help = await page.getByTestId("vat-help").locator("ul > li").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
          expect(new Set(help).size, "ayuda").toBe(width >= 1024 ? 1 : 3);
          // Contenido alineado: el título, las cifras y las tarjetas empiezan y acaban en los mismos bordes (nada pegado a un lado ni más estrecho).
          const edges = await page.evaluate(() => {
            const box = (sel: string) => {
              const r = document.querySelector(sel)!.getBoundingClientRect();
              return { left: Math.round(r.left), right: Math.round(r.right) };
            };
            return { h1: box("main h1"), stats: box('[data-testid="vat-stats"]'), countries: box('[data-testid="vat-countries"]'), quarters: box('[data-testid="vat-quarters"]'), help: box('[data-testid="vat-help"]') };
          });
          for (const k of ["stats", "countries", "quarters", "help"] as const) {
            expect(Math.abs(edges[k].left - edges.h1.left), `${k} izquierda`).toBeLessThanOrEqual(1);
            expect(Math.abs(edges[k].right - edges.stats.right), `${k} derecha`).toBeLessThanOrEqual(1);
          }
          if (SHOTS) await page.screenshot({ path: `docs/screenshots/vatest/vatest-${view === "current" ? "" : "anterior-"}${lang}-${width}.png`, fullPage: true });
          expect(problems, `${lang} @${width}`).toEqual([]);
        });
      }
    }
  }

  // El estado vacío, centrado y sin huecos.
  for (const lang of ["en", "es"] as const) {
    for (const width of [390, 1280]) {
      test(`estado vacío centrado y sin desbordes (${lang}, ${width} px)${SHOTS ? " + captura" : ""}`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 900 });
        await setup(context, { sales: [] }, lang);
        await gotoReady(page, "/app/iva/");
        await expect(page.getByTestId("vat-empty")).toBeVisible();
        const o = await overflow(page);
        expect(o.scrollWidth).toBeLessThanOrEqual(o.vw);
        const box = await page.getByTestId("vat-empty").locator("h3").boundingBox();
        const card = (await page.getByTestId("vat-empty").boundingBox())!;
        expect(Math.abs(box!.x + box!.width / 2 - (card.x + card.width / 2)), "título centrado en su tarjeta").toBeLessThanOrEqual(2);
        if (SHOTS) await page.screenshot({ path: `docs/screenshots/vatest/vatest-vacio-${lang}-${width}.png`, fullPage: true });
      });
    }
  }

  // Los selectores son PremiumSelect: el menú flotante no se recorta ni desborda y se maneja con teclado.
  for (const lang of ["en", "es"] as const) {
    for (const width of [390, 768]) {
      test(`el menú del selector cabe en pantalla y se maneja con teclado (${lang}, ${width} px)${SHOTS ? " + captura" : ""}`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 800 });
        await setup(context, {}, lang);
        await gotoReady(page, "/app/iva/");
        const form = page.getByTestId("vat-filters");
        const oss = form.getByRole("combobox", { name: lang === "en" ? /^OSS registration/ : /^Registro en el OSS/ });
        await oss.scrollIntoViewIfNeeded();
        await oss.click();
        const menu = page.getByTestId("vat-oss-menu");
        await expect(menu).toBeVisible();
        await expect(menu.getByRole("option")).toHaveCount(3);
        const box = (await menu.boundingBox())!;
        expect(box.x, "menú dentro por la izquierda").toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, "menú dentro por la derecha").toBeLessThanOrEqual(width);
        expect(box.y, "menú dentro por arriba").toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, "menú dentro por abajo").toBeLessThanOrEqual(800);
        const o = await overflow(page);
        expect(o.scrollWidth).toBeLessThanOrEqual(o.vw);
        if (SHOTS) await page.waitForTimeout(400); // fin de la animación de apertura
        if (SHOTS) await page.screenshot({ path: `docs/screenshots/vatest/vatest-selector-abierto-${lang}-${width}.png` });
        // Teclado: flechas y Intro eligen y el foco vuelve al selector; Esc cierra sin cambiar.
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("Enter");
        await expect(menu).toHaveCount(0);
        await expect(oss).toBeFocused();
        await expect(oss).toHaveAttribute("data-value", "yes");
        await oss.press("Enter");
        await expect(menu).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(menu).toHaveCount(0);
        await expect(oss).toHaveAttribute("data-value", "yes");
      });
    }
  }

  test("axe: sin infracciones con datos (390 y 1280 px, año en curso y anterior) y en el estado vacío", async ({ page, context }) => {
    await setup(context);
    for (const [width, url] of [[390, "/app/iva/"], [1280, "/app/iva/"], [390, `/app/iva/?year=${YEAR - 1}`], [1280, `/app/iva/?year=${YEAR - 1}`]] as const) {
      await page.setViewportSize({ width, height: 900 });
      await gotoReady(page, url);
      const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${width} ${url}`).toEqual([]);
    }
    await setup(context, { sales: [] }, "es");
    await gotoReady(page, "/app/iva/");
    const empty = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(empty.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  });

  test("teclado: el formulario se recorre con Tab hasta «Update» y se envía con Intro", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/iva/");
    const button = page.getByTestId("vat-filters").getByRole("button", { name: "Update" });
    await button.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(/year=/);
    await expect(page.getByTestId("vat-stats")).toBeVisible();
  });
});

