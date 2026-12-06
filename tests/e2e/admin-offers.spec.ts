import { expect, test, type Page } from "@playwright/test";
import type http from "node:http";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { offersMock } from "./helpers/mock-offers";
import { expectMenuFits, expectSelected, openSelect, pickOption } from "./helpers/premium-select";
import { sessionCookie, startMockSupabase } from "./helpers/mock-supabase";

/**
 * /admin/ofertas/ (OFFERS O2) de extremo a extremo contra un servidor compilado y un Supabase simulado (tests/e2e/helpers/mock-offers.ts):
 * listado con filtros, alta con total en vivo, ficha en cada estado (acciones según el estado, aviso de pago en curso), envío con el
 * enlace mostrado una vez y copiable. En 390, 1280 y 1920 px: nada desborda ni se corta, axe sin violaciones (390 y 1280) y capturas
 * en docs/screenshots/offers-o2/. Se lanza con `npm run build && npm run test:e2e:offers` (scripts/e2e-offers-o2.mjs).
 */
test.skip(!process.env.E2E_ADMIN_MOCK, "necesita un servidor arrancado contra el Supabase simulado (E2E_ADMIN_MOCK=1)");

const MOCK_PORT = Number(process.env.E2E_MOCK_SUPABASE_PORT ?? 54501);
const SHOTS = path.resolve(process.cwd(), "docs/screenshots/offers-o2");
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"];
const VIEWPORTS = [
  { name: "390", width: 390, height: 844 },
  { name: "768", width: 768, height: 1024 },
  { name: "1024", width: 1024, height: 768 },
  { name: "1280", width: 1280, height: 900 },
  { name: "1920", width: 1920, height: 1080 },
] as const;

const state = offersMock();
let mock: http.Server;
test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  mock = await startMockSupabase(MOCK_PORT, state.extra);
});
test.afterAll(async () => {
  await new Promise((r) => mock?.close(r));
});
test.beforeEach(async ({ context, baseURL }) => {
  const [name, ...rest] = sessionCookie("admin-stale-totp", { aal: "aal2", totpAgeH: 0.01 }).split("=");
  await context.addCookies([{ name: name!, value: rest.join("="), url: baseURL! }]);
});
test.use({ httpCredentials: { username: process.env.ADMIN_USER ?? "t", password: process.env.ADMIN_PASSWORD ?? "t" } });

const ID = (n: number) => `e3000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** Nada se sale del ancho ni queda cortado por un contenedor con desplazamiento interno. */
async function expectNoOverflow(page: Page, label: string) {
  const r = await page.evaluate(() => {
    const vw = window.innerWidth;
    const bad: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      const b = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (b.width === 0 || b.height === 0 || cs.visibility === "hidden" || cs.display === "none") continue;
      if (el.closest(".sr-only, svg")) continue;
      const tag = `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)}`;
      if (b.right > vw + 1 || b.left < -1) bad.push(`fuera del ancho: ${tag} [${Math.round(b.left)}..${Math.round(b.right)}]`);
      // texto cortado: un contenedor que oculta o desplaza lo que no cabe
      if ((cs.overflowX === "auto" || cs.overflowX === "scroll" || cs.overflowX === "hidden") && el.scrollWidth > el.clientWidth + 1 && !["html", "body"].includes(el.tagName.toLowerCase()))
        bad.push(`contenido cortado en ${tag} (${el.scrollWidth} > ${el.clientWidth})`);
      if (cs.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1) bad.push(`texto truncado con puntos suspensivos en ${tag}`);
    }
    return { sw: document.documentElement.scrollWidth, vw, bad: bad.slice(0, 8) };
  });
  expect(r.sw, `${label}: scrollWidth`).toBeLessThanOrEqual(r.vw);
  expect(r.bad, label).toEqual([]);
}

async function expectNoAxeViolations(page: Page, label: string) {
  const { default: AxeBuilder } = await import("@axe-core/playwright");
  const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), label).toEqual([]);
}

async function open(page: Page, url: string, vp: (typeof VIEWPORTS)[number]) {
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const res = await page.goto(url);
  expect(res?.status(), url).toBe(200);
}
const shot = (page: Page, name: string, vp: (typeof VIEWPORTS)[number]) => page.screenshot({ path: path.join(SHOTS, `${name}-${vp.name}.png`), fullPage: true });

for (const vp of VIEWPORTS) {
  test.describe(`a ${vp.name} px`, () => {
    const checks = async (page: Page, label: string, axe: boolean) => {
      await expectNoOverflow(page, `${label} @${vp.name}`);
      if (axe && vp.width <= 1280) await expectNoAxeViolations(page, `${label} @${vp.name}`);
    };

    test("listado: todos los estados, importes sin IVA con formato, aviso de pago en curso, sin cortes", async ({ page }) => {
      await open(page, "/admin/ofertas/", vp);
      await expect(page.getByRole("heading", { level: 1, name: "Ofertas personalizadas" })).toBeVisible();
      const visible = page.locator(vp.width >= 1280 ? "table tbody tr" : "ul[aria-label='Ofertas'] > li");
      await expect(visible).toHaveCount(8);
      await expect(page.getByText("Pago en curso más de 7 días").locator("visible=true").first()).toBeVisible();
      await expect(page.getByText("900,00 €").locator("visible=true").first()).toBeVisible();
      await expect(page.getByText(/sin IVA/i).locator("visible=true").first()).toBeVisible();
      await expect(page.getByText(/cuota recurrente están cerradas/i)).toBeVisible();
      if (vp.width >= 1280) {
        // M1: la cabecera numérica se alinea a la derecha como sus cifras
        expect(await page.getByRole("columnheader", { name: "Importe sin IVA" }).evaluate((el) => getComputedStyle(el).textAlign)).toBe("right");
      } else {
        // H2: por debajo de xl, tarjetas (dos columnas desde 768, sin cortes ni huecos de la última si es impar)
        const cols = await page.locator("ul[aria-label='Ofertas']").evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
        expect(cols).toBe(vp.width >= 768 ? 2 : 1);
        await expect(page.locator("table")).toBeHidden();
      }
      // M2: enviada y vista no usan el tono de peligro; solo «Rechazada» lo usa
      const pillBg = (name: string) => page.locator("span", { hasText: new RegExp(`^${name}$`) }).locator("visible=true").first().evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(await pillBg("Enviada")).not.toBe(await pillBg("Rechazada"));
      await checks(page, "listado", true);
      await shot(page, "01-listado", vp);
    });

    test("listado: filtrar por estado y por búsqueda; sin resultados hay estado vacío con salida", async ({ page }) => {
      await open(page, "/admin/ofertas/?estado=paid", vp);
      await expect(page.locator(vp.width >= 1280 ? "table tbody tr" : "ul[aria-label='Ofertas'] > li")).toHaveCount(2);
      await open(page, "/admin/ofertas/?q=ECC-O-2026-0003", vp);
      await expect(page.locator(vp.width >= 1280 ? "table tbody tr" : "ul[aria-label='Ofertas'] > li")).toHaveCount(1);
      await open(page, "/admin/ofertas/?q=nadie-con-este-nombre", vp);
      await expect(page.getByText("Ninguna oferta con este filtro")).toBeVisible();
      await checks(page, "listado vacío", true);
      await shot(page, "02-listado-vacio", vp);
    });

    test("selectores del panel: el menú abierto cabe en la ventana con el tema del panel, el filtro sigue siendo un GET y la cuota cerrada no se elige", async ({ page }) => {
      await open(page, "/admin/ofertas/", vp);
      const status = page.getByLabel("Estado");
      await openSelect(status);
      await expectMenuFits(status);
      // El menú se pinta dentro del tema del panel (.adm): radio de 6 px y no el de 20 px del kit de la plataforma.
      const menu = page.locator(".app-menu");
      expect(await menu.evaluate((el) => !!el.closest(".adm") && getComputedStyle(el).borderTopLeftRadius)).toBe("6px");
      if (["390", "1280"].includes(vp.name)) {
        await page.waitForTimeout(300); // que termine la animación de apertura antes de la captura
        await page.screenshot({ path: path.join(SHOTS, `09-selector-filtro-${vp.name}.png`) });
      }
      await page.keyboard.press("Escape");
      await pickOption(status, "paid");
      await page.getByRole("button", { name: "Filtrar" }).click();
      await expect(page).toHaveURL(/\/admin\/ofertas\/\?(?:.*&)?estado=paid(?:&|$)/);
      await expectSelected(page.getByLabel("Estado"), "paid");
      await checks(page, "filtro con el selector del panel", true);

      await open(page, "/admin/ofertas/nueva/", vp);
      const billing = page.getByLabel("Cobro");
      await openSelect(billing);
      await expectMenuFits(billing);
      const closed = page.getByRole("option", { name: /cerrada por ahora/ });
      await expect(closed.first()).toHaveAttribute("aria-disabled", "true");
      if (["390", "1280"].includes(vp.name)) {
        await page.waitForTimeout(300); // que termine la animación de apertura antes de la captura
        await page.screenshot({ path: path.join(SHOTS, `10-selector-cobro-${vp.name}.png`) });
      }
      // Elegir una opción cerrada no hace nada: el menú sigue abierto y el valor es el mismo.
      await closed.first().click({ force: true }); // aria-disabled: Playwright no la considera accionable, un clic real sí llega
      await expect(billing.and(page.getByRole("combobox"))).toHaveAttribute("aria-expanded", "true");
      await expectSelected(billing, "one_off");
      await page.keyboard.press("Escape");
      await expect(page.locator("input[type=hidden][name=billing_interval]")).toHaveValue("one_off");
      await checks(page, "nueva oferta con el selector del panel", true);
    });

    test("nueva oferta: total en vivo, filas que se añaden y se quitan, cuotas bloqueadas, error sin perder lo escrito", async ({ page }) => {
      await open(page, "/admin/ofertas/nueva/", vp);
      await expect(page.getByRole("heading", { level: 1, name: "Nueva oferta" })).toBeVisible();
      await page.getByLabel("Correo del destinatario (obligatorio)").fill("nuevo.cliente@example.test");
      await page.getByLabel("Título (obligatorio)").fill("Alta en el registro de IVA");
      await page.getByLabel("Descripción de la partida 1").fill("Alta");
      await page.getByLabel("Cantidad").first().fill("2");
      await page.getByLabel("Importe unitario (€, sin IVA)").first().fill("1.234,50");
      await page.getByRole("button", { name: "Añadir partida" }).click();
      await page.getByLabel("Descripción de la partida 2").fill("Gestión");
      await page.getByLabel("Importe unitario (€, sin IVA)").nth(1).fill("0,10");
      await expect(page.locator("p[aria-live=polite]")).toContainText("2.469,10 €");
      await openSelect(page.getByLabel("Cobro"));
      await expect(page.getByRole("option", { name: /Cuota mensual/ })).toHaveAttribute("aria-disabled", "true");
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: /Quitar la partida 2/ }).click();
      await expect(page.locator("p[aria-live=polite]")).toContainText("2.469,00 €");
      await page.getByRole("button", { name: /Quitar la partida 2/ }).click(); // la fila vacía que sobraba: el formulario nace con dos
      // L6: con una sola partida no hay «Quitar» (ni desactivado ni sin explicar)
      await expect(page.getByRole("button", { name: /Quitar/ })).toHaveCount(0);
      // L2: la ayuda de la plantilla se ve y está enlazada al campo
      await expect(page.locator("#plantilla-ayuda")).toBeVisible();
      await expect(page.getByLabel("Plantilla de encargo (opcional)")).toHaveAttribute("aria-describedby", "plantilla-ayuda");
      await checks(page, "nueva", true);
      await shot(page, "03-nueva", vp);
    });

    test("nueva oferta con una partida rota: error nombrado, fila marcada y enlazada, aviso plural de partidas sin completar", async ({ page }) => {
      await open(page, "/admin/ofertas/nueva/", vp);
      await page.getByLabel("Correo del destinatario (obligatorio)").fill("flujo@example.test");
      await page.getByLabel("Título (obligatorio)").fill("Con importe roto");
      await page.getByLabel("Descripción de la partida 1").fill("Servicio");
      await page.getByLabel("Importe unitario (€, sin IVA)").first().fill("900");
      await page.getByRole("button", { name: "Añadir partida" }).click();
      await page.getByLabel("Descripción de la partida 2").fill("Gestión");
      await page.getByLabel("Importe unitario (€, sin IVA)").nth(1).fill("abc");
      await expect(page.getByText("1 partida sin completar")).toBeVisible();
      await page.getByRole("button", { name: "Añadir partida" }).click();
      await page.getByLabel("Descripción de la partida 3").fill("Otra");
      await expect(page.getByText("2 partidas sin completar")).toBeVisible();
      await page.getByRole("button", { name: /Quitar la partida 3/ }).click();
      await page.getByRole("button", { name: "Crear borrador" }).click();
      const alert = page.getByRole("alert").filter({ hasText: "Partida 2:" });
      await expect(alert).toBeVisible();
      const price = page.getByLabel("Importe unitario (€, sin IVA)").nth(1);
      await expect(price).toHaveAttribute("aria-invalid", "true");
      await expect(page.getByLabel("Importe unitario (€, sin IVA)").first()).not.toHaveAttribute("aria-invalid", "true");
      const describedBy = await price.getAttribute("aria-describedby");
      expect(describedBy).toBe("partida-2-error");
      await expect(page.locator(`#${describedBy}`)).toHaveText("Importe no válido");
      expect(await price.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("2px");
      await expect(page.getByLabel("Título (obligatorio)")).toHaveValue("Con importe roto");
      await checks(page, "nueva con error de partida", true);
      await shot(page, "09-nueva-error-partida", vp);
      // al corregir el importe, la marca desaparece sin esperar a otro envío
      await price.fill("10");
      await expect(price).not.toHaveAttribute("aria-invalid", "true");
    });

    test("ficha de un borrador: partidas con total, plan incluido, enviar como acción principal y editar", async ({ page }) => {
      await open(page, `/admin/ofertas/${ID(1)}/`, vp);
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Representación fiscal");
      await expect(page.getByRole("button", { name: "Enviar la oferta" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Editar el borrador" })).toBeVisible();
      await expect(page.getByText("Total sin IVA").locator("visible=true").first()).toBeVisible();
      await expect(page.getByText(/Empresa · /)).toBeVisible();
      // L7: por debajo de xl, enviar/editar va antes que el resumen
      const top = async (name: string) => (await page.getByRole("heading", { name, exact: true }).first().boundingBox())!.y;
      if (vp.width < 1280) expect(await top("Enviar al destinatario")).toBeLessThan(await top("Resumen"));
      // M1: cabeceras numéricas de las partidas alineadas a la derecha (la tabla aparece desde 640 px)
      if (vp.width >= 640) {
        expect(await page.getByRole("columnheader", { name: "Importe", exact: true }).evaluate((el) => getComputedStyle(el).textAlign)).toBe("right");
        const th = (await page.getByRole("columnheader", { name: "Importe", exact: true }).boundingBox())!;
        const total = (await page.locator("tfoot td").boundingBox())!;
        expect(Math.abs(th.x + th.width - (total.x + total.width))).toBeLessThanOrEqual(1);
      }
      await checks(page, "ficha borrador", true);
      await shot(page, "04-ficha-borrador", vp);
    });

    test("ficha con pago en curso: avisa y exige confirmar antes de cancelar", async ({ page }) => {
      await open(page, `/admin/ofertas/${ID(3)}/`, vp);
      await expect(page.getByRole("alert").filter({ hasText: "Pago en curso" }).first()).toBeVisible();
      await expect(page.getByLabel("Entiendo que el cobro llegará y habrá que devolverlo")).toBeVisible();
      // L3: la huella del contenido se enseña entera (no truncada)
      await expect(page.getByText(/^[0-9a-f]{64}$/)).toBeVisible();
      // L5: las etiquetas de sesión llevan mayúscula inicial
      await expect(page.getByText("Completada", { exact: true })).toBeVisible();
      // L8: la casilla de confirmación es un objetivo táctil de al menos 44 px
      expect((await page.getByLabel("Entiendo que el cobro llegará y habrá que devolverlo").locator("xpath=ancestor::label").boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await checks(page, "ficha pago en curso", true);
      await shot(page, "05-ficha-pago-en-curso", vp);
    });

    test("ficha pagada con cuota: rechazar y devolver, cancelar la cuota y anonimizar; la cancelada no ofrece cobros", async ({ page }) => {
      await open(page, `/admin/ofertas/${ID(5)}/`, vp);
      await expect(page.getByRole("button", { name: "Rechazar y devolver el importe" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Cancelar la cuota" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Enviar la oferta" })).toHaveCount(0);
      // L7: por debajo de xl, las acciones destructivas van después de Resumen y Partidas (no encabezan la ficha)
      if (vp.width < 1280) {
        const y = async (name: string) => (await page.getByRole("heading", { name, exact: true }).first().boundingBox())!.y;
        expect(await y("Rechazar el encargo")).toBeGreaterThan(await y("Partidas"));
        expect(await y("Cuota recurrente")).toBeGreaterThan(await y("Resumen"));
      }
      // M4: devolver y cancelar la cuota piden confirmación explícita (casilla obligatoria)
      const refundBox = page.getByLabel("Entiendo que se devuelve el cobro íntegro y no se puede deshacer");
      const subBox = page.getByLabel("Entiendo que se cancela la cuota y no se puede deshacer");
      await expect(refundBox).toBeVisible();
      await expect(refundBox).toHaveAttribute("required", "");
      await expect(subBox).toHaveAttribute("required", "");
      const calls = () => state.calls.length;
      const before = calls();
      await page.getByRole("button", { name: "Rechazar y devolver el importe" }).click();
      await page.getByRole("button", { name: "Cancelar la cuota" }).click();
      expect(calls(), "sin confirmar no se llama a la base").toBe(before);
      // M2: el botón destructivo se distingue también por forma (borde de 2 px), no solo por el tono
      expect(await page.getByRole("button", { name: "Cancelar la cuota" }).evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("2px");
      await checks(page, "ficha pagada con cuota", true);
      await shot(page, "06-ficha-pagada-cuota", vp);
      await refundBox.check();
      await subBox.check();
      await shot(page, "06b-ficha-pagada-cuota-confirmada", vp);
      // Rechazada: se puede reintentar la devolución (con su confirmación)
      await open(page, `/admin/ofertas/${ID(6)}/`, vp);
      await expect(page.getByRole("heading", { name: "Reintentar la devolución", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Reintentar la devolución" })).toBeVisible();
      await expect(page.getByLabel("Entiendo que se devuelve el cobro íntegro y no se puede deshacer")).toBeVisible();
      await checks(page, "ficha rechazada", true);
      await shot(page, "06c-ficha-rechazada-reintentar", vp);
      await open(page, `/admin/ofertas/${ID(7)}/`, vp);
      await expect(page.getByRole("button", { name: "Rechazar y devolver el importe" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Cancelar la oferta" })).toHaveCount(0);
      await checks(page, "ficha cancelada", true);
      await shot(page, "07-ficha-cancelada", vp);
    });
  });
}

test.describe("flujos con escritura (a 1280 px)", () => {
  test.describe.configure({ mode: "serial" });
  const vp = VIEWPORTS.find((v) => v.name === "1280")!;

  test("crear un borrador abre su ficha con el aviso de creada y deja su fila en la traza", async ({ page }) => {
    await open(page, "/admin/ofertas/nueva/", vp);
    await page.getByLabel("Correo del destinatario (obligatorio)").fill("flujo@example.test");
    await page.getByLabel("Título (obligatorio)").fill("Oferta creada en el E2E");
    await page.getByLabel("Descripción de la partida 1").fill("Servicio");
    await page.getByLabel("Importe unitario (€, sin IVA)").first().fill("900");
    await page.getByRole("button", { name: "Crear borrador" }).click();
    await expect(page).toHaveURL(/\/admin\/ofertas\/e3000000-[0-9a-f-]+\/\?r=creada/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Oferta creada en el E2E");
    await expect(page.getByText("Borrador creado", { exact: true })).toBeVisible();
    await shot(page, "08-creada", vp);
  });

  test("un formulario con error devuelve el aviso (con el nombre de la partida) y conserva lo escrito", async ({ page }) => {
    await open(page, "/admin/ofertas/nueva/", vp);
    await page.getByLabel("Correo del destinatario (obligatorio)").fill("flujo@example.test");
    await page.getByLabel("Título (obligatorio)").fill("Con importe roto");
    await page.getByLabel("Descripción de la partida 1").fill("Servicio");
    await page.getByLabel("Importe unitario (€, sin IVA)").first().fill("abc");
    await page.getByRole("button", { name: "Crear borrador" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /Partida 1:.*importe/i })).toBeVisible();
    await expect(page.getByLabel("Título (obligatorio)")).toHaveValue("Con importe roto");
    await expectNoOverflow(page, "formulario con error");
    await shot(page, "09-nueva-con-error", vp);
  });

  test("enviar muestra el enlace UNA vez, copiable; sin correo configurado lo dice y no se guarda en la URL", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page, `/admin/ofertas/${ID(1)}/`, vp);
    await page.getByRole("button", { name: "Enviar la oferta" }).click();
    const link = page.getByLabel("Enlace de la oferta (solo se muestra ahora)");
    await expect(link).toBeVisible();
    const url = await link.inputValue();
    expect(url).toMatch(/\/oferta\/[A-Za-z0-9_-]{43}\/$/);
    await expect(page.getByText(/envío de correo no está configurado/i)).toBeVisible();
    expect(page.url()).not.toContain(url.split("/oferta/")[1]!.replace("/", ""));
    await page.getByRole("button", { name: "Copiar enlace" }).click();
    await expect(page.getByText("Enlace copiado.")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
    await expectNoOverflow(page, "envío");
    await shot(page, "10-enviada-enlace", vp);
    // al recargar el enlace ya no se muestra, y la ficha ofrece reenviar
    await page.reload();
    await expect(page.getByLabel("Enlace de la oferta (solo se muestra ahora)")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Reenviar con un enlace nuevo" })).toBeVisible();
    await expect(page.getByText("Enviada").first()).toBeVisible();
    // y el servidor recibió el hash, no el token en claro
    const send = state.calls.filter((c) => c.fn === "admin_offer_send").at(-1)!;
    expect(String(send.body.p_token_hash)).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(send.body)).not.toContain(url.split("/oferta/")[1]!.replace("/", ""));
  });

  test("cancelar una oferta con pago en curso sin confirmar no llega a la base; confirmándolo cancela y avisa", async ({ page }) => {
    await open(page, `/admin/ofertas/${ID(3)}/`, vp);
    const before = state.calls.filter((c) => c.fn === "admin_offer_cancel").length;
    await page.getByRole("button", { name: "Cancelar la oferta" }).click(); // la casilla es obligatoria: el navegador no envía
    expect(state.calls.filter((c) => c.fn === "admin_offer_cancel").length).toBe(before);
    await page.getByLabel("Entiendo que el cobro llegará y habrá que devolverlo").check();
    await page.getByRole("button", { name: "Cancelar la oferta" }).click();
    await expect(page).toHaveURL(/r=cancelada/);
    await expect(page.getByText("Cancelada").first()).toBeVisible();
    await shot(page, "11-cancelada-con-aviso", vp);
  });

  test("un id que no es uuid, o que no existe, es la 404 del panel", async ({ page }) => {
    expect((await page.goto("/admin/ofertas/no-es-uuid/"))?.status()).toBe(404);
    expect((await page.goto(`/admin/ofertas/${ID(99)}/`))?.status()).toBe(404);
  });

  test("editar un borrador carga lo guardado; una oferta ya enviada redirige a su ficha con el aviso", async ({ page }) => {
    await open(page, `/admin/ofertas/${ID(1)}/editar/`, vp);
    // el borrador 1 se envió en el test anterior: la edición ya no procede
    await expect(page).toHaveURL(/r=no-editable/);
    await open(page, `/admin/ofertas/${ID(11)}/editar/`, vp);
    await expect(page.getByLabel("Título (obligatorio)")).toHaveValue("Oferta creada en el E2E");
    await expect(page.getByLabel("Importe unitario (€, sin IVA)").first()).toHaveValue("900,00");
    await expectNoOverflow(page, "editar");
    await shot(page, "12-editar", vp);
  });
});
