/**
 * IMPORT-UI: la tarjeta de importación de Ventas (render en servidor, sin navegador): la elección de fuente, qué se enseña de cada una según el
 * plan, y los textos de «dónde descargar» sin rutas de menú inventadas. El comportamiento con clics y archivos lo cubre tests/e2e/sales.spec.ts.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SalesUploader } from "@/components/app/SalesUploader";
import { salesCopy } from "@/content/platform/sales-copy";
import { IMPORT_SOURCES } from "@/lib/import/limits";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }) }));

type Allowed = Record<(typeof IMPORT_SOURCES)[number], boolean>;
const render = (lang: "en" | "es", allowed: Allowed) =>
  renderToStaticMarkup(createElement(SalesUploader, { lang, entityId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", dpaHref: "/encargo-tratamiento/", plansUrl: "/planes/", allowed, genericHelp: createElement("div", { "data-testid": "generic-help" }, "plantilla") }));
const ALL: Allowed = { csv_generic: true, amazon_vtr: true, shopify_orders: true };

describe("SalesUploader: elección de fuente", () => {
  for (const lang of ["en", "es"] as const) {
    const c = salesCopy(lang).importCard;
    it(`${lang}: ofrece las tres fuentes con los nombres de informe exactos, el CSV genérico marcado por defecto y su ayuda`, () => {
      const html = render(lang, ALL);
      for (const s of IMPORT_SOURCES) {
        expect(html).toContain(`data-testid="sales-source-${s}"`);
        expect(html).toContain(c.sources[s].label);
      }
      expect(html).toMatch(/type="radio"[^>]*value="csv_generic"[^>]*checked=""|checked=""[^>]*value="csv_generic"/);
      expect(html).toContain('data-testid="generic-help"');
      expect(html).not.toContain('data-testid="sales-source-help"');
      // Un solo botón principal por vista: el envío del paso 1 (el genérico se guarda en un paso).
      expect(html).toContain(c.submit);
      expect(html).not.toContain(c.preview.save);
    });
  }

  it("los nombres de los informes son los que leen los lectores", () => {
    expect(salesCopy("en").importCard.sources.amazon_vtr.label).toBe("Amazon VAT Transactions Report");
    expect(salesCopy("en").importCard.sources.shopify_orders.label).toBe("Shopify orders export");
    expect(salesCopy("es").importCard.sources.amazon_vtr.label).toMatch(/transacciones de IVA de Amazon/i);
    expect(salesCopy("es").importCard.sources.shopify_orders.label).toMatch(/pedidos de Shopify/i);
  });

  it("sin la función de Amazon y Shopify del plan, el CSV genérico sigue abierto y las otras fuentes se enseñan cerradas (nunca un formulario)", () => {
    const html = render("en", { csv_generic: true, amazon_vtr: false, shopify_orders: false });
    expect(html).toContain('data-testid="generic-help"');
    expect(html).toContain('data-testid="sales-uploader"');
    expect(html).not.toContain('data-testid="sales-source-gate"');
  });

  it("si solo hay Amazon y Shopify, la fuente inicial es la primera abierta y no se pinta la ayuda del CSV", () => {
    const html = render("en", { csv_generic: false, amazon_vtr: true, shopify_orders: true });
    expect(html).not.toContain('data-testid="generic-help"');
    expect(html).toContain('data-testid="sales-source-help"');
    expect(html).toContain(salesCopy("en").importCard.help.amazon_vtr.title);
    expect(html).toContain(salesCopy("en").importCard.check);
  });

  it("sin ninguna fuente abierta, la tarjeta enseña el aviso de plan con el enlace a los planes", () => {
    const html = render("en", { csv_generic: false, amazon_vtr: false, shopify_orders: false });
    expect(html).toContain('data-testid="sales-source-gate"');
    expect(html).toContain('href="/planes/"');
    expect(html).not.toContain('id="sales-file"');
  });
});

describe("textos de ayuda de Amazon y Shopify", () => {
  for (const lang of ["en", "es"] as const) {
    const help = salesCopy(lang).importCard.help;
    it(`${lang}: dicen dónde descargar el informe sin inventar rutas de menú ni prometer lo que el lector no hace`, () => {
      const all = JSON.stringify(help);
      // Sin cadenas de menú con flechas o «>» (no se han podido confirmar en Seller Central); el nombre del informe sí.
      expect(all).not.toMatch(/>|→|»/);
      expect(JSON.stringify(help.amazon_vtr)).toMatch(/VAT Transactions Report/);
      expect(JSON.stringify(help.shopify_orders)).toMatch(/CSV/);
      // Privacidad: se dice que no se leen ni guardan datos de compradores.
      expect(JSON.stringify(help.amazon_vtr)).toMatch(lang === "en" ? /never read or kept/ : /Nunca se leen ni se guardan/);
      expect(JSON.stringify(help.shopify_orders)).toMatch(lang === "en" ? /never read or kept/ : /Nunca se leen ni se guardan/);
    });
  }
});
