import { expect, test, type Locator, type Page } from "@playwright/test";
import { buildQuoteUrl } from "../../src/lib/prefill";
import { emptyAnswers } from "../../src/rules/engine";

/**
 * Enlaces prellenados (los que construye el MCP con buildQuoteUrl): se abren tal cual y se comprueba lo que queda marcado
 * en el formulario, no solo la URL. Ninguna prueba envía la solicitud.
 */
const ORIGIN = "https://asesoriafiscalecommerce.es";

/** Ruta + parámetros + hash de un enlace generado, sin el origen de producción: se abre contra el servidor de pruebas. */
function local(url: string): string {
  const u = new URL(url);
  return u.pathname + u.search + u.hash;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ecc-consent-v1", "{}"));
});

const radio = (scope: Page | Locator, name: string) => scope.getByRole("radio", { name, exact: true });
const box = (scope: Page | Locator, name: string) => scope.getByRole("checkbox", { name, exact: true });
/** Los chips ocultan el input: se marca y desmarca pulsando la etiqueta, como una persona. */
const pick = (scope: Page | Locator, name: string) => scope.locator("label").filter({ hasText: new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\s*$`) }).click();

test("español: servicios, mercados, establecimiento, canales, volumen y situación quedan marcados y son editables", async ({ page }) => {
  const url = buildQuoteUrl(ORIGIN, {
    lang: "es",
    services: ["epr", "rep"],
    markets: ["DE", "FR"],
    establishment: "NON_EU",
    channels: ["amazon_fba"],
    volume: "lt10k",
    situation: "expanding",
    campaign: "request_compliance_quote",
  });
  await page.goto(local(url));
  // Paso 1: dónde está la empresa, dónde vende y situación
  await expect(radio(page, "Fuera de la UE (China, EE. UU., otros)")).toBeChecked();
  await expect(box(page, "Alemania")).toBeChecked();
  await expect(box(page, "Francia")).toBeChecked();
  await expect(box(page, "España")).not.toBeChecked();
  await expect(radio(page, "Ya vendo y quiero ampliar a otros países")).toBeChecked();
  await expect(radio(page, "Voy a empezar a vender")).not.toBeChecked();
  // No hay diagnóstico: sin aviso
  await expect(page.getByText(/Diagnóstico de «/)).toHaveCount(0);
  // Editable: se cambia una marca y se conserva al avanzar
  await pick(page, "Francia");
  await page.getByRole("button", { name: "Continuar" }).click();
  // Paso 2: servicios, canales y volumen
  await expect(box(page, "EPR y registro de envases")).toBeChecked();
  await expect(box(page, "Representación fiscal o autorizada")).toBeChecked();
  await expect(box(page, "Registro y declaraciones de IVA")).not.toBeChecked();
  await expect(box(page, "Amazon FBA")).toBeChecked();
  await expect(box(page, "Shopify")).not.toBeChecked();
  await expect(page.locator("#qq-volume")).toHaveValue("lt10k");
  await page.getByRole("button", { name: "Continuar" }).click();
  // Paso 3: el resumen refleja lo marcado y los datos de contacto siguen vacíos
  const summary = page.getByText("Resumen").locator("..");
  await expect(summary).toContainText("Fuera de la UE");
  await expect(summary).toContainText("Alemania");
  await expect(summary).not.toContainText("Francia");
  await expect(summary).toContainText("Representación fiscal o autorizada");
  await expect(page.getByLabel("Nombre")).toHaveValue("");
  await expect(page.getByLabel("Correo electrónico")).toHaveValue("");
});

test("español: con diagnóstico, se valida en servidor y se ofrece adjuntarlo sin hallazgos", async ({ page }) => {
  const url = buildQuoteUrl(ORIGIN, {
    lang: "es",
    services: ["epr"],
    diagnosis: { tool: "evaluador-epr-envases", answers: { ...emptyAnswers, establishment: "NON_EU", markets: ["DE", "FR"], products: ["electronics"], ownBrand: true } },
    campaign: "check_epr_obligations",
  });
  await page.goto(local(url));
  // Sin establecimiento ni mercados en parámetros: salen del diagnóstico
  await expect(page.getByText(/Diagnóstico de «Evaluador EPR/)).toBeVisible();
  await expect(page.getByText("Hemos rellenado los datos que venían en el enlace")).toBeVisible();
  await expect(radio(page, "Fuera de la UE (China, EE. UU., otros)")).toBeChecked();
  await expect(box(page, "Alemania")).toBeChecked();
  await expect(box(page, "Francia")).toBeChecked();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(box(page, "EPR y registro de envases")).toBeChecked();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("checkbox", { name: /Indicar en la solicitud el diagnóstico «Evaluador EPR/ })).toBeChecked();
});

test("español: los parámetros del enlace mandan sobre el diagnóstico y sobre lo marcado antes en la sesión", async ({ page }) => {
  // Marcado previo en la sesión (otra visita): Italia y OSS
  await page.goto("/presupuesto/");
  await pick(page, "Italia");
  await page.getByRole("button", { name: "Continuar" }).click();
  await pick(page, "OSS / IOSS");
  const url = buildQuoteUrl(ORIGIN, {
    lang: "es",
    services: ["gpsr"],
    markets: ["PT"],
    diagnosis: { tool: "evaluador-epr-envases", answers: { ...emptyAnswers, establishment: "EU", markets: ["DE"], products: ["electronics"] } },
    campaign: "t",
  });
  await page.goto(local(url));
  await expect(box(page, "Portugal")).toBeChecked();
  await expect(box(page, "Italia")).not.toBeChecked();
  await expect(box(page, "Alemania")).not.toBeChecked();
  await expect(radio(page, "Otro país de la UE")).toBeChecked(); // del diagnóstico: el enlace no trae establecimiento
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(box(page, "Seguridad y cumplimiento de productos (GPSR)")).toBeChecked();
  await expect(box(page, "OSS / IOSS")).not.toBeChecked();
});

test("español: sin parámetros el formulario está vacío, y ?servicio= y ?desde= siguen funcionando", async ({ page }) => {
  await page.goto("/presupuesto/");
  await expect(page.locator("fieldset input:checked")).toHaveCount(0);
  await page.evaluate(() => sessionStorage.clear());
  await page.goto("/presupuesto/?servicio=oss&desde=herramienta");
  await pick(page, "Alemania");
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(box(page, "OSS / IOSS")).toBeChecked();
  await expect(page.getByText(/Diagnóstico de «/)).toHaveCount(0);
});

test("español: códigos desconocidos y datos personales en la URL se ignoran", async ({ page }) => {
  await page.goto("/presupuesto/?servicios=epr,magia&mercados=XX,DE&nombre=Ana%20Prueba&email=ana@example.com&telefono=600123123&empresa=ACME&mensaje=hola&diagnostico=evaluador-epr-envases&respuestas=%21%21%21");
  await expect(box(page, "Alemania")).toBeChecked();
  await expect(page.getByText(/Diagnóstico de «/)).toHaveCount(0);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(box(page, "EPR y registro de envases")).toBeChecked();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByLabel("Nombre")).toHaveValue("");
  await expect(page.getByLabel("Correo electrónico")).toHaveValue("");
  await expect(page.getByLabel("Teléfono")).toHaveValue("");
  await expect(page.getByLabel("Empresa o tienda")).toHaveValue("");
  await expect(page.getByLabel("Cuéntanos algo más")).toHaveValue("");
});

test("inglés: varias necesidades, país y embudo EPR quedan marcados en la página de la primera necesidad", async ({ page }) => {
  const url = buildQuoteUrl(ORIGIN, {
    lang: "en",
    services: [],
    needs: ["epr-rep", "packaging", "vat"],
    country: "CN",
    eprFunnel: { materials: ["glass", "plastic"], tonnes: "gt50", flow: "both", scheme: "no" },
    campaign: "request_authorised_representative",
  });
  expect(new URL(url).pathname).toBe("/en/epr-authorised-representative-spain/");
  await page.goto(local(url));
  const card = page.locator("#quote");
  // Paso 1: país
  await expect(card.getByLabel("Where is your company established?")).toHaveValue("CN");
  await card.getByRole("button", { name: "Continue" }).click();
  // Paso 2: todas las necesidades del enlace, no solo la de la página
  await expect(box(card, "EPR authorised representative")).toBeChecked();
  await expect(box(card, "Packaging registration")).toBeChecked();
  await expect(box(card, "Spanish VAT registration")).toBeChecked();
  await expect(box(card, "Fiscal representative")).not.toBeChecked();
  // Embudo EPR
  const epr = card.getByRole("group", { name: "About your packaging" });
  await expect(box(epr, "Glass")).toBeChecked();
  await expect(box(epr, "Plastic")).toBeChecked();
  await expect(box(epr, "Metal")).not.toBeChecked();
  await expect(radio(epr, "Over 50 tonnes")).toBeChecked();
  await expect(radio(epr, "Both")).toBeChecked();
  await expect(radio(epr, "No")).toBeChecked();
  // Editable
  await pick(card, "Spanish VAT registration");
  await pick(card, "Fiscal representative");
  await expect(box(card, "Spanish VAT registration")).not.toBeChecked();
  // Resumen del paso 3 sin enviar
  await card.getByRole("button", { name: "Continue" }).click();
  await expect(card.getByText(/EPR authorised representative, Packaging registration, Fiscal representative/)).toBeVisible();
  await expect(card.getByLabel("Name", { exact: true })).toHaveValue("");
  await expect(card.getByLabel("Email", { exact: true })).toHaveValue("");
});

test("inglés: necesidades deducidas de servicios y sin embudo EPR cuando no hay envases", async ({ page }) => {
  const url = buildQuoteUrl(ORIGIN, { lang: "en", services: ["rep", "vat", "gpsr"], country: "US", campaign: "request_compliance_quote" });
  expect(new URL(url).searchParams.get("need")).toBe("fiscal-rep,vat,gpsr");
  await page.goto(local(url));
  const card = page.locator("#quote");
  await expect(card.getByLabel("Where is your company established?")).toHaveValue("US");
  await card.getByRole("button", { name: "Continue" }).click();
  await expect(box(card, "Fiscal representative")).toBeChecked();
  await expect(box(card, "Spanish VAT registration")).toBeChecked();
  await expect(box(card, "GPSR / product safety")).toBeChecked();
  await expect(box(card, "Packaging registration")).not.toBeChecked();
  await expect(card.getByRole("group", { name: "About your packaging" })).toHaveCount(0);
});

test("inglés: la página sin parámetros solo marca su necesidad", async ({ page }) => {
  await page.goto("/en/vat-registration-spain/");
  const card = page.locator("#quote");
  await expect(card.getByLabel("Where is your company established?")).toHaveValue("");
  await card.getByLabel("Where is your company established?").selectOption("DE");
  await card.getByRole("button", { name: "Continue" }).click();
  await expect(card.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await expect(box(card, "Spanish VAT registration")).toBeChecked();
});
