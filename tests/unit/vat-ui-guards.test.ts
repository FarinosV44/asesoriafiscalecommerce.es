import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { visibleNav } from "@/components/app/nav-config";
import { FEATURE_MIN_PLAN, planAllows } from "@/content/plan-limits";

const ROOT = path.resolve(import.meta.dirname, "../..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const PAGE = "src/app/(plataforma)/app/(shell)/iva/page.tsx";

function sources(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir)).flatMap((f) => {
    const rel = `${dir}/${f}`;
    return statSync(path.join(ROOT, rel)).isDirectory() ? sources(rel) : /\.(ts|tsx)$/.test(f) ? [rel] : [];
  });
}

/** Redes estructurales de /app/iva/ (unidad VATEST-UI): el derecho del plan se comprueba en el servidor y antes de leer ventas. */
describe("/app/iva/: el plan se comprueba en el servidor antes de tocar datos", () => {
  const page = read(PAGE);

  it("la función de plan es `estimacion_iva` (Control) y se hace cumplir en el servidor", () => {
    expect(FEATURE_MIN_PLAN.estimacion_iva).toBe("control");
    expect(planAllows("free", "estimacion_iva", true)).toBe(false);
    expect(planAllows("control", "estimacion_iva", true)).toBe(true);
    expect(planAllows("free", "estimacion_iva", false)).toBe(true);
    expect(page).toMatch(/featureAccess\(await loadEntityEntitlements\(supabase, entity\.id\), "estimacion_iva"\)/);
  });

  it("sin derecho se devuelve la oferta ANTES de leer ninguna venta", () => {
    const denied = page.indexOf("if (!access.allowed)");
    expect(denied).toBeGreaterThan(-1);
    expect(page.indexOf("featureAccess(")).toBeLessThan(denied);
    expect(denied).toBeLessThan(page.indexOf("loadVatView("));
    expect(page.slice(denied, page.indexOf("loadVatView("))).toMatch(/return \(/);
    expect(page.slice(denied, page.indexOf("loadVatView("))).toContain("<VatUpsell");
  });

  it("la página entra por requireEntity (sesión, 2FA, condiciones y empresa activa verificada contra la pertenencia)", () => {
    expect(page).toMatch(/requireEntity\("\/app\/iva\/"\)/);
    expect(page.indexOf("requireEntity(")).toBeLessThan(page.indexOf("loadEntityEntitlements("));
  });

  it("es de solo lectura: ni acciones de servidor ni escrituras en la base", () => {
    for (const f of sources("src/server/vat").concat(sources("src/components/app/vat"), [PAGE, "src/lib/app/vat-input.ts", "src/lib/app/vat-view.ts"])) {
      const s = read(f);
      expect(s, f).not.toMatch(/"use server"/);
      expect(s, f).not.toMatch(/\.(insert|update|upsert|delete)\(/);
      expect(s, f).not.toMatch(/\.rpc\(/);
    }
  });

  it("lee con la sesión de la persona (RLS), nunca con la clave de servicio, y siempre por `entity_id`", () => {
    const data = read("src/server/vat/page-data.ts");
    expect(data.startsWith('import "server-only";')).toBe(true);
    for (const f of sources("src/server/vat").concat([PAGE])) expect(read(f), f).not.toMatch(/service[-_ ]?role|createServiceClient|createAdminClient/i);
    expect(data.match(/\.from\("/g)).toHaveLength(2);
    expect(data.match(/\.eq\("entity_id", /g)).toHaveLength(2);
    // Con un error de lectura no se pinta «sin ventas»: `fetchAll` lanza y la página llega a error.tsx.
    expect(data).toContain("fetchAll(");
    expect(data).toContain("entities_unavailable");
  });

  it("el cálculo es el módulo puro: la capa de la pantalla no calcula IVA ni importa tipos", () => {
    const files = sources("src/server/vat").concat(sources("src/components/app/vat"), ["src/lib/app/vat-view.ts", "src/lib/app/vat-input.ts"]);
    for (const f of files) {
      const s = read(f);
      expect(s, f).not.toMatch(/vat-rates|vatRates|VAT_RATES\b/);
      expect(s, f).not.toMatch(/\*\s*(bp|rate|pct)\b|\/\s*10000/);
    }
    expect(read("src/server/vat/core.ts")).toContain("estimateVat(");
    // Y el módulo sigue sin conocer React, Next ni la base de datos.
    expect(read("src/rules/vat-estimate.ts")).not.toMatch(/from "(react|next|@supabase)/);
  });

  it("los selectores son PremiumSelect, nunca un <select> nativo", () => {
    for (const f of sources("src/components/app/vat")) {
      expect(read(f), f).not.toMatch(/<select[\s>]/);
    }
    expect(read("src/components/app/vat/VatFilters.tsx")).toContain("PremiumSelect");
  });
});

describe("/app/iva/: menú y ruta", () => {
  it("hay una entrada de menú con su página, en el grupo de cumplimiento", () => {
    const item = visibleNav().find((n) => n.id === "iva");
    expect(item).toMatchObject({ href: "/app/iva/", group: "cumplimiento", label: { en: "VAT by country", es: "IVA por país" } });
    expect(existsSync(path.join(ROOT, PAGE))).toBe(true);
  });

  it("el enlace a Ventas solo se pinta cuando la ruta existe (SALES_ROUTE_READY), como en Inicio", () => {
    const page = read(PAGE);
    expect(page).toContain("SALES_ROUTE_READY");
    expect(page.match(/href="\/app\/ventas\/"/g)).toHaveLength(2);
    for (const m of page.matchAll(/href="\/app\/ventas\/"/g)) {
      // Cada enlace a Ventas está dentro de una condición `SALES_ROUTE_READY`.
      expect(page.slice(Math.max(0, m.index! - 260), m.index!)).toContain("SALES_ROUTE_READY");
    }
  });
});
