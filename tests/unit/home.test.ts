import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { nextDeadlines } from "@/components/home/compliance-sheet";
import { pageByPath } from "@/content/registry";
import { situations } from "@/content/situations";
import { getTool } from "@/content/tools";
import { parseQuotePrefillLight } from "@/lib/prefill-light";

const src = (p: string) => readFileSync(path.resolve(import.meta.dirname, "../../src", p), "utf8");
const home = src("app/(es)/page.tsx");
const sheet = src("components/home/compliance-sheet.tsx");

describe("portada: «¿Cuál es tu situación?»", () => {
  it("cuatro perfiles de ECC (D-046) con enlaces a páginas que existen", () => {
    expect(situations.map((s) => s.id)).toEqual(["ue", "fuera-ue", "amazon", "marca"]);
    for (const s of situations) {
      expect(s.tasks.length, s.id).toBeGreaterThanOrEqual(3);
      for (const t of s.tasks) expect(pageByPath(t.href), `${s.id}: ${t.href}`).toBeDefined();
      for (const slug of s.toolSlugs) expect(getTool(slug), `${s.id}: ${slug}`).toBeDefined();
    }
  });

  it("el presupuesto de cada perfil llega con servicios válidos marcados", () => {
    for (const s of situations) {
      const u = new URL(s.quoteHref, "https://example.test");
      expect(u.pathname).toBe("/presupuesto/");
      const parsed = parseQuotePrefillLight(u.searchParams);
      expect(parsed.services.length, s.id).toBeGreaterThan(0);
    }
    expect(parseQuotePrefillLight(new URL(situations[1].quoteHref, "https://x.test").searchParams).establishment).toBe("NON_EU");
  });
});

describe("portada: ficha de ejemplo del hero", () => {
  it("los próximos plazos salen del calendario fiscal y se agrupan por fecha", () => {
    const d = nextDeadlines(new Date("2026-12-03T10:00:00Z"));
    expect(d).toEqual([
      { date: "2027-02-01", models: ["303", "349", "390"] },
      { date: "2027-04-20", models: ["303", "349"] },
    ]);
  });

  it("se rotula como ejemplo con una empresa ficticia", () => {
    expect(sheet).toContain(">Ejemplo<");
    expect(sheet).toMatch(/Empresa ficticia/);
    expect(sheet).toMatch(/empresa inventada/);
  });
});

describe("portada: SEO y textos", () => {
  it("title, H1 y descripción con palabras de ECC, sin las de Asesoría Fiscal Digital (SEO-SEGMENTATION §1)", () => {
    expect(home).toContain('title: "Asesoría fiscal y jurídica para ecommerce internacional | ECC"');
    expect(home).toContain(">Asesoría fiscal y jurídica para ecommerce internacional<");
    const head = home.slice(home.indexOf("export const metadata"), home.indexOf("export const revalidate"));
    expect(head).not.toMatch(/aut[oó]nomo|asesor[ií]a fiscal online|gestor[ií]a|renta|IRPF|cuota/i);
  });

  it("mantiene el formulario de presupuesto, FAQPage y WebSite en JSON-LD", () => {
    expect(home).toContain('id="presupuesto"');
    expect(home).toContain("<QuickQuote />");
    expect(home).toContain("faqLd(homeFaqs)");
    expect(home).toContain('"@type": "WebSite"');
  });

  it("sin cifras comerciales inventadas ni muletillas", () => {
    const text = home + sheet;
    expect(text).not.toMatch(/\+\s?\d+\s*(clientes|empresas|vendedores)|\d+\s*(clientes|años de experiencia)|\d+\s*%\s*(de ahorro|menos)/i);
    expect(text).not.toMatch(/líderes|soluciones integrales|no dudes en|cabe destacar|en definitiva/i);
    expect(text).not.toMatch(/asesoriafiscaldigital|Asesoría Fiscal Digital/);
  });

  it("cada sección tiene nombre accesible", () => {
    const sections = home.match(/<section\b[^>]*>/g) ?? [];
    expect(sections.length).toBeGreaterThanOrEqual(10);
    for (const s of sections) expect(s, s).toMatch(/aria-labelledby=|aria-label=/);
  });
});
