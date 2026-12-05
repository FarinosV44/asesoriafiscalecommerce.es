import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { buildLangMap } from "@/components/intl/lang-map";
import { legalDocFor } from "@/components/layout/legal-document";
import { CONTROL_PRICE } from "@/content/plans";
import { legalAlternates, legalKeys, legalPaths } from "@/content/legal/paths";
import { LEGAL_DOCS_REVIEW_STATUS, type LegalDocKey, type LegalLocale } from "@/content/legal/types";
import { site, TERMS_VERSION } from "@/content/site";

vi.setConfig({ testTimeout: 30_000 });

/**
 * Condiciones de uso y contrato de encargo de tratamiento (unidad LEGAL). Comprobaciones de estructura y de datos: lo
 * jurídico lo decide el letrado (docs/LEGAL-REVIEW.md); aquí se impide que se pierdan datos, importes o marcas de revisión.
 */
const locales: LegalLocale[] = ["es", "en"];
const flat = (key: LegalDocKey, l: LegalLocale) => JSON.stringify(legalDocFor(key, l));
const root = path.resolve(import.meta.dirname, "../..");

describe("TERMS_VERSION", () => {
  it("es una fecha AAAA-MM-DD válida", () => {
    expect(TERMS_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Number.isNaN(new Date(TERMS_VERSION).getTime())).toBe(false);
  });

  it("aparece en las dos versiones de las condiciones", () => {
    for (const l of locales) expect(flat("terms", l)).toContain(TERMS_VERSION);
  });
});

describe("estructura de los documentos", () => {
  for (const key of legalKeys) {
    it(`${key}: español e inglés tienen las mismas secciones, en el mismo orden`, () => {
      expect(legalDocFor(key, "es").sections.map((s) => s.id)).toEqual(legalDocFor(key, "en").sections.map((s) => s.id));
    });

    it(`${key}: las mismas cláusulas marcadas para el letrado en los dos idiomas`, () => {
      const flagged = (l: LegalLocale) => legalDocFor(key, l).sections.filter((s) => s.lawyer).map((s) => s.id);
      expect(flagged("es")).toEqual(flagged("en"));
      expect(flagged("es").length).toBeGreaterThanOrEqual(6);
    });

    it(`${key}: ninguna sección está vacía y cada marca tiene motivo`, () => {
      for (const l of locales)
        for (const s of legalDocFor(key, l).sections) {
          expect((s.p?.length ?? 0) + (s.bullets?.length ?? 0) + (s.processors?.length ?? 0), `${key}/${l}/${s.id}`).toBeGreaterThan(0);
          if (s.lawyer !== undefined) expect(s.lawyer.trim().length, `${key}/${l}/${s.id}`).toBeGreaterThan(30);
        }
    });
  }

  it("la revisión sigue pendiente: nada se marca aprobado sin revisor real", () => {
    expect(LEGAL_DOCS_REVIEW_STATUS).toBe("pending");
  });
});

describe("condiciones: contenido exigido", () => {
  it("identifica al prestador con los datos de site.ts y sin dato registral inventado", () => {
    for (const l of locales) {
      const t = flat("terms", l);
      for (const v of [site.provider.legalName, site.provider.taxId, site.provider.address, site.email]) expect(t).toContain(v);
    }
    expect(site.provider.registry).toBeNull();
    expect(legalDocFor("terms", "es").sections[0].p!.join(" ")).not.toContain("Datos registrales");
    expect(legalDocFor("terms", "en").sections[0].p!.join(" ")).not.toContain("registry details");
  });

  it("el precio de Control sale de CONTROL_PRICE y no está escrito a mano", () => {
    for (const l of locales) {
      const t = flat("terms", l);
      expect(t).toContain(String(CONTROL_PRICE.monthly));
      expect(t).toContain(String(CONTROL_PRICE.yearly));
    }
    const src = readFileSync(path.join(root, "src/content/legal/terms.ts"), "utf8");
    expect(src).not.toMatch(/\d\s?€|€\s?\d|\d\s?EUR\b/);
    expect(src).toContain("CONTROL_PRICE");
  });

  it("recoge los cuatro planes y el IVA aparte", () => {
    const es = flat("terms", "es");
    for (const w of ["Gratis", "Control", "Gestión", "Empresa", "sin IVA"]) expect(es).toContain(w);
    const en = flat("terms", "en");
    for (const w of ["Free", "Control", "Managed", "Enterprise", "excluding VAT"]) expect(en).toContain(w);
  });

  it("D-045: pagar no inicia el encargo; si no se acepta, devolución íntegra", () => {
    const es = legalDocFor("terms", "es").sections.find((s) => s.id === "encargo")!;
    expect(es.h2).toMatch(/no inicia/);
    expect(es.p!.join(" ")).toMatch(/devuelve íntegro/);
    const en = legalDocFor("terms", "en").sections.find((s) => s.id === "encargo")!;
    expect(en.h2).toMatch(/does not start/);
    expect(en.p!.join(" ")).toMatch(/refunds in full/);
  });

  it("las cuotas recurrentes de ofertas solo se cancelan a través de ECC, no desde el portal de Stripe", () => {
    expect(legalDocFor("terms", "es").sections.find((s) => s.id === "cuotas")!.p![0]).toMatch(/no se cancelan desde el portal de Stripe/);
    expect(legalDocFor("terms", "en").sections.find((s) => s.id === "cuotas")!.p![0]).toMatch(/cannot be cancelled from the Stripe portal/);
  });

  it("reembolsos y responsabilidad son marcadores de posición para el letrado", () => {
    for (const l of locales)
      for (const id of ["reembolsos", "responsabilidad"]) {
        const s = legalDocFor("terms", l).sections.find((x) => x.id === id)!;
        expect(s.lawyer, `${l}/${id}`).toMatch(/[Pp]laceholder|Marcador/);
      }
  });

  it("cubre cuenta, suscripción, cancelación, ofertas, alcance, uso aceptable, cambios y ley aplicable", () => {
    const ids = legalDocFor("terms", "es").sections.map((s) => s.id);
    for (const id of ["cuenta", "planes", "suscripcion", "cancelacion", "ofertas", "alcance", "uso-aceptable", "cambios", "ley"]) expect(ids).toContain(id);
  });
});

describe("encargo de tratamiento: contenido exigido", () => {
  it("lista los cinco subencargados, cada uno con finalidad, datos, región y estado «a verificar»", () => {
    for (const l of locales) {
      const list = legalDocFor("dpa", l).sections.find((s) => s.id === "subencargados")!.processors!;
      expect(list.map((p) => p.name)).toEqual(["Supabase", "Stripe", "Resend", "Google", "Hostinger"]);
      for (const p of list) {
        for (const f of [p.purpose, p.data, p.region, p.status]) expect(f.trim().length).toBeGreaterThan(10);
        expect(`${p.region} ${p.status}`).toMatch(l === "es" ? /verificar/ : /verify/);
      }
    }
  });

  it("cubre las letras del art. 28.3 RGPD: instrucciones, confidencialidad, seguridad, subencargados, derechos, asistencia, supresión y auditoría", () => {
    const bullets = legalDocFor("dpa", "es").sections.find((s) => s.id === "obligaciones")!.bullets!.join(" ");
    for (const w of ["instrucciones", "confidencialidad", "seguridad", "subencargados", "derechos", "violaciones", "suprimir", "auditorías"]) expect(bullets).toContain(w);
    const en = legalDocFor("dpa", "en").sections.find((s) => s.id === "obligaciones")!.bullets!.join(" ");
    for (const w of ["instructions", "confidentiality", "security", "sub-processors", "rights", "breaches", "delete", "audits"]) expect(en).toContain(w);
  });

  it("identifica al encargado con los datos de site.ts", () => {
    for (const l of locales) for (const v of [site.provider.legalName, site.provider.taxId]) expect(flat("dpa", l)).toContain(v);
  });
});

describe("rutas, hreflang, sitemap y selector de idioma", () => {
  it("rutas fijas", () => {
    expect(legalPaths.terms).toEqual({ es: "/condiciones/", en: "/en/terms/" });
    expect(legalPaths.dpa).toEqual({ es: "/encargo-tratamiento/", en: "/en/dpa/" });
  });

  it("hreflang recíproco con el inglés por defecto", () => {
    for (const key of legalKeys) {
      const a = legalAlternates(key);
      expect(a["es-ES"]).toBe(`${site.url}${legalPaths[key].es}`);
      expect(a.en).toBe(`${site.url}${legalPaths[key].en}`);
      expect(a["x-default"]).toBe(a.en);
    }
  });

  it("selector de idioma: cada página enlaza a su equivalente", () => {
    const map = buildLangMap();
    for (const key of legalKeys) {
      for (const l of locales) {
        const eq = map[legalPaths[key][l]];
        expect(eq.es).toBe(legalPaths[key].es);
        expect(eq.en).toBe(legalPaths[key].en);
        expect(eq.fr).toBe("/fr/");
      }
    }
  });

  it("sitemap: las cuatro páginas, con alternates", async () => {
    const entries = (await import("@/app/sitemap")).default();
    for (const key of legalKeys)
      for (const l of locales) {
        const e = entries.find((x) => x.url === `${site.url}${legalPaths[key][l]}`);
        expect(e, legalPaths[key][l]).toBeTruthy();
        expect(e!.alternates?.languages).toEqual(legalAlternates(key));
      }
  });
});

describe("enlaces desde el pie y la privacidad", () => {
  const read = (f: string) => readFileSync(path.join(root, f), "utf8");

  it("los pies enlazan a los documentos", () => {
    expect(read("src/components/layout/site-footer.tsx")).toContain("legalPaths.terms.es");
    expect(read("src/components/layout/site-footer.tsx")).toContain("legalPaths.dpa.es");
    expect(read("src/components/intl/intl-footer.tsx")).toContain("legalPaths.terms.en");
    expect(read("src/components/intl/intl-footer.tsx")).toContain("legalPaths.dpa.en");
  });

  it("las políticas de privacidad enlazan a las condiciones y al encargo", () => {
    expect(read("src/app/(es)/privacidad/page.tsx")).toContain("legalPaths.terms.es");
    expect(read("src/app/(es)/privacidad/page.tsx")).toContain("legalPaths.dpa.es");
    expect(read("src/app/(intl)/[locale]/[slug]/page.tsx")).toContain("legalPaths.terms.en");
  });
});
