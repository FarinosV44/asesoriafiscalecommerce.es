import { expect, test } from "@playwright/test";

/** Debe coincidir con el valor con el que se compiló el servidor (src/lib/sister.ts). */
const SISTER_LIVE = process.env.NEXT_PUBLIC_SISTER_LIVE === "true";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ecc-consent-v1", "{}"));
});

async function waitHuman(page: import("@playwright/test").Page) {
  await page.waitForTimeout(2100); // trampa de tiempo antibots
}

test("presupuesto rápido en la home: 3 pasos, resumen y referencia", async ({ page }) => {
  await page.goto("/");
  const card = page.locator("#presupuesto");
  await card.getByText("España", { exact: true }).first().click();
  await card.getByRole("button", { name: "Continuar" }).click();
  await expect(card.getByText("Indica al menos un país")).toBeVisible();
  await card.locator("fieldset").nth(1).getByText("Alemania", { exact: true }).click();
  await card.getByRole("button", { name: "Continuar" }).click();
  await card.getByText("EPR y registro de envases").click();
  await card.getByRole("button", { name: "Continuar" }).click();
  await expect(card.getByText("Resumen")).toBeVisible();
  await card.getByRole("button", { name: "Atrás" }).click();
  await expect(card.getByText("EPR y registro de envases")).toBeVisible();
  await card.getByRole("button", { name: "Continuar" }).click();
  await card.getByLabel("Nombre").fill("Prueba E2E");
  await card.getByLabel("Correo electrónico").fill("e2e@example.com");
  await card.getByLabel(/He leído la/).check();
  await waitHuman(page);
  await card.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect(card.getByText(/ECC-\d{8}-[0-9A-F]{6}/)).toBeVisible();
});

for (const l of [
  { path: "/", name: "Nombre", email: "Correo electrónico", privacy: /He leído la/, send: "Avísame", done: "Apuntado", preparing: "En preparación", month: "29 €/mes", plans: "/planes/" },
  { path: "/en/", name: "Name", email: "Email", privacy: /I have read the/, send: "Notify me", done: "You're on the list", preparing: "In preparation", month: "€29/month", plans: "/en/plans/" },
]) {
  test(`portada ${l.path}: planes en preparación y «avísame» sin urgencia ni llamada`, async ({ page }) => {
    test.skip(process.env.NEXT_PUBLIC_PLATFORM_OPEN === "true", "solo con la plataforma cerrada");
    await page.goto(l.path);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByTestId("plan-control")).toContainText(l.month);
    for (const id of ["free", "control", "empresa"]) await expect(page.getByTestId(`plan-${id}`)).toContainText(l.preparing);
    // Con la plataforma cerrada no se enlaza el registro; la página de planes (U7) sí existe y la enlaza el adelanto.
    await expect(page.locator("a[href='/registro/']")).toHaveCount(0);
    expect(await page.locator(`a[href='${l.plans}']`).count(), l.plans).toBeGreaterThan(0);
    const form = page.locator("#avisame");
    await form.getByLabel(l.name, { exact: true }).fill("Prueba E2E");
    await form.getByLabel(l.email, { exact: true }).fill("e2e@example.com");
    await form.getByLabel(l.privacy).check();
    await waitHuman(page);
    await form.getByRole("button", { name: l.send, exact: true }).click();
    await expect(form.getByText(l.done)).toBeVisible();
    await expect(form.getByText(/ECC-\d{8}-[0-9A-F]{6}/)).toBeVisible();
  });

  test(`portada ${l.path}: todos los enlaces internos responden`, async ({ page, request }) => {
    await page.goto(l.path);
    const hrefs = await page.locator("a[href^='/'], a[href^='#']").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
    const paths = new Set<string>();
    for (const h of hrefs) {
      const [pathAndQuery, hash] = h.split("#");
      const path = (pathAndQuery || l.path).split("?")[0];
      paths.add(path);
      // Anclas de la propia portada: el destino tiene que existir.
      if (hash && path === l.path) expect(await page.locator(`[id="${hash}"]`).count(), `#${hash}`).toBe(1);
    }
    expect(paths.size).toBeGreaterThan(10);
    for (const p of paths) {
      const r = await request.get(p, { maxRedirects: 2 });
      expect(r.status(), p).toBeLessThan(400);
    }
  });
}

test("herramienta → presupuesto sin repetir datos", async ({ page }) => {
  await page.goto("/herramientas/evaluador-epr-envases/");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.locator("#contenido").getByText("Alemania", { exact: true }).click();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.getByRole("button", { name: "Ver resultado" }).click();
  await expect(page.getByText("LUCID y sistema dual en Alemania")).toBeVisible();
  await page.getByRole("button", { name: "Pedir presupuesto con este diagnóstico" }).click();
  await expect(page).toHaveURL(/presupuesto\/\?desde=herramienta/);
  await expect(page.getByText(/Diagnóstico de «Evaluador EPR/)).toBeVisible();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Nombre").fill("Prueba herramienta");
  await page.getByLabel("Correo electrónico").fill("tool@example.com");
  await page.getByLabel(/He leído la/).check();
  await waitHuman(page);
  await page.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect(page.getByText(/ECC-\d{8}-[0-9A-F]{6}/)).toBeVisible();
});

test("contacto exprés urgente", async ({ page }) => {
  await page.goto("/contacto/");
  await page.getByLabel("Nombre").fill("Prueba exprés");
  await page.getByLabel("Correo electrónico").fill("express@example.com");
  await page.getByLabel("¿Qué ocurre?").fill("Amazon ha desactivado mi cuenta");
  await page.getByLabel(/Es urgente/).check();
  await page.getByLabel(/He leído la/).check();
  await waitHuman(page);
  await page.getByRole("button", { name: "Quiero que me llaméis" }).click();
  await expect(page.getByText(/lo hemos marcado como urgente/)).toBeVisible();
});

test("SEO básico: canonical, noindex en staging, sitemap y robots", async ({ page, request }) => {
  await page.goto("/paises/alemania/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/paises\/alemania\/$/);
  await expect(page.locator("h1")).toHaveCount(1);
  expect((await request.get("/sitemap.xml")).status()).toBe(200);
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /");
});

test("listado interno protegido", async ({ request }) => {
  expect((await request.get("/interno/solicitudes/")).status()).toBe(401);
});

test("calculadora de expansión: tabla por país sin importes", async ({ page }) => {
  await page.goto("/herramientas/calculadora-costes-expansion/");
  const main = page.locator("#contenido");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await main.getByText("Alemania", { exact: true }).click();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await main.getByText("Alemania", { exact: true }).click();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.getByRole("button", { name: "Ver resultado" }).click();
  await expect(page.getByRole("rowheader", { name: "Alemania" })).toBeVisible();
  await expect(page.getByText(/te lo presupuestamos cerrado/)).toBeVisible();
});

test("evaluador Amazon FBA con Pan-European", async ({ page }) => {
  await page.goto("/herramientas/evaluador-amazon-fba/");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.locator("#contenido").getByText(/Pan-European FBA: Amazon reparte/).click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Siguiente" }).click();
  await page.getByRole("button", { name: "Ver resultado" }).click();
  await expect(page.getByText(/Amazon puede almacenar en Alemania/)).toBeVisible();
});

test("staging protegido cuando hay contraseña de sitio", async ({ request }) => {
  test.skip(!process.env.E2E_STAGING, "solo con STAGING_USER configurado");
  expect((await request.get("/")).status()).toBe(401);
});

test("calendario fiscal: plazos internacionales, descarga .ics y nacionales en Asesoría Fiscal Digital", async ({ page }) => {
  await page.goto("/herramientas/calendario-fiscal-ecommerce/");
  await expect(page.getByRole("heading", { name: /plazos? este año/ })).toBeVisible();
  const before = await page.getByText(/^Modelo \d+$/).count();
  expect(before).toBeGreaterThan(0); // OSS marcado de inicio
  await page.getByText("Compro, vendo o muevo stock entre países de la UE").click();
  await expect.poll(() => page.getByText(/^Modelo \d+$/).count()).toBeGreaterThan(before);
  await expect(page.getByText(/^Modelo (130|100|111)$/)).toHaveCount(0);
  if (SISTER_LIVE) {
    const link = page.getByTestId("sister-referral").getByRole("link");
    await expect(link).toHaveAttribute("href", "https://asesoriafiscaldigital.es/calendario-fiscal/?utm_source=asesoriafiscalecommerce&utm_medium=referral&utm_campaign=cross-sell&utm_content=calendario");
    await expect(link).toHaveAttribute("rel", "noopener");
  } else {
    await expect(page.getByTestId("sister-referral")).toHaveCount(0);
  }
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Añadir a mi calendario/ }).click();
  expect((await download).suggestedFilename()).toMatch(/^calendario-fiscal-\d{4}\.ics$/);
});

test("presupuesto: deriva a Asesoría Fiscal Digital solo si el caso es nacional (D-044)", async ({ page }) => {
  test.skip(!SISTER_LIVE, "derivación apagada: compilar con NEXT_PUBLIC_SISTER_LIVE=true");
  await page.goto("/presupuesto/");
  const ref = page.getByTestId("sister-referral");
  await page.locator("fieldset").first().getByText("España", { exact: true }).click();
  await page.locator("fieldset").nth(1).getByText("Alemania", { exact: true }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Ventas anuales fuera de tu país").selectOption("10k_100k");
  await expect(ref).toHaveCount(0);
  await page.getByLabel("Ventas anuales fuera de tu país").selectOption("lt10k");
  await expect(ref).toBeVisible();
  await expect(ref.getByRole("link")).toHaveAttribute("href", /utm_content=presupuesto$/);
  await page.locator("#contenido").getByText("Amazon Pan-European FBA", { exact: true }).click();
  await expect(ref).toHaveCount(0);
});

test("derivación apagada: ningún enlace al despacho hermano mientras su dominio no funcione", async ({ page }) => {
  test.skip(SISTER_LIVE, "solo con la derivación apagada");
  for (const p of ["/servicios/asesoria-fiscal-ecommerce/", "/presupuesto/", "/herramientas/calendario-fiscal-ecommerce/"]) {
    await page.goto(p);
    await expect(page.locator("a[href*='asesoriafiscaldigital.es']")).toHaveCount(0);
    // Tampoco en texto (FAQ, JSON-LD): revisión final H3.
    expect(await page.content()).not.toMatch(/asesoriafiscaldigital|Asesoría Fiscal Digital/);
  }
});

test("asesoría fiscal ecommerce: bloque contextual hacia Asesoría Fiscal Digital, sin enlace en el pie", async ({ page }) => {
  test.skip(!SISTER_LIVE, "derivación apagada: compilar con NEXT_PUBLIC_SISTER_LIVE=true");
  await page.goto("/servicios/asesoria-fiscal-ecommerce/");
  await expect(page.getByTestId("sister-referral").getByRole("link")).toHaveAttribute("href", /utm_content=asesoria-fiscal-ecommerce$/);
  await expect(page.locator("footer a[href*='asesoriafiscaldigital.es']")).toHaveCount(0);
  await page.goto("/");
  await expect(page.locator("a[href*='asesoriafiscaldigital.es']")).toHaveCount(0);
});

test("calculadora de IVA: desglose y comparación de 27 países", async ({ page }) => {
  await page.goto("/herramientas/calculadora-iva-paises-ue/");
  await page.getByLabel("Importe en euros").fill("121");
  await page.getByLabel("País del comprador").selectOption("ES");
  await expect(page.getByText("100,00 €").first()).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(27);
});

test("widget embebido sin cabecera y con cabeceras de enmarcado", async ({ page, request }) => {
  const res = await request.get("/embed/calculadora-iva-paises-ue/");
  expect(res.headers()["content-security-policy"]).toContain("frame-ancestors *");
  expect(res.headers()["x-frame-options"]).toBeUndefined();
  expect((await request.get("/")).headers()["x-frame-options"]).toBe("DENY");
  await page.goto("/embed/calculadora-iva-paises-ue/");
  await expect(page.locator("header")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "European Commerce Compliance" })).toHaveAttribute("target", "_blank");
});

test("agentes de IA: llms.txt, Markdown por Accept y MCP", async ({ request }) => {
  expect(await (await request.get("/llms.txt")).text()).toContain("/api/mcp/");
  const md = await request.get("/contacto/", { headers: { Accept: "text/markdown" } });
  expect(md.headers()["content-type"]).toContain("text/markdown");
  const mcp = await request.post("/api/mcp/", { data: { jsonrpc: "2.0", id: 1, method: "tools/list" } });
  // Cambio de requisito (U1): las 3 de contenido más las 11 de cumplimiento, todas de solo lectura (D-021).
  const tools = (await mcp.json()).result.tools as { annotations: { readOnlyHint: boolean } }[];
  expect(tools).toHaveLength(14);
  expect(tools.every((t) => t.annotations.readOnlyHint)).toBe(true);
});

test("presupuesto en inglés desde la página EPR: servicio precargado, errores en inglés y referencia", async ({ page }) => {
  await page.goto("/en/epr-authorised-representative-spain/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const card = page.locator("#quote");
  await card.getByRole("button", { name: "Continue" }).click();
  await expect(card.getByText("Please select a country")).toBeVisible();
  await card.getByLabel("Where is your company established?").selectOption("DE");
  await card.getByRole("button", { name: "Continue" }).click();
  // La necesidad llega marcada desde la página.
  await expect(card.getByRole("checkbox", { name: "EPR authorised representative" })).toBeChecked();
  await card.getByRole("button", { name: "Continue" }).click();
  await card.getByLabel("Name", { exact: true }).fill("E2E international");
  await card.getByLabel("Email", { exact: true }).fill("intl@example.com");
  await card.getByRole("button", { name: "Send request" }).click();
  await expect(card.getByText("Please confirm you have read the privacy notice")).toBeVisible();
  await card.getByLabel(/I have read the/).check();
  await waitHuman(page);
  await card.getByRole("button", { name: "Send request" }).click();
  await expect(card.getByText(/ECC-\d{8}-[0-9A-F]{6}/)).toBeVisible();
});

test("selector de idioma: equivalente real o portada del idioma, sin redirección automática", async ({ page }) => {
  await page.goto("/fr/representant-fiscal-espagne/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Langue" }).click();
  await expect(page.getByRole("link", { name: "Deutsch de" })).toHaveAttribute("href", "/de/fiskalvertreter-spanien/");
  await expect(page.getByRole("link", { name: "Español es" })).toHaveAttribute("href", "/servicios/representacion-fiscal/");
  await page.goto("/fr/avocat-ecommerce-espagne/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Langue" }).click();
  await expect(page.getByRole("link", { name: "Español es" })).toHaveAttribute("href", "/");
  const res = await page.request.get("/", { headers: { "accept-language": "de-DE,de;q=0.9" }, maxRedirects: 0 });
  expect(res.status()).toBe(200);
});

// D-062 (doble guarda): /admin pide Basic Auth y, además, sesión de Supabase. Sin sesión, cada sección es la 404 fija
// (tests/e2e/proxy-csp.spec.ts). Las secciones con sesión de personal se prueban con el entorno de Supabase de U8/U11.
test("panel de superadmin: protegido por Basic Auth y sesión", async ({ request }) => {
  // D-086: /admin ya no pide Basic Auth; sin sesión, la 404 fija.
  expect((await request.get("/admin/")).status()).toBe(404);
  const auth = { Authorization: "Basic " + Buffer.from(`${process.env.ADMIN_USER ?? "t"}:${process.env.ADMIN_PASSWORD ?? "t"}`).toString("base64") };
  for (const p of ["/admin/", "/admin/solicitudes/", "/admin/contenido/", "/admin/seo/", "/admin/ajustes/", "/admin/solicitudes/ECC-00000000-XXXXXX/"]) {
    const r = await request.get(p, { headers: auth });
    expect(r.status(), p).toBe(404);
    expect(r.headers()["x-robots-tag"]).toContain("noindex");
  }
});

test("embudo EPR en italiano: preguntas de envases y solicitud guardada con idioma", async ({ page }) => {
  await page.goto("/it/rappresentante-autorizzato-epr-spagna/");
  await expect(page.locator("html")).toHaveAttribute("lang", "it");
  const card = page.locator("#quote");
  await card.getByLabel("Dove ha sede la sua azienda?").selectOption("IT");
  await card.getByRole("button", { name: "Continua" }).click();
  await expect(card.getByRole("checkbox", { name: "Rappresentante autorizzato EPR" })).toBeChecked();
  await card.getByText("Vetro", { exact: true }).click();
  await card.getByText("Da 1 a 15 tonnellate", { exact: true }).click();
  await expect(card.getByRole("checkbox", { name: "Vetro" })).toBeChecked();
  await card.getByRole("button", { name: "Continua" }).click();
  await card.getByLabel("Nome", { exact: true }).fill("E2E italiano");
  await card.getByLabel("E-mail", { exact: true }).fill("it@example.com");
  await card.getByLabel(/Ho letto/).check();
  await waitHuman(page);
  await card.getByRole("button", { name: "Invia richiesta" }).click();
  await expect(card.getByText(/ECC-\d{8}-[0-9A-F]{6}/)).toBeVisible();
});

test("página española de representante EPR: oferta comercial y formulario de representación", async ({ page }) => {
  await page.goto("/servicios/representante-autorizado-epr/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tu representante autorizado de envases en España");
  await expect(page.getByRole("heading", { name: "Modalidades de contratación" })).toBeVisible();
  await expect(page.getByText("Te atendemos en español, inglés, francés, italiano, alemán y neerlandés.").first()).toBeVisible();
  const card = page.locator("#quote");
  await card.getByLabel("¿Dónde está establecida tu empresa?").selectOption("PT");
  await card.getByRole("button", { name: "Continuar" }).click();
  await expect(card.getByRole("checkbox", { name: "Representante autorizado EPR" })).toBeChecked();
  await expect(card.getByText("Sobre tus envases")).toBeVisible();
});

test("cabecera en una sola línea, sin elementos superpuestos, de 1280 a 1920 px", async ({ page }) => {
  for (const width of [1280, 1366, 1536, 1680, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/", "/en/"]) {
      await page.goto(path);
      const r = await page.evaluate(() => {
        const els = [...document.querySelectorAll("header a, header button")]
          .filter((e) => (e as HTMLElement).offsetParent)
          .map((e) => e.getBoundingClientRect())
          .filter((b) => b.top < 80 && b.width > 0)
          .sort((a, b) => a.left - b.left);
        let overlaps = 0;
        for (let i = 1; i < els.length; i++) if (els[i].left < els[i - 1].right - 1) overlaps++;
        return { overlaps, right: Math.max(...els.map((e) => e.right)), tops: new Set(els.map((e) => Math.round(e.top / 10))).size };
      });
      expect(r.overlaps, `${path} a ${width}px`).toBe(0);
      expect(r.right, `${path} a ${width}px`).toBeLessThanOrEqual(width);
    }
  }
});

test("tarifas: página de precios y honorarios en los servicios sin oferta", async ({ page }) => {
  await page.goto("/tarifas/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lo que cuesta cada servicio");
  expect(await page.getByTestId("tariff-card").count()).toBeGreaterThan(15);
  await expect(page.getByText("desde 59 €/mes + IVA").first()).toBeVisible();
  await page.goto("/servicios/oss-ioss/");
  await expect(page.getByTestId("price-box")).toContainText("Alta en la ventanilla única OSS");
  await expect(page.getByTestId("price-box")).toContainText("150 € + IVA");
});

test("herramientas rápidas: DAC7, margen, representante fiscal y etiquetado", async ({ page }) => {
  await page.goto("/herramientas/evaluador-dac7/");
  await expect(page.getByTestId("quick-findings")).toContainText("comunicará tus datos");
  await page.getByLabel("Ventas en el año (en una plataforma)").fill("10");
  await page.getByLabel("Importe en euros").fill("500");
  await expect(page.getByTestId("quick-findings")).toContainText("Por debajo del umbral");
  await page.goto("/herramientas/calculadora-margen-marketplace/");
  await page.getByLabel("Precio de venta con IVA (€)").fill("121");
  await expect(page.getByTestId("margin-result")).toContainText("100,00");
  await page.goto("/herramientas/evaluador-representante-fiscal/");
  await page.getByText("Fuera de la UE (China, EE. UU., otros)").click();
  await page.getByRole("group", { name: /En qué países/ }).getByText("España", { exact: true }).click();
  await expect(page.getByTestId("quick-findings")).toContainText("En España necesitas representante fiscal");
  await page.goto("/herramientas/evaluador-etiquetado-marcado-ce/");
  await expect(page.getByTestId("labelling-rules")).toContainText("2014/35/UE");
});

test("canales nuevos con honorarios", async ({ page }) => {
  for (const slug of ["amazon-fbm", "etsy", "ebay", "dropshipping", "productos-digitales-saas"]) {
    const r = await page.goto(`/marketplaces/${slug}/`);
    expect(r?.status(), slug).toBe(200);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByTestId("price-box")).toBeVisible();
  }
});

test("accesibilidad: sin infracciones graves de axe en páginas clave", async ({ page }) => {
  const { default: AxeBuilder } = await import("@axe-core/playwright");
  // Sin animaciones de entrada: axe mediría colores a mitad de transición.
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const path of ["/", "/tarifas/", "/servicios/oss-ioss/", "/marketplaces/dropshipping/", "/herramientas/calculadora-margen-marketplace/", "/presupuesto/"]) {
    await page.goto(path);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const serious = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes.length}`), path).toEqual([]);
  }
});

test("menú móvil: se abre con altura visible y se puede cerrar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir menú" }).click();
  const box = await page.locator("#mobile-menu").boundingBox();
  expect(box?.height ?? 0).toBeGreaterThan(400);
  await expect(page.getByRole("navigation", { name: "Menú móvil" }).getByText("Servicios")).toBeVisible();
  await page.getByRole("button", { name: "Cerrar menú" }).click();
  await expect(page.locator("#mobile-menu")).toBeHidden();
});
