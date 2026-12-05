import { expect, test } from "@playwright/test";

/**
 * Páginas públicas de planes y endpoints de Stripe (ECC-U7, D-063). Sin claves de Stripe en el servidor de pruebas:
 * se comprueba lo que no depende de Stripe (CSP estricta con nonce, hidratación, accesibilidad, rutas del webhook).
 * E2E_STAGING=1: el servidor tiene STAGING_USER / STAGING_PASSWORD (el webhook y la conciliación quedan exentos).
 */
const STAGING = !!process.env.E2E_STAGING;
const publicAuth: Record<string, string> = STAGING ? { Authorization: "Basic " + Buffer.from(`${process.env.STAGING_USER ?? "s"}:${process.env.STAGING_PASSWORD ?? "s"}`).toString("base64") } : {};
const PAGES = [
  { path: "/planes/", lang: "es" },
  { path: "/en/plans/", lang: "en" },
];

for (const { path, lang } of PAGES) {
  test(`${path}: CSP estricta con nonce en todos los scripts, un h1 y sin infracciones graves de axe`, async ({ page, request }) => {
    const res = await request.get(path, { headers: publicAuth });
    expect(res.status()).toBe(200);
    const csp = (await res.headersArray()).filter((h) => h.name.toLowerCase() === "content-security-policy").map((h) => h.value);
    expect(csp).toHaveLength(1);
    const nonce = csp[0].match(/script-src[^;]*'nonce-([A-Za-z0-9+/]+={0,2})'/)?.[1];
    expect(nonce, "nonce en script-src").toBeTruthy();
    expect(csp[0]).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    const html = await res.text();
    const scripts = (html.match(/<script\b[^>]*>/gi) ?? []).filter((t) => !/type=["']application\/ld\+json["']/i.test(t));
    expect(scripts.length).toBeGreaterThan(0);
    for (const tag of scripts) expect(tag, tag).toContain(`nonce="${nonce}"`);

    const violations: string[] = [];
    page.on("console", (m) => {
      if (/content security policy|violates the following/i.test(m.text())) violations.push(m.text().slice(0, 200));
    });
    await page.setExtraHTTPHeaders(publicAuth);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("html")).toHaveAttribute("lang", new RegExp(`^${lang}`));
    expect(violations).toEqual([]);

    const { default: AxeBuilder } = await import("@axe-core/playwright");
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const serious = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
}

/**
 * Maquetación de las tarjetas de plan (owner, 05/12/2026): nada se desborda, y en cada fila de tarjetas todos los botones del pie
 * acaban a la misma altura (±1 px). A 1280 px hay dos tarjetas por fila; a 320 px una, y la página no scrollea en horizontal.
 */
for (const { path } of PAGES) {
  test(`${path}: a 1280 px los botones de cada fila de tarjetas comparten la misma base`, async ({ page }) => {
    await page.setExtraHTTPHeaders(publicAuth);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(path);
    const rows = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('li[data-testid^="plan-"]')].map((li) => {
        const buttons = [...li.querySelectorAll("a")].filter((a) => a.closest("li[data-testid]") === li);
        const last = buttons.at(-1)!.getBoundingClientRect();
        return { id: (li as HTMLElement).dataset.testid!, top: Math.round(li.getBoundingClientRect().top + scrollY), bottom: last.bottom + scrollY, height: li.getBoundingClientRect().height };
      });
      const byRow = new Map<number, typeof cards>();
      for (const c of cards) byRow.set(c.top, [...(byRow.get(c.top) ?? []), c]);
      return [...byRow.values()];
    });
    expect(rows.flat()).toHaveLength(4);
    expect(rows.length).toBe(2);
    for (const row of rows) {
      expect(row.length).toBe(2);
      const bottoms = row.map((c) => c.bottom);
      expect(Math.max(...bottoms) - Math.min(...bottoms), row.map((c) => c.id).join("+")).toBeLessThanOrEqual(1);
      const heights = row.map((c) => Math.round(c.height));
      expect(Math.max(...heights) - Math.min(...heights), "cards in a row have the same height").toBeLessThanOrEqual(1);
    }
  });

  test(`${path}: a 320 px nada se desborda y el texto partido de los botones va centrado`, async ({ page }) => {
    await page.setExtraHTTPHeaders(publicAuth);
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(path);
    const m = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      vw: document.documentElement.clientWidth,
      align: [...document.querySelectorAll('li[data-testid^="plan-"] a')].map((a) => getComputedStyle(a).textAlign),
    }));
    expect(m.scroll).toBeLessThanOrEqual(m.vw);
    expect(m.align.length).toBeGreaterThan(0);
    for (const a of m.align) expect(a).toBe("center");
  });
}

test("el webhook de Stripe: sin firma no entra y la URL con barra final no redirige", async ({ request }) => {
  const res = await request.post("/api/stripe/webhook/", { data: "{}", headers: { "content-type": "application/json", ...publicAuth }, maxRedirects: 0 });
  // 503 si el servidor de pruebas no tiene claves de Stripe; 400 si las tiene y falta la firma. Nunca 2xx ni 308.
  expect([400, 503]).toContain(res.status());
});

test("la conciliación exige su secreto", async ({ request }) => {
  const res = await request.post("/api/stripe/reconcile/", { headers: publicAuth, maxRedirects: 0 });
  expect(res.status()).toBe(401);
});
