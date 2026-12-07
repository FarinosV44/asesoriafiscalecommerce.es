import { describe, expect, it } from "vitest";
import { homeEn, homeFaqsEn } from "@/content/intl/home-en";
import { intlPages, intlPath } from "@/content/intl";
import { toolEnPath, toolsEn, TOOLS_EN_HUB } from "@/content/intl/tools-en";
import { CONTROL_PRICE } from "@/content/plans";
import { enRegistry } from "@/content/intl/en-nav";

const existing = new Set<string>(["/en/", "/en/plans/", TOOLS_EN_HUB, ...intlPages.filter((p) => p.locale === "en").map(intlPath), ...toolsEn.map(toolEnPath),
  // Páginas inglesas registradas (países, marketplaces, soluciones): existen como rutas /en/… (tests/unit/en-content.test.ts).
  ...[...enRegistry.countries, ...enRegistry.marketplaces, ...enRegistry.solutions].map((i) => i.href)]);

describe("portada inglesa (D-083)", () => {
  it("solo enlaza a páginas inglesas que existen", () => {
    const hrefs = [
      ...homeEn.trust.facts().flatMap((f) => (f.href ? [f.href] : [])),
      ...homeEn.trust.chips().map(([, h]) => h),
      ...homeEn.areas.list().map((a) => a.href),
      ...homeEn.markets.list().flatMap((m) => (m.href ? [m.href] : [])),
      ...homeEn.incidents.list().flatMap((m) => (m.href ? [m.href] : [])),
    ];
    expect(hrefs.length).toBeGreaterThan(8);
    for (const h of hrefs) expect(existing.has(h), `no existe: ${h}`).toBe(true);
  });

  it("tiene las mismas secciones que la portada española: 4 áreas, 4 modalidades, 4 pasos, canales y preguntas", () => {
    expect(homeEn.areas.list()).toHaveLength(4);
    expect(homeEn.modalities.items).toHaveLength(4);
    expect(homeEn.process.steps).toHaveLength(4);
    expect(homeEn.channels.items).toHaveLength(11);
    expect(homeEn.trust.facts()).toHaveLength(6);
    expect(homeFaqsEn(true)).toHaveLength(8);
  });

  it("el precio de Control sale de plans.ts y el texto cambia con la plataforma abierta o cerrada", () => {
    const live = homeFaqsEn(true).find((f) => f.q.startsWith("What is the platform"))!.a;
    const off = homeFaqsEn(false).find((f) => f.q.startsWith("What is the platform"))!.a;
    for (const a of [live, off]) expect(a).toContain(`€${CONTROL_PRICE.monthly} per month or €${CONTROL_PRICE.yearly} per year`);
    expect(live).not.toBe(off);
    expect(off).toMatch(/building|will have/);
  });

  it("no promete clientes, testimonios ni cifras de actividad", () => {
    const text = JSON.stringify([homeEn, homeFaqsEn(true)]);
    expect(text).not.toMatch(/\b(clients? trust|testimonial|since 20\d\d|\d{2,}\+? (clients|customers|companies))\b/i);
  });
});
