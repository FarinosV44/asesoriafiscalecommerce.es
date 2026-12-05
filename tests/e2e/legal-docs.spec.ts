import { expect, test } from "@playwright/test";
import { CONTROL_PRICE } from "../../src/content/plans";

/**
 * Condiciones y encargo de tratamiento (unidad LEGAL): requisito visual del propietario. Nada se desborda a 320, 768 y
 * 1280 px y el texto queda centrado en la columna. Se mide en el navegador, no en el código.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ecc-consent-v1", "{}"));
});

const pages = [
  { url: "/condiciones/", lang: "es", h1: /Condiciones de uso y contratación/ },
  { url: "/encargo-tratamiento/", lang: "es", h1: /encargo de tratamiento/i },
  { url: "/en/terms/", lang: "en", h1: /Terms of use and contracting/ },
  { url: "/en/dpa/", lang: "en", h1: /Data processing agreement/ },
];

for (const p of pages) {
  for (const width of [320, 768, 1280]) {
    test(`${p.url} sin desbordes y centrada a ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const res = await page.goto(p.url);
      expect(res?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", new RegExp(`^${p.lang}`));
      await expect(page.locator("h1")).toHaveText(p.h1);
      const m = await page.evaluate(() => {
        const inner = window.innerWidth;
        const doc = document.documentElement;
        const main = document.querySelector("main#content, main")!;
        const col = main.querySelector("section.container-page")!.getBoundingClientRect();
        // Cualquier elemento visible que sobresalga por la derecha del viewport.
        const over = [...main.querySelectorAll("*")]
          .map((el) => ({ tag: el.tagName, cls: String(el.className).slice(0, 40), r: el.getBoundingClientRect() }))
          .filter((x) => x.r.width > 0 && x.r.right > inner + 0.5)
          .slice(0, 5)
          .map((x) => `${x.tag}.${x.cls} right=${Math.round(x.r.right)}`);
        return { inner, scroll: doc.scrollWidth, bodyScroll: document.body.scrollWidth, left: col.left, right: inner - col.right, over };
      });
      expect(m.scroll).toBeLessThanOrEqual(m.inner);
      expect(m.bodyScroll).toBeLessThanOrEqual(m.inner);
      expect(m.over).toEqual([]);
      // Columna centrada: mismo margen a izquierda y derecha (2 px de tolerancia por el redondeo).
      expect(Math.abs(m.left - m.right)).toBeLessThanOrEqual(2);
    });
  }
}

test("condiciones: el precio de Control es el de CONTROL_PRICE, español e inglés", async ({ page }) => {
  await page.goto("/condiciones/");
  const es = (await page.locator("#planes").innerText()).replace(/\s/g, " ");
  expect(es).toMatch(new RegExp(`${CONTROL_PRICE.monthly}\\s?€ al mes o ${CONTROL_PRICE.yearly}\\s?€ al año, sin IVA`));
  await page.goto("/en/terms/");
  const en = (await page.locator("#planes").innerText()).replace(/\s/g, " ");
  expect(en).toContain(`€${CONTROL_PRICE.monthly} per month or €${CONTROL_PRICE.yearly} per year, excluding VAT`);
});

test("encargo de tratamiento: cinco subencargados visibles en las dos lenguas", async ({ page }) => {
  for (const url of ["/encargo-tratamiento/", "/en/dpa/"]) {
    await page.goto(url);
    const names = await page.locator("#subencargados h3").allInnerTexts();
    expect(names).toEqual(["Supabase", "Stripe", "Resend", "Google", "Hostinger"]);
  }
});

test("pie y selector: enlaces a los documentos y equivalente en el otro idioma", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('footer a[href="/condiciones/"]')).toBeVisible();
  await expect(page.locator('footer a[href="/encargo-tratamiento/"]')).toBeVisible();
  await page.goto("/en/");
  await expect(page.locator('footer a[href="/en/terms/"]')).toBeVisible();
  await expect(page.locator('footer a[href="/en/dpa/"]')).toBeVisible();
  await page.goto("/condiciones/");
  await expect(page.locator('main a[hreflang="en"][href="/en/terms/"]')).toBeVisible();
  await page.goto("/en/terms/");
  await expect(page.locator('main a[hreflang="es"][href="/condiciones/"]')).toBeVisible();
});

test("otros idiomas no tienen estas páginas: 404", async ({ page }) => {
  for (const url of ["/fr/terms/", "/de/dpa/"]) expect((await page.goto(url))?.status()).toBe(404);
});

test("las cláusulas pendientes del letrado están marcadas y el aviso se ve", async ({ page }) => {
  await page.goto("/condiciones/");
  await expect(page.getByRole("note")).toContainText("pendiente de revisión jurídica");
  expect(await page.getByText("Pendiente de revisión jurídica", { exact: true }).count()).toBeGreaterThanOrEqual(10);
});
