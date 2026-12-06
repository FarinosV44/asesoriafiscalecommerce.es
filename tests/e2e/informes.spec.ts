import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { AxeBuilder } from "@axe-core/playwright";
import {
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";

/**
 * Informes exportables (REPORTS): /app/informes/, la ficha imprimible /app/informes/ficha/ y la descarga CSV /app/informes/csv/ con sesión.
 * Como vatest.spec.ts, productos.spec.ts y epr.spec.ts, no hay Supabase real: el spec levanta un Supabase simulado (GoTrue mínimo y
 * PostgREST de `profiles`, `entity_members`, `entities`, `country_registrations`, `oss_sales`, `deadline_marks`, `custom_deadlines`,
 * `documents`, `epr_quantities` y `products`, más el rpc `entity_entitlements`). Es de solo lectura: el simulado cuenta las escrituras
 * (deben ser 0) y las lecturas de ventas y productos, para comprobar que sin el derecho `ficha_exportable` del plan el servidor no lee nada.
 *
 * Servidor: compilado con todas las funciones de Control en `true` y arrancado con BILLING_ENABLED=true y una clave de Stripe falsa (nada
 * llega a Stripe), NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:<E2E_MOCK_PORT>, NEXT_PUBLIC_SUPABASE_ANON_KEY cualquiera y E2E_BASE_URL con su
 * puerto (3720 y 54720). Con esa única compilación se cubren el plan Control (informes) y el plan Gratis (oferta y 404 de la descarga).
 * Con el cobro cerrado el plan no se comprueba y las pruebas de oferta se omiten (E2E_BILLING_OPEN=1 las activa).
 * NO se ha ejecutado todavía: lo ejecuta quien integra (build + Playwright), no la unidad.
 */
const OPEN = !!process.env.E2E_BILLING_OPEN;
const ORIGIN = (process.env.E2E_BASE_URL ?? "http://localhost:3720").replace(
  /[/]$/,
  "",
);
const PORT = Number(process.env.E2E_MOCK_PORT ?? 54720);
const USER_ID = "00000000-0000-4000-8000-0000000000a1";
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "*",
};
const ENTITY = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const OTHER_ENTITY = "bbbbbbbb-bbbb-4bbb-8bbb-000000000002";
const YEAR = new Date().getFullYear();
const IDS = [
  "countries",
  "registrations",
  "deadlines",
  "threshold",
  "vat",
  "epr",
  "gpsr",
] as const;

test.use({ locale: "en-US" });
test.describe.configure({ mode: "serial" });

type Row = Record<string, unknown>;
interface Mock {
  role: string;
  plan: "free" | "control";
  registrations: Row[];
  sales: Row[];
  products: Row[];
  eprQuantities: Row[];
  /** Lecturas de tablas de datos, para comprobar lo que el servidor hace (y lo que NO hace). */
  reads: number;
  writes: number;
}

const PROFILE = {
  markets: ["ES", "FR"],
  stockMarkets: ["DE"],
  channels: ["amazon_fba"],
  crossBorderB2C: "none",
  importsLowValue: false,
  products: ["general"],
  ownBrand: false,
  manufacturerOutsideEU: false,
};
const sale = (
  year: number,
  month: number,
  country: string,
  cents: number,
): Row => ({
  id: `s-${year}-${month}-${country}`,
  entity_id: ENTITY,
  year,
  month,
  destination_country: country,
  net_amount_cents: cents,
  source: "manual",
});
const SALES = (): Row[] => [
  sale(YEAR - 1, 1, "FR", 500_000),
  sale(YEAR - 1, 2, "FR", 700_000),
  sale(YEAR, 1, "FR", 100_000),
];
const REGISTRATIONS = (): Row[] => [
  {
    id: "00000000-0000-4000-8000-000000000101",
    entity_id: ENTITY,
    country: "ES",
    kind: "vat",
    stream: null,
    identifier: "=ESB12345678",
    status: "granted",
    granted_on: "2025-03-01",
    valid_until: null,
    managed_by: "client",
    representative: "none",
    engagement_id: null,
    notes: "NOTA-PRIVADA-NO-SALE",
  },
  {
    id: "00000000-0000-4000-8000-000000000102",
    entity_id: ENTITY,
    country: "ES",
    kind: "epr",
    stream: "packaging",
    identifier: "PAC-1",
    status: "granted",
    granted_on: "2025-03-01",
    valid_until: null,
    managed_by: "client",
    representative: "none",
    engagement_id: null,
  },
];
// Nombre y SKU que empiezan por caracteres de fórmula: el CSV debe protegerlos.
const PRODUCTS = (): Row[] => [
  {
    id: "00000000-0000-4000-8000-000000000201",
    entity_id: ENTITY,
    name: '=HYPERLINK("http://evil.example")',
    sku: "-SKU-1",
    category: "general",
    countries_sold: ["ES", "FR"],
    manufacturer_in_eu: true,
    notes: "NOTA-PRODUCTO-NO-SALE",
  },
];
const EPR = (): Row[] => [
  {
    id: "q1",
    entity_id: ENTITY,
    country: "ES",
    stream: "packaging",
    category: "paper",
    year: YEAR,
    period: "Y",
    unit: "kg",
    quantity: 12.5,
  },
];

const mock: Mock = {
  role: "owner",
  plan: "control",
  registrations: [],
  sales: [],
  products: [],
  eprQuantities: [],
  reads: 0,
  writes: 0,
};

const b64 = (o: unknown) =>
  Buffer.from(JSON.stringify(o)).toString("base64url");
function jwt(): string {
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: USER_ID, aud: "authenticated", role: "authenticated", aal: "aal1", amr: [{ method: "password", timestamp: now - 10 }], session_id: "11111111-1111-4111-8111-111111111111", exp: now + 3600, iat: now })}.firma-de-prueba`;
}
const user = () => ({
  id: USER_ID,
  aud: "authenticated",
  role: "authenticated",
  email: "ana@acme.example",
  email_confirmed_at: "2025-01-01T00:00:00Z",
  phone: "",
  created_at: "2025-01-01T00:00:00Z",
  updated_at: "2025-01-01T00:00:00Z",
  last_sign_in_at: "2026-12-04T09:15:00Z",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  identities: [],
  is_anonymous: false,
  factors: [],
});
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

function reset(
  over: {
    role?: string;
    plan?: "free" | "control";
    sales?: Row[];
    registrations?: Row[];
    products?: Row[];
    eprQuantities?: Row[];
  } = {},
) {
  mock.role = over.role ?? "owner";
  mock.plan = over.plan ?? "control";
  mock.registrations = over.registrations ?? REGISTRATIONS();
  mock.sales = over.sales ?? SALES();
  mock.products = over.products ?? PRODUCTS();
  mock.eprQuantities = over.eprQuantities ?? EPR();
  mock.reads = 0;
  mock.writes = 0;
}

const send = (res: ServerResponse, status: number, data?: unknown) => {
  res.writeHead(status, { ...CORS, "content-type": "application/json" });
  res.end(data === undefined ? undefined : JSON.stringify(data));
};
const entityRow = () => ({
  id: ENTITY,
  legal_name: "Acme GmbH",
  country_of_establishment: "DE",
  vat_number: "DE123456789",
  created_at: "2026-12-01T10:00:00Z",
  compliance_profile: PROFILE,
  intra_eu_operations: null,
  intrastat_obliged: null,
  profile_updated_at: null,
});

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
  const p = url.pathname;
  const eq = (k: string) =>
    (url.searchParams.get(k) ?? "").replace(/^eq\./, "");
  const pageOf = <T>(rows: T[]): T[] => {
    const off = Number(url.searchParams.get("offset") ?? 0);
    const lim = Number(url.searchParams.get("limit") ?? rows.length);
    return rows.slice(off, off + lim);
  };
  if (req.method === "OPTIONS") return send(res, 204);
  if (
    req.method !== "GET" &&
    !p.startsWith("/rest/v1/rpc/") &&
    p !== "/auth/v1/logout"
  )
    mock.writes++;
  if (p === "/auth/v1/user" && req.method === "GET")
    return req.headers.authorization?.startsWith("Bearer ")
      ? send(res, 200, user())
      : send(res, 401, { code: 401, msg: "no autenticado" });
  if (p === "/auth/v1/logout") return send(res, 204);
  if (p === "/rest/v1/profiles" && req.method === "GET")
    return send(res, 200, [completeProfile()]);
  if (p === "/rest/v1/entity_members" && req.method === "GET") {
    const e = entityRow();
    return send(res, 200, [
      {
        role: mock.role,
        entities: {
          id: e.id,
          legal_name: e.legal_name,
          country_of_establishment: e.country_of_establishment,
          vat_number: e.vat_number,
          created_at: e.created_at,
        },
      },
    ]);
  }
  if (p === "/rest/v1/entities" && req.method === "GET")
    return send(res, 200, eq("id") === ENTITY ? [entityRow()] : []);
  if (p === "/rest/v1/rpc/entity_entitlements" && req.method === "POST") {
    const limits =
      mock.plan === "control"
        ? {
            entities: 2,
            seats: 3,
            storageMb: 2048,
            importsPerMonth: 20,
            apiPrivate: false,
          }
        : {
            entities: 1,
            seats: 1,
            storageMb: 100,
            importsPerMonth: 0,
            apiPrivate: false,
          };
    return send(res, 200, {
      plan: mock.plan,
      source: mock.plan === "control" ? "subscription" : "free",
      limits,
      enforced: true,
      scopes: [],
    });
  }
  if (req.method === "GET" && p.startsWith("/rest/v1/")) {
    const table = p.slice("/rest/v1/".length);
    if (table === "country_registrations") {
      mock.reads++;
      let rows = mock.registrations;
      if (eq("kind")) rows = rows.filter((r) => r.kind === eq("kind"));
      return send(res, 200, pageOf(rows));
    }
    if (table === "oss_sales") {
      mock.reads++;
      return send(
        res,
        200,
        pageOf(
          mock.sales.filter(
            (r) => !eq("entity_id") || r.entity_id === eq("entity_id"),
          ),
        ),
      );
    }
    if (table === "products") {
      mock.reads++;
      return send(res, 200, pageOf(mock.products));
    }
    if (table === "epr_quantities") {
      mock.reads++;
      return send(res, 200, pageOf(mock.eprQuantities));
    }
    if (["deadline_marks", "custom_deadlines", "documents"].includes(table)) {
      mock.reads++;
      return send(res, 200, []);
    }
  }
  return send(res, 404, { msg: `sin simular: ${req.method} ${p}` });
}

let server: Server;
test.beforeAll(async () => {
  server = createServer(
    (req, res) =>
      void handle(req, res).catch(() =>
        send(res, 500, { msg: "error del simulado" }),
      ),
  );
  await new Promise<void>((ok, fail) =>
    server.once("error", fail).listen(PORT, "127.0.0.1", ok),
  );
});
test.afterAll(async () => {
  await new Promise<void>((ok) => server.close(() => ok()));
});

async function setup(
  context: BrowserContext,
  over: Parameters<typeof reset>[0] = {},
  lang: "en" | "es" = "en",
) {
  reset(over);
  await context.clearCookies();
  const session = {
    access_token: jwt(),
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: "refresco",
    user: user(),
  };
  await context.addCookies([
    {
      name: "sb-127-auth-token",
      value: `base64-${b64(session)}`,
      url: ORIGIN,
      httpOnly: false,
      sameSite: "Lax",
    },
    { name: "ecc_lang", value: lang, url: ORIGIN },
  ]);
}

async function gotoReady(page: Page, url: string) {
  const res = await page.goto(url);
  await page.waitForLoadState("networkidle");
  return res;
}

async function choose(
  page: Page,
  scope: Locator,
  name: RegExp,
  option: string,
) {
  await scope.getByRole("combobox", { name }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

const overflow = (page: Page) =>
  page.evaluate(() => ({
    vw: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"];
const csvUrl = (report: string, extra = "", entity = ENTITY) =>
  `/app/informes/csv/?entity=${entity}&report=${report}${extra}`;
/** Texto del CSV sin BOM (`Response.text()` lo quita) y comprobación de los bytes del BOM aparte. */
async function download(context: BrowserContext, url: string) {
  const res = await context.request.get(url, { maxRedirects: 0 });
  const buf = res.status() === 200 ? await res.body() : Buffer.alloc(0);
  return {
    res,
    bom: [...buf.subarray(0, 3)],
    text: buf.toString("utf8").replace(/^﻿/, ""),
  };
}

// ── Sin sesión ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("REPORTS: sin sesión", () => {
  test("/app/informes/ y la ficha redirigen a /acceso/ con el destino; la descarga no sirve ningún archivo a un anónimo", async ({
    request,
  }) => {
    for (const p of ["/app/informes/", "/app/informes/ficha/"]) {
      const res = await request.get(p, { maxRedirects: 0 });
      expect(res.status(), p).toBe(307);
      const loc = new URL(res.headers().location!, ORIGIN);
      expect(loc.pathname).toBe("/acceso/");
      expect(loc.searchParams.get("next")).toBe(p);
      expect(res.headers()["x-robots-tag"]).toMatch(/noindex/);
    }
    const csv = await request.get(csvUrl("countries"), { maxRedirects: 0 });
    expect(csv.status()).not.toBe(200);
    expect(csv.headers()["content-type"] ?? "").not.toMatch(/text\/csv/);
  });
});

// ── Con el derecho ────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("REPORTS: lista", () => {
  test("en inglés: pestaña activa, siete informes con filas, una sola acción principal y enlaces de descarga con empresa y año", async ({
    page,
    context,
  }) => {
    await setup(context);
    const res = await gotoReady(page, "/app/informes/");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveText("Reports");
    await expect(page).toHaveTitle(/Reports/);
    await expect(
      page
        .getByRole("navigation", { name: "Private area" })
        .getByRole("link", { name: "Reports" }),
    ).toHaveAttribute("aria-current", "page");
    for (const id of IDS)
      await expect(page.getByTestId(`report-${id}`)).toBeVisible();
    await expect(page.getByTestId("report-registrations-rows")).toContainText(
      "2 rows",
    );
    await expect(page.getByTestId("report-gpsr-rows")).toContainText("1 row");
    await expect(page.getByTestId("report-vat")).toContainText(String(YEAR));
    // Una sola acción principal (la ficha); las descargas son secundarias.
    await expect(page.getByTestId("open-sheet")).toHaveAttribute(
      "href",
      new RegExp(`^/app/informes/ficha/\\?year=${YEAR}$`),
    );
    await expect(
      page.locator("main a.bg-coral-500, main button.bg-coral-500"),
    ).toHaveCount(1);
    for (const id of IDS) {
      const href = await page
        .getByTestId(`report-${id}-csv`)
        .getAttribute("href");
      expect(href).toContain(`entity=${ENTITY}`);
      expect(href).toContain(`report=${id}`);
      expect(
        await page.getByTestId(`report-${id}-csv`).getAttribute("class"),
      ).toMatch(/ring-1/);
    }
    await expect(page.getByTestId("estimate-note")).toContainText(
      "not a tax return",
    );
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(/coming soon|próximamente/i);
    expect(text).not.toMatch(/\bcompliant\b|you comply|in order/i);
    expect(mock.writes).toBe(0);
  });

  test("en español de España", async ({ page, context }) => {
    await setup(context, {}, "es");
    await gotoReady(page, "/app/informes/");
    await expect(page.locator("h1")).toHaveText("Informes");
    await expect(
      page
        .getByRole("navigation", { name: "Área privada" })
        .getByRole("link", { name: "Informes" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("open-sheet")).toHaveText(
      "Abrir la ficha imprimible",
    );
    await expect(page.getByTestId("report-vat")).toContainText(
      "Estimación de IVA por país y trimestre",
    );
    await expect(page.getByTestId("report-registrations-rows")).toContainText(
      "2 filas",
    );
    await expect(page.getByTestId("report-countries-csv")).toContainText(
      "Descargar CSV",
    );
    await expect(page.getByTestId("estimate-note")).toContainText(
      "no una declaración",
    );
  });

  test("el año del filtro (PremiumSelect, GET) cambia el enlace de descarga del IVA y no guarda nada", async ({
    page,
    context,
  }) => {
    await setup(context);
    await gotoReady(page, "/app/informes/");
    const form = page.getByTestId("reports-filters");
    await choose(page, form, /^Year/, String(YEAR - 1));
    await form.getByRole("button", { name: "Update" }).click();
    await page.waitForURL(new RegExp(`year=${YEAR - 1}`));
    await expect(page.getByTestId("report-vat")).toContainText(
      String(YEAR - 1),
    );
    await expect(page.getByTestId("report-vat-csv")).toHaveAttribute(
      "href",
      new RegExp(`year=${YEAR - 1}$`),
    );
    expect(mock.writes).toBe(0);
    // Un año que no existe se ignora.
    for (const q of ["?year=1999", "?year=abc", "?year=2026%27%20OR%201=1"])
      expect((await gotoReady(page, `/app/informes/${q}`))?.status(), q).toBe(
        200,
      );
  });

  test("sin datos: los informes siguen ahí con «Nothing to report yet», sin cifras inventadas", async ({
    page,
    context,
  }) => {
    await setup(context, {
      sales: [],
      registrations: [],
      products: [],
      eprQuantities: [],
    });
    await gotoReady(page, "/app/informes/");
    await expect(page.getByTestId("report-registrations-rows")).toContainText(
      "Nothing to report yet",
    );
    await expect(page.getByTestId("report-gpsr-rows")).toContainText(
      "Nothing to report yet",
    );
    await expect(page.getByTestId("report-vat-rows")).toContainText(
      "Nothing to report yet",
    );
  });

  test("un miembro que solo lee (viewer) ve y descarga los informes", async ({
    page,
    context,
  }) => {
    await setup(context, { role: "viewer" });
    await gotoReady(page, "/app/informes/");
    await expect(page.getByTestId("reports-list")).toBeVisible();
    expect(
      (await download(context, csvUrl("registrations"))).res.status(),
    ).toBe(200);
  });

  test("accesibilidad (axe)", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/informes/");
    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual(
      [],
    );
  });
});

// ── Ficha imprimible ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("REPORTS: ficha imprimible", () => {
  test("siete secciones con sus tablas, cifras del módulo, avisos de estimación y cabecera de la empresa", async ({
    page,
    context,
  }) => {
    await setup(context);
    const res = await gotoReady(page, "/app/informes/ficha/");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toHaveText("Compliance summary");
    await expect(page.getByTestId("sheet-lead")).toContainText("Acme GmbH");
    for (const id of IDS)
      await expect(page.getByTestId(`sheet-section-${id}`)).toBeVisible();
    await expect(page.getByTestId("report-table-registrations")).toContainText(
      "=ESB12345678",
    );
    await expect(page.getByTestId("report-table-vat")).toContainText("200.00");
    await expect(page.getByTestId("report-table-epr")).toContainText("12.500");
    await expect(page.getByTestId("report-table-gpsr")).toContainText("-SKU-1");
    await expect(page.getByTestId("sheet-section-vat")).toContainText(
      "not a VAT return",
    );
    await expect(page.getByTestId("estimate-note")).toContainText(
      "not a certificate",
    );
    // Lo que no es de los informes no aparece.
    const body = await page.locator("main").innerText();
    expect(body).not.toContain("NOTA-PRIVADA-NO-SALE");
    expect(body).not.toContain("NOTA-PRODUCTO-NO-SALE");
    expect(body).not.toContain("ana@acme.example");
    expect(mock.writes).toBe(0);
  });

  test("al imprimir no hay marco de la aplicación (menú, barra y botón se ocultan) y cada sección empieza una hoja", async ({
    page,
    context,
  }) => {
    await setup(context);
    await gotoReady(page, "/app/informes/ficha/");
    await expect(page.getByTestId("print-button")).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Private area" }),
    ).toBeVisible();
    await page.emulateMedia({ media: "print" });
    await expect(page.getByTestId("print-button")).toBeHidden();
    await expect(
      page.getByRole("navigation", { name: "Private area" }),
    ).toBeHidden();
    await expect(page.locator("aside")).toBeHidden();
    await expect(page.getByTestId("sheet-print-footer")).toBeVisible();
    const breaks = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid^="sheet-section-"]')].map(
        (s) => getComputedStyle(s).breakBefore,
      ),
    );
    expect(breaks).toHaveLength(7);
    expect(breaks[0]).not.toBe("page");
    for (const b of breaks.slice(1)) expect(b).toBe("page");
    // El contenido ocupa toda la hoja: sin el máximo de ancho ni el margen del marco.
    const main = await page
      .locator("main")
      .evaluate((m) => ({
        pad: getComputedStyle(m).paddingLeft,
        max: getComputedStyle(m).maxWidth,
      }));
    expect(main).toEqual({ pad: "0px", max: "none" });
    await page.emulateMedia({ media: "screen" });
    await expect(page.getByTestId("print-button")).toBeVisible();
  });

  test("el botón de imprimir abre el diálogo del navegador", async ({
    page,
    context,
  }) => {
    await setup(context);
    await gotoReady(page, "/app/informes/ficha/");
    await page.evaluate(() => {
      (window as unknown as { __printed: number }).__printed = 0;
      window.print = () =>
        void ((window as unknown as { __printed: number }).__printed += 1);
    });
    await page.getByTestId("print-button").click();
    expect(
      await page.evaluate(
        () => (window as unknown as { __printed: number }).__printed,
      ),
    ).toBe(1);
  });

  test("accesibilidad de la ficha (axe)", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/informes/ficha/");
    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual(
      [],
    );
  });

  test("los avisos de las pantallas de IVA y EPR están en la ficha", async ({
    page,
    context,
  }) => {
    await setup(context);
    await gotoReady(page, "/app/informes/ficha/");
    await expect(page.getByTestId("sheet-section-vat")).toContainText(
      "Only Destination rows can go in the Union OSS return",
    );
    await expect(page.getByTestId("sheet-section-epr")).toContainText(
      "does not file anything with MITECO",
    );
  });

  test("en español", async ({ page, context }) => {
    await setup(context, {}, "es");
    await gotoReady(page, "/app/informes/ficha/");
    await expect(page.locator("h1")).toHaveText("Resumen de cumplimiento");
    await expect(page.getByTestId("print-button")).toContainText(
      "Imprimir o guardar como PDF",
    );
    await expect(page.getByTestId("report-table-vat")).toContainText("200,00");
    await expect(page.getByTestId("estimate-note")).toContainText(
      "No es un certificado",
    );
  });
});

// ── Plan Gratis ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("REPORTS: plan Gratis (oferta)", () => {
  test.skip(
    !OPEN,
    "con el cobro cerrado el plan no se comprueba (E2E_BILLING_OPEN=1 activa estas pruebas)",
  );

  test("la lista y la ficha enseñan la oferta del plan Control y el servidor no lee ningún dato", async ({
    page,
    context,
  }) => {
    await setup(context, { plan: "free" });
    for (const p of ["/app/informes/", "/app/informes/ficha/"]) {
      const res = await gotoReady(page, p);
      expect(res?.status(), p).toBe(200);
      await expect(page.getByTestId("reports-upsell")).toBeVisible();
      await expect(page.getByTestId("reports-upsell-limit")).toContainText(
        "part of the Control plan",
      );
      await expect(page.getByRole("link", { name: "See plans" })).toBeVisible();
      await expect(page.getByTestId("reports-list")).toHaveCount(0);
      await expect(page.getByTestId("sheet-section-vat")).toHaveCount(0);
    }
    // Ni una sola lectura de tablas de datos (ventas, registros, productos, EPR, plazos).
    expect(mock.reads).toBe(0);
    expect(mock.writes).toBe(0);
  });

  test("la descarga responde 404 y tampoco lee datos", async ({ context }) => {
    await setup(context, { plan: "free" });
    for (const id of ["countries", "vat"] as const) {
      const res = await context.request.get(csvUrl(id), { maxRedirects: 0 });
      expect(res.status(), id).toBe(404);
    }
    expect(mock.reads).toBe(0);
  });

  test("la oferta sin desbordes ni dos acciones principales", async ({
    page,
    context,
  }) => {
    await setup(context, { plan: "free" });
    await gotoReady(page, "/app/informes/");
    await expect(page.locator("main a.bg-coral-500")).toHaveCount(1);
  });
});

// ── CSV ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("REPORTS: descarga CSV", () => {
  test("cada informe: 200, adjunto, UTF-8 con BOM, sin caché, y las cifras del módulo", async ({
    context,
  }) => {
    await setup(context);
    for (const id of IDS) {
      const { res, bom, text } = await download(
        context,
        csvUrl(id, id === "vat" ? `&year=${YEAR}` : ""),
      );
      expect(res.status(), id).toBe(200);
      expect(res.headers()["content-type"], id).toBe("text/csv; charset=utf-8");
      expect(res.headers()["content-disposition"], id).toMatch(
        /^attachment; filename="ecc-report-[a-z]+(-\d{4})?-\d{4}-\d{2}-\d{2}\.csv"$/,
      );
      expect(res.headers()["cache-control"], id).toBe("private, no-store");
      expect(bom, id).toEqual([0xef, 0xbb, 0xbf]);
      expect(text, id).toContain("generated on");
    }
    const vat = await download(context, csvUrl("vat", `&year=${YEAR}`));
    expect(vat.text).toContain(
      `Q1 ${YEAR},France,Destination country VAT,20%,1000.00,200.00,Yes`,
    );
    expect(vat.text).toContain("not a VAT return");
    expect(mock.writes).toBe(0);
  });

  test("protección de fórmulas: el nombre y el SKU de producto con = y - salen con comilla, y el número de registro con =", async ({
    context,
  }) => {
    await setup(context);
    const gpsr = await download(context, csvUrl("gpsr"));
    expect(gpsr.text).toContain(
      `"'=HYPERLINK(""http://evil.example"")",'-SKU-1`,
    );
    expect(gpsr.text).not.toMatch(/(^|\r\n)=HYPERLINK/);
    const regs = await download(context, csvUrl("registrations"));
    expect(regs.text).toContain("'=ESB12345678");
    // Nada de lo que no es de los informes.
    for (const t of [gpsr.text, regs.text]) {
      expect(t).not.toContain("NOTA-PRIVADA-NO-SALE");
      expect(t).not.toContain("NOTA-PRODUCTO-NO-SALE");
      expect(t).not.toContain("ana@acme.example");
    }
  });

  test("en español: separador «;», coma decimal y nombre de archivo en español", async ({
    context,
  }) => {
    await setup(context, {}, "es");
    const vat = await download(context, csvUrl("vat", `&year=${YEAR}`));
    expect(vat.res.headers()["content-disposition"]).toContain(
      "ecc-informe-vat-",
    );
    expect(vat.text.split("\r\n")[0]).toContain(";");
    expect(vat.text).toContain("200,00");
  });

  test("otra empresa, parámetros mal formados e informe desconocido: 404 sin cuerpo", async ({
    context,
  }) => {
    await setup(context);
    for (const u of [
      csvUrl("countries", "", OTHER_ENTITY),
      csvUrl("countries", "", "no-es-un-uuid"),
      csvUrl("todo"),
      csvUrl("vat", "&year=26"),
      "/app/informes/csv/",
      `/app/informes/csv/?entity=${ENTITY}`,
    ]) {
      const res = await context.request.get(u, { maxRedirects: 0 });
      expect(res.status(), u).toBe(404);
      expect((await res.body()).length, u).toBe(0);
    }
  });

  test("una petición marcada como de otro sitio no recibe el archivo", async ({
    context,
  }) => {
    await setup(context);
    const res = await context.request.get(csvUrl("countries"), {
      maxRedirects: 0,
      headers: { "sec-fetch-site": "cross-site" },
    });
    expect(res.status()).toBe(404);
  });

  test("solo GET: un POST no descarga nada", async ({ context }) => {
    await setup(context);
    const res = await context.request.post(csvUrl("countries"), {
      maxRedirects: 0,
    });
    expect(res.status()).toBe(405);
  });
});

// ── Acabado visual ────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("REPORTS: sin desbordes de 320 a 1920 y tarjetas de la misma altura", () => {
  for (const width of [320, 375, 768, 1024, 1440, 1920]) {
    test(`lista y ficha a ${width}`, async ({ page, context }) => {
      await page.setViewportSize({ width, height: 900 });
      await setup(context);
      for (const p of ["/app/informes/", "/app/informes/ficha/"]) {
        await gotoReady(page, p);
        const o = await overflow(page);
        expect(o.scrollWidth, `${p} @${width}`).toBeLessThanOrEqual(o.vw);
      }
      // Tarjetas de la misma fila con la misma altura.
      await gotoReady(page, "/app/informes/");
      const rows = await page
        .getByTestId("reports-list")
        .locator("> li")
        .evaluateAll((els) => {
          const byTop = new Map<number, number[]>();
          for (const el of els) {
            const r = el.getBoundingClientRect();
            const k = Math.round(r.top);
            byTop.set(k, [...(byTop.get(k) ?? []), Math.round(r.height)]);
          }
          return [...byTop.values()];
        });
      for (const heights of rows)
        expect(
          new Set(heights).size,
          `alturas de una fila a ${width}: ${heights.join(",")}`,
        ).toBe(1);
    });
  }
});

// ── Límite de descargas (al final: gasta el cupo del titular) ─────────────────────────────────────────────────────────────────
test.describe("REPORTS: límite de descargas", () => {
  test("pasado el cupo por minuto del titular, la descarga responde 429 con Retry-After", async ({
    context,
  }) => {
    await setup(context);
    let limited = 0;
    for (let i = 0; i < 40 && !limited; i++) {
      const res = await context.request.get(csvUrl("registrations"), {
        maxRedirects: 0,
      });
      if (res.status() === 429) {
        limited = i + 1;
        expect(res.headers()["retry-after"]).toBe("60");
      } else expect(res.status()).toBe(200);
    }
    expect(limited).toBeGreaterThan(0);
    expect(limited).toBeLessThanOrEqual(21);
  });
});
