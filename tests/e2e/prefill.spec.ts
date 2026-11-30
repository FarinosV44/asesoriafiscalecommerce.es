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

test("español: con diagnóstico, se evalúa en servidor y la solicitud lleva los hallazgos (sin enviar de verdad)", async ({ page }) => {
  const url = buildQuoteUrl(ORIGIN, {
    lang: "es",
    services: ["epr"],
    diagnosis: { tool: "evaluador-epr-envases", answers: { ...emptyAnswers, establishment: "NON_EU", markets: ["DE", "FR"], products: ["electronics"], ownBrand: true } },
    campaign: "check_epr_obligations",
  });
  // Se intercepta el envío: no llega al servidor y no gasta el límite de solicitudes por IP.
  let sent: Record<string, any> | undefined;
  await page.route("**/api/leads/", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, reference: "ECC-20260101-ABC123" }) });
  });
  await page.goto(local(url));
  // Sin establecimiento ni mercados en parámetros: salen del diagnóstico
  await expect(page.getByText(/Diagnóstico de «Evaluador EPR/)).toBeVisible();
  await expect(page.getByText(/\d+ obligaciones identificadas, \d+ a revisar/)).toBeVisible();
  await expect(radio(page, "Fuera de la UE (China, EE. UU., otros)")).toBeChecked();
  await expect(box(page, "Alemania")).toBeChecked();
  await expect(box(page, "Francia")).toBeChecked();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(box(page, "EPR y registro de envases")).toBeChecked();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("checkbox", { name: /Adjuntar a la solicitud el resultado del diagnóstico \([1-9]\d* puntos\)/ })).toBeChecked();
  await page.getByLabel("Nombre").fill("Prueba enlace");
  await page.getByLabel("Correo electrónico").fill("enlace@example.com");
  await page.getByLabel(/He leído la/).check();
  await page.waitForTimeout(2100); // trampa de tiempo antibots
  await page.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect(page.getByText("ECC-20260101-ABC123")).toBeVisible();
  expect(sent?.funnel).toBe("tool");
  expect(sent?.tool.slug).toBe("evaluador-epr-envases");
  expect(sent?.tool.rulesVersion).toMatch(/^\d{4}\.\d{2}-r\d+$/);
  expect(sent?.tool.findings.length).toBeGreaterThan(0);
  expect(sent?.tool.findings.every((f: { level: string; area: string; title: string }) => f.level && f.area && f.title && f.level !== "not_applicable")).toBe(true);
  expect(sent?.services).toEqual(["epr"]); // los parámetros explícitos mandan sobre los servicios del diagnóstico
  expect(sent?.establishment).toBe("NON_EU");
});

test("español: los parámetros del enlace mandan sobre el diagnóstico y sobre lo marcado antes; lo que no traen se conserva", async ({ page }) => {
  // Marcado previo en la sesión (otra visita): Italia, OSS y situación
  await page.goto("/presupuesto/");
  await pick(page, "Italia");
  await pick(page, "Voy a empezar a vender");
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
  await expect(box(page, "Alemania")).not.toBeChecked(); // los parámetros explícitos tapan los mercados del diagnóstico
  await expect(radio(page, "Otro país de la UE")).toBeChecked(); // del diagnóstico: el enlace no trae establecimiento
  await expect(radio(page, "Voy a empezar a vender")).toBeChecked(); // la sesión se conserva donde el enlace no dice nada
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(box(page, "Seguridad y cumplimiento de productos (GPSR)")).toBeChecked();
  await expect(box(page, "OSS / IOSS")).not.toBeChecked();
});

test("español: ?servicio= de las herramientas rápidas suma a lo marcado en la sesión; solo ?servicios= sustituye", async ({ page }) => {
  await page.goto("/presupuesto/");
  await expect(page.locator("fieldset input:checked")).toHaveCount(0);
  await pick(page, "Alemania");
  await page.getByRole("button", { name: "Continuar" }).click();
  await pick(page, "OSS / IOSS");
  await page.goto("/presupuesto/?desde=herramienta&servicio=gpsr");
  await expect(box(page, "Alemania")).toBeChecked();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(box(page, "Seguridad y cumplimiento de productos (GPSR)")).toBeChecked();
  await expect(box(page, "OSS / IOSS")).toBeChecked(); // suma, no sustituye
  await expect(page.getByText(/Diagnóstico de «/)).toHaveCount(0);
  // Solo ?servicios= (plural) sustituye
  await page.goto("/presupuesto/?servicios=vat");
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(box(page, "Registro y declaraciones de IVA")).toBeChecked();
  await expect(box(page, "OSS / IOSS")).not.toBeChecked();
  await expect(box(page, "Seguridad y cumplimiento de productos (GPSR)")).not.toBeChecked();
});

test("español: al recargar el mismo enlace manda la sesión, no la URL", async ({ page }) => {
  const url = buildQuoteUrl(ORIGIN, { lang: "es", services: ["epr"], markets: ["DE", "FR"], establishment: "NON_EU", campaign: "t" });
  await page.goto(local(url));
  await expect(box(page, "Francia")).toBeChecked();
  await pick(page, "Francia"); // la persona corrige el enlace
  await pick(page, "Italia");
  await expect(box(page, "Francia")).not.toBeChecked();
  await page.reload();
  await expect(box(page, "Alemania")).toBeChecked();
  await expect(box(page, "Francia")).not.toBeChecked();
  await expect(box(page, "Italia")).toBeChecked();
  // Un enlace distinto en la misma pestaña sí se aplica
  await page.goto(local(buildQuoteUrl(ORIGIN, { lang: "es", services: ["vat"], markets: ["PT"], campaign: "t" })));
  await expect(box(page, "Portugal")).toBeChecked();
  await expect(box(page, "Alemania")).not.toBeChecked();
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

test("inglés: si el enlace trae necesidades, son las suyas y la de la página no se suma", async ({ page }) => {
  await page.goto("/en/epr-authorised-representative-spain/?need=vat,gpsr&country=DE#quote");
  const card = page.locator("#quote");
  await expect(card.getByLabel("Where is your company established?")).toHaveValue("DE");
  await card.getByRole("button", { name: "Continue" }).click();
  await expect(box(card, "Spanish VAT registration")).toBeChecked();
  await expect(box(card, "GPSR / product safety")).toBeChecked();
  await expect(box(card, "EPR authorised representative")).not.toBeChecked();
  await expect(card.getByRole("checkbox", { checked: true })).toHaveCount(2);
});
