import { expect, test } from "@playwright/test";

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
