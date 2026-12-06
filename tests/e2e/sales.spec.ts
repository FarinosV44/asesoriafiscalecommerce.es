import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { salesCopy } from "../../src/content/platform/sales-copy";

/**
 * Ventas (unidad D7): /app/ventas/ con sesión. Mismo patrón que app-shell.spec.ts: un Supabase simulado (GoTrue mínimo y PostgREST de
 * las tablas que toca la pantalla, más la función `sales_import_commit` que llama la ruta de importación con la clave de servicio).
 * Servidor: compilado con NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54670, NEXT_PUBLIC_SUPABASE_ANON_KEY=cualquier-valor,
 * NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true y arrancado con SUPABASE_SERVICE_ROLE_KEY=clave-de-prueba y SIN clave de Stripe (el cobro
 * queda apagado: todo abierto; la puerta del plan Gratis la cubren las pruebas unitarias y la de PGlite). Puerto 3670
 * (E2E_BASE_URL=http://localhost:3670, E2E_MOCK_PORT=54670).
 */
const ORIGIN = (process.env.E2E_BASE_URL ?? "http://localhost:3670").replace(/[/]$/, "");
const PORT = Number(process.env.E2E_MOCK_PORT ?? 54670);
const USER_ID = "00000000-0000-4000-8000-0000000000a1";
const ENTITY_ID = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const YEAR = new Date().getFullYear();

test.use({ locale: "en-US" });

interface SaleRow {
  id: string;
  year: number;
  month: number | null;
  destination_country: string;
  net_amount_cents: number;
  source: "manual" | "csv_generic";
  import_id: string | null;
}
interface ImportRow {
  id: string;
  source: "csv_generic";
  periods: string[];
  rows_read: number;
  rows_used: number;
  status: "completed" | "superseded";
  created_at: string;
  sha: string;
}
interface Mock {
  role: string;
  country: string;
  sales: SaleRow[];
  imports: ImportRow[];
  writes: Array<{ op: "insert" | "update" | "delete"; body?: Record<string, unknown>; id?: string }>;
  commits: Array<Record<string, unknown>>;
  seq: number;
  /** Un titular distinto en cada prueba: el limitador de subidas del servidor (5 por minuto y titular) persiste entre pruebas. */
  userId: string;
}
const mock: Mock = { role: "owner", country: "ES", sales: [], imports: [], writes: [], commits: [], seq: 0, userId: USER_ID };
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
function jwt(): string {
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: mock.userId, aud: "authenticated", role: "authenticated", aal: "aal1", amr: [{ method: "password", timestamp: now - 10 }], session_id: "11111111-1111-4111-8111-111111111111", exp: now + 3600, iat: now })}.firma-de-prueba`;
}
const user = () => ({ id: mock.userId, aud: "authenticated", role: "authenticated", email: "ana@acme.example", email_confirmed_at: "2025-01-01T00:00:00Z", phone: "", created_at: "2025-01-01T00:00:00Z", updated_at: "2025-01-01T00:00:00Z", last_sign_in_at: "2026-12-04T09:15:00Z", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, identities: [], is_anonymous: false, factors: [] });
const profile = () => ({
  id: mock.userId, full_name: "Ana Pérez", company_name: "Acme Co.", country_of_establishment: mock.country, vat_number: null, onboarding_step: "done",
  privacy_accepted_at: "2026-12-01T10:00:00Z", privacy_policy_version: "2026-12-03", terms_version: "2026-12-05", terms_accepted_at: "2026-12-05T10:00:00Z", business_declared_at: "2026-12-05T10:00:00Z",
});
const entity = () => ({ id: ENTITY_ID, legal_name: "Acme Co.", country_of_establishment: mock.country, vat_number: null, created_at: "2026-12-01T10:00:00Z", compliance_profile: {}, intra_eu_operations: null, intrastat_obliged: null, profile_updated_at: null });

let userSeq = 7000;
function reset(over: { role?: string; country?: string; sales?: SaleRow[]; imports?: ImportRow[] } = {}) {
  mock.role = over.role ?? "owner";
  mock.country = over.country ?? "ES";
  mock.sales = over.sales ?? [];
  mock.imports = over.imports ?? [];
  mock.writes = [];
  mock.commits = [];
  mock.userId = `00000000-0000-4000-8000-${String(++userSeq).padStart(12, "0")}`;
}
const manual = (n: number, month: number | null, country: string, cents: number, year = YEAR): SaleRow => ({ id: uuid(n), year, month, destination_country: country, net_amount_cents: cents, source: "manual", import_id: null });

async function readBody(req: IncomingMessage): Promise<unknown> {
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
const canWrite = () => ["member", "admin", "owner"].includes(mock.role);
const rls = (res: ServerResponse) => send(res, 403, { code: "42501", message: 'new row violates row-level security policy for table "oss_sales"', details: null, hint: null });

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
  if (p === "/rest/v1/entity_members" && req.method === "GET") return send(res, 200, [{ role: mock.role, entities: { id: ENTITY_ID, legal_name: "Acme Co.", country_of_establishment: mock.country, vat_number: null, created_at: "2026-12-01T10:00:00Z" } }]);
  if (p === "/rest/v1/entities" && req.method === "GET") return send(res, 200, eq("id") === ENTITY_ID ? [entity()] : []);
  if (p === "/rest/v1/profiles" && req.method === "GET") return send(res, 200, [profile()]);
  if (p === "/rest/v1/deadline_marks" || p === "/rest/v1/documents" || p === "/rest/v1/custom_deadlines" || p === "/rest/v1/country_registrations") return send(res, 200, []);

  if (p === "/rest/v1/oss_sales") {
    if (req.method === "GET") return send(res, 200, pageOf(mock.sales));
    if (req.method === "POST") {
      const b = (await readBody(req)) as Record<string, unknown>;
      if (!canWrite() || b.entity_id !== ENTITY_ID) return rls(res);
      if (mock.sales.some((r) => r.source === "manual" && r.year === b.year && (r.month ?? null) === (b.month ?? null) && r.destination_country === b.destination_country)) {
        return send(res, 409, { code: "23505", message: 'duplicate key value violates unique constraint "oss_sales_unique"', details: null, hint: null });
      }
      mock.writes.push({ op: "insert", body: b });
      mock.sales.push({ id: uuid(100 + ++mock.seq), year: Number(b.year), month: (b.month as number | null) ?? null, destination_country: String(b.destination_country), net_amount_cents: Number(b.net_amount_cents), source: "manual", import_id: null });
      return send(res, 201);
    }
    const row = mock.sales.find((r) => r.id === eq("id"));
    const allowed = Boolean(row && row.source === "manual" && canWrite() && eq("entity_id") === ENTITY_ID);
    if (req.method === "PATCH") {
      const b = (await readBody(req)) as Record<string, unknown>;
      if (!allowed || !row) return send(res, 200, []);
      mock.writes.push({ op: "update", body: b, id: row.id });
      Object.assign(row, b);
      return send(res, 200, [{ id: row.id }]);
    }
    if (req.method === "DELETE") {
      if (!allowed || !row) return send(res, 200, []);
      mock.writes.push({ op: "delete", id: row.id });
      mock.sales.splice(mock.sales.indexOf(row), 1);
      return send(res, 200, [{ id: row.id }]);
    }
  }
  if (p === "/rest/v1/sales_imports") {
    if (req.method === "GET") return send(res, 200, pageOf(mock.imports.map(({ sha: _sha, ...rest }) => rest)));
    if (req.method === "DELETE") {
      const row = mock.imports.find((r) => r.id === eq("id"));
      if (!row || !canWrite()) return send(res, 200, []);
      mock.writes.push({ op: "delete", id: row.id });
      mock.imports.splice(mock.imports.indexOf(row), 1);
      mock.sales = mock.sales.filter((s) => s.import_id !== row.id);
      return send(res, 200, [{ id: row.id }]);
    }
  }
  if (p === "/rest/v1/rpc/sales_import_commit" && req.method === "POST") {
    const b = (await readBody(req)) as Record<string, unknown>;
    mock.commits.push(b);
    const dup = mock.imports.find((i) => i.sha === b.p_file_sha256);
    if (dup) return send(res, 200, [{ import_id: dup.id, outcome: "duplicate" }]);
    const periods = b.p_periods as string[];
    const id = uuid(900 + ++mock.seq);
    mock.sales = mock.sales.filter((s) => !(s.source === "csv_generic" && s.month !== null && periods.includes(`${s.year}-${String(s.month).padStart(2, "0")}`)));
    for (const r of b.p_rows as Array<{ year: number; month: number; destination_country: string; net_amount_cents: number }>) {
      mock.sales.push({ id: uuid(500 + ++mock.seq), year: r.year, month: r.month, destination_country: r.destination_country, net_amount_cents: r.net_amount_cents, source: "csv_generic", import_id: id });
    }
    mock.imports.unshift({ id, source: "csv_generic", periods, rows_read: Number(b.p_rows_read), rows_used: Number(b.p_rows_used), status: "completed", created_at: new Date().toISOString(), sha: String(b.p_file_sha256) });
    return send(res, 200, [{ import_id: id, outcome: "created" }]);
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
  await context.addCookies([{ name: "sb-127-auth-token", value: `base64-${b64(session)}`, url: ORIGIN, httpOnly: false, sameSite: "Lax" }]);
  await context.addCookies([{ name: "ecc_lang", value: lang, url: ORIGIN }]);
}
async function gotoReady(page: Page, url: string) {
  const res = await page.goto(url);
  await page.waitForLoadState("networkidle");
  return res;
}
const vis = (l: Locator) => l.locator("visible=true");
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"];
const overflow = (page: Page) => page.evaluate(() => ({ vw: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth }));
const csv = (text: string) => ({ name: "ventas.csv", mimeType: "text/csv", buffer: Buffer.from(text) });
const eur = (cents: number) => `€${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

// ── Sin sesión ──────────────────────────────────────────────────────────────────
test.describe("ventas (D7): sin sesión", () => {
  test("la pantalla redirige a /acceso/ con el destino y la ruta de subida rechaza sin leer nada", async ({ request, context }) => {
    await context.clearCookies();
    const res = await request.get("/app/ventas/", { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    const loc = new URL(res.headers().location!, ORIGIN);
    expect(loc.pathname).toBe("/acceso/");
    expect(loc.searchParams.get("next")).toBe("/app/ventas/");
    const tpl = await request.get("/app/ventas/plantilla/", { maxRedirects: 0 });
    expect(tpl.status()).toBe(307);
    const up = await request.post(`/api/app/upload/ventas/?entity=${ENTITY_ID}`, { multipart: { file: csv("month,destination_country,net_amount\n2026-01,DE,1\n"), notice: "accepted" } });
    expect([401, 403]).toContain(up.status());
    expect(mock.commits).toEqual([]);
    const get = await request.get("/api/app/upload/ventas/", { maxRedirects: 0 });
    expect(get.status()).toBe(405);
  });
});

// ── Pantalla ─────────────────────────────────────────────────────────────────────
for (const lang of ["en", "es"] as const) {
  const c = salesCopy(lang);
  test.describe(`ventas (D7): pantalla en ${lang}`, () => {
    test("vacía: contador sin datos, formulario, importación con plantilla y aviso, estados vacíos, nada de «próximamente»", async ({ page, context }) => {
      await setup(context, {}, lang);
      await gotoReady(page, "/app/ventas/");
      await expect(page.locator("h1")).toHaveText(c.page.title);
      await expect(page.locator('[data-testid="threshold-no-data"]')).toBeVisible();
      await expect(page.locator('[data-testid="estimate-note"]')).toBeVisible();
      // La propia pantalla de ventas no se enlaza a sí misma desde el contador.
      await expect(page.locator('[data-testid="threshold-card"] a[href^="/app/ventas"]')).toHaveCount(0);
      await expect(page.getByTestId("sales-form")).toBeVisible();
      await expect(page.getByTestId("sales-mix-note")).toBeVisible();
      await expect(page.getByTestId("sales-template")).toHaveAttribute("href", "/app/ventas/plantilla/");
      await expect(page.getByTestId("processor-notice")).toContainText(lang === "en" ? "data processor" : "encargado del tratamiento");
      await expect(page.getByTestId("processor-notice").getByRole("link")).toHaveAttribute("href", lang === "en" ? "/en/dpa/" : "/encargo-tratamiento/");
      await expect(page.getByText(c.entries.emptyTitle)).toBeVisible();
      await expect(page.getByText(c.imports.emptyTitle)).toBeVisible();
      expect(await page.locator("body").innerText()).not.toMatch(/próximamente|coming soon/i);
      await expect(page.getByRole("link", { name: c.nav }).first()).toBeVisible();
    });

    test("la plantilla descarga solo la cabecera, en el idioma de la plataforma", async ({ page, context }) => {
      await setup(context, {}, lang);
      const res = await context.request.get(`${ORIGIN}/app/ventas/plantilla/`);
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toMatch(/text\/csv/);
      expect(res.headers()["content-disposition"]).toContain(lang === "en" ? "sales-template.csv" : "plantilla-ventas.csv");
      const text = (await res.text()).replace(/^﻿/, "");
      expect(text.trim().split(/\r?\n/)).toEqual([lang === "en" ? "month,destination_country,net_amount,currency,customer_type" : "mes;pais_destino;base_imponible;moneda;tipo_cliente"]);
      await gotoReady(page, "/app/ventas/");
    });
  });
}

test.describe("ventas (D7): entrada manual", () => {
  const c = salesCopy("en");
  test("crear: valida en el navegador, envía solo las cuatro columnas y la empresa, muestra el aviso y la fila", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/ventas/");
    await page.getByRole("button", { name: c.form.save }).click();
    await expect(page.locator(".form-error").first()).toBeVisible();
    expect(mock.writes).toEqual([]);
    await page.getByTestId("sales-form").getByLabel(c.form.month, { exact: true }).selectOption("3");
    await page.getByTestId("sales-form").getByLabel(c.form.country, { exact: true }).selectOption("FR");
    await page.getByTestId("sales-form").getByLabel(c.form.amount).fill("1250.50");
    await page.getByRole("button", { name: c.form.save }).click();
    await expect(page.getByTestId("sales-notice")).toHaveText(c.page.saved);
    expect(mock.writes).toEqual([{ op: "insert", body: { entity_id: ENTITY_ID, year: YEAR, month: 3, destination_country: "FR", net_amount_cents: 125050 } }]);
    await expect(vis(page.getByRole("cell", { name: "France" })).first()).toBeVisible();
    await expect(page.getByTestId("threshold-card")).toContainText(eur(125050));
    await expect(page.locator("#destinos")).toContainText("France");
  });

  test("el país de la empresa no está entre los destinos y el mismo mes y país dos veces avisa en el campo", async ({ page, context }) => {
    await setup(context, { country: "ES", sales: [manual(1, 3, "FR", 100_00)] });
    await gotoReady(page, "/app/ventas/");
    await expect(page.getByTestId("sales-form").getByLabel(c.form.country, { exact: true }).locator('option[value="ES"]')).toHaveCount(0);
    await page.getByTestId("sales-form").getByLabel(c.form.month, { exact: true }).selectOption("3");
    await page.getByTestId("sales-form").getByLabel(c.form.country, { exact: true }).selectOption("FR");
    await page.getByTestId("sales-form").getByLabel(c.form.amount).fill("5");
    await page.getByRole("button", { name: c.form.save }).click();
    await expect(page.locator(".form-error")).toContainText(c.server.duplicate);
    expect(mock.writes).toEqual([]);
  });

  test("editar abre el formulario con los datos, guarda un UPDATE sin cambiar la empresa; borrar pide confirmar", async ({ page, context }) => {
    await setup(context, { sales: [manual(1, 3, "FR", 100_00)] });
    await gotoReady(page, "/app/ventas/");
    await vis(page.getByRole("link", { name: c.entries.editButton })).first().click();
    await expect(page).toHaveURL(/edit=/);
    await expect(page.getByTestId("sales-form").getByLabel(c.form.amount)).toHaveValue("100.00");
    await page.getByTestId("sales-form").getByLabel(c.form.amount).fill("250");
    await page.getByRole("button", { name: c.form.save }).click();
    await expect(page.getByTestId("sales-notice")).toHaveText(c.page.saved);
    expect(mock.writes).toEqual([{ op: "update", id: uuid(1), body: { year: YEAR, month: 3, destination_country: "FR", net_amount_cents: 25000 } }]);
    await vis(page.getByRole("button", { name: new RegExp(`^${c.remove.button}`) })).first().click();
    await expect(vis(page.getByText(c.remove.ask)).first()).toBeVisible();
    expect(mock.writes.filter((w) => w.op === "delete")).toEqual([]);
    await vis(page.getByRole("button", { name: c.remove.confirm })).first().click();
    await expect(page.getByTestId("sales-notice")).toHaveText(c.page.removed);
    expect(mock.writes.at(-1)).toEqual({ op: "delete", id: uuid(1) });
  });

  test("más de diez entradas se paginan", async ({ page, context }) => {
    const many = Array.from({ length: 23 }, (_, i) => manual(i + 1, (i % 12) + 1, ["FR", "DE", "IT"][i % 3]!, 1_00 * (i + 1), i < 12 ? YEAR : YEAR - 1));
    await setup(context, { sales: many });
    await gotoReady(page, "/app/ventas/");
    const pager = page.getByTestId("entradas-pagination");
    await expect(pager).toContainText(c.page.pagination.range(1, 10, 23));
    await pager.getByRole("link", { name: c.page.pagination.next }).click();
    await expect(page.getByTestId("entradas-pagination")).toContainText(c.page.pagination.range(11, 20, 23));
  });
});

test.describe("ventas (D7): roles y empresas fuera de la UE", () => {
  const c = salesCopy("en");
  test("viewer solo lee: sin formulario, sin importación y sin botones de editar o borrar", async ({ page, context }) => {
    await setup(context, { role: "viewer", sales: [manual(1, 3, "FR", 100_00)] });
    await gotoReady(page, "/app/ventas/");
    await expect(page.getByText(c.page.readOnly)).toBeVisible();
    await expect(page.getByTestId("sales-form")).toHaveCount(0);
    await expect(page.getByTestId("sales-uploader")).toHaveCount(0);
    await expect(page.getByRole("link", { name: c.entries.editButton })).toHaveCount(0);
    await expect(vis(page.getByRole("cell", { name: "France" })).first()).toBeVisible();
  });

  test("una empresa fuera de la UE no tiene contador: sin formularios, tablas ni importación", async ({ page, context }) => {
    await setup(context, { country: "KR" });
    await gotoReady(page, "/app/ventas/");
    await expect(page.getByTestId("sales-form")).toHaveCount(0);
    await expect(page.getByTestId("sales-uploader")).toHaveCount(0);
    await expect(page.locator("#entradas")).toHaveCount(0);
    await expect(page.getByTestId("estimate-note")).toBeVisible();
  });
});

test.describe("ventas (D7): importación de CSV", () => {
  const c = salesCopy("en").importCard;
  const OK = `month,destination_country,net_amount\n${YEAR}-01,DE,100.50\n${YEAR}-01,FR,20\n${YEAR}-02,DE,5\n`;

  test("sin el aviso confirmado no se envía nada; con él se importa, se enseña el resultado y las filas cuentan", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/ventas/");
    await page.locator("#sales-file").setInputFiles(csv(OK));
    await page.getByRole("button", { name: c.submit }).click();
    await expect(page.getByTestId("sales-upload-error")).toHaveText(c.noNotice);
    expect(mock.commits).toEqual([]);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: c.submit }).click();
    await expect(page.getByTestId("sales-upload-result")).toContainText(c.done(2, 3));
    expect(mock.commits).toHaveLength(1);
    expect(mock.commits[0]).toMatchObject({ p_entity: ENTITY_ID, p_user: mock.userId, p_source: "csv_generic", p_periods: [`${YEAR}-01`, `${YEAR}-02`], p_rows_read: 3, p_rows_used: 3 });
    expect(mock.commits[0]!.p_file_sha256).toMatch(/^[0-9a-f]{64}$/);
    await expect(page.locator("#importaciones")).toContainText(salesCopy("en").imports.status.completed);
    await expect(page.getByTestId("threshold-card")).toContainText(eur(12550));
  });

  test("el mismo archivo otra vez: «ya importado», sin cambios", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/ventas/");
    for (let i = 0; i < 2; i++) {
      await page.locator("#sales-file").setInputFiles(csv(OK));
      if (i === 0) await page.getByRole("checkbox").check();
      else if (!(await page.getByRole("checkbox").isChecked())) await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: c.submit }).click();
      await expect(page.getByTestId("sales-upload-result")).toBeVisible();
    }
    await expect(page.getByTestId("sales-upload-result")).toContainText(c.duplicate);
    expect(mock.imports).toHaveLength(1);
  });

  test("meses a medias: pide confirmar y solo guarda al confirmar", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/ventas/");
    await page.locator("#sales-file").setInputFiles(csv(`month,destination_country,net_amount\n${YEAR}-01-10,DE,100\n${YEAR}-02-28,DE,20\n`));
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: c.submit }).click();
    await expect(page.getByTestId("sales-partial")).toBeVisible();
    expect(mock.commits).toEqual([]);
    await page.getByRole("button", { name: c.partialConfirm }).click();
    await expect(page.getByTestId("sales-upload-result")).toBeVisible();
    expect(mock.commits).toHaveLength(1);
  });

  test("un archivo que no es la plantilla muestra el error por código, sin citar su contenido, y no guarda", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/ventas/");
    await page.locator("#sales-file").setInputFiles(csv("name,email\nFAKEPII Ana,ana@fake.example\n"));
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: c.submit }).click();
    await expect(page.getByTestId("sales-upload-error")).toBeVisible();
    expect(await page.getByTestId("sales-upload-error").innerText()).not.toMatch(/FAKEPII|fake\.example/);
    expect(mock.commits).toEqual([]);
    expect(await page.locator("body").innerText()).not.toMatch(/FAKEPII|fake\.example/);
  });

  test("borrar una importación pide confirmar y arrastra sus filas", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/ventas/");
    await page.locator("#sales-file").setInputFiles(csv(OK));
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: c.submit }).click();
    await expect(page.getByTestId("sales-upload-result")).toBeVisible();
    await vis(page.locator("#importaciones").getByRole("button", { name: new RegExp(`^${salesCopy("en").imports.removeButton}`) })).first().click();
    await expect(vis(page.getByText(salesCopy("en").imports.removeAsk)).first()).toBeVisible();
    await vis(page.getByRole("button", { name: salesCopy("en").remove.confirm })).first().click();
    await expect(page.getByTestId("sales-notice")).toHaveText(salesCopy("en").page.importRemoved);
    expect(mock.imports).toEqual([]);
    expect(mock.sales).toEqual([]);
  });

  test("la importación rechaza una petición de otro origen aunque la sesión sea válida", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/ventas/");
    const r = await context.request.post(`${ORIGIN}/api/app/upload/ventas/?entity=${ENTITY_ID}`, { headers: { origin: "https://evil.example" }, multipart: { file: csv(OK), notice: "accepted" } });
    expect(r.status()).toBe(403);
    expect(mock.commits).toEqual([]);
  });
});

// ── Inicio enlaza a Ventas ─────────────────────────────────────────────────────────
test.describe("ventas (D7): Inicio", () => {
  test("el contador de Inicio enlaza a /app/ventas/ y el menú tiene la pestaña", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/");
    await expect(page.locator('[data-testid="threshold-card"] a[href^="/app/ventas"]').first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Sales" }).first()).toBeVisible();
  });
});

// ── Acabado visual y accesibilidad ─────────────────────────────────────────────────
const WIDTHS = [320, 390, 768, 1024, 1280, 1920] as const;
const populated = (): Parameters<typeof reset>[0] => ({
  sales: [
    manual(1, 1, "FR", 1_250_00),
    manual(2, 2, "DE", 480_50),
    manual(3, 2, "IT", 320_00),
    { ...manual(4, 3, "NL", 2_000_00), source: "csv_generic", import_id: uuid(900) },
    { ...manual(5, 3, "DE", 3_100_00), source: "csv_generic", import_id: uuid(900) },
    manual(6, null, "PL", 900_00, YEAR - 1),
  ],
  imports: [{ id: uuid(900), source: "csv_generic", periods: [`${YEAR}-03`, `${YEAR}-04`], rows_read: 124, rows_used: 118, status: "completed", created_at: `${YEAR}-04-18T10:00:00Z`, sha: "a".repeat(64) }],
});
for (const lang of ["en", "es"] as const) {
  test.describe(`ventas (D7): acabado visual en ${lang}`, () => {
    for (const width of WIDTHS) {
      test(`${width} px: sin desbordes, tarjetas de una fila a la misma altura, sin axe y con captura`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: "reduce" });
        await setup(context, populated(), lang);
        await gotoReady(page, "/app/ventas/");
        const o = await overflow(page);
        expect(o.sw, `${lang} @${width}`).toBeLessThanOrEqual(o.vw);
        // Las dos tarjetas de una misma fila (formulario e importación; contador y destinos) miden lo mismo cuando están una al lado de la otra.
        const pairs: Array<[string, string, number]> = [["#anadir", '[data-testid="sales-import-card"]', 1280], ["#umbral", "#destinos", 1024]];
        for (const [a, b, min] of pairs) {
          if (width < min) continue;
          const [ba, bb] = await Promise.all([page.locator(a).boundingBox(), page.locator(b).boundingBox()]);
          expect(ba && bb, `${a} / ${b}`).toBeTruthy();
          expect(Math.abs(ba!.height - bb!.height), `${lang} @${width} ${a} vs ${b}`).toBeLessThanOrEqual(1);
          expect(Math.abs(ba!.y - bb!.y), `${lang} @${width} ${a} vs ${b} alineadas`).toBeLessThanOrEqual(1);
        }
        const { default: AxeBuilder } = await import("@axe-core/playwright");
        const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`), `${lang} @${width}`).toEqual([]);
        await page.screenshot({ path: `docs/screenshots/d7/ventas-${lang}-${width}.png`, fullPage: true });
      });
    }
  });
}
