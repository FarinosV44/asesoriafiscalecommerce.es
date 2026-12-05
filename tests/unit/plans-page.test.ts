/**
 * Página pública de planes (src/components/plans/plans-page.tsx): importes sin IVA de plans.ts, límites de plan-limits.ts, nada
 * «incluido» que no exista, y consistencia entre /planes/ y /en/plans/. La prueba E2E (billing-pages.spec.ts) añade CSP y axe.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlansPage } from "@/components/plans/plans-page";
import { CONTROL_PRICE } from "@/content/plans";
import { PLAN_LIMITS } from "@/content/plan-limits";

const es = renderToStaticMarkup(createElement(PlansPage, { locale: "es" }));
const en = renderToStaticMarkup(createElement(PlansPage, { locale: "en" }));
const text = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("página de planes", () => {
  it("un solo h1 por idioma, con JSON-LD de preguntas frecuentes", () => {
    for (const html of [es, en]) {
      expect(html.match(/<h1[ >]/g)).toHaveLength(1);
      expect(html).toContain("application/ld+json");
      expect(html).toContain("FAQPage");
    }
    expect(text(es)).toContain("Planes de la plataforma");
    expect(text(en)).toContain("Platform plans");
  });

  it("muestra el precio de Control de plans.ts y deja claro que es sin IVA", () => {
    expect(text(es)).toContain(String(CONTROL_PRICE.monthly));
    expect(text(en)).toContain(String(CONTROL_PRICE.monthly));
    expect(text(es)).toMatch(/sin IVA/i);
    expect(text(en)).toMatch(/exclude VAT|excluding VAT|excl\. VAT/i);
  });

  it("la tabla de límites sale de PLAN_LIMITS (un id por plan)", () => {
    for (const html of [es, en]) {
      for (const id of ["free", "control", "empresa"]) expect(html).toContain(`data-testid="limits-${id}"`);
    }
    expect(text(es)).toContain("10 GB");
    expect(PLAN_LIMITS.empresa.storageMb).toBe(10240);
  });

  it("lo que no existe sale como próximamente, en cada idioma, y no hay formularios de pago", () => {
    expect(text(es)).toMatch(/Próximamente|En preparación/);
    expect(text(en)).toMatch(/Coming soon|In preparation/);
    for (const html of [es, en]) expect(html).not.toMatch(/<form/i);
  });

  it("no hay rastro de otra marca ni de ids de Stripe", () => {
    for (const html of [es, en]) {
      expect(html).not.toMatch(/asesoriafiscaldigital/i);
      expect(html).not.toMatch(/price_[A-Za-z0-9]{6,}|prod_[A-Za-z0-9]{6,}|sk_(test|live)_/);
    }
  });

  it("las rutas se renderizan por petición (nonce) y /en/plans está en la lista de CSP estricta", () => {
    const root = process.cwd();
    expect(readFileSync(join(root, "src/app/(es)/planes/page.tsx"), "utf8")).toContain("await connection()");
    expect(readFileSync(join(root, "src/app/(intl)/[locale]/plans/page.tsx"), "utf8")).toContain("await connection()");
    expect(readFileSync(join(root, "src/lib/security/private-paths.ts"), "utf8")).toContain('"/en/plans"');
  });
});
