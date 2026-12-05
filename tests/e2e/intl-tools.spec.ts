import { expect, test, type Page } from "@playwright/test";

/** Herramientas gratuitas en inglés (U2, #69): recorrido hasta el formulario inglés, SEO, 404 de otros idiomas y accesibilidad. */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ecc-consent-v1", "{}"));
});

const slugs = [
  "epr-packaging-checker-spain",
  "oss-ioss-checker",
  "fiscal-representative-checker",
  "gpsr-checker",
  "amazon-fba-spain-checker",
  "ce-marking-labelling-checker",
  "european-market-entry-assessment",
  "eu-vat-compliance-calendar",
];

/** Pie con la dirección de contacto (36 caracteres): sin scroll horizontal a 320 px (D-067). */
for (const url of ["/", "/contacto/", "/en/", "/de/"]) {
  test(`pie sin scroll horizontal a 320 px: ${url}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(url);
    const mail = page.locator('footer a[href^="mailto:"]');
    await expect(mail).toBeVisible();
    const m = await page.evaluate(() => {
      const a = document.querySelector('footer a[href^="mailto:"]')!.getBoundingClientRect();
      return { scroll: document.documentElement.scrollWidth, inner: window.innerWidth, right: a.right };
    });
    expect(m.scroll).toBeLessThanOrEqual(m.inner);
    expect(m.right).toBeLessThanOrEqual(m.inner);
  });
}

const main = (page: Page) => page.locator("#content");

test("índice /en/tools/: ocho herramientas en inglés con enlaces válidos", async ({ page }) => {
  const r = await page.goto("/en/tools/");
  expect(r?.status()).toBe(200);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toContainText("Free tools");
  for (const slug of slugs) await expect(main(page).locator(`a[href="/en/tools/${slug}/"]`)).toHaveCount(1);
  expect(await page.locator('link[rel="alternate"][hreflang="es-ES"]').getAttribute("href")).toContain("/herramientas/");
  expect(await page.locator('link[rel="alternate"][hreflang="x-default"]').getAttribute("href")).toContain("/en/tools/");
});

test("EPR de principio a fin: resultado en inglés y paso al formulario inglés", async ({ page }) => {
  await page.goto("/en/tools/epr-packaging-checker-spain/");
  await expect(page.locator("h1")).toContainText("packaging and EPR registrations");
  // Sin establecimiento marcado de antemano: el paso no avanza sin elegir
  await page.getByRole("button", { name: "Next" }).click();
  await expect(main(page).getByRole("alert")).toContainText("Choose where your company is established");
  await expect(main(page).getByText("Question 1 of 3")).toBeVisible();
  await main(page).getByText("Outside the EU (China, USA, other)").click();
  await expect(main(page).getByRole("alert")).toHaveCount(0);
  await page.getByRole("button", { name: "Next" }).click();
  await main(page).getByText("Germany", { exact: true }).click();
  await main(page).getByText("France", { exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "See result" }).click();
  await expect(main(page).getByText("Your obligations map")).toBeVisible();
  await expect(main(page).getByText("LUCID and dual system in Germany")).toBeVisible();
  await expect(main(page).getByText("Unique identifier (IDU) for packaging in France")).toBeVisible();
  await expect(main(page).getByText(/Result generated automatically from general rules/)).toBeVisible();
  // Nada en español en el resultado
  expect(await page.locator(".tool-result").innerText()).not.toMatch(/Registro|envases|obligaci/i);
  await page.locator(".tool-result").getByRole("button", { name: "Request a quote", exact: true }).click();
  await expect(page).toHaveURL(/\/en\/packaging-registration-spain\/\?need=packaging.*#quote$/);
  await expect(page.locator("#quote")).toBeVisible();
  await expect(page.locator("#quote")).toContainText("Quote in 3 steps");
});

test("representante fiscal: empresa fuera de la UE que se registra en España", async ({ page }) => {
  await page.goto("/en/tools/fiscal-representative-checker/");
  // Sin establecimiento marcado de antemano no hay resultado
  await expect(page.getByTestId("quick-findings")).toHaveCount(0);
  await page.getByText("Outside the EU (China, USA, other)").click();
  await page.getByRole("group", { name: /In which countries/ }).getByText("Spain", { exact: true }).click();
  await expect(page.getByTestId("quick-findings")).toContainText("In Spain you need a fiscal representative");
  await page.locator(".tool-result").getByRole("link", { name: "Request a quote", exact: true }).click();
  await expect(page).toHaveURL(/\/en\/fiscal-representative-spain\/\?need=fiscal-rep.*#quote$/);
  await expect(page.locator("#quote")).toBeVisible();
});

test("etiquetado CE, calendario y entrada en el mercado funcionan en inglés", async ({ page }) => {
  await page.goto("/en/tools/ce-marking-labelling-checker/");
  await expect(page.getByTestId("labelling-rules")).toContainText("Directive 2014/35/EU");
  await expect(page.getByTestId("labelling-rules")).toContainText("CE marking");
  await page.getByText("Contains batteries").click();
  await expect(page.getByTestId("labelling-rules")).toContainText("Regulation (EU) 2023/1542");

  await page.goto("/en/tools/eu-vat-compliance-calendar/");
  await expect(main(page).getByText(/Indicative calendar \d{4}/)).toBeVisible();
  await expect(main(page).getByText("Form 369").first()).toBeVisible();
  await expect(main(page).getByText(/One-Stop Shop \(OSS\) return/).first()).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Add to my calendar (.ics)" }).click();
  expect((await download).suggestedFilename()).toMatch(/^eu-compliance-calendar-\d{4}\.ics$/);

  await page.goto("/en/tools/european-market-entry-assessment/");
  await main(page).getByText("Outside the EU (China, USA, other)").click();
  for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "See result" }).click();
  await expect(main(page).getByText("Your obligations map")).toBeVisible();
  await expect(main(page).getByRole("heading", { name: "Registrations and returns by country" })).toBeVisible();
  await expect(main(page).getByRole("table")).toBeVisible();
});

test("amazon FBA y OSS/IOSS: recorrido completo en inglés", async ({ page }) => {
  await page.goto("/en/tools/amazon-fba-spain-checker/");
  await main(page).getByText("Outside the EU (China, USA, other)").click();
  await page.getByRole("button", { name: "Next" }).click();
  await main(page).getByText("Pan-European FBA: Amazon distributes my stock").click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "See result" }).click();
  await expect(main(page).getByText("Pan-European FBA: Amazon may store stock in Germany, France, Italy, Spain and Poland")).toBeVisible();

  await page.goto("/en/tools/oss-ioss-checker/");
  await main(page).getByText("Another EU country", { exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await main(page).getByText("Germany", { exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await main(page).getByText("More than €10,000").click();
  await page.getByRole("button", { name: "See result" }).click();
  await expect(main(page).getByText("Destination-country VAT and the One-Stop Shop (OSS)")).toBeVisible();
});

test("SEO: hreflang recíproco ES↔EN, sitemap y llms.txt incluyen las herramientas inglesas", async ({ page, request }) => {
  await page.goto("/en/tools/oss-ioss-checker/");
  const es = await page.locator('link[rel="alternate"][hreflang="es-ES"]').getAttribute("href");
  const en = await page.locator('link[rel="alternate"][hreflang="en"]').getAttribute("href");
  expect(es).toContain("/herramientas/evaluador-oss-ioss/");
  expect(en).toContain("/en/tools/oss-ioss-checker/");
  expect(await page.locator('link[rel="alternate"][hreflang="x-default"]').getAttribute("href")).toBe(en);
  await expect(page.locator('script[type="application/ld+json"]').first()).toBeAttached();

  await page.goto("/herramientas/evaluador-oss-ioss/");
  expect(await page.locator('link[rel="alternate"][hreflang="en"]').getAttribute("href")).toContain("/en/tools/oss-ioss-checker/");
  // una herramienta sin versión inglesa no declara alternativas inglesas
  await page.goto("/herramientas/evaluador-dac7/");
  await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveCount(0);

  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const slug of slugs) expect(sitemap).toContain(`/en/tools/${slug}/`);
  expect(sitemap).toContain("/en/tools/</loc>");
  const llms = await (await request.get("/llms.txt")).text();
  for (const slug of slugs) expect(llms).toContain(`/api/md/en/tools/${slug}/`);
  const md = await request.get("/api/md/en/tools/gpsr-checker/");
  expect(md.status()).toBe(200);
  const mdText = await md.text();
  expect(mdText).toContain("# GPSR checker");
  expect(mdText).toContain("/en/gpsr-compliance-spain/#quote");
  expect(mdText).not.toContain("/presupuesto/");
});

test("los demás idiomas dan 404 en /xx/tools/", async ({ request }) => {
  for (const l of ["fr", "de", "it", "nl"]) {
    expect((await request.get(`/${l}/tools/`)).status(), `/${l}/tools/`).toBe(404);
    expect((await request.get(`/${l}/tools/oss-ioss-checker/`)).status(), `/${l}/tools/oss-ioss-checker/`).toBe(404);
  }
  expect((await request.get("/en/tools/no-such-tool/")).status()).toBe(404);
});

test("la página de intención inglesa enlaza a la herramienta inglesa", async ({ page }) => {
  await page.goto("/en/fiscal-representative-spain/");
  await expect(main(page).locator('a[href="/en/tools/fiscal-representative-checker/"]')).toBeVisible();
});

test("accesibilidad: sin infracciones graves de axe en las rutas inglesas de herramientas", async ({ page }) => {
  const { default: AxeBuilder } = await import("@axe-core/playwright");
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const path of ["/en/tools/", "/en/tools/epr-packaging-checker-spain/", "/en/tools/fiscal-representative-checker/", "/en/tools/eu-vat-compliance-calendar/", "/en/tools/ce-marking-labelling-checker/", "/en/tools/european-market-entry-assessment/"]) {
    await page.goto(path);
    await page.waitForTimeout(300);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const serious = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes.length}`), path).toEqual([]);
  }
  // Resultado de una herramienta (estado con hallazgos)
  await page.goto("/en/tools/epr-packaging-checker-spain/");
  await page.locator("#content").getByText("Outside the EU (China, USA, other)").click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.locator("#content").getByText("Germany", { exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "See result" }).click();
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
});
