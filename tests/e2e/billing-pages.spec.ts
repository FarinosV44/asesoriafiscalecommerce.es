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

test("el webhook de Stripe: sin firma no entra y la URL con barra final no redirige", async ({ request }) => {
  const res = await request.post("/api/stripe/webhook/", { data: "{}", headers: { "content-type": "application/json", ...publicAuth }, maxRedirects: 0 });
  // 503 si el servidor de pruebas no tiene claves de Stripe; 400 si las tiene y falta la firma. Nunca 2xx ni 308.
  expect([400, 503]).toContain(res.status());
});

test("la conciliación exige su secreto", async ({ request }) => {
  const res = await request.post("/api/stripe/reconcile/", { headers: publicAuth, maxRedirects: 0 });
  expect(res.status()).toBe(401);
});
