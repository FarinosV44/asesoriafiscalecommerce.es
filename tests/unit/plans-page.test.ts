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
import { CONTROL_PRICE, limitPhase, plans, type LimitRowId } from "@/content/plans";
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

  describe("tabla de límites: una función que no existe no enseña cifra (R3, APP-DESIGN §3.5)", () => {
    /** Celdas de la fila de un plan, en el orden de las columnas: Empresas, Usuarios, Almacenamiento, Importaciones. */
    const row = (html: string, id: string): string[] => {
      const tr = html.match(new RegExp(`<tr[^>]*data-testid="limits-${id}"[^>]*>([\\s\\S]*?)</tr>`));
      expect(tr, id).not.toBeNull();
      return [...tr![1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").trim());
    };

    it("Usuarios (varios usuarios no existe aún) sale «Próximamente» / «Coming soon» en todos los planes, también en Gestión", () => {
      for (const id of ["free", "control", "gestion", "empresa"]) {
        expect(row(es, id)[1], id).toBe("Próximamente");
        expect(row(en, id)[1], id).toBe("Coming soon");
      }
      // Ningún «3 usuarios» en ninguna parte de la tabla.
      expect(row(es, "control")).not.toContain("3");
      expect(row(en, "gestion")).not.toContain("3");
    });

    it("las demás filas, que sí existen, llevan sus cifras de PLAN_LIMITS (Gestión, las de Control)", () => {
      // La importación de Amazon y Shopify tampoco existe aún (D-067): sin cifra.
      expect(row(es, "control")).toEqual([String(PLAN_LIMITS.control.entities), "Próximamente", "2 GB", "Próximamente"]);
      expect(row(es, "gestion")).toEqual(row(es, "control"));
      expect(row(en, "free")).toEqual(["1", "Coming soon", "100 MB", "Coming soon"]);
      expect(row(es, "empresa")[0]).toBe("Sin límite fijo");
      expect(row(es, "empresa")[2]).toBe("10 GB");
    });

    it("la fase de cada límite sale de las funciones de plans.ts: usuarios e importaciones son de la fase 2, el resto de la 1, y todos tienen función", () => {
      const keys: LimitRowId[] = ["entities", "seats", "storageMb", "importsPerMonth"];
      expect(Object.fromEntries(keys.map((k) => [k, limitPhase(k)]))).toEqual({ entities: 1, seats: 2, storageMb: 1, importsPerMonth: 2 });
      // El límite de usuarios lo da la función «Hasta N usuarios» de Control: si algún día pasa a la fase 1, la tabla enseña la cifra sola.
      const seats = plans.flatMap((p) => p.features).filter((f) => f.limit === "seats");
      expect(seats.map((f) => f.en)).toEqual(["Up to 3 users"]);
    });
  });

  it("«Gestión incluye Control» solo cuando el encargo incluye la app, en cada idioma (R8)", () => {
    expect(text(es)).toMatch(/Si el encargo incluye la app, tu cuenta usa el plan Control/);
    expect(text(en)).toMatch(/If the engagement includes the app, your account uses the Control plan/);
    for (const t of [text(es), text(en)]) expect(t).not.toMatch(/tu cuenta incluye el plan Control|your account includes the Control plan/);
    expect(JSON.stringify(plans.find((p) => p.id === "gestion")!.features)).toMatch(/incluyen la app/);
  });

  it("lo que no existe sale como próximamente, en cada idioma, y no hay formularios de pago", () => {
    expect(text(es)).toMatch(/Próximamente|En preparación/);
    expect(text(en)).toMatch(/Coming soon|In preparation/);
    for (const html of [es, en]) expect(html).not.toMatch(/<form/i);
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
