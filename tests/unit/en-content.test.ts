import { describe, expect, it } from "vitest";
import { alternatesForEsPath } from "@/content/intl";
import {
  enAlternates,
  enAlternatesForEsPath,
  enByEsPath,
  enHubAlternates,
  enHubPath,
  enKinds,
  enPages,
  enPagesOf,
  enPathOf,
  esHubPath,
  esPathOfEn,
  isEnHubIndexable,
  isEnIndexable,
  priceLabelEn,
} from "@/content/intl/en-content";
import { enRegistry } from "@/content/intl/en-nav";
import { enPrices, enRelated, enTools, resolveEnView } from "@/content/intl/en-view";
import { getPage, pagesOf } from "@/content/registry";
import { pricesByEsSlug } from "@/content/prices";
import { indexUnreviewed, site } from "@/content/site";
import { buildLangMap } from "@/components/intl/lang-map";
import sitemap from "@/app/sitemap";

/** Versiones inglesas de países, marketplaces y soluciones (D-083, unidad 2). */
describe("páginas inglesas de países, marketplaces y soluciones", () => {
  it("cada página inglesa tiene su equivalente español y las URL son únicas", () => {
    for (const p of enPages) expect(getPage(p.kind, p.esSlug), `${p.slug} sin página española`).toBeDefined();
    const paths = enPages.map(enPathOf);
    expect(new Set(paths).size).toBe(paths.length);
    const es = enPages.map(esPathOfEn);
    expect(new Set(es).size, "dos páginas inglesas para la misma española").toBe(es.length);
    for (const p of enPages) expect(enPathOf(p)).toMatch(/^\/en\/(countries|marketplaces|solutions)\/[a-z0-9-]+\/$/);
  });

  it("toda página española de país, marketplace o solución tiene su versión inglesa (lotes A, B y C)", () => {
    for (const kind of ["pais", "marketplace", "solucion"] as const) {
      const have = new Set(enPagesOf(kind).map((p) => p.esSlug));
      for (const es of pagesOf(kind)) expect(have.has(es.slug), `falta la versión inglesa de ${kind}/${es.slug}`).toBe(true);
    }
  });

  it("títulos, descripciones y H1 no se repiten, y no llevan español", () => {
    for (const f of ["metaTitle", "metaDescription", "h1"] as const) {
      const v = enPages.map((p) => p[f]);
      expect(new Set(v).size, f).toBe(v.length);
    }
    for (const p of enPages) {
      const text = JSON.stringify([p.h1, p.intro, p.sections, p.faqs, p.highlights, p.metaTitle, p.metaDescription]);
      expect(text, p.slug).not.toMatch(/[¿¡ñ]/);
      for (const s of p.sources) expect(s.label, p.slug).not.toMatch(/\(BOE\)/); // las fuentes del BOE se rotulan «in Spanish»
    }
  });

  it("heredan de la española lo que no cambia con el idioma y nunca nacen aprobadas", () => {
    for (const p of enPages) {
      const es = getPage(p.kind, p.esSlug)!;
      expect(p.related).toEqual(es.related);
      expect(p.tools).toEqual(es.tools);
      expect(p.quote).toEqual(es.quote);
      expect(p.provider).toBe(es.provider);
      // La traducción adaptada necesita su propia revisión (docs/LEGAL-REVIEW.md): nunca hereda «approved».
      expect(p.review.status).toBe("pending");
      expect(p.sections.length).toBe(es.sections.length);
      expect(p.faqs.length).toBe(es.faqs.length);
    }
  });

  it("las fuentes reutilizan las URL de las españolas o añaden las suyas, siempre https", () => {
    for (const p of enPages) {
      expect(p.sources.length, p.slug).toBeGreaterThanOrEqual(1);
      for (const s of p.sources) expect(s.url, p.slug).toMatch(/^https:\/\//);
    }
  });

  it("hreflang recíproco ES↔EN con x-default inglés (D-066)", () => {
    for (const p of enPages) {
      const alt = enAlternates(p);
      expect(alt["es-ES"]).toBe(`${site.url}${esPathOfEn(p)}`);
      expect(alt.en).toBe(`${site.url}${enPathOf(p)}`);
      expect(alt["x-default"]).toBe(alt.en);
      expect(enByEsPath(esPathOfEn(p))).toBe(p);
    }
    for (const k of enKinds) {
      if (!enPagesOf(k).length) continue;
      const alt = enHubAlternates(k);
      expect(alt["es-ES"]).toBe(`${site.url}${esHubPath(k)}`);
      expect(alt.en).toBe(`${site.url}${enHubPath(k)}`);
    }
  });

  it("la página española declara la inglesa con la misma puerta de indexación que ella", () => {
    for (const p of enPages) {
      const es = alternatesForEsPath(esPathOfEn(p));
      if (isEnIndexable(p)) expect(es).toEqual(enAlternates(p));
      else expect(es).toBeUndefined();
      expect(enAlternatesForEsPath(esPathOfEn(p))).toEqual(es);
    }
    for (const k of enKinds) if (enPagesOf(k).length) expect(alternatesForEsPath(esHubPath(k))).toEqual(isEnHubIndexable(k) ? enHubAlternates(k) : undefined);
  });

  it("el sitemap incluye las páginas inglesas indexables con su hreflang, y la española apunta a ellas", () => {
    const entries = sitemap();
    for (const p of enPages) {
      const e = entries.find((x) => x.url === `${site.url}${enPathOf(p)}`);
      if (!isEnIndexable(p)) {
        expect(e, p.slug).toBeUndefined();
        continue;
      }
      expect(e, p.slug).toBeDefined();
      expect(e!.alternates?.languages).toEqual(enAlternates(p));
      const es = entries.find((x) => x.url === `${site.url}${esPathOfEn(p)}`);
      expect(es?.alternates?.languages, p.slug).toEqual(enAlternates(p));
    }
    const urls = entries.map((x) => x.url);
    expect(new Set(urls).size, "URL repetidas en el sitemap").toBe(urls.length);
  });

  it("el selector de idioma cruza cada página con su equivalente y los índices entre sí", () => {
    const map = buildLangMap();
    for (const p of enPages) {
      expect(map[enPathOf(p)].es).toBe(esPathOfEn(p));
      expect(map[esPathOfEn(p)].en).toBe(enPathOf(p));
    }
    for (const k of enKinds) {
      if (!enPagesOf(k).length) continue;
      expect(map[enHubPath(k)].es).toBe(esHubPath(k));
      expect(map[esHubPath(k)].en).toBe(enHubPath(k));
    }
  });

  it("la portada inglesa enlaza todos sus países y soluciones (las etiquetas coinciden con las del registro)", async () => {
    const { homeEn } = await import("@/content/intl/home-en");
    for (const l of homeEn.markets.list()) expect(l.href, l.label).toMatch(/^\/en\/countries\//);
    for (const l of homeEn.incidents.list()) expect(l.href, l.label).toMatch(/^\/en\/solutions\//);
  });

  it("quiénes somos, contacto y presupuesto: hreflang recíproco, sitemap, selector de idioma, menú y rutas", async () => {
    const { enStatic, enStaticAlternates } = await import("@/content/intl/en-static");
    const { existsSync } = await import("node:fs");
    const entries = sitemap();
    const map = buildLangMap();
    for (const p of enStatic) {
      const alt = enStaticAlternates(p);
      expect(alt["es-ES"]).toBe(`${site.url}${p.es}`);
      expect(alt.en).toBe(`${site.url}${p.en}`);
      expect(alt["x-default"]).toBe(alt.en);
      expect(alternatesForEsPath(p.es)).toEqual(alt);
      if (p.unreviewed && !indexUnreviewed) {
        // Texto pendiente de revisión con HOLD_UNREVIEWED=true: ni sitemap ni hreflang en el sitemap (el selector de idioma y las rutas siguen).
        expect(entries.some((x) => x.url === `${site.url}${p.en}` || x.url === `${site.url}${p.es}`), p.en).toBe(false);
      } else {
        expect(entries.find((x) => x.url === `${site.url}${p.en}`)?.alternates?.languages, p.en).toEqual(alt);
        expect(entries.find((x) => x.url === `${site.url}${p.es}`)?.alternates?.languages, p.es).toEqual(alt);
      }
      expect(map[p.en].es).toBe(p.es);
      expect(map[p.es].en).toBe(p.en);
      const dir = p.en.split("/")[2];
      expect(existsSync(`src/app/(intl)/[locale]/${dir}/page.tsx`), p.en).toBe(true);
    }
    expect(enRegistry.about?.href).toBe("/en/about/");
    expect(enRegistry.contact?.href).toBe("/en/contact/");
    expect(enRegistry.quote).toBe("/en/quote/");
  });

  it("los menús ingleses listan exactamente las páginas inglesas y solo enlazan a /en/", () => {
    expect(enRegistry.countries.map((i) => i.href)).toEqual(enPagesOf("pais").map(enPathOf));
    expect(enRegistry.marketplaces.map((i) => i.href)).toEqual(enPagesOf("marketplace").map(enPathOf));
    expect(enRegistry.solutions.map((i) => i.href)).toEqual(enPagesOf("solucion").map(enPathOf));
  });

  it("nunca enlaza a una página española: relacionadas, herramientas y migas son /en/…", () => {
    for (const p of enPages) {
      const v = resolveEnView(p);
      for (const r of enRelated(p)) expect(r.path, p.slug).toMatch(/^\/en\//);
      for (const t of enTools(p)) expect(t.href, p.slug).toMatch(/^\/en\/tools\//);
      for (const c of v.crumbs) expect(c.path).toMatch(/^\/en\//);
      expect(v.need).toBe(p.need);
    }
  });

  it("los honorarios salen de prices.ts: mismas cifras, etiquetas inglesas y ninguna sin traducir", () => {
    for (const p of enPages) {
      const es = pricesByEsSlug[p.esSlug];
      const en = enPrices(p);
      if (!es) {
        expect(en, p.slug).toBeNull();
        continue;
      }
      expect(en!.map((i) => i.fee)).toEqual(es.map((i) => i.fee));
      for (const i of es) expect(priceLabelEn[i.label], `sin etiqueta inglesa: ${i.label}`).toBeDefined();
      for (const i of en!) expect(i.label).not.toMatch(/[¿¡ñ]/);
    }
  });

  it("la página inglesa se pinta en inglés, con migas /en/, FAQ y fuentes, sin español visible; la española sigue igual", async () => {
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { ContentPageView } = await import("@/components/content/content-page");
    const de = enPages.find((p) => p.slug === "germany")!;
    const html = renderToStaticMarkup(createElement(ContentPageView, { page: de, path: enPathOf(de), en: resolveEnView(de) }));
    expect(html).toContain("<h1");
    expect(html).toContain('aria-label="Breadcrumb"');
    expect(html).toMatch(/href="\/en\/countries\/?"/);
    expect(html).toContain("Frequently asked questions");
    expect(html).toContain("Official sources");
    expect(html).toContain('id="quote"');
    expect(html).toContain("What it costs");
    // El formulario lateral no habla de Amazon.es ni de España en páginas de otros países (D-083).
    expect(html).toContain("How do you sell, or plan to sell, in Europe?");
    expect(html).toContain("Amazon (EU marketplaces)");
    expect(html).not.toContain("Amazon.es");
    expect(html).not.toContain("in Spain?");
    for (const bad of ["Preguntas frecuentes", "Fuentes oficiales", "Pedir presupuesto", "Inicio", "Quién presta", "Cuánto cuesta"]) expect(html, bad).not.toContain(bad);
    expect(html).not.toMatch(/href="\/(servicios|paises|marketplaces|soluciones|herramientas|blog|presupuesto)\//);
    const esPage = getPage("pais", "alemania")!;
    const esHtml = renderToStaticMarkup(createElement(ContentPageView, { page: esPage, path: "/paises/alemania/" }));
    expect(esHtml).toContain("Preguntas frecuentes");
    expect(esHtml).toContain("Cuánto cuesta");
    expect(esHtml).not.toContain("What it costs");
  });
});
