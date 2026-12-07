import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CommitmentsSection } from "@/components/home/commitments-section";
import { PlansTeaser } from "@/components/home/plans-teaser";
import { commitments } from "@/content/commitments";
import { hubCopy } from "@/content/intl";
import { NOTIFY_ANCHOR, PLANS_ANCHOR, PLANS_PAGE, PLANS_PAGE_EN, REGISTER_ROUTE_READY, platformLive, plansHref } from "@/lib/platform";

const root = process.cwd();
// Las secciones compartidas con la portada inglesa viven en home-blocks.tsx (D-083): se lee la página y sus bloques.
const esHome = readFileSync(join(root, "src/app/(es)/page.tsx"), "utf8") + readFileSync(join(root, "src/components/home/home-blocks.tsx"), "utf8");

describe("portada española", () => {
  it("meta description de 160 caracteres como máximo, con las palabras clave de ECC", () => {
    const d = /description:\s*"([^"]+)"/.exec(esHome)?.[1] ?? "";
    expect(d.length).toBeGreaterThan(80);
    expect(d.length).toBeLessThanOrEqual(160);
    // Title y meta de la portada según D-054 y D-057 de main (Search Console): «Amazon» en el title, «IVA en la UE» en la meta.
    for (const k of ["IVA en la UE", "OSS", "EPR", "envases", "GPSR", "Amazon", "Praetoria Abogados"]) expect(d).toContain(k);
    expect(esHome).toContain('title: "Asesoría fiscal para ecommerce y Amazon: IVA UE, EPR y GPSR | ECC"');
  });

  it("conserva todo lo que enlazaba la portada anterior", () => {
    for (const href of [
      "#presupuesto",
      "#contacto-expres",
      "/paises/alemania/",
      "/servicios/oss-ioss/",
      "/soluciones/registro-lucid-alemania/",
      "/servicios/gpsr-seguridad-productos/",
      "/soluciones/cuenta-amazon-suspendida/",
      "/servicios/epr-registro-envases/",
      "/servicios/iva-internacional/",
      "/servicios/abogados-ecommerce/",
      "/herramientas/",
      "/quienes-somos/",
    ])
      expect(esHome, href).toContain(`"${href}"`);
    for (const piece of ["<QuickQuote />", "<ExpressContact />", "<EuropeMap />", 'pagesOf("pais")', 'pagesOf("marketplace")', 'pagesOf("solucion")'])
      expect(esHome, piece).toContain(piece);
  });

  it("FAQ con el texto corregido, el tiempo verbal según la plataforma y un solo array para lista y JSON-LD", () => {
    expect(esHome).toContain("En otros países presenta un colaborador local, que te identificamos en el presupuesto antes de empezar.");
    expect(esHome).toMatch(/platformLive\s*\?\s*`Es una cuenta[^`]*Tiene un plan gratuito/);
    expect(esHome).toMatch(/:\s*`Es el área privada que estamos preparando[^`]*Tendrá un plan gratuito/);
    expect(esHome).toContain("<JsonLd data={faqLd(homeFaqs)} />");
    expect(esHome).toContain("faqs={homeFaqs} />");
    expect(esHome).toContain("<FaqList faqs={faqs} />");
    expect(esHome).not.toMatch(/El diagnóstico inicial no tiene coste|Revisamos dónde estás, dónde vendes y qué te falta\. Sin coste/);
  });

  it("franja de confianza con datos comprobables y enlaces a tarifas y herramientas", () => {
    expect(esHome).toContain("site.provider.barNumber");
    expect(esHome).toMatch(/k: "Tarifas publicadas"[^}]*href: "\/tarifas\/"/);
    expect(esHome).toMatch(/herramientas gratuitas`[^}]*href: "\/herramientas\/"/);
  });
});

describe("portada inglesa", () => {
  it("meta description de 160 caracteres como máximo", () => {
    expect(hubCopy.en.metaDescription.length).toBeLessThanOrEqual(160);
    for (const k of ["EPR", "VAT", "GPSR", "Spain"]) expect(hubCopy.en.metaDescription).toContain(k);
  });

  it("el adelanto de planes y los compromisos solo se añaden en inglés", () => {
    const hub = readFileSync(join(root, "src/app/(intl)/[locale]/page.tsx"), "utf8");
    expect(hub).toMatch(/\{en \? \(\s*<>[\s\S]*<PlansTeaser locale="en" \/>[\s\S]*<CommitmentsSection locale="en" \/>[\s\S]*<\/>\s*\) : \(/);
  });
});

describe("adelanto de planes", () => {
  for (const locale of ["es", "en"] as const) {
    it(`${locale}: ancla de planes, aviso de apertura y nada contratable mientras esté cerrada`, () => {
      const html = renderToStaticMarkup(createElement(PlansTeaser, { locale }));
      expect(html).toContain(`id="${PLANS_ANCHOR}"`);
      if (!platformLive) {
        expect(html).toContain(`id="${NOTIFY_ANCHOR}"`);
        expect(html).toContain(locale === "en" ? "Free, Control and Enterprise cannot be purchased yet" : "Gratis, Control y Empresa todavía no se pueden contratar");
        expect(html).not.toContain('href="/registro/"');
      }
      // La página de planes existe (U7): la portada la enlaza («Comparar los planes»). Next quita la barra final al renderizar en la prueba.
      expect(html).toMatch(new RegExp(`href="${plansHref(locale).replace(/\/$/, "")}/?"`));
    });
  }

  // Contenido de las tarjetas fijado por el propietario (D-068). Literales a propósito: la prueba no debe seguir a plans.ts si alguien lo cambia.
  const owner = {
    es: ["Para empezar", "Contador OSS manual", "Importación Amazon y Shopify", "Hasta 3 usuarios", "Software + servicios profesionales", "Según país", "Representación fiscal según encargo", "Soluciones corporativas", "Presupuesto individualizado", "A medida"],
    en: ["To get started", "OSS threshold tracker (manual)", "Amazon and Shopify import", "Up to 3 users", "Software + professional services", "Priced per country", "Fiscal representation, where engaged", "Corporate solutions", "Custom quote", "Tailored"],
  } as const;
  for (const locale of ["es", "en"] as const) {
    it(`${locale}: las cuatro tarjetas enseñan el contenido del propietario, sin marcas «Próximamente» (D-069) y sin el subtítulo interno`, () => {
      const html = renderToStaticMarkup(createElement(PlansTeaser, { locale }));
      for (const text of owner[locale]) expect(html, text).toContain(text);
      expect(html).not.toMatch(/próximamente|coming soon/i);
      expect(html).not.toContain("Captación");
      expect(html).not.toContain("Customer acquisition");
    });
  }
});

describe("rutas de la plataforma", () => {
  it("REGISTER_ROUTE_READY y PLANS_PAGE coinciden con las rutas que existen", () => {
    expect(REGISTER_ROUTE_READY).toBe(existsSync(join(root, "src/app/(plataforma)/(acceso)/registro/page.tsx")));
    expect(PLANS_PAGE !== null).toBe(existsSync(join(root, "src/app/(es)/planes/page.tsx")));
    expect(PLANS_PAGE_EN !== null).toBe(existsSync(join(root, "src/app/(intl)/[locale]/plans/page.tsx")));
  });
});

describe("lo que nunca hacemos", () => {
  it("mismos compromisos en español e inglés, con el texto revisado del GPSR y del colaborador local", () => {
    expect(commitments.en).toHaveLength(commitments.es.length);
    const es = commitments.es.map((c) => c.text).join(" ");
    const en = commitments.en.map((c) => c.text).join(" ");
    expect(es).toContain("tras evaluar tu producto, firmar el mandato y confirmar el seguro");
    expect(en).toContain("after assessing your product, signing the mandate and confirming insurance cover");
    expect(es).toContain("un colaborador local que te identificamos en el presupuesto antes de empezar");
    expect(es + en).toMatch(/importe íntegro[\s\S]*full amount/);
  });

  it("se pinta con un h3 por compromiso bajo su h2", () => {
    const html = renderToStaticMarkup(createElement(CommitmentsSection, { locale: "en" }));
    expect(html).toContain(">What we never do</h2>");
    expect(html.match(/<h3/g)).toHaveLength(commitments.en.length);
  });
});
