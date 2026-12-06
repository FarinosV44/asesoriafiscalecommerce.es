import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

/**
 * Productos y lista GPSR (interfaz): /app/productos/ con sesión. Como app-shell.spec.ts, plan.spec.ts y epr.spec.ts, no hay Supabase
 * real: el spec levanta un Supabase simulado (GoTrue mínimo y PostgREST de `profiles`, `entity_members`, `entities`,
 * `country_registrations`, `products` y el rpc `entity_entitlements`) con las reglas de las migraciones que importan aquí: escritura
 * solo de owner y admin (RLS), SKU único por empresa (23505), registro enlazado de la misma empresa y de tipo `gpsr_rp` (clave foránea
 * compuesta, 23503) y, con el cobro abierto, `plan_limit:productos` para un plan sin la función.
 *
 * Dos modos, porque la puerta del cobro (`billingEnabled()`) depende del código y del entorno (como plan.spec.ts y epr.spec.ts):
 *   - por defecto (cobro cerrado: todo abierto): la pantalla completa, sus acciones y la maquetación.
 *   - E2E_BILLING_OPEN=1: servidor compilado con todas las funciones de Control en `true` y arrancado con BILLING_ENABLED=true y una
 *     clave de Stripe falsa (nada llega a Stripe). Se comprueba la oferta del plan y que sin el derecho no se lea ni se escriba nada.
 * Servidor: compilado con NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:<E2E_MOCK_PORT>; E2E_BASE_URL con su puerto (3700 y 54700).
 * E2E_SHOTS=1 guarda capturas en docs/screenshots/gpsr/.
 */
const OPEN = !!process.env.E2E_BILLING_OPEN;
const SHOTS = !!process.env.E2E_SHOTS;
const ORIGIN = (process.env.E2E_BASE_URL ?? "http://localhost:3700").replace(/[/]$/, "");
const PORT = Number(process.env.E2E_MOCK_PORT ?? 54700);
const USER_ID = "00000000-0000-4000-8000-0000000000a1";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const ENTITY = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const OTHER_ENTITY = "bbbbbbbb-bbbb-4bbb-8bbb-000000000002";
const RP_ES = "00000000-0000-4000-8000-000000000501";
const RP_DE = "00000000-0000-4000-8000-000000000502";
const P_SNEAKER = "00000000-0000-4000-8000-000000000101";
const P_LAMP = "00000000-0000-4000-8000-000000000102";
const P_MUG = "00000000-0000-4000-8000-000000000103";
const P_CANDLE = "00000000-0000-4000-8000-000000000104";
const DIR = "docs/screenshots/gpsr";

test.use({ locale: "en-US" });
test.describe.configure({ mode: "serial" });

type Row = Record<string, unknown>;
interface Mock {
  role: string;
  plan: "free" | "control";
  profile: Row;
  registrations: Row[];
  products: Row[];
  /** Lecturas de `products` y escrituras recibidas, para comprobar lo que el servidor hace (y lo que NO hace). */
  productReads: number;
  writes: Array<{ op: "insert" | "update" | "delete"; body?: Row; id?: string }>;
  seq: number;
}

const product = (over: Row): Row => ({
  id: `00000000-0000-4000-8000-00000000${String(2000 + Math.floor(Math.random() * 7999))}`,
  entity_id: ENTITY,
  name: "Product",
  sku: null,
  category: "general",
  countries_sold: ["ES"],
  own_brand: null,
  manufacturer_in_eu: null,
  has_eu_responsible_person: null,
  responsible_person_registration_id: null,
  manufacturer_identified: null,
  safety_information: null,
  traceability: null,
  technical_documentation: null,
  listing_information: null,
  notes: null,
  ...over,
});

const FIXTURE = {
  registrations: (): Row[] => [
    { id: RP_ES, country: "ES", status: "granted", kind: "gpsr_rp", entity_id: ENTITY },
    { id: RP_DE, country: "DE", status: "in_progress", kind: "gpsr_rp", entity_id: ENTITY },
    // Un registro que no es de persona responsable: nunca se ofrece para enlazar.
    { id: "00000000-0000-4000-8000-000000000503", country: "ES", status: "granted", kind: "epr", entity_id: ENTITY },
  ],
  products: (): Row[] => [
    product({
      id: P_SNEAKER,
      name: "Trail sneaker",
      sku: "TS-100",
      category: "general",
      countries_sold: ["ES", "FR"],
      own_brand: true,
      manufacturer_in_eu: false,
      has_eu_responsible_person: true,
      responsible_person_registration_id: RP_ES,
      manufacturer_identified: true,
      safety_information: true,
      traceability: true,
      technical_documentation: null,
      listing_information: false,
      notes: "First batch from the new factory.",
    }),
    product({
      id: P_LAMP,
      name: "Desk lamp",
      sku: "DL-7",
      category: "electronics",
      countries_sold: ["DE"],
      own_brand: false,
      manufacturer_in_eu: true,
      has_eu_responsible_person: null,
      manufacturer_identified: true,
      safety_information: true,
      traceability: true,
      technical_documentation: true,
      listing_information: true,
    }),
    product({ id: P_MUG, name: "US-only mug", category: "general", countries_sold: ["US"] }),
    product({ id: P_CANDLE, name: "Candle", category: "cosmetics", countries_sold: [] }),
    // Otra empresa: nunca debe salir.
    product({ id: "00000000-0000-4000-8000-000000000199", entity_id: OTHER_ENTITY, name: "Foreign product" }),
  ],
};

const mock: Mock = { role: "owner", plan: "control", profile: {}, registrations: [], products: [], productReads: 0, writes: [], seq: 0 };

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

function reset(over: { role?: string; plan?: "free" | "control"; registrations?: Row[]; products?: Row[] } = {}) {
  mock.role = over.role ?? "owner";
  mock.plan = over.plan ?? "control";
  mock.profile = completeProfile();
  mock.registrations = over.registrations ?? FIXTURE.registrations();
  mock.products = over.products ?? FIXTURE.products();
  mock.productReads = 0;
  mock.writes = [];
  mock.seq = 0;
}

async function body(req: IncomingMessage): Promise<Row> {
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
const err = (res: ServerResponse, status: number, code: string, message: string) => send(res, status, { code, message, details: null, hint: null });

const entityRow = () => ({ id: ENTITY, legal_name: "Acme GmbH", country_of_establishment: "DE", vat_number: "DE123456789", created_at: "2026-12-01T10:00:00Z", compliance_profile: {}, intra_eu_operations: null, intrastat_obliged: null, profile_updated_at: null });
const canWrite = () => mock.role === "owner" || mock.role === "admin";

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
    let rows = mock.registrations.filter((r) => !eq("entity_id") || r.entity_id === eq("entity_id"));
    if (eq("kind")) rows = rows.filter((r) => r.kind === eq("kind"));
    return send(res, 200, pageOf(rows.map((r) => ({ id: r.id, country: r.country, status: r.status }))));
  }
  if (p === "/rest/v1/products") {
    const accept = String(req.headers.accept ?? "");
    if (req.method === "GET") {
      mock.productReads++;
      let rows = mock.products.filter((r) => !eq("entity_id") || r.entity_id === eq("entity_id"));
      if (eq("id")) rows = rows.filter((r) => r.id === eq("id"));
      rows = [...rows].sort((a, b) => String(a.name).localeCompare(String(b.name)) || String(a.id).localeCompare(String(b.id)));
      return send(res, 200, pageOf(rows));
    }
    if (req.method === "POST") {
      const b = await body(req);
      // RLS: solo owner y admin escriben; para el resto, el error de la política (nunca otro).
      if (!canWrite() || b.entity_id !== ENTITY) return err(res, 403, "42501", 'new row violates row-level security policy for table "products"');
      if (mock.plan === "free") return err(res, 400, "P0001", "plan_limit:productos");
      if (b.sku && mock.products.some((r) => r.entity_id === b.entity_id && r.sku === b.sku)) return err(res, 409, "23505", 'duplicate key value violates unique constraint "products_entity_sku_key"');
      const rp = b.responsible_person_registration_id;
      if (rp && !mock.registrations.some((r) => r.id === rp && r.kind === "gpsr_rp" && r.entity_id === b.entity_id)) return err(res, 409, "23503", "violates foreign key constraint");
      const row = product({ ...b, id: `00000000-0000-4000-8000-00000000${String(3000 + ++mock.seq)}` });
      mock.writes.push({ op: "insert", body: b });
      mock.products.push(row);
      // `.select("id").single()`: un objeto si la petición lo pide así, una lista si no.
      return send(res, 201, /vnd\.pgrst\.object/.test(accept) ? { id: row.id } : [{ id: row.id }]);
    }
    const id = eq("id");
    const row = mock.products.find((r) => r.id === id && r.entity_id === eq("entity_id"));
    if (req.method === "PATCH") {
      const patch = await body(req);
      if (!canWrite() || !row) return send(res, 200, []);
      if (mock.plan === "free") return err(res, 400, "P0001", "plan_limit:productos");
      if (patch.sku && mock.products.some((r) => r !== row && r.entity_id === row.entity_id && r.sku === patch.sku)) return err(res, 409, "23505", "duplicate key value violates unique constraint");
      mock.writes.push({ op: "update", body: patch, id });
      Object.assign(row, patch);
      return send(res, 200, [{ id }]);
    }
    if (req.method === "DELETE") {
      if (!canWrite() || !row) return send(res, 200, []);
      mock.writes.push({ op: "delete", id });
      mock.products.splice(mock.products.indexOf(row), 1);
      return send(res, 200, [{ id }]);
    }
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

/** Navega y espera a la hidratación: los campos son controlados y lo escrito antes se perdería. */
async function gotoReady(page: Page, url: string) {
  const res = await page.goto(url);
  await page.waitForLoadState("networkidle");
  return res;
}

/** Elige una opción de un PremiumSelect (combobox): clic en el selector y clic en la opción de la lista flotante. */
async function choose(page: Page, scope: Locator | Page, name: RegExp | string, option: string) {
  await scope.getByRole("combobox", { name }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

/** Responde a una pregunta de sí, no o sin responder: los botones de radio están ocultos visualmente, se pulsa su etiqueta. */
async function answer(page: Page, field: string, label: "Yes" | "No" | "Not answered" | "Sí" | "Sin responder") {
  await page.getByTestId(`tri-${field}`).getByText(label, { exact: true }).click();
}

const overflow = (page: Page) => page.evaluate(() => ({ vw: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"];
const card = (page: Page, name: string) => page.getByTestId("product-card").filter({ has: page.getByRole("heading", { name, exact: true }) });

// ── Sin sesión ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("Productos GPSR (interfaz): sin sesión", () => {
  for (const route of ["/app/productos/", "/app/productos/nuevo/", `/app/productos/${P_SNEAKER}/`]) {
    test(`${route} redirige a /acceso/ y no se sirve a un anónimo`, async ({ request }) => {
      const res = await request.get(route, { maxRedirects: 0 });
      expect(res.status()).toBe(307);
      const loc = new URL(res.headers().location!, ORIGIN);
      expect(loc.pathname).toBe("/acceso/");
      expect(res.headers()["x-robots-tag"]).toMatch(/noindex/);
    });
  }
});

// ── Con el derecho (cobro cerrado: todo abierto, o plan Control con el cobro abierto) ──────────────────────────────────────────
test.describe("Productos GPSR (interfaz): pantalla", () => {
  test("en inglés: menú, cifras, una tarjeta por producto con su lista, ayuda y aviso", async ({ page, context }) => {
    await setup(context);
    const res = await gotoReady(page, "/app/productos/");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveText("Products and GPSR checklist");
    await expect(page).toHaveTitle(/Products and GPSR checklist/);
    const nav = page.getByRole("navigation", { name: "Private area" });
    await expect(nav.getByRole("link", { name: "Products (GPSR)" })).toHaveAttribute("aria-current", "page");
    // Cifras: 4 productos de la empresa (el de otra empresa no sale), 1 completo, 2 por revisar (uno sin países) y 1 solo fuera de la UE.
    const stats = page.getByTestId("products-stats");
    await expect(stats.locator("dd").filter({ hasText: /^4$/ })).toHaveCount(1);
    await expect(stats).toContainText("1 sold only outside the EU");
    await expect(stats.locator("dd").filter({ hasText: /^1$/ })).toHaveCount(1);
    await expect(stats.locator("dd").filter({ hasText: /^2$/ })).toHaveCount(1);
    await expect(page.getByTestId("product-card")).toHaveCount(4);
    await expect(page.getByText("Foreign product")).toHaveCount(0);
    // El aviso del módulo, siempre visible.
    await expect(page.getByTestId("products-notice")).toContainText("It is not an opinion, a certification or an assessment of the product");
    // La zapatilla: seis puntos, con su estado, ayuda y artículo; dos abiertos.
    const sneaker = card(page, "Trail sneaker");
    await expect(sneaker.getByTestId("product-status")).toHaveText("2 to review");
    await expect(sneaker.getByTestId("gpsr-item")).toHaveCount(6);
    await expect(sneaker.locator('[data-item="eu_operator"]')).toContainText("Marked by you as in place");
    await expect(sneaker.locator('[data-item="eu_operator"]')).toContainText("Regulation (EU) 2023/988, art. 16(1), 16(3)");
    await expect(sneaker.locator('[data-item="eu_operator"]')).toContainText("It can be an importer, an authorised representative with a written mandate or a fulfilment service provider");
    await expect(sneaker.locator('[data-item="technical_documentation"]')).toContainText("Not answered yet");
    await expect(sneaker.locator('[data-item="technical_documentation"]')).toContainText("Next step: Say in the product record whether this is in place: technical documentation.");
    await expect(sneaker.locator('[data-item="listing_information"]')).toContainText("Marked by you as missing");
    await expect(sneaker.locator('[data-item="listing_information"]')).toContainText("Next step: Add the missing details to the online offer");
    await expect(sneaker.locator('[data-item="safety_information"]')).toContainText("in Spain, at least Spanish");
    await expect(sneaker).toContainText("France");
    await expect(sneaker).toContainText("First batch from the new factory.");
    await expect(sneaker.getByTestId("product-related")).toContainText("You sell under your own brand");
    await expect(sneaker.getByTestId("product-related")).toContainText("Responsible economic operator in the EU");
    // La lámpara: todo marcado, sin decir que el producto esté bien.
    const lamp = card(page, "Desk lamp");
    await expect(lamp.getByTestId("product-status")).toHaveText("All points marked");
    await expect(lamp).toContainText("This is not an assessment of the product");
    await expect(lamp.getByTestId("product-related")).toContainText("CE marking for electrical equipment");
    // Fuera de la UE y sin países: sin lista, con su nota de alcance.
    await expect(card(page, "US-only mug").getByTestId("gpsr-item")).toHaveCount(0);
    await expect(card(page, "US-only mug").getByTestId("product-scope-note")).toContainText("None of the countries of sale you entered is an EU country");
    await expect(card(page, "Candle").getByTestId("product-status")).toHaveText("Add countries of sale");
    await expect(card(page, "Candle").getByTestId("product-scope-note")).toContainText("Enter the countries where you sell the product");
    // Lo que ECC hace y no hace; ni «Próximamente», ni importes, ni «conforme».
    const help = page.getByTestId("products-help");
    await expect(help).toContainText("We do not issue declarations of conformity");
    await expect(help).toContainText("only after assessing each product individually");
    await expect(help.getByRole("link", { name: "Ask us to assess a product" })).toHaveAttribute("href", /\/app\/servicios\/solicitar\/?\?servicio=gpsr-responsible-person/);
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(/coming soon|próximamente|[€$£]/i);
    expect(text).not.toMatch(/\bcompliant\b|\bin order\b|\bcertified\b|\bconforms\b/i);
    await expect(page.getByTestId("products-version")).toContainText("Checklist version 2026.12-g1");
  });

  test("en español de España", async ({ page, context }) => {
    await setup(context, {}, "es");
    await gotoReady(page, "/app/productos/");
    await expect(page.locator("h1")).toHaveText("Productos y lista GPSR");
    await expect(page.getByRole("navigation", { name: "Área privada" }).getByRole("link", { name: "Productos (GPSR)" })).toHaveAttribute("aria-current", "page");
    const sneaker = card(page, "Trail sneaker");
    await expect(sneaker.getByTestId("product-status")).toHaveText("2 por revisar");
    await expect(sneaker.locator('[data-item="eu_operator"]')).toContainText("Marcado por ti como presente");
    await expect(sneaker.locator('[data-item="listing_information"]')).toContainText("Marcado por ti como ausente");
    await expect(sneaker.locator('[data-item="technical_documentation"]')).toContainText("Sin responder");
    await expect(sneaker).toContainText("Siguiente paso");
    await expect(sneaker).toContainText("Francia");
    await expect(page.getByTestId("products-notice")).toContainText("No es un dictamen, una certificación ni una evaluación");
    await expect(page.getByTestId("products-help")).toContainText("No emitimos declaraciones de conformidad");
    await expect(page.getByRole("link", { name: "Añadir un producto" })).toBeVisible();
    await expect(card(page, "Desk lamp").getByTestId("product-status")).toHaveText("Todos los puntos marcados");
  });

  test("owner: añade un producto con el formulario y aparece en la lista con su estado", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/productos/");
    await page.getByTestId("product-add").click();
    await expect(page).toHaveURL(/\/app\/productos\/nuevo\/?$/);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("h1")).toHaveText("Add a product");
    const form = page.getByTestId("product-form");
    await form.getByLabel("Product name").fill("Wool scarf");
    await form.getByLabel("SKU").fill("WS-1");
    await choose(page, form, /^Product type/, "Clothing, footwear or home textiles");
    await choose(page, form, /^Countries of sale/, "Spain");
    await choose(page, form, /^Countries of sale/, "France");
    await expect(form.getByTestId("product-country-list").getByRole("listitem")).toHaveText(["France", "Spain"]);
    // La lista de países no ofrece los ya añadidos.
    await form.getByRole("combobox", { name: /^Countries of sale/ }).click();
    await expect(page.getByRole("option", { name: "Spain", exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await answer(page, "own_brand", "Yes");
    await answer(page, "manufacturer_in_eu", "No");
    await answer(page, "has_eu_responsible_person", "Yes");
    // El registro enlazado: solo los de persona responsable (no el de EPR).
    await form.getByRole("combobox", { name: /^Responsible-person registration/ }).click();
    await expect(page.getByRole("option")).toHaveText(["No registration linked", "Spain · Granted", "Germany · In progress"]);
    await page.getByRole("option", { name: "Spain · Granted", exact: true }).click();
    await answer(page, "manufacturer_identified", "Yes");
    await answer(page, "safety_information", "No");
    await form.getByRole("textbox", { name: /^Notes/ }).fill("Line one\nLine two");
    await form.getByRole("button", { name: "Add product" }).click();
    await expect(page).toHaveURL(/\/app\/productos\/\?notice=saved/);
    await expect(page.getByTestId("products-notice-saved")).toHaveText("Product saved.");
    expect(mock.writes).toHaveLength(1);
    expect(mock.writes[0]).toMatchObject({
      op: "insert",
      body: {
        entity_id: ENTITY,
        name: "Wool scarf",
        sku: "WS-1",
        category: "textiles",
        countries_sold: ["ES", "FR"],
        own_brand: true,
        manufacturer_in_eu: false,
        has_eu_responsible_person: true,
        responsible_person_registration_id: RP_ES,
        manufacturer_identified: true,
        safety_information: false,
        traceability: null,
        notes: "Line one\nLine two",
      },
    });
    const scarf = card(page, "Wool scarf");
    await expect(scarf).toBeVisible();
    await expect(scarf.getByTestId("product-status")).toHaveText("4 to review");
    await expect(scarf.locator('[data-item="eu_operator"]')).toContainText("Marked by you as in place");
    await expect(scarf.locator('[data-item="eu_operator"]')).toContainText("The linked responsible-person registration is marked as: Granted");
    await expect(scarf.locator('[data-item="safety_information"]')).toContainText("Marked by you as missing");
    await expect(page.getByTestId("products-stats")).toContainText("5");
  });

  test("owner: edita un producto; el formulario trae lo guardado y guardar actualiza (no duplica)", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/productos/");
    await card(page, "Trail sneaker").getByTestId("product-edit").click();
    await expect(page).toHaveURL(new RegExp(`/app/productos/${P_SNEAKER}/?$`));
    await page.waitForLoadState("networkidle");
    await expect(page.locator("h1")).toHaveText("Edit product");
    const form = page.getByTestId("product-form");
    await expect(form.getByLabel("Product name")).toHaveValue("Trail sneaker");
    await expect(form.getByLabel("SKU")).toHaveValue("TS-100");
    await expect(form.getByRole("combobox", { name: /^Responsible-person registration/ })).toContainText("Spain · Granted");
    await expect(page.getByTestId("tri-own_brand").getByLabel("Yes", { exact: true })).toBeChecked();
    await expect(page.getByTestId("tri-technical_documentation").getByLabel("Not answered")).toBeChecked();
    await expect(page.getByTestId("tri-listing_information").getByLabel("No", { exact: true })).toBeChecked();
    await answer(page, "technical_documentation", "Yes");
    await answer(page, "listing_information", "Yes");
    await form.getByRole("button", { name: "Save product" }).click();
    await expect(page).toHaveURL(/\/app\/productos\/\?notice=saved/);
    expect(mock.writes.map((w) => w.op)).toEqual(["update"]);
    expect(mock.writes[0]).toMatchObject({ id: P_SNEAKER, body: { technical_documentation: true, listing_information: true, name: "Trail sneaker" } });
    expect(mock.products.filter((r) => r.name === "Trail sneaker")).toHaveLength(1);
    const sneaker = card(page, "Trail sneaker");
    await expect(sneaker.getByTestId("product-status")).toHaveText("All points marked");
    // Todo marcado: lo dice la lista, sin afirmar nada del producto.
    await expect(sneaker).toContainText("This is not an assessment of the product");
  });

  test("quitar el «sí» de persona responsable no envía el registro enlazado", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, `/app/productos/${P_SNEAKER}/`);
    const form = page.getByTestId("product-form");
    await answer(page, "has_eu_responsible_person", "No");
    await expect(form.getByRole("combobox", { name: /^Responsible-person registration/ })).toBeDisabled();
    await expect(form).toContainText("Choose Yes above to link a registration.");
    await form.getByRole("button", { name: "Save product" }).click();
    await expect(page).toHaveURL(/notice=saved/);
    expect(mock.writes[0]).toMatchObject({ op: "update", body: { has_eu_responsible_person: false, responsible_person_registration_id: null } });
  });

  test("validación en el formulario: nombre y tipo obligatorios, error en el campo, foco y sin llegar al servidor", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/productos/nuevo/");
    const form = page.getByTestId("product-form");
    await form.getByRole("button", { name: "Add product" }).click();
    await expect(form.locator(".form-error")).toContainText("Enter the product name.");
    await expect(form.getByLabel("Product name")).toBeFocused();
    await expect(form.getByLabel("Product name")).toHaveAttribute("aria-invalid", "true");
    await form.getByLabel("Product name").fill("Something");
    await form.getByRole("button", { name: "Add product" }).click();
    await expect(form).toContainText("Choose the product type.");
    await expect(form.getByRole("combobox", { name: /^Product type/ })).toBeFocused();
    expect(mock.writes).toEqual([]);
  });

  test("SKU repetido: el servidor lo rechaza y el aviso sale en el campo SKU", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/productos/nuevo/");
    const form = page.getByTestId("product-form");
    await form.getByLabel("Product name").fill("Another sneaker");
    await form.getByLabel("SKU").fill("TS-100");
    await choose(page, form, /^Product type/, "Physical products in general");
    await form.getByRole("button", { name: "Add product" }).click();
    await expect(form.locator(".form-error")).toContainText("Another product of this company already uses that SKU.");
    await expect(form.getByLabel("SKU")).toBeFocused();
    expect(mock.writes).toEqual([]);
    await expect(page).toHaveURL(/\/nuevo\/?$/);
  });

  test("quitar un producto pide confirmación, borra solo esa fila y avisa", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/productos/");
    const mug = card(page, "US-only mug");
    await mug.getByRole("button", { name: "Remove US-only mug" }).click();
    await expect(mug.getByText("Remove this product?")).toBeVisible();
    expect(mock.writes).toEqual([]);
    await mug.getByRole("button", { name: "Cancel" }).click();
    expect(mock.writes).toEqual([]);
    await mug.getByRole("button", { name: "Remove US-only mug" }).click();
    await mug.getByRole("button", { name: "Yes, remove" }).click();
    await expect(page).toHaveURL(/notice=removed/);
    await expect(page.getByTestId("products-notice-removed")).toHaveText("Product removed.");
    await expect(page.getByText("US-only mug")).toHaveCount(0);
    expect(mock.writes).toEqual([{ op: "delete", id: P_MUG }]);
    await expect(page.getByTestId("product-card")).toHaveCount(3);
  });

  test("viewer y member leen la pantalla pero no ven alta, edición ni «Quitar», y las rutas de escritura los devuelven a la lista", async ({ page, context }) => {
    for (const role of ["viewer", "member"]) {
      await setup(context, { role });
      await gotoReady(page, "/app/productos/");
      await expect(page.getByTestId("products-read-only")).toBeVisible();
      await expect(page.getByTestId("product-card")).toHaveCount(4);
      await expect(page.getByTestId("product-add")).toHaveCount(0);
      await expect(page.getByTestId("product-edit")).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^Remove/ })).toHaveCount(0);
      await expect(card(page, "Trail sneaker")).toContainText("Marked by you as in place");
      for (const route of ["/app/productos/nuevo/", `/app/productos/${P_SNEAKER}/`]) {
        await gotoReady(page, route);
        await expect(page).toHaveURL(/\/app\/productos\/?$/);
        await expect(page.getByTestId("product-form")).toHaveCount(0);
      }
      expect(mock.writes, role).toEqual([]);
    }
  });

  test("admin sí escribe", async ({ page, context }) => {
    await setup(context, { role: "admin" });
    await gotoReady(page, "/app/productos/");
    await expect(page.getByTestId("product-add")).toBeVisible();
    await expect(page.getByTestId("products-read-only")).toHaveCount(0);
    await card(page, "US-only mug").getByRole("button", { name: "Remove US-only mug" }).click();
    await page.getByTestId("product-remove-yes").click();
    await expect(page).toHaveURL(/notice=removed/);
    expect(mock.writes).toEqual([{ op: "delete", id: P_MUG }]);
  });

  test("un producto de otra empresa o un id que no existe dan 404", async ({ page, context }) => {
    await setup(context);
    for (const id of ["00000000-0000-4000-8000-000000000199", "00000000-0000-4000-8000-000000000777", "no-es-un-id"]) {
      const res = await gotoReady(page, `/app/productos/${id}/`);
      expect(res?.status(), id).toBe(404);
    }
  });

  test("sin productos: estado vacío con acción, y el aviso sigue visible", async ({ page, context }) => {
    await setup(context, { products: [], registrations: [] });
    await gotoReady(page, "/app/productos/");
    await expect(page.getByTestId("products-list")).toContainText("No products yet");
    await expect(page.getByTestId("products-list").getByRole("link", { name: "Add a product" })).toBeVisible();
    await expect(page.getByTestId("products-notice")).toBeVisible();
    await expect(page.getByTestId("products-stats")).toContainText("0");
    // Sin registros de persona responsable, el formulario ofrece añadir uno.
    await gotoReady(page, "/app/productos/nuevo/");
    await expect(page.getByTestId("product-rp-none")).toContainText("You have no responsible-person registrations yet.");
    await expect(page.getByTestId("product-rp-none").getByRole("link", { name: "Add a responsible-person registration" })).toHaveAttribute("href", /\/app\/paises\/\?add=1&kind=gpsr_rp/);
  });

  test("más de diez productos se paginan: diez por página y el resumen cuenta todos", async ({ page, context }) => {
    const many = Array.from({ length: 12 }, (_, i) => product({ id: `00000000-0000-4000-8000-00000000${String(4000 + i)}`, name: `Item ${String(i + 1).padStart(2, "0")}`, countries_sold: ["ES"] }));
    await setup(context, { products: many });
    await gotoReady(page, "/app/productos/");
    await expect(page.getByTestId("product-card")).toHaveCount(10);
    await expect(page.getByTestId("products-stats").locator("dd").first()).toHaveText("12");
    await expect(page.getByTestId("products-pagination")).toContainText("Page 1 of 2");
    await page.getByTestId("products-pagination").getByRole("link", { name: "Next page" }).click();
    await expect(page).toHaveURL(/pagina=2/);
    await expect(page.getByTestId("product-card")).toHaveCount(2);
    await expect(page.getByTestId("products-pagination")).toContainText("Page 2 of 2");
  });

  test("teclado: el formulario se recorre con Tab, las preguntas cambian con las flechas y se envía con Intro", async ({ page, context }) => {
    await setup(context, { products: [] });
    await gotoReady(page, "/app/productos/nuevo/");
    const form = page.getByTestId("product-form");
    await form.getByLabel("Product name").focus();
    await page.keyboard.type("Keyboard lamp");
    await choose(page, form, /^Product type/, "Toys or children's products");
    await form.getByLabel("Product name").focus();
    // Una pregunta se maneja con las flechas: «Sin responder» → ninguna otra opción cambia.
    const own = page.getByTestId("tri-own_brand");
    await own.getByLabel("Not answered").focus();
    await page.keyboard.press("ArrowLeft");
    await expect(own.getByLabel("No", { exact: true })).toBeChecked();
    await page.keyboard.press("ArrowLeft");
    await expect(own.getByLabel("Yes", { exact: true })).toBeChecked();
    await form.getByLabel("Product name").focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/notice=saved/);
    expect(mock.writes[0]).toMatchObject({ body: { name: "Keyboard lamp", category: "toys", own_brand: true, manufacturer_in_eu: null } });
  });
});

// ── Maquetación y accesibilidad ────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("Productos GPSR (interfaz): maquetación", () => {
  for (const lang of ["en", "es"] as const) {
    for (const width of [320, 390, 768, 1024, 1280, 1920]) {
      test(`lista: sin desbordes, tarjetas una por fila, cifras y ayuda bien repartidas y sin errores de consola (${lang}, ${width} px)${SHOTS ? " + captura" : ""}`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: width >= 1280 ? 1000 : 900 });
        await setup(context, {}, lang);
        const problems: string[] = [];
        page.on("console", (m) => {
          if (m.type() === "error" || /content security policy|violates the following/i.test(m.text())) problems.push(m.text().slice(0, 200));
        });
        page.on("pageerror", (e) => problems.push(e.message.slice(0, 200)));
        await gotoReady(page, "/app/productos/");
        await expect(page.getByTestId("product-card").first()).toBeVisible();
        const o = await overflow(page);
        expect(o.scrollWidth, `${lang} @${width}`).toBeLessThanOrEqual(o.vw);
        // Nada se sale de su caja: ninguna tarjeta ni formulario más ancho que la zona de contenido, ni texto cortado dentro de las tarjetas.
        const wide = await page.evaluate(() => {
          const main = document.querySelector("main")!.getBoundingClientRect();
          return [...document.querySelectorAll("main section, main form, main table")].filter((el) => el.getBoundingClientRect().right > main.right + 1).map((el) => el.getAttribute("data-testid") ?? el.tagName);
        });
        expect(wide, `${lang} @${width}`).toEqual([]);
        const clipped = await page.evaluate(() =>
          [...document.querySelectorAll('main [data-testid="product-card"] *')]
            .filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible")
            .map((el) => `${el.tagName}.${(el.getAttribute("class") ?? "").slice(0, 40)}`),
        );
        expect(clipped, `${lang} @${width}`).toEqual([]);
        // Una tarjeta por fila: todas empiezan en el mismo borde izquierdo y tienen el mismo ancho, apiladas sin solaparse.
        const boxes = await page.getByTestId("product-card").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ left: Math.round(r.left), width: Math.round(r.width), top: r.top, bottom: r.bottom })));
        expect(new Set(boxes.map((b) => b.left)).size, "mismo borde izquierdo").toBe(1);
        expect(new Set(boxes.map((b) => b.width)).size, "mismo ancho").toBe(1);
        for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.top, "apiladas").toBeGreaterThanOrEqual(boxes[i - 1]!.bottom);
        // Sin huecos grandes dentro de la tarjeta: el último contenido está a un relleno del borde inferior.
        const gaps = await page.getByTestId("product-card").evaluateAll((els) =>
          els.map((e) => {
            const r = e.getBoundingClientRect();
            const inner = [...e.querySelectorAll("*")].reduce((m, c) => Math.max(m, c.getBoundingClientRect().bottom), 0);
            return Math.round(r.bottom - inner);
          }),
        );
        for (const g of gaps) expect(g, "hueco bajo el último contenido").toBeLessThanOrEqual(32);
        // Contenido centrado en la zona de contenido: el margen izquierdo y el derecho de las tarjetas no difieren mucho.
        const sides = await page.evaluate(() => {
          const main = document.querySelector("main")!.getBoundingClientRect();
          const c = document.querySelector('[data-testid="product-card"]')!.getBoundingClientRect();
          return { left: c.left - main.left, right: main.right - c.right };
        });
        expect(Math.abs(sides.left - sides.right), "centrado").toBeLessThanOrEqual(2);
        // Las tres cifras de arriba: en una fila desde 640 px (sin la tercera sola) y apiladas por debajo, y de igual altura en la fila.
        const stats = await page.getByLabel(lang === "en" ? "Product summary" : "Resumen de productos").locator("> div").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ top: Math.round(r.top), height: Math.round(r.height) })));
        expect(stats).toHaveLength(3);
        expect(new Set(stats.map((b) => b.top)).size, "cifras en una fila").toBe(width >= 640 ? 1 : 3);
        if (width >= 640) expect(new Set(stats.map((b) => b.height)).size, "cifras de igual altura").toBe(1);
        // La ayuda: tres columnas de igual altura desde 1024 px.
        const help = await page.getByTestId("products-help").locator("ul > li").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ top: Math.round(r.top), height: Math.round(r.height) })));
        expect(new Set(help.map((b) => b.top)).size, "ayuda").toBe(width >= 1024 ? 1 : 3);
        if (width >= 1024) expect(new Set(help.map((b) => b.height)).size, "ayuda de igual altura").toBe(1);
        // La lista de seis puntos: el estado a la izquierda desde 640 px y encima del texto por debajo.
        const first = card(page, "Trail sneaker").getByTestId("gpsr-item").first();
        const pill = (await first.locator("> div").nth(0).boundingBox())!;
        const text = (await first.locator("> div").nth(1).boundingBox())!;
        if (width >= 1024) expect(Math.abs(pill.y - text.y), "estado y texto alineados").toBeLessThanOrEqual(2);
        else expect(text.y, "estado encima del texto").toBeGreaterThan(pill.y);
        if (SHOTS) await page.screenshot({ path: `${DIR}/productos-${lang}-${width}.png`, fullPage: true });
        expect(problems, `${lang} @${width}`).toEqual([]);
      });
    }
  }

  for (const lang of ["en", "es"] as const) {
    for (const width of [320, 390, 768, 1280, 1920]) {
      test(`formulario: sin desbordes, preguntas alineadas y sin errores de consola (${lang}, ${width} px)${SHOTS ? " + captura" : ""}`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: width >= 1280 ? 1000 : 900 });
        await setup(context, {}, lang);
        const problems: string[] = [];
        page.on("console", (m) => {
          if (m.type() === "error" || /content security policy|violates the following/i.test(m.text())) problems.push(m.text().slice(0, 200));
        });
        page.on("pageerror", (e) => problems.push(e.message.slice(0, 200)));
        await gotoReady(page, `/app/productos/${P_SNEAKER}/`);
        await expect(page.getByTestId("product-form")).toBeVisible();
        const o = await overflow(page);
        expect(o.scrollWidth, `${lang} @${width}`).toBeLessThanOrEqual(o.vw);
        const wide = await page.evaluate(() => {
          const main = document.querySelector("main")!.getBoundingClientRect();
          return [...document.querySelectorAll("main section, main form, main fieldset, main label, main button")].filter((el) => el.getBoundingClientRect().right > main.right + 1 || el.getBoundingClientRect().left < main.left - 1).map((el) => el.getAttribute("data-testid") ?? el.tagName);
        });
        expect(wide, `${lang} @${width}`).toEqual([]);
        // Las tres opciones de cada pregunta: en una fila, del mismo tamaño y sin texto cortado.
        const tri = await page.getByTestId("tri-own_brand").locator("label").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) })));
        expect(tri).toHaveLength(3);
        expect(new Set(tri.map((b) => b.top)).size, "tres opciones en una fila").toBe(1);
        expect(new Set(tri.map((b) => b.width)).size, "mismo ancho").toBe(1);
        expect(new Set(tri.map((b) => b.height)).size, "misma altura").toBe(1);
        const cut = await page.getByTestId("product-form").locator("label").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
        expect(cut, "opciones con texto cortado").toBe(0);
        // Desde 1024 px, la pregunta y sus opciones van en dos columnas alineadas; por debajo, apiladas.
        const q = await page.getByTestId("tri-manufacturer_identified").evaluate((fs) => {
          const legend = fs.querySelector("[id$='-label']")!.getBoundingClientRect();
          const first = fs.querySelector("label")!.getBoundingClientRect();
          return { legendTop: legend.top, optionsTop: first.top, legendRight: legend.right, optionsLeft: first.left };
        });
        if (width >= 1024) expect(q.optionsLeft, "opciones a la derecha").toBeGreaterThanOrEqual(q.legendRight - 1);
        else expect(q.optionsTop, "opciones debajo").toBeGreaterThan(q.legendTop);
        if (SHOTS) await page.screenshot({ path: `${DIR}/formulario-${lang}-${width}.png`, fullPage: true });
        expect(problems, `${lang} @${width}`).toEqual([]);
      });
    }
  }

  // Los selectores son PremiumSelect: el menú flotante no se recorta ni desborda y se maneja con teclado.
  for (const lang of ["en", "es"] as const) {
    for (const width of [390, 768]) {
      test(`el menú del selector de países cabe en pantalla y se maneja con teclado (${lang}, ${width} px)${SHOTS ? " + captura" : ""}`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 800 });
        await setup(context, {}, lang);
        await gotoReady(page, "/app/productos/nuevo/");
        const form = page.getByTestId("product-form");
        const select = form.getByRole("combobox", { name: lang === "en" ? /^Countries of sale/ : /^Países de venta/ });
        await select.scrollIntoViewIfNeeded();
        await select.click();
        const menu = page.getByTestId("product-countries-menu");
        await expect(menu).toBeVisible();
        const box = (await menu.boundingBox())!;
        expect(box.x, "menú dentro por la izquierda").toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, "menú dentro por la derecha").toBeLessThanOrEqual(width);
        expect(box.y, "menú dentro por arriba").toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, "menú dentro por abajo").toBeLessThanOrEqual(800);
        const o = await overflow(page);
        expect(o.scrollWidth).toBeLessThanOrEqual(o.vw);
        if (SHOTS) await page.waitForTimeout(400); // fin de la animación de apertura
        if (SHOTS) await page.screenshot({ path: `${DIR}/productos-selector-abierto-${lang}-${width}.png` });
        // Teclado: el buscador filtra, Intro elige y el foco vuelve al selector; el país queda añadido.
        await page.keyboard.type(lang === "en" ? "Ital" : "Itali");
        await expect(menu.getByRole("option")).toHaveCount(1);
        await page.keyboard.press("Enter");
        await expect(menu).toHaveCount(0);
        await expect(select).toBeFocused();
        await expect(form.getByTestId("product-country-list")).toContainText(lang === "en" ? "Italy" : "Italia");
        // Quitar el país con el teclado devuelve el foco al selector.
        await form.getByRole("button", { name: lang === "en" ? "Remove Italy" : "Quitar Italia" }).press("Enter");
        await expect(form.getByTestId("product-countries-none")).toBeVisible();
        await expect(select).toBeFocused();
      });
    }
  }

  for (const lang of ["en", "es"] as const) {
    for (const width of [390, 768]) {
      test(`la confirmación de «Quitar» no desborda ni se sale de su tarjeta (${lang}, ${width} px)${SHOTS ? " + captura" : ""}`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 900 });
        await setup(context, {}, lang);
        await gotoReady(page, "/app/productos/");
        const mug = card(page, "US-only mug");
        await mug.getByTestId("product-remove").click();
        const ask = mug.getByRole("group", { name: lang === "en" ? "Remove this product?" : "¿Quitar este producto?" });
        await expect(ask).toBeVisible();
        await expect(ask.getByRole("button")).toHaveCount(2);
        const o = await overflow(page);
        expect(o.scrollWidth, `${lang} @${width}`).toBeLessThanOrEqual(o.vw);
        const out = await mug.evaluate((c) => {
          const r = c.getBoundingClientRect();
          return [...c.querySelectorAll('[role="group"] button')].filter((b) => b.getBoundingClientRect().right > r.right + 1 || b.getBoundingClientRect().left < r.left - 1).length;
        });
        expect(out, "botones dentro de la tarjeta").toBe(0);
        if (SHOTS) {
          await mug.scrollIntoViewIfNeeded();
          await mug.screenshot({ path: `${DIR}/productos-quitar-confirmar-${lang}-${width}.png` });
        }
      });
    }
  }

  for (const width of [390, 1280]) {
    test(`axe: sin infracciones en la lista, el formulario y el formulario con errores (${width} px)`, async ({ page, context }) => {
      await page.setViewportSize({ width, height: 900 });
      await setup(context);
      await gotoReady(page, "/app/productos/");
      const list = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(list.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
      await gotoReady(page, `/app/productos/${P_SNEAKER}/`);
      const form = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(form.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
      await gotoReady(page, "/app/productos/nuevo/");
      await page.getByTestId("product-form").getByRole("button", { name: "Add product" }).click();
      await expect(page.locator(".form-error")).toBeVisible();
      // El ratón queda sobre el botón: se aparta y se espera al fin de la transición de color antes de medir el contraste.
      await page.mouse.move(0, 0);
      await page.waitForTimeout(400);
      const errors = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(errors.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
      // Y en español.
      await setup(context, {}, "es");
      await gotoReady(page, "/app/productos/");
      const es = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(es.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    });
  }
});

// ── Con el cobro abierto: el derecho del plan se hace cumplir en el servidor ────────────────────────────────────────────────────
test.describe("Productos GPSR (interfaz): plan", () => {
  test.skip(!OPEN, "requiere el servidor compilado con las funciones de Control y BILLING_ENABLED (E2E_BILLING_OPEN=1)");

  for (const lang of ["en", "es"] as const) {
    test(`plan Gratis (${lang}): solo la oferta, con el texto del plan, y el servidor no lee ni un producto`, async ({ page, context }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await setup(context, { plan: "free" }, lang);
      await gotoReady(page, "/app/productos/");
      const up = page.getByTestId("products-upsell");
      await expect(up).toBeVisible();
      await expect(page.getByTestId("products-upsell-limit")).toHaveText(lang === "en" ? "GPSR product records are part of the Control plan. Upgrade to add products." : "Las fichas de producto GPSR están incluidas en el plan Control. Cambia de plan para añadir productos.");
      await expect(up.getByRole("link", { name: lang === "en" ? "See plans" : "Ver planes" })).toHaveAttribute("href", lang === "en" ? "/en/plans/" : "/planes/");
      await expect(page.getByTestId("product-card")).toHaveCount(0);
      await expect(page.getByTestId("products-stats")).toHaveCount(0);
      await expect(page.getByTestId("product-add")).toHaveCount(0);
      expect(mock.productReads).toBe(0);
      expect(mock.writes).toEqual([]);
      const o = await overflow(page);
      expect(o.scrollWidth).toBeLessThanOrEqual(o.vw);
      const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
      if (SHOTS) await page.screenshot({ path: `${DIR}/productos-upsell-${lang}-1280.png`, fullPage: true });
    });
  }

  test("plan Gratis: alta y edición devuelven a la lista (la oferta) sin leer ni escribir productos", async ({ page, context }) => {
    await setup(context, { plan: "free" });
    for (const route of ["/app/productos/nuevo/", `/app/productos/${P_SNEAKER}/`]) {
      await gotoReady(page, route);
      await expect(page).toHaveURL(/\/app\/productos\/?$/);
      await expect(page.getByTestId("products-upsell")).toBeVisible();
    }
    expect(mock.productReads).toBe(0);
    expect(mock.writes).toEqual([]);
  });

  test("plan Control: la pantalla completa; si el plan baja mientras el formulario está abierto, guardar y quitar se rechazan en el servidor", async ({ page, context }) => {
    await setup(context, { plan: "control" });
    await gotoReady(page, "/app/productos/nuevo/");
    const form = page.getByTestId("product-form");
    await form.getByLabel("Product name").fill("Late product");
    await choose(page, form, /^Product type/, "Physical products in general");
    // La cuenta baja de plan con la pantalla ya abierta: ocultar el botón no sería una comprobación.
    mock.plan = "free";
    const before = mock.productReads;
    await form.getByRole("button", { name: "Add product" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "GPSR product records are part of the Control plan" })).toBeVisible();
    await expect(page.getByRole("link", { name: "See plans" })).toBeVisible();
    expect(mock.writes).toEqual([]);
    // El servidor no tocó el repositorio: ni lecturas de productos ni escrituras.
    expect(mock.productReads).toBe(before);
    // Quitar tampoco: dice que no se puede desde aquí.
    mock.plan = "control";
    await gotoReady(page, "/app/productos/");
    mock.plan = "free";
    await card(page, "US-only mug").getByTestId("product-remove").click();
    await page.getByTestId("product-remove-yes").click();
    await expect(page.getByRole("alert").filter({ hasText: "cannot be removed from here" })).toBeVisible();
    expect(mock.writes).toEqual([]);
  });
});
