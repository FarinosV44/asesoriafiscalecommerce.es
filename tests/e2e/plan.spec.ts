import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { TERMS_VERSION } from "../../src/content/site";

/**
 * Plan y facturas (PLANUI): /app/plan/, /app/plan/cambiar/ y /app/suscripcion/ con sesión. Como app-shell.spec.ts, no hay Supabase real:
 * el spec levanta un Supabase simulado (GoTrue mínimo y PostgREST de `profiles`, `subscriptions`, `entities`, `entity_members`,
 * `documents`, `usage_counters` y el rpc `my_entitlements`). Tampoco hay Stripe: el servidor se arranca SIN clave, así que enviar una
 * acción (baja, reactivar) acaba en el error «no disponible», que también se comprueba.
 *
 * Dos modos, porque la puerta de lanzamiento (`billingEnabled()`) depende de código y de entorno:
 *   - por defecto (cobro CERRADO, lo que se despliega mientras falte alguna función de Control): sin botones de compra, sin «próximamente».
 *   - E2E_BILLING_OPEN=1: servidor compilado con todas las funciones de Control en `true` y arrancado con BILLING_ENABLED=true y una
 *     clave de Stripe falsa. Solo se enseñan y miden las pantallas; nada llega a Stripe.
 * Con E2E_BILLING_OPEN=1 el servidor se arranca además con NODE_OPTIONS=--require tests/e2e/helpers/stripe-redirect.cjs y
 * E2E_STRIPE_PORT=<puerto>: las llamadas del SDK de Stripe van a un Stripe SIMULADO de este spec (suscripción, Price anual, vista previa
 * de factura y configuración del portal), solo de lectura; así se ve `/app/plan/cambiar/` con su vista previa. Las acciones que
 * escriben en Stripe (baja, reactivar, cambio) se prueban con dobles en tests/unit.
 * Servidor: compilado con NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:<E2E_MOCK_PORT>; E2E_BASE_URL con su puerto.
 */
const OPEN = !!process.env.E2E_BILLING_OPEN;
const ORIGIN = (process.env.E2E_BASE_URL ?? "http://localhost:3431").replace(/[/]$/, "");
const PORT = Number(process.env.E2E_MOCK_PORT ?? 54431);
const STRIPE_PORT = Number(process.env.E2E_STRIPE_PORT ?? 54432);
const USER_ID = "00000000-0000-4000-8000-0000000000a1";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };

test.use({ locale: "en-US" });
test.describe.configure({ mode: "serial" });

interface Mock {
  user: Record<string, unknown>;
  profile: Record<string, unknown> | null;
  sub: Record<string, unknown> | null;
  entities: Array<Record<string, unknown>>;
  members: Array<Record<string, unknown>>;
  docs: Array<Record<string, unknown>>;
  usage: Array<Record<string, unknown>>;
  entitlements: Record<string, unknown>;
}

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
function jwt(): string {
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: USER_ID, aud: "authenticated", role: "authenticated", aal: "aal1", amr: [{ method: "password", timestamp: now - 10 }], session_id: "11111111-1111-4111-8111-111111111111", exp: now + 3600, iat: now })}.firma-de-prueba`;
}
const baseUser = () => ({ id: USER_ID, aud: "authenticated", role: "authenticated", email: "ana@acme.example", email_confirmed_at: "2025-01-01T00:00:00Z", phone: "", created_at: "2025-01-01T00:00:00Z", updated_at: "2025-01-01T00:00:00Z", last_sign_in_at: "2026-12-04T09:15:00Z", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, identities: [], is_anonymous: false, factors: [] });
const profile = () => ({ id: USER_ID, full_name: "Ana Pérez", company_name: "Acme Co.", country_of_establishment: "KR", vat_number: "KR1234567890", onboarding_step: "done", privacy_accepted_at: "2026-12-01T10:00:00Z", privacy_policy_version: "2026-12-03", terms_version: TERMS_VERSION, terms_accepted_at: "2026-12-05T10:00:00Z", business_declared_at: "2026-12-05T10:00:00Z" }); // LEGAL-2: aceptación vigente (TERMS_VERSION de src/content/site.ts)
/** Fin del periodo pagado: fijo en el futuro lejano para que las fechas de las pruebas no caduquen. */
const PERIOD_END = "2031-03-14T10:00:00Z";
const sub = (over: Record<string, unknown> = {}) => ({ plan: "control", status: "active", billing_interval: "month", current_period_end: PERIOD_END, cancel_at_period_end: false, stripe_customer_id: "cus_test_1", stripe_subscription_id: "sub_test_1", ...over });
const controlEntitlements = { plan: "control", source: "subscription", limits: { entities: 2, seats: 3, storageMb: 2048, importsPerMonth: 20, apiPrivate: false }, enforced: true, scopes: [] };
const freeEntitlements = { plan: "free", source: "free", limits: { entities: 1, seats: 1, storageMb: 100, importsPerMonth: 0, apiPrivate: false }, enforced: true, scopes: [] };

const mock: Mock = { user: baseUser(), profile: profile(), sub: null, entities: [], members: [], docs: [], usage: [], entitlements: freeEntitlements };

function reset(over: { sub?: Record<string, unknown> | null; entitlements?: Record<string, unknown> } = {}) {
  mock.user = baseUser();
  mock.profile = profile();
  mock.sub = over.sub ?? null;
  mock.entities = [{ id: "e1000000-0000-4000-8000-000000000001" }];
  mock.members = [{ user_id: USER_ID }];
  mock.docs = [{ size_bytes: 3 * 1024 * 1024 }, { size_bytes: 1024 * 1024 }];
  mock.usage = [{ value: 0 }];
  mock.entitlements = over.entitlements ?? (over.sub ? controlEntitlements : freeEntitlements);
}

const send = (res: ServerResponse, status: number, data?: unknown) => {
  res.writeHead(status, { ...CORS, "content-type": "application/json" });
  res.end(data === undefined ? undefined : JSON.stringify(data));
};
async function handle(req: IncomingMessage, res: ServerResponse) {
  const p = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`).pathname;
  if (req.method === "OPTIONS") return send(res, 204);
  if (p === "/auth/v1/user" && req.method === "GET") return req.headers.authorization?.startsWith("Bearer ") ? send(res, 200, mock.user) : send(res, 401, { code: 401, msg: "no autenticado" });
  if (p === "/auth/v1/logout") return send(res, 204);
  if (p === "/rest/v1/profiles" && req.method === "GET") return send(res, 200, mock.profile ? [mock.profile] : []);
  if (p === "/rest/v1/subscriptions" && req.method === "GET") return send(res, 200, mock.sub ? [mock.sub] : []);
  if (p === "/rest/v1/entities" && req.method === "GET") return send(res, 200, mock.entities);
  if (p === "/rest/v1/entity_members" && req.method === "GET") return send(res, 200, mock.members);
  if (p === "/rest/v1/documents" && req.method === "GET") return send(res, 200, mock.docs);
  if (p === "/rest/v1/usage_counters" && req.method === "GET") return send(res, 200, mock.usage);
  if (p === "/rest/v1/rpc/my_entitlements" && req.method === "POST") return send(res, 200, mock.entitlements);
  return send(res, 404, { msg: `sin simular: ${req.method} ${p}` });
}

const PERIOD_END_S = Math.floor(Date.parse(PERIOD_END) / 1000);
const stripePrice = (id: string, interval: "month" | "year") => ({ id, object: "price", active: true, unit_amount: interval === "month" ? 2900 : 29000, currency: "eur", tax_behavior: "exclusive", billing_scheme: "per_unit", transform_quantity: null, recurring: { interval, interval_count: 1, usage_type: "licensed" }, metadata: { ecc_plan: "control" } });
/** Stripe simulado: solo lectura (lo que necesita pintar /app/plan/cambiar/). */
function handleStripe(req: IncomingMessage, res: ServerResponse) {
  const p = new URL(req.url ?? "/", `http://127.0.0.1:${STRIPE_PORT}`).pathname;
  const s = mock.sub;
  const json = (status: number, data: unknown) => {
    res.writeHead(status, { "content-type": "application/json", "request-id": "req_e2e" });
    res.end(JSON.stringify(data));
  };
  if (req.method === "GET" && p === "/v1/subscriptions/sub_test_1" && s) {
    const interval = s.billing_interval === "year" ? "year" : "month";
    return json(200, { id: "sub_test_1", object: "subscription", customer: "cus_test_1", status: s.status, cancel_at_period_end: s.cancel_at_period_end, cancel_at: s.cancel_at_period_end ? PERIOD_END_S : null, metadata: {}, schedule: null, items: { object: "list", data: [{ id: "si_1", current_period_end: PERIOD_END_S, price: stripePrice(interval === "month" ? "price_ctrlmonth01" : "price_ctrlyear001", interval) }] } });
  }
  if (req.method === "GET" && p === "/v1/prices/price_ctrlyear001") return json(200, stripePrice("price_ctrlyear001", "year"));
  if (req.method === "POST" && p === "/v1/invoices/create_preview") {
    return json(200, { object: "invoice", total: 28000, total_excluding_tax: 23141, lines: { object: "list", data: [{ description: "Unused time on Control after 10 Dec 2026", amount: -1000 }, { description: "Remaining time on Control after 10 Dec 2026", amount: 24141 }, { description: "VAT (21%)", amount: 4859 }] } });
  }
  return json(404, { error: { type: "invalid_request_error", message: `sin simular: ${req.method} ${p}` } });
}

let server: Server;
let stripeServer: Server | null = null;
test.beforeAll(async () => {
  server = createServer((req, res) => void handle(req, res).catch(() => send(res, 500, { msg: "error del simulado" })));
  await new Promise<void>((ok, fail) => server.once("error", fail).listen(PORT, "127.0.0.1", ok));
  if (OPEN) {
    stripeServer = createServer(handleStripe);
    await new Promise<void>((ok, fail) => stripeServer!.once("error", fail).listen(STRIPE_PORT, "127.0.0.1", ok));
  }
});
test.afterAll(async () => {
  await new Promise<void>((ok) => server.close(() => ok()));
  if (stripeServer) await new Promise<void>((ok) => stripeServer!.close(() => ok()));
});

async function setup(context: BrowserContext, over: Parameters<typeof reset>[0] = {}, lang: "en" | "es" = "en") {
  reset(over);
  await context.clearCookies();
  const session = { access_token: jwt(), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "refresco", user: mock.user };
  await context.addCookies([
    { name: "sb-127-auth-token", value: `base64-${b64(session)}`, url: ORIGIN, httpOnly: false, sameSite: "Lax" },
    { name: "ecc_lang", value: lang, url: ORIGIN },
  ]);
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
async function gotoReady(page: Page, url: string) {
  const res = await page.goto(url);
  await page.waitForLoadState("networkidle");
  return res;
}
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"];
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
/** Con E2E_SHOTS=<carpeta> las pruebas por ancho guardan una captura de página completa (revisión visual). */
const SHOTS = process.env.E2E_SHOTS;
const shot = (page: Page, name: string) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }) : Promise.resolve(undefined));
const COMING_SOON = /pr[óo]ximamente|coming soon|cuando abramos|when we open|when the platform launches|launching soon/i;

// ── Sin sesión ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("sin sesión", () => {
  test("las tres rutas redirigen a /acceso/ con el destino", async ({ request }) => {
    for (const path of ["/app/plan/", "/app/plan/cambiar/", "/app/suscripcion/"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(307);
      const loc = new URL(res.headers().location!, ORIGIN);
      expect(loc.pathname).toBe("/acceso/");
      expect(loc.searchParams.get("next")).toBe(path);
    }
  });
});

// ── Cobro CERRADO: estado honesto, sin compra ────────────────────────────────────────────────────────────────────────────────
test.describe(OPEN ? "cobro abierto" : "cobro cerrado", () => {
  test.skip(OPEN, "este bloque es del modo con el cobro cerrado");

  test("cuenta gratuita: plan Gratis y uso, sin botones de compra ni «próximamente», con la pestaña activa y CSP limpia", async ({ page, context }) => {
    await setup(context);
    const csp = watchCsp(page);
    const res = await gotoReady(page, "/app/plan/");
    expect(res?.status()).toBe(200);
    expect(res?.headers()["x-robots-tag"]).toMatch(/noindex/);
    await expect(page.locator("h1")).toHaveText("Plan and invoices");
    await expect(page.getByTestId("plan-name")).toHaveText("Free");
    await expect(page.getByTestId("plan-features")).toContainText("Compliance check");
    // Nada que comprar ni gestionar: ni Checkout, ni portal, ni cambio de periodo, ni baja.
    for (const id of ["checkout-control", "open-portal", "change-to-yearly", "cancel-subscription-open", "reactivate"]) await expect(page.getByTestId(id), id).toHaveCount(0);
    await expect(page.locator("#planes")).toHaveCount(0);
    await expect(page.getByTestId("compare-plans")).toHaveAttribute("href", "/en/plans/");
    // Sin «próximamente» ni promesas de apertura en toda la página.
    expect(await page.locator("main").innerText()).not.toMatch(COMING_SOON);
    // Uso: cuentas, sin topes aplicados (el cobro cerrado no aplica límites): sin barra de progreso.
    const meters = page.getByTestId("usage-meters");
    await expect(meters.locator('[data-meter="entities"]')).toContainText("1");
    await expect(meters.locator('[data-meter="storage"]')).toContainText("4 MB");
    await expect(meters.getByRole("progressbar")).toHaveCount(0);
    // Sin repetir «no limit applied» en cada fila: una sola nota bajo la lista.
    await expect(meters).not.toContainText("no limit");
    await expect(page.getByTestId("usage-no-limit-note")).toHaveText("No limits are applied to your account today.");
    const nav = page.getByRole("navigation", { name: "Private area" });
    await expect(nav.getByRole("link", { name: "Plan and invoices" })).toHaveAttribute("aria-current", "page");
    expect(csp).toEqual([]);
  });

  test("suscriptora de Control: plan, renovación, baja discreta; sin compra; la baja pide motivo y enseña la fecha exacta y alternativas", async ({ page, context }) => {
    await setup(context, { sub: sub() });
    const csp = watchCsp(page);
    await gotoReady(page, "/app/plan/");
    await expect(page.getByTestId("plan-name")).toHaveText("Control");
    await expect(page.getByTestId("plan-price")).toContainText("€29 a month");
    await expect(page.getByTestId("plan-period")).toHaveText("Renews on 14 March 2031.");
    await expect(page.getByTestId("checkout-control")).toHaveCount(0);

    // La baja es un enlace discreto, no el botón principal: sin forma de botón y debajo de las tarjetas.
    const open = page.getByTestId("cancel-subscription-open");
    await expect(open).toBeVisible();
    await expect(open).toHaveText("Cancel subscription");
    expect(await open.evaluate((el) => getComputedStyle(el).textDecorationLine)).toBe("underline");
    expect(await open.evaluate((el) => getComputedStyle(el).backgroundColor)).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    const cardBottom = (await page.getByTestId("plan-card").boundingBox())!;
    expect((await open.boundingBox())!.y).toBeGreaterThan(cardBottom.y + cardBottom.height);

    await open.click();
    const flow = page.getByTestId("cancel-subscription-flow");
    await expect(flow.getByRole("heading", { name: "Cancel subscription" })).toBeFocused();
    // Motivo obligatorio: sin él no avanza y lo dice.
    await page.getByTestId("cancel-flow-next").click();
    await expect(page.getByTestId("cancel-reason-required")).toHaveText("Choose a reason to continue.");
    await expect(page.getByTestId("cancel-flow-confirm")).toHaveCount(0);
    // Con motivo y comentario opcional, avanza al paso final.
    await page.getByTestId("cancel-reason-too_expensive").check();
    await page.getByTestId("cancel-comment").fill("I sell too little");
    await page.getByTestId("cancel-flow-next").click();
    await expect(page.getByTestId("cancel-access-until")).toHaveText("Your plan stays active until 14 March 2031.");
    await expect(page.getByTestId("cancel-flow-warning")).toContainText("cancelled at the end of the period you have already paid for");
    await expect(page.getByTestId("cancel-alt-free")).toBeVisible();
    // «Quedarte en Gratis» no lleva a la página pública de planes (no mantiene Gratis): vuelve al plan de la cuenta.
    await expect(page.getByTestId("cancel-alt-free")).toHaveAttribute("href", "/app/plan/");
    expect((await page.getByTestId("cancel-alt-free").boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByTestId("cancel-alt-help")).toHaveCount(0);
    // El formulario lleva un nonce por pintado (entra en la clave de idempotencia de Stripe).
    expect(await page.locator('form input[name="nonce"]').inputValue()).toMatch(/^[a-f0-9]{32}$/);
    // Atrás conserva el motivo; otro motivo cambia la alternativa (ayuda para fallos o carencias).
    await page.getByTestId("cancel-flow-back").click();
    await expect(page.getByTestId("cancel-reason-too_expensive")).toBeChecked();
    await expect(page.getByTestId("cancel-comment")).toHaveValue("I sell too little");
    await page.getByTestId("cancel-reason-technical").check();
    await page.getByTestId("cancel-flow-next").click();
    await expect(page.getByTestId("cancel-alt-help")).toHaveAttribute("href", /^mailto:.+\?subject=/);
    await expect(page.getByTestId("cancel-alt-free")).toHaveCount(0);
    // «Mantener mi plan» cierra el flujo y devuelve el foco al enlace que lo abrió.
    await page.getByTestId("cancel-flow-keep-2").click();
    await expect(flow).toHaveCount(0);
    await expect(page.getByTestId("cancel-subscription-open")).toBeFocused();
    expect(csp).toEqual([]);
  });

  test("?error=__proto__ y ?error=constructor no rompen la página (solo se leen claves propias)", async ({ page, context }) => {
    await setup(context, { sub: sub() });
    for (const key of ["__proto__", "constructor", "toString"]) {
      const res = await gotoReady(page, `/app/plan/?error=${key}`);
      expect(res?.status(), key).toBe(200);
      await expect(page.getByTestId("plan-name"), key).toHaveText("Control");
      await expect(page.getByText("Something went wrong")).toHaveCount(0);
    }
  });

  test("los avisos ?r= solo se enseñan si el estado guardado los respalda (una URL tocada no promete nada)", async ({ page, context }) => {
    await setup(context, { sub: sub() });
    await gotoReady(page, "/app/plan/?r=cancelled");
    await expect(page.getByTestId("plan-result-cancelled")).toHaveCount(0);
    await gotoReady(page, "/app/plan/?r=changed");
    await expect(page.getByTestId("plan-result-changed")).toHaveCount(0);
    await setup(context, { sub: sub({ cancel_at_period_end: true }) });
    await gotoReady(page, "/app/plan/?r=reactivated");
    await expect(page.getByTestId("plan-result-reactivated")).toHaveCount(0);
  });

  test("R5: sin suscripción viva ningún aviso ?r= se enseña (reactivated, changed ni cambio por confirmar)", async ({ page, context }) => {
    await setup(context, { sub: null });
    for (const q of ["r=reactivated", "r=changed", "r=changed&sync=late", "r=cancelled"]) {
      await gotoReady(page, `/app/plan/?${q}`);
      for (const id of ["plan-result-reactivated", "plan-result-changed", "plan-result-pending", "plan-result-cancelled"]) await expect(page.getByTestId(id), `${q} ${id}`).toHaveCount(0);
    }
  });

  test("R5: con suscripción viva, el cambio por confirmar enseña un aviso neutro (no dice que se cobró)", async ({ page, context }) => {
    await setup(context, { sub: sub() });
    await gotoReady(page, "/app/plan/?r=changed&sync=late");
    const pending = page.getByTestId("plan-result-pending");
    await expect(pending).toBeVisible();
    await expect(pending).toContainText("still confirming");
    await expect(pending).not.toContainText(/charged|cobrado/i);
    await expect(page.getByTestId("plan-result-changed")).toHaveCount(0);
  });

  test("R3: un fin fijado por el equipo más allá del periodo se enseña con su fecha real y no se ofrece Reactivar", async ({ page, context }) => {
    await setup(context, { sub: sub({ cancel_at_period_end: false, cancel_at: "2031-06-14T00:00:00Z" }) });
    await gotoReady(page, "/app/plan/");
    await expect(page.getByTestId("plan-scheduled-end")).toContainText("14 June 2031");
    await expect(page.getByTestId("reactivate")).toHaveCount(0);
  });

  test("la baja en 375 px: «Back» centrado y los botones apilados con el mismo ancho", async ({ page, context }) => {
    await setup(context, { sub: sub() });
    await page.setViewportSize({ width: 375, height: 900 });
    await gotoReady(page, "/app/plan/");
    await page.getByTestId("cancel-subscription-open").click();
    await page.getByTestId("cancel-reason-too_expensive").check();
    await page.getByTestId("cancel-flow-next").click();
    const [confirm, back, keep] = await Promise.all(["cancel-flow-confirm", "cancel-flow-back", "cancel-flow-keep-2"].map((id) => page.getByTestId(id).boundingBox()));
    const flow = (await page.getByTestId("cancel-subscription-flow").boundingBox())!;
    for (const b of [confirm!, back!, keep!]) expect(b.height).toBeGreaterThanOrEqual(44);
    expect(Math.abs(confirm!.width - keep!.width)).toBeLessThanOrEqual(1);
    // «Back» (enlace) ocupa todo el ancho y su texto va centrado, como los botones.
    const align = await page.getByTestId("cancel-flow-back").evaluate((el) => getComputedStyle(el).justifyContent);
    expect(align).toBe("center");
    expect(back!.x + back!.width).toBeLessThanOrEqual(flow.x + flow.width + 1);
  });

  test("el flujo de baja se maneja solo con el teclado", async ({ page, context }) => {
    await setup(context, { sub: sub() });
    await gotoReady(page, "/app/plan/");
    await page.getByTestId("cancel-subscription-open").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Cancel subscription" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("cancel-reason-too_expensive")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByTestId("cancel-reason-low_volume")).toBeChecked();
    await page.keyboard.press("Space");
    // Enter en un radio envía el formulario del paso: avanza.
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("cancel-access-until")).toBeVisible();
    await expect(page.getByTestId("cancel-flow-confirm")).toBeVisible();
  });

  test("enviar la baja sin Stripe configurado no rompe: vuelve al plan con un error claro y no cambia nada", async ({ page, context }) => {
    await setup(context, { sub: sub() });
    await gotoReady(page, "/app/plan/");
    await page.getByTestId("cancel-subscription-open").click();
    await page.getByTestId("cancel-reason-other").check();
    await page.getByTestId("cancel-flow-next").click();
    await page.getByTestId("cancel-flow-confirm").click();
    await page.waitForURL("**/app/plan/?error=unavailable");
    await expect(page.getByRole("alert").filter({ hasText: "not available" })).toBeVisible();
    await expect(page.getByTestId("plan-name")).toHaveText("Control");
    await expect(page.getByTestId("cancel-subscription-open")).toBeVisible();
  });

  test("V1: el botón de confirmar la baja, pendiente, conserva su estado deshabilitado (texto y aro apagados, no los del botón activo)", async ({ page, context }) => {
    await setup(context, { sub: sub() });
    await gotoReady(page, "/app/plan/");
    await page.getByTestId("cancel-subscription-open").click();
    await page.getByTestId("cancel-reason-other").check();
    await page.getByTestId("cancel-flow-next").click();
    const confirm = page.getByTestId("cancel-flow-confirm");
    await expect(confirm).toBeEnabled();
    const colours = () => confirm.evaluate((el) => { const cs = getComputedStyle(el); return { color: cs.color, ring: cs.boxShadow, cursor: cs.cursor }; });
    const active = await colours();
    // La acción de servidor tarda: el botón queda pendiente (deshabilitado) mientras se espera la respuesta.
    await page.route("**/app/plan/**", async (route) => {
      if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 4000));
      await route.continue();
    });
    await confirm.click();
    await expect(confirm).toBeDisabled();
    // L3 (ronda final de TEAM-UI): con la baja pendiente tampoco se puede volver atrás ni cerrar el flujo.
    await expect(page.getByTestId("cancel-flow-back")).toBeDisabled();
    await expect(page.getByTestId("cancel-flow-keep-2")).toBeDisabled();
    // El color y el aro pasan por una transición de 200 ms: se espera a que terminen.
    await expect.poll(async () => (await colours()).ring, { message: "el aro pendiente es el del 30 % y no el del activo (60 %)" }).toMatch(/ 0\.3\) 0px 0px 0px 1px inset/);
    const pending = await colours();
    expect(pending.ring).not.toBe(active.ring);
    expect(pending.cursor).toBe("not-allowed");
    expect(pending.color, "el texto pendiente no es el del activo").not.toBe(active.color);
    await shot(page, "boton-danger-pendiente");
    await page.unroute("**/app/plan/**");
  });

  test("baja programada: «Ending», fecha de fin, Reactivar como acción principal y sin enlace de baja", async ({ page, context }) => {
    await setup(context, { sub: sub({ cancel_at_period_end: true }) });
    await gotoReady(page, "/app/plan/?r=cancelled");
    await expect(page.getByTestId("plan-name")).toHaveText("Control");
    await expect(page.locator("main")).toContainText("Ending");
    await expect(page.getByTestId("plan-period")).toContainText("Your plan stays active until 14 March 2031, then moves to Free.");
    await expect(page.getByTestId("reactivate")).toBeVisible();
    await expect(page.getByTestId("cancel-subscription-open")).toHaveCount(0);
    await expect(page.getByTestId("plan-result-cancelled")).toContainText("stays active until 14 March 2031");
    await page.getByTestId("reactivate").click();
    await page.waitForURL("**/app/plan/?error=unavailable");
  });

  test("impagada: se avisa, y se puede dar de baja igualmente (la baja está siempre disponible)", async ({ page, context }) => {
    await setup(context, { sub: sub({ status: "past_due" }) });
    await gotoReady(page, "/app/plan/");
    await expect(page.locator("main")).toContainText("Payment failed");
    await expect(page.getByTestId("plan-name")).toHaveText("Control");
    await expect(page.getByTestId("cancel-subscription-open")).toBeVisible();
  });

  test("/app/suscripcion/: sin parámetros lleva al plan; de vuelta de Checkout solo lee (confirmando / cancelado) y del portal avisa", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/suscripcion/");
    expect(new URL(page.url()).pathname).toBe("/app/plan/");
    await gotoReady(page, "/app/suscripcion/?pago=ok");
    await expect(page.getByTestId("return-confirming")).toContainText("we are confirming your payment");
    await expect(page.getByTestId("return-plan-name")).toHaveText("Free");
    await expect(page.getByTestId("return-check-again")).toHaveAttribute("href", "/app/suscripcion/?pago=ok");
    await expect(page.getByRole("navigation", { name: "Private area" }).getByRole("link", { name: "Plan and invoices" })).toHaveAttribute("aria-current", "page");
    await gotoReady(page, "/app/suscripcion/?pago=cancelado");
    await expect(page.getByTestId("return-cancelled")).toContainText("Nothing was charged");
    await gotoReady(page, "/app/suscripcion/?portal=1");
    await expect(page.getByTestId("return-portal")).toContainText("Back from the payment portal");
    // El webhook ya llegó: «plan activo».
    await setup(context, { sub: sub() });
    await gotoReady(page, "/app/suscripcion/?pago=ok");
    await expect(page.getByTestId("return-activated")).toContainText("your plan is active");
    await expect(page.getByTestId("return-plan-name")).toHaveText("Control");
    await expect(page.getByTestId("return-check-again")).toHaveCount(0);
    await page.getByTestId("return-to-plan").click();
    await expect(page).toHaveURL(/\/app\/plan\/$/);
  });

  test("/app/plan/cambiar/ con el cobro cerrado no enseña nada que cambiar: vuelve al plan", async ({ page, context }) => {
    await setup(context, { sub: sub() });
    await gotoReady(page, "/app/plan/cambiar/");
    expect(new URL(page.url()).pathname).toBe("/app/plan/");
  });

  test("en español: textos, fechas largas y la baja con los mismos pasos", async ({ page, context }) => {
    await setup(context, { sub: sub() }, "es");
    await gotoReady(page, "/app/plan/");
    await expect(page.locator("h1")).toHaveText("Plan y facturas");
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await expect(page.getByTestId("plan-period")).toHaveText("Se renueva el 14 de marzo de 2031.");
    await expect(page.getByTestId("plan-price")).toContainText("29 € al mes");
    await page.getByTestId("cancel-subscription-open").click();
    await page.getByTestId("cancel-flow-next").click();
    await expect(page.getByTestId("cancel-reason-required")).toHaveText("Elige un motivo para continuar.");
    await page.getByTestId("cancel-reason-missing_feature").check();
    await page.getByTestId("cancel-flow-next").click();
    await expect(page.getByTestId("cancel-access-until")).toHaveText("Tu plan sigue activo hasta el 14 de marzo de 2031.");
    await expect(page.getByTestId("cancel-alt-help")).toBeVisible();
    expect(await page.locator("main").innerText()).not.toMatch(COMING_SOON);
  });

  for (const [name, over] of [
    ["gratuita", {}],
    ["Control", { sub: sub() }],
    ["baja programada", { sub: sub({ cancel_at_period_end: true }) }],
  ] as const) {
    for (const width of [320, 375, 390, 768, 1024, 1280, 1920]) {
      test(`cuenta ${name} a ${width} px: nada se desborda y las tarjetas de una fila tienen la misma altura`, async ({ page, context }) => {
        await setup(context, over);
        await page.setViewportSize({ width, height: 900 });
        await gotoReady(page, "/app/plan/");
        await shot(page, `closed-${name.replace(/ /g, "-")}-${width}`);
        expect(await noOverflow(page)).toBe(true);
        if (width >= 1024) {
          const [a, b] = await Promise.all([page.getByTestId("plan-card").boundingBox(), page.locator("#uso").boundingBox()]);
          expect(Math.abs(a!.y - b!.y), "misma fila").toBeLessThanOrEqual(1);
          expect(Math.abs(a!.height - b!.height), "misma altura").toBeLessThanOrEqual(1);
        }
        // Todo lo pulsable mide al menos 44 px de alto.
        const small = await page.evaluate(() =>
          [...document.querySelectorAll("main a[href], main button, main input:not([type=hidden])")]
            .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 44 && !(e as HTMLInputElement).type?.match(/radio|checkbox/)); })
            .map((e) => `${e.tagName} ${e.textContent?.trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}`),
        );
        expect(small).toEqual([]);
      });
    }
  }

  for (const width of [390, 1280]) {
    test(`axe: cero violaciones a ${width} px en el plan (gratuita, Control y el flujo de baja abierto) y en la vuelta de Stripe`, async ({ page, context }) => {
      const { default: AxeBuilder } = await import("@axe-core/playwright");
      await page.setViewportSize({ width, height: 900 });
      const check = async (label: string) => {
        const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
        expect(r.violations.map((v) => `${label} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), label).toEqual([]);
      };
      await setup(context);
      await gotoReady(page, "/app/plan/");
      await check("gratuita");
      await setup(context, { sub: sub() });
      await gotoReady(page, "/app/plan/");
      await check("Control");
      await page.getByTestId("cancel-subscription-open").click();
      await check("baja: motivo");
      await page.getByTestId("cancel-flow-next").click();
      await check("baja: sin motivo");
      await page.getByTestId("cancel-reason-too_expensive").check();
      await page.getByTestId("cancel-flow-next").click();
      await check("baja: confirmar");
      await setup(context, { sub: sub({ cancel_at_period_end: true }) });
      await gotoReady(page, "/app/plan/");
      await check("baja programada");
      await gotoReady(page, "/app/suscripcion/?pago=ok");
      await check("vuelta");
    });
  }
});

// ── Cobro ABIERTO (servidor compilado con las funciones de Control construidas) ───────────────────────────────────────────────
test.describe("con el cobro abierto", () => {
  test.skip(!OPEN, "requiere E2E_BILLING_OPEN=1 y un servidor con el cobro abierto");

  test("cuenta gratuita: tarjetas Gratis y Control con su acción alineada abajo, periodo mensual/anual y compra por Stripe", async ({ page, context }) => {
    await setup(context);
    await page.setViewportSize({ width: 1280, height: 900 });
    const csp = watchCsp(page);
    await gotoReady(page, "/app/plan/");
    await expect(page.getByTestId("plan-name")).toHaveText("Free");
    await expect(page.getByTestId("current-free")).toHaveText("Your current plan");
    const form = page.getByTestId("available-plan-control");
    await expect(form.getByRole("radio", { name: /Monthly: €29 \+ VAT/ })).toBeChecked();
    await expect(form.getByRole("radio", { name: /Yearly: €290 \+ VAT/ })).toBeVisible();
    await expect(form.getByText(/saves €58/i)).toBeVisible();
    // Las dos opciones de periodo miden lo mismo.
    const [m, y] = await Promise.all(["month", "year"].map((v) => form.locator(`label:has(input[value="${v}"])`).boundingBox()));
    expect(Math.abs(m!.height - y!.height), "misma altura").toBeLessThanOrEqual(1);
    await expect(page.getByTestId("checkout-control")).toHaveText("Subscribe to Control");
    // Los dos planes: misma fila, misma altura, y el pie (acción / estado) acaba a la misma altura.
    const cards = await Promise.all(["free", "control"].map((id) => page.getByTestId(`available-plan-${id}`).boundingBox()));
    expect(Math.abs(cards[0]!.y - cards[1]!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(cards[0]!.height - cards[1]!.height)).toBeLessThanOrEqual(1);
    // Con IVA a la vista antes de pagar y sin urgencia.
    expect(await page.locator("main").innerText()).not.toMatch(COMING_SOON);
    // Uso con topes del plan (Gratis: 1 empresa, 1 usuario, 100 MB, 0 importaciones).
    await expect(page.locator('[data-meter="entities"]')).toContainText("1 of 1");
    await expect(page.locator('[data-meter="entities"]').getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    // Tope 0: «Not included in Free», no «0 of 0» ni barra. Al tope exacto: aviso, no peligro; relleno normal neutro.
    await expect(page.locator('[data-meter="imports"]')).toContainText("Not included in Free");
    await expect(page.locator('[data-meter="imports"]')).not.toContainText("0 of 0");
    await expect(page.locator('[data-meter="imports"]').getByRole("progressbar")).toHaveCount(0);
    expect(await page.locator('[data-meter="entities"] [role=progressbar] > div').evaluate((el) => el.className)).toContain("bg-warning-700");
    expect(await page.locator('[data-meter="storage"] [role=progressbar] > div').evaluate((el) => el.className)).toContain("bg-ink-700");
    expect(csp).toEqual([]);
  });

  test("Control mensual: portal de pagos, cambio a anual y la baja discreta; sin formulario de compra", async ({ page, context }) => {
    await setup(context, { sub: sub() });
    await gotoReady(page, "/app/plan/");
    await expect(page.getByTestId("plan-name")).toHaveText("Control");
    await expect(page.getByTestId("open-portal")).toHaveText("Payment method and invoices");
    await expect(page.getByTestId("change-to-yearly")).toHaveAttribute("href", "/app/plan/cambiar/");
    // Los botones de «Your plan» miden lo mismo (ancho mínimo común en pantallas anchas).
    const widths = await Promise.all(["change-to-yearly", "open-portal"].map(async (id) => (await page.getByTestId(id).boundingBox())!.width));
    expect(Math.abs(widths[0]! - widths[1]!)).toBeLessThanOrEqual(1);
    expect(widths[0]).toBeGreaterThanOrEqual(272);
    await expect(page.getByTestId("checkout-control")).toHaveCount(0);
    await expect(page.getByTestId("current-control")).toHaveText("Your current plan");
    await expect(page.getByTestId("cancel-subscription-open")).toBeVisible();
    await expect(page.locator('[data-meter="entities"]')).toContainText("1 of 2");
  });

  test("Control anual no ofrece cambiar a anual; con baja programada no ofrece cambios y sí reactivar", async ({ page, context }) => {
    await setup(context, { sub: sub({ billing_interval: "year" }) });
    await gotoReady(page, "/app/plan/");
    await expect(page.getByTestId("plan-price")).toContainText("€290 a year");
    await expect(page.getByTestId("change-to-yearly")).toHaveCount(0);
    await setup(context, { sub: sub({ cancel_at_period_end: true }) });
    await gotoReady(page, "/app/plan/");
    await expect(page.getByTestId("change-to-yearly")).toHaveCount(0);
    await expect(page.getByTestId("reactivate")).toBeVisible();
    await expect(page.getByTestId("open-portal")).toBeVisible();
  });

  test("/app/plan/cambiar/: vista previa con lo que se cobra hoy y la renovación anual, en un ancho acotado", async ({ page, context }) => {
    await setup(context, { sub: sub() });
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoReady(page, "/app/plan/cambiar/");
    await expect(page.getByTestId("plan-change-summary")).toBeVisible();
    await expect(page.getByTestId("plan-change-due")).toContainText("280");
    await expect(page.getByTestId("plan-change-then")).toContainText("290");
    await expect(page.getByTestId("plan-change-confirm")).toBeVisible();
    expect((await page.getByTestId("plan-change-summary").boundingBox())!.width).toBeLessThanOrEqual(672 + 1);
    expect(await noOverflow(page)).toBe(true);
  });

  test("/app/plan/cambiar/ con Control anual o con la baja programada no ofrece el cambio", async ({ page, context }) => {
    await setup(context, { sub: sub({ billing_interval: "year" }) });
    await gotoReady(page, "/app/plan/cambiar/");
    await expect(page.getByTestId("plan-change-problem")).toBeVisible();
    await expect(page.getByTestId("plan-change-confirm")).toHaveCount(0);
    await setup(context, { sub: sub({ cancel_at_period_end: true }) });
    await gotoReady(page, "/app/plan/cambiar/");
    await expect(page.getByTestId("plan-change-problem")).toBeVisible();
  });

  test("/app/plan/cambiar/ no se rompe con ?error=__proto__", async ({ page, context }) => {
    await setup(context, { sub: sub() });
    const res = await gotoReady(page, "/app/plan/cambiar/?error=__proto__");
    expect(res?.status()).toBe(200);
    await expect(page.getByTestId("plan-change-summary")).toBeVisible();
  });

  for (const [name, over] of [
    ["gratuita", {}],
    ["Control", { sub: sub() }],
  ] as const) {
    for (const width of [320, 375, 768, 1024, 1280, 1920]) {
      test(`abierto, cuenta ${name} a ${width} px: nada se desborda, tarjetas de la misma altura y acciones alineadas`, async ({ page, context }) => {
        await setup(context, over);
        await page.setViewportSize({ width, height: 900 });
        await gotoReady(page, "/app/plan/");
        await shot(page, `open-${name}-${width}`);
        expect(await noOverflow(page)).toBe(true);
        const rows = await page.evaluate(() => {
          const groups = [["plan-card", "uso"], ["available-plan-free", "available-plan-control"]];
          return groups.map((ids) => ids.map((id) => {
            const el = (document.querySelector(`[data-testid="${id}"]`) ?? document.getElementById(id))!;
            const r = el.getBoundingClientRect();
            const last = [...el.querySelectorAll("a,button,p")].filter((x) => x.getBoundingClientRect().height > 0).at(-1)!.getBoundingClientRect();
            return { id, top: Math.round(r.top + scrollY), h: r.height, bottom: r.bottom, lastBottom: last.bottom };
          }));
        });
        for (const row of rows) {
          if (row.some((c) => c.id === "plan-card" || c.id === "uso") && width < 1024) continue;
          if (row.some((c) => c.id.startsWith("available-plan")) && width < 640) continue;
          expect(Math.abs(row[0]!.top - row[1]!.top), row.map((c) => c.id).join("+")).toBeLessThanOrEqual(1);
          expect(Math.abs(row[0]!.h - row[1]!.h), `${row.map((c) => c.id).join("+")} altura`).toBeLessThanOrEqual(1);
        }
      });
    }
  }

  for (const width of [390, 1280]) {
    test(`axe abierto: cero violaciones a ${width} px (gratuita y Control)`, async ({ page, context }) => {
      const { default: AxeBuilder } = await import("@axe-core/playwright");
      await page.setViewportSize({ width, height: 900 });
      for (const over of [{}, { sub: sub() }]) {
        await setup(context, over);
        await gotoReady(page, "/app/plan/");
        const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
      }
    });
  }
});

// ── Capturas de revisión visual (solo con E2E_SHOTS=<carpeta>; no afirman nada) ──────────────────────────────────────────────
test.describe("capturas", () => {
  test.skip(!SHOTS || !OPEN, "requiere E2E_SHOTS y E2E_BILLING_OPEN=1");
  for (const lang of ["en", "es"] as const) {
    for (const width of [320, 375, 768, 1024, 1280, 1920]) {
      test(`${lang} ${width} px`, async ({ page, context }) => {
        test.setTimeout(120_000);
        await page.setViewportSize({ width, height: 900 });
        const at = (name: string) => shot(page, `${lang}-${width}-${name}`);
        await setup(context, {}, lang);
        await gotoReady(page, "/app/plan/");
        await at("plan-gratis");
        await setup(context, { sub: sub() }, lang);
        await gotoReady(page, "/app/plan/");
        await at("plan-control");
        await page.getByTestId("cancel-subscription-open").click();
        await at("baja-1-motivo");
        await page.getByTestId("cancel-flow-next").click();
        await at("baja-2-sin-motivo");
        await page.getByTestId("cancel-reason-too_expensive").check();
        await page.getByTestId("cancel-comment").fill("x");
        await page.getByTestId("cancel-flow-next").click();
        await at("baja-3-confirmar");
        await page.getByTestId("cancel-flow-back").click();
        await page.getByTestId("cancel-reason-technical").check();
        await page.getByTestId("cancel-flow-next").click();
        await at("baja-4-ayuda");
        await setup(context, { sub: sub({ cancel_at_period_end: true }) }, lang);
        await gotoReady(page, "/app/plan/?r=cancelled");
        await at("plan-baja-programada");
        await setup(context, { sub: sub() }, lang);
        await gotoReady(page, "/app/plan/cambiar/");
        await at("cambiar");
        await gotoReady(page, "/app/suscripcion/?pago=ok");
        await at("suscripcion-ok");
        await setup(context, {}, lang);
        await gotoReady(page, "/app/suscripcion/?pago=ok");
        await at("suscripcion-confirmando");
        await gotoReady(page, "/app/suscripcion/?pago=cancelado");
        await at("suscripcion-cancelado");
      });
    }
  }
});
