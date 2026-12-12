import { existsSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KeyFactsSection, MarketplaceStrip } from "@/components/home/marketplace-strip";
import { enPagesOf, enPathOf } from "@/content/intl/en-content";
import { keyFacts, marketplaceStrip, marketplaceStripCopy } from "@/content/marketplace-strip";
import { pagesOf, pathOf } from "@/content/registry";

describe("franja de marketplaces (D-101)", () => {
  for (const locale of ["es", "en"] as const) {
    it(`${locale}: enlaza solo páginas de canal que existen y lleva la nota de titularidad`, () => {
      const valid = new Set(locale === "es" ? pagesOf("marketplace").map(pathOf) : enPagesOf("marketplace").map(enPathOf));
      const items = marketplaceStrip(locale);
      expect(items.length).toBeGreaterThanOrEqual(8);
      for (const i of items) if (i.href) expect(valid.has(i.href), i.href).toBe(true);
      expect(items.find((i) => i.name === "Amazon")?.href).toBeTruthy();

      const html = renderToStaticMarkup(createElement(MarketplaceStrip, { locale }));
      expect(html).toContain(marketplaceStripCopy[locale].note.split(":")[0]);
      // Solo se pintan como imagen los logotipos oficiales aportados en public/marketplaces/; nada dibujado en el código.
      expect(html).not.toMatch(/<svg/);
      for (const i of items) if (i.logo) expect(existsSync(join(process.cwd(), "public", i.logo)), i.logo).toBe(true);
    });

    it(`${locale}: no sugiere colaboración ni asociación con las plataformas`, () => {
      const text = `${marketplaceStripCopy[locale].label}`.toLowerCase();
      for (const w of ["colabora", "socio", "partner", "integrad", "oficial", "certificad"]) expect(text).not.toContain(w);
    });

    it(`${locale}: las cifras clave enlazan a rutas existentes`, () => {
      const html = renderToStaticMarkup(createElement(KeyFactsSection, { locale }));
      expect(keyFacts[locale].items).toHaveLength(4);
      for (const { link } of keyFacts[locale].items) if (link) expect(html).toContain(`href="${link.href.replace(/\/$/, "")}`);
    });
  }

  it("los enlaces a servicios de la franja española apuntan a páginas del registro", () => {
    const es = new Set(pagesOf("servicio").map(pathOf));
    for (const { href } of marketplaceStripCopy.es.services) expect(es.has(href), href).toBe(true);
  });

  it("las cifras españolas apuntan a páginas del registro de contenidos", () => {
    const es = new Set([...pagesOf("servicio"), ...pagesOf("marketplace"), ...pagesOf("articulo")].map(pathOf));
    for (const { link } of keyFacts.es.items) expect(es.has(link.href), link.href).toBe(true);
  });
});
