/**
 * Página pública de planes (src/components/plans/plans-page.tsx): importes sin IVA de plans.ts, límites de plan-limits.ts, nada
 * «incluido» que no exista, y consistencia entre /planes/ y /en/plans/. La prueba E2E (billing-pages.spec.ts) añade CSP y axe.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlansPage, plansPageCopy } from "@/components/plans/plans-page";
import { CONTROL_PRICE, plans } from "@/content/plans";
import { PLAN_LIMITS } from "@/content/plan-limits";

const es = renderToStaticMarkup(createElement(PlansPage, { locale: "es" }));
const en = renderToStaticMarkup(createElement(PlansPage, { locale: "en" }));
const text = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("página de planes", () => {
  it("inglés primero (D-066): la página, las preguntas y la tabla de límites tienen versión inglesa completa y no vacía", () => {
    const flat = (o: unknown, path = ""): [string, string][] =>
      typeof o === "string" ? [[path, o]] : Array.isArray(o) ? o.flatMap((v, i) => flat(v, `${path}[${i}]`)) : o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => flat(v, `${path}.${k}`)) : [];
    const e = Object.fromEntries(flat(plansPageCopy.es));
    const n = Object.fromEntries(flat(plansPageCopy.en));
    // feesLink solo existe en español (las tarifas no tienen versión inglesa): es null en inglés.
    const keys = Object.keys(e).filter((k) => !k.startsWith(".feesLink"));
    expect(Object.keys(n).filter((k) => !k.startsWith(".feesLink")).sort()).toEqual(keys.sort());
    for (const k of keys) {
      expect(n[k].trim().length, k).toBeGreaterThan(0);
      if (!/^.(breadcrumbLabel|planCol)$/.test(k)) expect(n[k], `${k}: igual al español`).not.toBe(e[k]);
    }
    expect(plansPageCopy.en.faqs).toHaveLength(plansPageCopy.es.faqs.length);
    expect(text(en)).not.toMatch(/Próximamente|En preparación|Sin límite|Preguntas sobre/);
    // D-069: ni «Próximamente» ni «Coming soon» en ninguna parte de la página, tampoco en las preguntas ni en el JSON-LD.
    for (const html of [es, en]) expect(html).not.toMatch(/Próximamente|Coming soon|próximamente|coming soon/);
    for (const l of ["es", "en"] as const) expect(JSON.stringify(plansPageCopy[l].faqs)).not.toMatch(/Próximamente|Coming soon/i);
  });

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

  describe("tabla de límites: todas las filas llevan su cifra de PLAN_LIMITS (D-069: lo anunciado estará construido)", () => {
    /** Celdas de la fila de un plan, en el orden de las columnas: Empresas, Usuarios, Almacenamiento, Importaciones. */
    const row = (html: string, id: string): string[] => {
      const tr = html.match(new RegExp(`<tr[^>]*data-testid="limits-${id}"[^>]*>([\\s\\S]*?)</tr>`));
      expect(tr, id).not.toBeNull();
      return [...tr![1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").trim());
    };

    it("Control: empresas, usuarios, almacenamiento e importaciones salen con su cifra; Gestión enseña las de Control", () => {
      expect(row(es, "control")).toEqual([String(PLAN_LIMITS.control.entities), String(PLAN_LIMITS.control.seats), "2 GB", String(PLAN_LIMITS.control.importsPerMonth)]);
      expect(row(en, "control")).toEqual(row(es, "control"));
      expect(row(es, "gestion")).toEqual(row(es, "control"));
      expect(row(en, "gestion")).toEqual(row(es, "control"));
    });

    it("Gratis sin importaciones sale «No incluido»; Empresa, «Sin límite fijo» y 10 GB", () => {
      expect(row(es, "free")).toEqual(["1", String(PLAN_LIMITS.free.seats), "100 MB", "No incluido"]);
      expect(row(en, "free")).toEqual(["1", String(PLAN_LIMITS.free.seats), "100 MB", "Not included"]);
      expect(row(es, "empresa")[0]).toBe("Sin límite fijo");
      expect(row(es, "empresa")[2]).toBe("10 GB");
    });
  });

  it("«Gestión incluye Control» solo cuando el encargo incluye la app, en cada idioma (R8)", () => {
    expect(text(es)).toMatch(/Si el encargo incluye la app, tu cuenta usa el plan Control/);
    expect(text(en)).toMatch(/If the engagement includes the app, your account uses the Control plan/);
    for (const t of [text(es), text(en)]) expect(t).not.toMatch(/tu cuenta incluye el plan Control|your account includes the Control plan/);
    expect(JSON.stringify(plans.find((p) => p.id === "gestion")!.features)).toMatch(/encargos con app/);
  });

  it("con la plataforma cerrada sus planes salen «En preparación» (es la plataforma, no cada función), en cada idioma, y no hay formularios de pago", () => {
    expect(text(es)).toMatch(/En preparación/);
    expect(text(en)).toMatch(/In preparation/);
    for (const html of [es, en]) expect(html).not.toMatch(/<form/i);
  });

  it("el botón es lo último del pie de cada tarjeta: la nota de «Contratar Control exige una cuenta» va por encima (maquetación)", () => {
    for (const [html, note] of [[es, "Contratar Control exige una cuenta"], [en, "Subscribing to Control needs an account"]] as const) {
      const card = html.split('data-testid="plan-').find((c) => c.startsWith('control"')) ?? "";
      expect(card.indexOf(note), "la nota existe").toBeGreaterThan(-1);
      expect(card.indexOf(note), "la nota va antes del botón").toBeLessThan(card.lastIndexOf("<a "));
    }
  });

  it("los botones centran su texto aunque se parta en varias líneas (320 px)", () => {
    expect(readFileSync(join(process.cwd(), "src/components/ui/button.tsx"), "utf8")).toMatch(/const base =\s*"[^"]*\btext-center\b/);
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
