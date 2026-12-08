import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildEnFooter, buildEnNav, enHeaderCopy, enQuoteHref, enRegistry, type EnRegistry } from "@/content/intl/en-nav";
import { intlPages, intlPath } from "@/content/intl";
import { enPages, enPathOf } from "@/content/intl/en-content";
import { EN_BLOG_HUB, enBlogPosts, enPostPath } from "@/content/intl/en-blog";
import { enStatic } from "@/content/intl/en-static";
import { toolEnPath, toolsEn, TOOLS_EN_HUB } from "@/content/intl/tools-en";

/** Rutas inglesas que existen hoy: páginas de intención, herramientas, planes, privacidad, portada. */
const existing = new Set<string>([
  "/en/",
  "/en/plans/",
  "/en/privacy-notice/",
  TOOLS_EN_HUB,
  ...intlPages.filter((p) => p.locale === "en").map(intlPath),
  ...toolsEn.map(toolEnPath),
  // Países, marketplaces y soluciones ingleses (D-083, unidad 2).
  ...enPages.map(enPathOf),
  ...enStatic.map((p) => p.en),
  // Blog inglés (D-098): el índice y sus artículos, solo si hay.
  ...(enBlogPosts().length ? [EN_BLOG_HUB, ...enBlogPosts().map(enPostPath)] : []),
]);

const hrefs = (r: EnRegistry) => {
  const nav = buildEnNav(r);
  const foot = buildEnFooter(r);
  return [
    ...nav.menus.flatMap((m) => m.groups.flatMap((g) => g.items.map((i) => i.href))),
    ...nav.menus.flatMap((m) => (m.feature ? [m.feature.href] : [])),
    ...nav.links.map((l) => l.href),
    ...foot.columns.flatMap((c) => c.items.map((i) => i.href)),
    ...foot.legal.map((l) => l.href),
  ];
};

describe("navegación inglesa (D-083)", () => {
  it("hoy solo enlaza a páginas inglesas que existen", () => {
    for (const h of hrefs(enRegistry)) expect(existing.has(h), `no existe: ${h}`).toBe(true);
  });

  it("omite las secciones sin páginas inglesas y conserva Servicios, Herramientas y Planes", () => {
    const nav = buildEnNav(enRegistry);
    // Países, marketplaces y soluciones ya tienen páginas inglesas (D-083, unidad 2).
    expect(nav.menus.map((m) => m.label)).toEqual(["Services", "Countries", "Marketplaces", "Solutions", "Tools"]);
    // Quiénes somos ya existe en inglés (unidad 2D); el blog y las novedades normativas siguen sin versión inglesa y no aparecen.
    // El blog inglés aparece solo con artículos ingleses (D-098; tests/unit/blog-system.test.ts cubre los dos casos).
    expect(nav.links.map((l) => l.label)).toEqual(enBlogPosts().length ? ["Plans", "Blog", "About us"] : ["Plans", "About us"]);
    expect(buildEnFooter(enRegistry).columns.map((c) => c.title)).toEqual(["Services", "Countries", "Marketplaces", "Tools and resources"]);
  });

  it("agrupa las siete páginas de intención y la evaluación integral hace de tarjeta destacada", () => {
    const services = buildEnNav(enRegistry).menus[0];
    expect(services.groups.flatMap((g) => g.items)).toHaveLength(7);
    expect(services.feature?.href).toMatch(/^\/en\/tools\//);
  });

  it("las secciones aparecen solas cuando se registran sus rutas inglesas", () => {
    const r: EnRegistry = {
      countries: [{ label: "Germany", href: "/en/countries/germany/" }],
      marketplaces: [{ label: "Amazon", href: "/en/marketplaces/amazon/" }],
      solutions: [{ label: "Suspended account", href: "/en/solutions/suspended-account/" }],
      blog: { label: "Blog", href: "/en/blog/" },
      about: { label: "About us", href: "/en/about/" },
      contact: { label: "Contact", href: "/en/contact/" },
      quote: "/en/quote/",
      regulatory: { label: "Regulatory updates", href: "/en/regulatory-updates/" },
    };
    const nav = buildEnNav(r);
    expect(nav.menus.map((m) => m.label)).toEqual(["Services", "Countries", "Marketplaces", "Solutions", "Tools"]);
    expect(nav.links.map((l) => l.label)).toEqual(["Plans", "Blog", "About us"]);
    const foot = buildEnFooter(r);
    expect(foot.columns.map((c) => c.title)).toEqual(["Services", "Countries", "Marketplaces", "Tools and resources"]);
    expect(foot.legal.map((l) => l.label)).toEqual(["Plans", "About us", "Contact"]);
    expect(enQuoteHref(r)).toBe("/en/quote/");
  });

  it("el registro nunca apunta a páginas españolas ni a rutas sin /en/", () => {
    const all = [
      ...enRegistry.countries,
      ...enRegistry.marketplaces,
      ...enRegistry.solutions,
      ...[enRegistry.blog, enRegistry.about, enRegistry.contact, enRegistry.regulatory].filter((x) => x !== null),
    ];
    for (const i of all) expect(i.href.startsWith("/en/")).toBe(true);
    if (enRegistry.quote) expect(enRegistry.quote.startsWith("/en/")).toBe(true);
  });

  it("la cabecera inglesa lleva acceso, alta y presupuesto con rutas de plataforma existentes", () => {
    expect(enHeaderCopy.login).toBe("Log in");
    expect(enHeaderCopy.signup).toBe("Create a free account");
    const ROOT = path.resolve(import.meta.dirname, "../..");
    for (const route of [enHeaderCopy.loginHref, enHeaderCopy.signupHref]) {
      expect(existsSync(path.join(ROOT, "src/app/(plataforma)/(acceso)", route.replace(/\//g, ""), "page.tsx"))).toBe(true);
    }
    expect(enHeaderCopy.quoteHref).toBe("/en/quote/");
  });
});
