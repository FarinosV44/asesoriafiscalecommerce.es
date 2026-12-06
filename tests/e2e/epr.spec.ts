import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

/**
 * EPR (interfaz): /app/epr/ con sesión. Como app-shell.spec.ts y plan.spec.ts, no hay Supabase real: el spec levanta un Supabase
 * simulado (GoTrue mínimo y PostgREST de `profiles`, `entity_members`, `entities`, `country_registrations`, `epr_quantities` y el rpc
 * `entity_entitlements`) con las reglas de las migraciones que importan aquí: escritura solo de owner y admin (RLS), clave única por
 * cantidad (23505), solape de un año con sus trimestres (P0001 `epr_period_overlap`) y, con el cobro abierto, `plan_limit:epr` para un
 * plan sin la función.
 *
 * Dos modos, porque la puerta del cobro (`billingEnabled()`) depende del código y del entorno (como plan.spec.ts):
 *   - por defecto (cobro cerrado: todo abierto): la pantalla completa, sus acciones y la maquetación.
 *   - E2E_BILLING_OPEN=1: servidor compilado con todas las funciones de Control en `true` y arrancado con BILLING_ENABLED=true y una
 *     clave de Stripe falsa (nada llega a Stripe). Se comprueba la oferta del plan y que sin el derecho no se lea ni se escriba nada.
 * Servidor: compilado con NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:<E2E_MOCK_PORT>; E2E_BASE_URL con su puerto (3680 y 54680).
 * E2E_SHOTS=1 guarda capturas en docs/screenshots/epr/.
 */
const OPEN = !!process.env.E2E_BILLING_OPEN;
const SHOTS = !!process.env.E2E_SHOTS;
const ORIGIN = (process.env.E2E_BASE_URL ?? "http://localhost:3680").replace(/[/]$/, "");
const PORT = Number(process.env.E2E_MOCK_PORT ?? 54680);
const USER_ID = "00000000-0000-4000-8000-0000000000a1";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const ENTITY = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const YEAR = new Date().getFullYear();

test.use({ locale: "en-US" });
test.describe.configure({ mode: "serial" });

type Row = Record<string, unknown>;
interface Mock {
  role: string;
  plan: "free" | "control";
  profile: Row;
  entityProfile: Row;
  registrations: Row[];
  quantities: Row[];
  /** Lecturas de `epr_quantities` y escrituras recibidas, para comprobar lo que el servidor hace (y lo que NO hace). */
  eprReads: number;
  writes: Array<{ op: "insert" | "update" | "delete"; body?: Row; id?: string }>;
  seq: number;
  /** Si es > 0, el alta número N (1 = la primera) falla con el tope de filas, para probar un guardado a medias. */
  limitAtInsert: number;
  inserts: number;
}

const PROFILE = { markets: ["ES", "FR"], stockMarkets: ["ES"], channels: ["amazon_fba"], crossBorderB2C: "none", importsLowValue: false, products: ["general", "electronics"], ownBrand: false, manufacturerOutsideEU: false };
const registration = (over: Row): Row => ({
  id: `00000000-0000-4000-8000-0000000001${String(Math.floor(Math.random() * 90) + 10)}`,
  country: "ES",
  kind: "epr",
  stream: "packaging",
  identifier: null,
  status: "granted",
  not_required_reason: null,
  requested_on: null,
  granted_on: "2026-03-01",
  valid_until: null,
  deregistered_on: null,
  managed_by: "client",
  managed_by_name: null,
  representative: "none",
  representative_name: null,
  notes: null,
  engagement_id: null,
  created_at: "2026-12-01T10:00:00Z",
  ...over,
});
const quantity = (over: Row): Row => ({ id: `00000000-0000-4000-8000-00000000${String(1000 + Math.floor(Math.random() * 8999))}`, entity_id: ENTITY, country: "ES", stream: "packaging", unit: "kg", ...over });

const FIXTURE = {
  registrations: (): Row[] => [
    registration({ id: "00000000-0000-4000-8000-000000000101", identifier: "PAC-ES-001234" }),
    registration({ id: "00000000-0000-4000-8000-000000000102", country: "DE", stream: "weee", status: "in_progress", identifier: null, granted_on: null }),
  ],
  quantities: (): Row[] => [
    quantity({ id: "00000000-0000-4000-8000-000000000201", category: "paper", year: YEAR - 1, period: "Y", quantity: 1234.5 }),
    quantity({ id: "00000000-0000-4000-8000-000000000202", category: "glass", year: YEAR - 1, period: "Y", quantity: 250 }),
  ],
};

const mock: Mock = { role: "owner", plan: "control", profile: {}, entityProfile: PROFILE, registrations: [], quantities: [], eprReads: 0, writes: [], seq: 0, limitAtInsert: 0, inserts: 0 };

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

function reset(over: { role?: string; plan?: "free" | "control"; registrations?: Row[]; quantities?: Row[]; entityProfile?: Row } = {}) {
  mock.role = over.role ?? "owner";
  mock.plan = over.plan ?? "control";
  mock.profile = completeProfile();
  mock.entityProfile = over.entityProfile ?? PROFILE;
  mock.registrations = over.registrations ?? FIXTURE.registrations();
  mock.quantities = over.quantities ?? FIXTURE.quantities();
  mock.eprReads = 0;
  mock.writes = [];
  mock.seq = 0;
  mock.limitAtInsert = 0;
  mock.inserts = 0;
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

const entityRow = () => ({ id: ENTITY, legal_name: "Acme GmbH", country_of_establishment: "DE", vat_number: "DE123456789", created_at: "2026-12-01T10:00:00Z", compliance_profile: mock.entityProfile, intra_eu_operations: null, intrastat_obliged: null, profile_updated_at: null });
const canWriteEpr = () => mock.role === "owner" || mock.role === "admin";
const months = (p: string): number[] => (p === "Y" ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : p[0] === "Q" ? [1, 2, 3].map((i) => (Number(p.slice(1)) - 1) * 3 + i) : [Number(p.slice(1))]);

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
    let rows = mock.registrations;
    if (eq("kind")) rows = rows.filter((r) => r.kind === eq("kind"));
    return send(res, 200, pageOf(rows));
  }
  if (p === "/rest/v1/epr_quantities") {
    const accept = String(req.headers.accept ?? "");
    if (req.method === "GET") {
      mock.eprReads++;
      let rows = mock.quantities.filter((r) => !eq("entity_id") || r.entity_id === eq("entity_id"));
      for (const k of ["country", "stream", "category", "period"]) if (eq(k)) rows = rows.filter((r) => r[k] === eq(k));
      if (eq("year")) rows = rows.filter((r) => String(r.year) === eq("year"));
      return send(res, 200, pageOf(rows));
    }
    if (req.method === "POST") {
      const b = await body(req);
      // RLS: solo owner y admin escriben; para el resto, el error de la política (nunca otro).
      if (!canWriteEpr() || b.entity_id !== ENTITY) return err(res, 403, "42501", 'new row violates row-level security policy for table "epr_quantities"');
      if (mock.plan === "free") return err(res, 400, "P0001", "plan_limit:epr");
      if (mock.limitAtInsert > 0 && ++mock.inserts >= mock.limitAtInsert) return err(res, 400, "P0001", "hard_limit:epr_quantities");
      const same = (r: Row) => ["entity_id", "country", "stream", "category", "year", "period"].every((k) => r[k] === b[k]);
      if (mock.quantities.some(same)) return err(res, 409, "23505", 'duplicate key value violates unique constraint "epr_q_unique"');
      const overlap = mock.quantities.some((r) => r.entity_id === b.entity_id && r.country === b.country && r.stream === b.stream && r.category === b.category && r.year === b.year && months(String(r.period)).some((m) => months(String(b.period)).includes(m)));
      if (overlap) return err(res, 400, "P0001", "epr_period_overlap");
      const row = quantity({ ...b, id: `00000000-0000-4000-8000-00000000${String(3000 + ++mock.seq)}` });
      mock.writes.push({ op: "insert", body: b });
      mock.quantities.push(row);
      // `.select("id").single()`: un objeto si la petición lo pide así, una lista si no.
      return send(res, 201, /vnd\.pgrst\.object/.test(accept) ? { id: row.id } : [{ id: row.id }]);
    }
    const id = eq("id");
    const row = mock.quantities.find((r) => r.id === id && r.entity_id === eq("entity_id"));
    if (req.method === "PATCH") {
      const patch = await body(req);
      if (!canWriteEpr() || !row) return send(res, 200, []);
      mock.writes.push({ op: "update", body: patch, id });
      Object.assign(row, patch);
      return send(res, 200, [{ id }]);
    }
    if (req.method === "DELETE") {
      if (!canWriteEpr() || !row) return send(res, 200, []);
      mock.writes.push({ op: "delete", id });
      mock.quantities.splice(mock.quantities.indexOf(row), 1);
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
async function choose(page: Page, scope: Locator, name: RegExp, option: string) {
  await scope.getByRole("combobox", { name }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

const overflow = (page: Page) => page.evaluate(() => ({ vw: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"];

// ── Sin sesión ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("EPR (interfaz): sin sesión", () => {
  test("/app/epr/ redirige a /acceso/ con el destino y no se sirve a un anónimo", async ({ request }) => {
    const res = await request.get("/app/epr/", { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    const loc = new URL(res.headers().location!, ORIGIN);
    expect(loc.pathname).toBe("/acceso/");
    expect(loc.searchParams.get("next")).toBe("/app/epr/");
    expect(res.headers()["x-robots-tag"]).toMatch(/noindex/);
  });
});

// ── Con el derecho (cobro cerrado: todo abierto, o plan Control con el cobro abierto) ──────────────────────────────────────────
test.describe("EPR (interfaz): pantalla", () => {
  test("en inglés: pestaña en el menú, cifras, una tarjeta por país y flujo, kilos de España y números de registro", async ({ page, context }) => {
    await setup(context);
    const res = await gotoReady(page, "/app/epr/");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveText("EPR: producer responsibility");
    await expect(page).toHaveTitle(/EPR: producer responsibility/);
    const nav = page.getByRole("navigation", { name: "Private area" });
    await expect(nav.getByRole("link", { name: "EPR" })).toHaveAttribute("aria-current", "page");
    // Una tarjeta por país y flujo: ES envases, FR envases, ES RAEE, FR RAEE (requisitos de las respuestas) y DE RAEE (registro anotado).
    const rows = page.getByTestId("epr-row");
    await expect(rows).toHaveCount(5);
    const es = rows.filter({ hasText: "Spain: Packaging" });
    await expect(es).toContainText("Granted");
    await expect(es).toContainText("Applies according to your data");
    await expect(es).toContainText(`${YEAR - 1}: 1,484.5 kg`);
    await expect(rows.filter({ hasText: "France: Packaging" })).toContainText("No registration entered");
    await expect(rows.filter({ hasText: "Germany: Electrical" })).toContainText("Applied for or in progress");
    // Lo que ECC no presta directamente y lo que la página no hace.
    await expect(page.getByTestId("epr-help")).toContainText("We do not offer authorised representation for these directly");
    await expect(page.getByTestId("epr-help")).toContainText("does not file anything with MITECO");
    // Números de registro: el que anotó la persona, con enlace para editarlo en Países y registros.
    await expect(page.getByTestId("epr-numbers")).toContainText("PAC-ES-001234");
    await expect(page.getByTestId("epr-numbers").getByRole("link", { name: "Manage registrations" })).toBeVisible();
    // Nota de estimación y versión del resumen; ni «Próximamente» ni importes.
    await expect(page.getByTestId("estimate-note")).toBeVisible();
    await expect(page.getByTestId("epr-version")).toContainText("EPR summary version");
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(/coming soon|próximamente|[€$£]/i);
    expect(text).not.toMatch(/\bcompliant\b|\bin order\b/i);
  });

  test("en español de España", async ({ page, context }) => {
    await setup(context, {}, "es");
    await gotoReady(page, "/app/epr/");
    await expect(page.locator("h1")).toHaveText("EPR: responsabilidad del productor");
    await expect(page.getByRole("navigation", { name: "Área privada" }).getByRole("link", { name: "EPR" })).toHaveAttribute("aria-current", "page");
    const es = page.getByTestId("epr-row").filter({ hasText: "España: Envases" });
    await expect(es).toContainText("Concedido");
    await expect(es).toContainText(`${YEAR - 1}: 1.484,5 kg`);
    await expect(page.getByTestId("epr-help")).toContainText("No ofrecemos directamente");
    await expect(page.getByRole("button", { name: "Guardar cantidades" })).toBeVisible();
  });

  test("owner: guarda kilos por material de España y quedan en la lista; repetir actualiza, no duplica", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/epr/");
    const form = page.getByTestId("epr-materials-form");
    await choose(page, form, /^Year/, String(YEAR));
    await form.getByLabel("Paper and cardboard (kg)").fill("1200,5");
    await form.getByLabel("Plastic (kg)").fill("0");
    await form.getByRole("button", { name: "Save quantities" }).click();
    await expect(page.getByTestId("epr-saved")).toHaveText("Saved 2 quantities.");
    expect(mock.writes.map((w) => w.op)).toEqual(["insert", "insert"]);
    expect(mock.writes[0]!.body).toMatchObject({ entity_id: ENTITY, country: "ES", stream: "packaging", category: "paper", year: YEAR, period: "Y", unit: "kg", quantity: 1200.5 });
    expect(mock.writes[1]!.body).toMatchObject({ category: "plastic", quantity: 0 });
    const list = page.getByTestId("epr-quantities");
    await expect(list).toContainText(`${YEAR} Full year`);
    await expect(list).toContainText("1,200.5");
    // El total del resumen se actualiza.
    await expect(page.getByTestId("epr-row").filter({ hasText: "Spain: Packaging" })).toContainText(`${YEAR}: 1,200.5 kg`);
    // Cambiar una cifra guardada la actualiza (no crea otra fila).
    await form.getByLabel("Paper and cardboard (kg)").fill("1300");
    await form.getByRole("button", { name: "Save quantities" }).click();
    await expect(page.getByTestId("epr-saved")).toHaveText("Saved 1 quantity.");
    expect(mock.writes.map((w) => w.op)).toEqual(["insert", "insert", "update"]);
    expect(mock.quantities.filter((q) => q.category === "paper" && q.year === YEAR)).toHaveLength(1);
  });

  test("al cambiar de año el formulario muestra lo ya guardado y solo envía lo que se cambia", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/epr/");
    const form = page.getByTestId("epr-materials-form");
    await choose(page, form, /^Year/, String(YEAR - 1));
    await expect(form.getByLabel("Paper and cardboard (kg)")).toHaveValue("1234.5");
    await expect(form.getByLabel("Glass (kg)")).toHaveValue("250");
    await expect(form.getByLabel("Metal (kg)")).toHaveValue("");
    await form.getByRole("button", { name: "Save quantities" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Enter or change at least one quantity" })).toBeVisible();
    expect(mock.writes).toEqual([]);
    await form.getByLabel("Metal (kg)").fill("40");
    await form.getByRole("button", { name: "Save quantities" }).click();
    await expect(page.getByTestId("epr-saved")).toHaveText("Saved 1 quantity.");
    expect(mock.writes.map((w) => [w.op, w.body?.category])).toEqual([["insert", "metal"]]);
  });

  test("«1,234» no se adivina: pregunta cómo leerlo y envía lo elegido", async ({ page, context }) => {
    await setup(context, { quantities: [] });
    await gotoReady(page, "/app/epr/");
    const form = page.getByTestId("epr-materials-form");
    await form.getByLabel("Wood (kg)").fill("1,234");
    await form.getByRole("button", { name: "Save quantities" }).click();
    const ask = page.getByTestId("epr-ambiguous");
    await expect(ask).toContainText("can be read two ways: 1234 or 1.234");
    expect(mock.writes).toEqual([]);
    await ask.getByRole("button", { name: "Use 1.234" }).click();
    await expect(form.getByLabel("Wood (kg)")).toHaveValue("1.234");
    await form.getByRole("button", { name: "Save quantities" }).click();
    await expect(page.getByTestId("epr-saved")).toBeVisible();
    expect(mock.writes[0]!.body).toMatchObject({ category: "wood", quantity: 1.234 });
    // La otra lectura.
    await form.getByLabel("Metal (kg)").fill("2.500");
    await form.getByRole("button", { name: "Save quantities" }).click();
    await page.getByTestId("epr-ambiguous").getByRole("button", { name: "Use 2500" }).click();
    await form.getByRole("button", { name: "Save quantities" }).click();
    await expect(page.getByTestId("epr-saved")).toBeVisible();
    expect(mock.writes.at(-1)!.body).toMatchObject({ category: "metal", quantity: 2500 });
  });

  test("texto que no es un número: error en el campo, sin llegar al servidor", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/epr/");
    const form = page.getByTestId("epr-materials-form");
    await form.getByLabel("Glass (kg)").fill("12 kg");
    await form.getByRole("button", { name: "Save quantities" }).click();
    await expect(form.locator(".form-error")).toContainText("use numbers with up to three decimals");
    await expect(form.getByLabel("Glass (kg)")).toBeFocused();
    expect(mock.writes).toEqual([]);
  });

  test("un año completo no se mezcla con sus trimestres: se rechaza el lote entero, el aviso señala el material y no se escribe NADA", async ({ page, context }) => {
    await setup(context, { quantities: [quantity({ id: "00000000-0000-4000-8000-000000000301", category: "glass", year: YEAR, period: "Q1", quantity: 5 })] });
    await gotoReady(page, "/app/epr/");
    const form = page.getByTestId("epr-materials-form");
    await choose(page, form, /^Year/, String(YEAR));
    await form.getByLabel("Paper and cardboard (kg)").fill("10");
    await form.getByLabel("Glass (kg)").fill("20");
    await form.getByRole("button", { name: "Save quantities" }).click();
    await expect(form.getByText("overlaps this one")).toBeVisible();
    await expect(form.getByLabel("Glass (kg)")).toBeFocused();
    await expect(form.getByLabel("Glass (kg)")).toHaveAttribute("aria-invalid", "true");
    // Papel va antes que vidrio en el lote y es válido: aun así no se guarda (la comprobación es previa a la primera escritura).
    expect(mock.quantities.filter((q) => q.period === "Y")).toHaveLength(0);
    expect(mock.writes).toEqual([]);
  });

  test("el tope de filas a mitad del lote: se guardan las anteriores, el aviso dice cuántas y por qué, y se enfoca el material que falló", async ({ page, context }) => {
    await setup(context, { quantities: [] });
    mock.limitAtInsert = 3;
    await gotoReady(page, "/app/epr/");
    const form = page.getByTestId("epr-materials-form");
    await choose(page, form, /^Year/, String(YEAR));
    await form.getByLabel("Paper and cardboard (kg)").fill("10");
    await form.getByLabel("Plastic (kg)").fill("20");
    await form.getByLabel("Glass (kg)").fill("30");
    await form.getByRole("button", { name: "Save quantities" }).click();
    const alert = form.getByRole("alert").filter({ hasText: "Saved 2 of 3 quantities" });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("maximum number of quantities");
    await expect(form.getByLabel("Glass (kg)")).toBeFocused();
    expect(mock.writes.map((w) => w.body?.category)).toEqual(["paper", "plastic"]);
    // La lista ya muestra lo guardado (la pantalla se refresca).
    await expect(page.getByTestId("epr-quantities")).toContainText("Plastic");
  });

  test("quitar una cantidad pide confirmación y borra solo esa fila", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/epr/");
    const list = page.getByTestId("epr-quantities");
    await list.getByRole("button", { name: `Remove Glass, ${YEAR - 1} Full year` }).click();
    await expect(list.getByText("Remove this quantity?")).toBeVisible();
    expect(mock.writes).toEqual([]);
    await list.getByRole("button", { name: "Keep it" }).click();
    expect(mock.writes).toEqual([]);
    await list.getByRole("button", { name: `Remove Glass, ${YEAR - 1} Full year` }).click();
    await list.getByRole("button", { name: "Yes, remove" }).click();
    await expect(list).not.toContainText("Glass");
    expect(mock.writes).toEqual([{ op: "delete", id: "00000000-0000-4000-8000-000000000202" }]);
    await expect(list).toContainText("Paper and cardboard");
  });

  test("la frecuencia elegida cambia los periodos que se reclaman y no se guarda", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/epr/");
    const row = page.getByTestId("epr-row").filter({ hasText: "Spain: Packaging" });
    // Con cantidades anuales, la frecuencia se deduce: anual.
    await expect(row).toContainText("Annual");
    const form = page.getByTestId("epr-periodicity-form");
    await expect(form).toBeVisible();
    await choose(page, form, /^Spain: Packaging/, "Quarterly");
    await expect(form.locator('input[type="hidden"][name="per"][value="ES-packaging-quarterly"]')).toHaveCount(1);
    await form.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL(/per=ES-packaging-quarterly/);
    await expect(page.getByTestId("epr-row").filter({ hasText: "Spain: Packaging" }).getByTestId("epr-missing")).toContainText(`${YEAR} Q1`);
    expect(mock.writes).toEqual([]);
  });

  test("viewer y member leen la pantalla pero no ven formulario ni «Quitar», y la base de datos tampoco les deja", async ({ page, context }) => {
    for (const role of ["viewer", "member"]) {
      await setup(context, { role });
      await gotoReady(page, "/app/epr/");
      await expect(page.getByTestId("epr-read-only")).toBeVisible();
      await expect(page.getByTestId("epr-materials-form")).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Remove/ })).toHaveCount(0);
      await expect(page.getByTestId("epr-quantities")).toContainText("1,234.5");
      await expect(page.getByTestId("epr-viewer-note")).toBeVisible();
      expect(mock.writes, role).toEqual([]);
    }
  });

  test("sin perfil de empresa completo avisa y lleva a completarlo; los registros anotados siguen saliendo", async ({ page, context }) => {
    await setup(context, { entityProfile: {} });
    await gotoReady(page, "/app/epr/");
    await expect(page.getByTestId("epr-no-profile")).toContainText("Complete your company profile");
    await expect(page.getByTestId("epr-no-profile").getByRole("link", { name: "Complete the profile" })).toHaveAttribute("href", /\/app\/ajustes\/empresa\/?#perfil/);
    await expect(page.getByTestId("epr-row").filter({ hasText: "Spain: Packaging" })).toContainText("Granted");
    await expect(page.getByTestId("epr-row").filter({ hasText: "France" })).toHaveCount(0);
  });

  test("sin nada que mostrar: estado vacío con acción para añadir un registro", async ({ page, context }) => {
    await setup(context, { registrations: [], quantities: [], entityProfile: { ...PROFILE, markets: ["DE"], stockMarkets: ["DE"], products: ["general"] } });
    await gotoReady(page, "/app/epr/");
    await expect(page.getByTestId("epr-numbers")).toContainText("No EPR registration entered yet");
    await expect(page.getByTestId("epr-numbers").getByRole("link", { name: "Add a registration" })).toHaveAttribute("href", /\/app\/paises\/\?add=1&kind=epr/);
    await expect(page.getByTestId("epr-quantities")).toContainText("No quantities entered for Spain yet");
  });
});

// ── Maquetación y accesibilidad ────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("EPR (interfaz): maquetación", () => {
  // La confirmación de «Quitar» cabe en su sitio (sin desbordes ni botones fuera de la tarjeta) a 390 y 768 px, en los dos idiomas.
  for (const lang of ["en", "es"] as const) {
    for (const width of [390, 768]) {
      test(`la confirmación de «Quitar» no desborda ni se sale de su tarjeta (${lang}, ${width} px)${SHOTS ? " + captura" : ""}`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 900 });
        await setup(context, {}, lang);
        await gotoReady(page, "/app/epr/");
        const list = page.getByTestId("epr-quantities");
        await list.getByRole("button", { name: lang === "en" ? /^Remove / : /^Quitar / }).first().click();
        const ask = list.getByRole("group", { name: lang === "en" ? "Remove this quantity?" : "¿Quitar esta cantidad?" });
        await expect(ask).toBeVisible();
        await expect(ask.getByRole("button")).toHaveCount(2);
        const o = await overflow(page);
        expect(o.scrollWidth, `${lang} @${width}`).toBeLessThanOrEqual(o.vw);
        const out = await page.evaluate(() => {
          const card = document.querySelector('[data-testid="epr-quantities"]')!.getBoundingClientRect();
          return [...document.querySelectorAll('[data-testid="epr-quantities"] [role="group"] button')].filter((b) => b.getBoundingClientRect().right > card.right + 1 || b.getBoundingClientRect().left < card.left - 1).length;
        });
        expect(out, "botones dentro de la tarjeta").toBe(0);
        if (SHOTS) {
          await list.scrollIntoViewIfNeeded();
          await list.screenshot({ path: `docs/screenshots/epr/epr-quitar-confirmar-${lang}-${width}.png` });
        }
      });
    }
  }

  for (const lang of ["en", "es"] as const) {
    for (const width of [320, 390, 768, 1024, 1280, 1920]) {
      test(`sin desbordes, con tarjetas de igual altura y sin errores de consola (${lang}, ${width} px)${SHOTS ? " + captura" : ""}`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: width >= 1280 ? 1000 : 900 });
        await setup(context, {}, lang);
        const problems: string[] = [];
        page.on("console", (m) => {
          if (m.type() === "error" || /content security policy|violates the following/i.test(m.text())) problems.push(m.text().slice(0, 200));
        });
        page.on("pageerror", (e) => problems.push(e.message.slice(0, 200)));
        await gotoReady(page, "/app/epr/");
        await expect(page.getByTestId("epr-row").first()).toBeVisible();
        const o = await overflow(page);
        expect(o.scrollWidth, `${lang} @${width}`).toBeLessThanOrEqual(o.vw);
        // Nada se sale de su caja: ninguna tarjeta ni tabla más ancha que la zona de contenido.
        const wide = await page.evaluate(() => {
          const main = document.querySelector("main")!.getBoundingClientRect();
          return [...document.querySelectorAll("main section, main form, main table")].filter((el) => el.getBoundingClientRect().right > main.right + 1).map((el) => el.getAttribute("data-testid") ?? el.tagName);
        });
        expect(wide, `${lang} @${width}`).toEqual([]);
        // Tarjetas en la misma fila de la rejilla: misma altura y mismo borde superior.
        const boxes = await page.getByTestId("epr-row").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ top: Math.round(r.top), height: Math.round(r.height), width: Math.round(r.width) })));
        const byTop = new Map<number, number[]>();
        for (const b of boxes) byTop.set(b.top, [...(byTop.get(b.top) ?? []), b.height]);
        for (const [top, hs] of byTop) if (hs.length > 1) expect(Math.max(...hs) - Math.min(...hs), `fila a ${top}px`).toBeLessThanOrEqual(1);
        // Dos columnas desde 1280 px (xl); por debajo, una sola, todas del mismo ancho.
        if (width >= 1280) expect(byTop.size, "dos columnas desde 1280 px").toBeLessThan(boxes.length);
        if (width < 1280) expect(new Set(boxes.map((b) => b.width)).size, "una columna").toBe(1);
        // Las tres cifras de arriba: en una fila desde 640 px (sin la tercera sola) y apiladas por debajo.
        const stats = await page.getByLabel(lang === "en" ? "EPR summary" : "Resumen de EPR").locator("> div").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ top: Math.round(r.top), height: Math.round(r.height), width: Math.round(r.width) })));
        expect(stats).toHaveLength(3);
        expect(new Set(stats.map((b) => b.top)).size, "cifras en una fila").toBe(width >= 640 ? 1 : 3);
        expect(new Set(stats.map((b) => b.height)).size, "cifras de igual altura").toBe(width >= 640 ? 1 : new Set(stats.map((b) => b.height)).size);
        // La ayuda: tres columnas desde 1024 px.
        const help = await page.getByTestId("epr-help").locator("ul > li").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
        expect(new Set(help).size, "ayuda").toBe(width >= 1024 ? 1 : 3);
        if (SHOTS) await page.screenshot({ path: `docs/screenshots/epr/epr-${lang}-${width}.png`, fullPage: true });
        expect(problems, `${lang} @${width}`).toEqual([]);
      });
    }
  }

  // Los selectores de año, periodo y frecuencia son PremiumSelect: el menú flotante no se recorta ni desborda y se maneja con teclado.
  for (const lang of ["en", "es"] as const) {
    for (const width of [390, 768]) {
      test(`el menú del selector de periodo cabe en pantalla y se maneja con teclado (${lang}, ${width} px)${SHOTS ? " + captura" : ""}`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 800 });
        await setup(context, {}, lang);
        await gotoReady(page, "/app/epr/");
        const form = page.getByTestId("epr-materials-form");
        const period = form.getByRole("combobox", { name: lang === "en" ? /^Period/ : /^Periodo/ });
        await period.scrollIntoViewIfNeeded();
        await period.click();
        const menu = page.getByTestId("epr-period-menu");
        await expect(menu).toBeVisible();
        await expect(menu.getByRole("option")).toHaveCount(17);
        const box = (await menu.boundingBox())!;
        expect(box.x, "menú dentro por la izquierda").toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, "menú dentro por la derecha").toBeLessThanOrEqual(width);
        expect(box.y, "menú dentro por arriba").toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, "menú dentro por abajo").toBeLessThanOrEqual(800);
        const o = await overflow(page);
        expect(o.scrollWidth).toBeLessThanOrEqual(o.vw);
        if (SHOTS) await page.waitForTimeout(400); // fin de la animación de apertura
        if (SHOTS) await page.screenshot({ path: `docs/screenshots/epr/epr-selector-abierto-${lang}-${width}.png` });
        // Teclado: el buscador filtra, Intro elige y el foco vuelve al selector.
        await page.keyboard.type("Q3");
        await expect(menu.getByRole("option")).toHaveCount(1);
        await page.keyboard.press("Enter");
        await expect(menu).toHaveCount(0);
        await expect(period).toBeFocused();
        await expect(period).toContainText("Q3");
        await expect(period).toHaveAttribute("data-value", "Q3");
        // Esc cierra sin cambiar.
        await period.press("Enter");
        await expect(menu).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(menu).toHaveCount(0);
        await expect(period).toContainText("Q3");
      });
    }
  }

  test("axe: sin infracciones en la pantalla completa ni en el formulario con la pregunta de ambigüedad", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/epr/");
    const first = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(first.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    const form = page.getByTestId("epr-materials-form");
    await form.getByLabel("Wood (kg)").fill("1,234");
    await form.getByRole("button", { name: "Save quantities" }).click();
    await expect(page.getByTestId("epr-ambiguous")).toBeVisible();
    const second = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(second.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  });

  test("teclado: el formulario se recorre con Tab y se envía con Intro desde un campo", async ({ page, context }) => {
    await setup(context, { quantities: [] });
    await gotoReady(page, "/app/epr/");
    const field = page.getByTestId("epr-materials-form").getByLabel("Paper and cardboard (kg)");
    await field.focus();
    await page.keyboard.type("77");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("epr-saved")).toBeVisible();
    expect(mock.writes[0]!.body).toMatchObject({ category: "paper", quantity: 77 });
  });
});

// ── Con el cobro abierto: el derecho del plan se hace cumplir en el servidor ────────────────────────────────────────────────────
test.describe("EPR (interfaz): plan", () => {
  test.skip(!OPEN, "requiere el servidor compilado con las funciones de Control y BILLING_ENABLED (E2E_BILLING_OPEN=1)");

  for (const lang of ["en", "es"] as const) {
    test(`plan Gratis (${lang}): solo la oferta, con el texto del plan, y el servidor no lee ni una cantidad`, async ({ page, context }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await setup(context, { plan: "free" }, lang);
      await gotoReady(page, "/app/epr/");
      const up = page.getByTestId("epr-upsell");
      await expect(up).toBeVisible();
      await expect(page.getByTestId("epr-upsell-limit")).toHaveText(lang === "en" ? "EPR tracking is part of the Control plan. Upgrade to add quantities." : "El control EPR está incluido en el plan Control. Cambia de plan para añadir cantidades.");
      await expect(up.getByRole("link", { name: lang === "en" ? "See plans" : "Ver planes" })).toHaveAttribute("href", lang === "en" ? "/en/plans/" : "/planes/");
      await expect(page.getByTestId("epr-row")).toHaveCount(0);
      await expect(page.getByTestId("epr-materials-form")).toHaveCount(0);
      await expect(page.getByTestId("epr-numbers")).toHaveCount(0);
      expect(mock.eprReads).toBe(0);
      expect(mock.writes).toEqual([]);
      const o = await overflow(page);
      expect(o.scrollWidth).toBeLessThanOrEqual(o.vw);
      if (SHOTS) await page.screenshot({ path: `docs/screenshots/epr/epr-upsell-${lang}-1280.png`, fullPage: true });
    });
  }

  test("plan Control: la pantalla completa; si el plan baja mientras está abierta, guardar se rechaza en el servidor", async ({ page, context }) => {
    await setup(context, { plan: "control" });
    await gotoReady(page, "/app/epr/");
    await expect(page.getByTestId("epr-row").first()).toBeVisible();
    const form = page.getByTestId("epr-materials-form");
    await choose(page, form, /^Year/, String(YEAR));
    await form.getByLabel("Paper and cardboard (kg)").fill("10");
    // La cuenta baja de plan con la pantalla ya abierta: ocultar el botón no sería una comprobación.
    mock.plan = "free";
    const before = mock.eprReads;
    await form.getByRole("button", { name: "Save quantities" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "EPR tracking is part of the Control plan" })).toBeVisible();
    await expect(page.getByRole("link", { name: "See plans" })).toBeVisible();
    expect(mock.writes).toEqual([]);
    // El servidor no tocó el repositorio: ni lecturas de cantidades ni escrituras.
    expect(mock.eprReads).toBe(before);
  });
});
