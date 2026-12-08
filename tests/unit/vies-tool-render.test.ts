/**
 * Comprobador de NIF-IVA (src/components/tools/vies-tool.tsx, D-097): HTML estático en español e inglés, y los registros de la
 * herramienta (ruta, hreflang, catálogo, sitemap). Sin navegador: el comportamiento del servidor está en vies-handler.test.ts.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToolI18nProvider } from "@/components/tools/tool-i18n";
import { toolLabelsEn } from "@/content/intl/tool-labels-en";
import { viesEn } from "@/content/intl/vies-en";
import { getToolEn, toolEnForEsSlug, toolEnPath } from "@/content/intl/tools-en";
import { getTool } from "@/content/tools";
import { viesEs } from "@/content/vies-es";
import { en } from "@/rules/i18n/en";
import { VIES_COUNTRIES } from "@/lib/vies/format";

vi.mock("next/navigation", () => ({ usePathname: () => "/herramientas/comprobar-nif-iva-vies/", useRouter: () => ({ replace: () => {}, refresh: () => {}, push: () => {} }), useSearchParams: () => new URLSearchParams() }));

const { ViesTool, formatCheckedAt } = await import("@/components/tools/vies-tool");

describe("HTML estático", () => {
  it("español: formulario con etiquetas, 28 países, aviso de privacidad y sin resultado", () => {
    const out = renderToStaticMarkup(createElement(ViesTool));
    expect(out).toContain("Número de IVA");
    expect(out).toContain("Comprobar en el VIES");
    expect(out).toContain("Nosotros no lo guardamos");
    expect((out.match(/<option /g) ?? []).length).toBe(VIES_COUNTRIES.length);
    expect(out).toContain("Grecia (EL)");
    expect(out).toContain("Irlanda del Norte (XI)");
    expect(out).toMatch(/<label[^>]*for="[^"]*-number"/);
    expect(out).toMatch(/<label[^>]*for="[^"]*-country"/);
    expect(out).not.toContain("vies-roi");
    // Sin consulta no hay tarjeta de resultado (data-state); los títulos de estado sí aparecen en «Cómo leer el resultado».
    expect(out).not.toContain("data-state=");
    expect(out).toContain("Cómo leer el resultado");
  });

  it("inglés: mismos controles con los textos ingleses y ninguna palabra española de la interfaz", () => {
    const out = renderToStaticMarkup(
      createElement(ToolI18nProvider, { value: { locale: "en", L: toolLabelsEn, catalog: en, vies: viesEn }, children: createElement(ViesTool) }),
    );
    expect(out).toContain("Check in VIES");
    expect(out).toContain("We do not store it");
    expect(out).toContain("Greece (EL)");
    expect(out).toContain("Northern Ireland (XI)");
    expect(out).toContain("How to read the result");
    expect(out).not.toMatch(/Comprobar|Número de IVA|Grecia|Cómo leer/);
  });
});

describe("textos", () => {
  it("el «servicio no disponible» nunca dice «no válido» ni «inválido»", () => {
    for (const t of [viesEs, viesEn]) {
      const u = t.states.unavailable;
      // Solo la frase explicativa del texto principal nombra la validez, y es para negarla.
      for (const s of [u.title, u.retry, ...Object.values(u.reasons)]) expect(s).not.toMatch(/v[aá]lid/i);
      expect(u.text).toMatch(/no significa que el número no sea válido|does not mean the number is invalid/i);
    }
  });

  it("el bloque del ROI cita el plazo de tres meses, el silencio y la fuente, y enlaza a la guía y al servicio", () => {
    expect(viesEs.roi.points.join(" ")).toMatch(/tres meses/);
    expect(viesEs.roi.points.join(" ")).toMatch(/denegada/);
    expect(viesEs.roi.links.map((l) => l.href)).toEqual(["/blog/alta-en-el-roi/", "/servicios/intrastat-roi-vies/"]);
    expect(viesEs.roi.sourceHref).toMatch(/^https:\/\/sede\.agenciatributaria\.gob\.es\//);
    expect(viesEn.roi.points.join(" ")).toMatch(/three months/);
    expect(viesEn.roi.sourceHref).toBe(viesEs.roi.sourceHref);
  });

  it("no enseña importes ni estados de revisión al visitante", () => {
    const all = JSON.stringify([viesEs, viesEn]);
    expect(all).not.toMatch(/€|EUR\b|\beuros?\b|pendiente de revisi|pending (?:legal )?review|approved|aprobad/i);
  });

  it("la fecha se enseña en hora de Madrid, en cada idioma", () => {
    expect(formatCheckedAt("2026-12-08T10:30:00.000Z", viesEs)).toMatch(/8 de diciembre de 2026.*11:30/);
    expect(formatCheckedAt("2026-12-08T10:30:00.000Z", viesEn)).toMatch(/8 December 2026.*11:30/);
    expect(formatCheckedAt("basura", viesEs)).toBe("basura");
  });
});

describe("registro de la herramienta", () => {
  it("existe en español y en inglés, enlazadas entre sí, con las rutas pedidas", () => {
    const es = getTool("comprobar-nif-iva-vies")!;
    expect(es.kind).toBe("vies");
    const twin = toolEnForEsSlug("comprobar-nif-iva-vies")!;
    expect(twin.slug).toBe("vies-vat-number-checker");
    expect(getToolEn("vies-vat-number-checker")).toBe(twin);
    expect(toolEnPath(twin)).toBe("/en/tools/vies-vat-number-checker/");
    expect(es.metaTitle).not.toMatch(/aut[oó]nomo|franquicia/i);
    expect(es.faqs.length).toBeGreaterThanOrEqual(3);
    expect(twin.review.status).toBe("pending");
  });
});
