import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Lee los tokens `--color-*` literales del bloque @theme de globals.css (los alias `var()` se resuelven aparte). */
const css = readFileSync(path.resolve(import.meta.dirname, "../../src/app/globals.css"), "utf8");
const theme = css.slice(css.indexOf("@theme {"), css.indexOf("@layer base"));
const raw = new Map<string, string>();
for (const m of theme.matchAll(/--color-([a-z0-9-]+):\s*([^;]+);/g)) raw.set(m[1], m[2].trim());
const resolve = (name: string): string => {
  const v = raw.get(name);
  if (!v) throw new Error(`token --color-${name} no definido`);
  const ref = /^var\(--color-([a-z0-9-]+)\)$/.exec(v);
  return ref ? resolve(ref[1]) : v;
};

const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (fg: string, bg: string) => {
  const [a, b] = [luminance(resolve(fg)), luminance(resolve(bg))].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
};

describe("paleta azul tinta y cobre (D-054): contraste WCAG 2.x", () => {
  const text: [string, string][] = [
    ["ink-900", "paper-100"],
    ["ink-900", "paper-50"],
    ["ink-900", "paper-200"],
    ["ink-700", "paper-100"],
    ["ink-700", "paper-200"],
    ["ink-700", "ink-50"],
    ["ink-500", "paper-100"],
    ["ink-500", "paper-50"],
    ["ink-500", "paper-200"],
    ["ink-500", "ink-50"],
    ["copper-600", "paper-100"],
    ["copper-600", "paper-50"],
    ["copper-600", "copper-50"],
    ["copper-700", "paper-100"],
    ["paper-50", "copper-600"],
    ["ink-900", "copper-500"], // botón principal
    ["copper-500", "ink-900"], // cobre sobre secciones oscuras
    ["success-700", "paper-50"],
    ["success-700", "success-50"],
    ["warning-700", "paper-50"],
    ["warning-700", "warning-50"],
    ["danger-700", "paper-50"],
    ["danger-700", "danger-50"],
  ];
  it.each(text)("texto %s sobre %s llega a 4,5:1", (fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  const ui: [string, string][] = [
    ["sand-500", "paper-100"],
    ["sand-500", "paper-50"],
    ["sand-500", "paper-200"],
    ["copper-500", "paper-100"],
  ];
  it.each(ui)("borde o gráfico %s sobre %s llega a 3:1", (fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(3);
  });

  it("los nombres heredados (coral, crema) apuntan a la paleta nueva", () => {
    expect(resolve("coral-500")).toBe(resolve("copper-500"));
    expect(resolve("coral-700")).toBe(resolve("copper-700"));
    expect(resolve("cream-100")).toBe(resolve("paper-100"));
    expect(resolve("cream-50")).toBe(resolve("paper-50"));
  });
});

/** El panel /admin comparte la paleta nueva: no define colores propios ni conserva el coral. */
describe("panel /admin con la paleta azul tinta y cobre", () => {
  const root = path.resolve(import.meta.dirname, "../../src");
  const adminCss = readFileSync(path.join(root, "app/admin/admin.css"), "utf8");
  const adminFiles = ["app/admin/page.tsx", "app/admin/seo/page.tsx", "app/admin/solicitudes/page.tsx", "app/admin/solicitudes/[ref]/page.tsx", "components/admin/shell.tsx", "components/admin/sidebar-nav.tsx", "components/admin/ui.tsx"];

  it("no queda ninguna referencia al coral antiguo", () => {
    expect(adminCss).not.toMatch(/coral/);
    for (const f of adminFiles) expect(readFileSync(path.join(root, f), "utf8"), f).not.toMatch(/coral/);
  });
  it("`.adm` no redefine colores de la paleta (solo el blanco, que apunta a paper-50)", () => {
    const start = adminCss.indexOf(".adm {");
    const block = adminCss.slice(start, adminCss.indexOf("}", start));
    const colours = [...block.matchAll(/--color-([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]);
    expect(colours).toEqual([["white", "var(--color-paper-50)"]]);
  });
  it("los únicos colores literales del admin son tonos de sus estados", () => {
    const hex = new Set([...adminCss.matchAll(/#[0-9a-fA-F]{3,6}\b/g)].map((m) => m[0].toLowerCase()));
    expect([...hex].sort()).toEqual(["#8f1e18", "#e3e7eb", "#fff"]);
  });
  it("el botón principal, su hover, el secundario, el menú activo y las etiquetas llegan a AA", () => {
    expect(ratio("paper-50", "copper-600")).toBeGreaterThanOrEqual(4.5); // primario
    expect(ratio("paper-50", "copper-700")).toBeGreaterThanOrEqual(4.5); // hover del primario (--adm-primary-hover)
    expect(ratio("copper-700", "paper-50")).toBeGreaterThanOrEqual(4.5); // secundario y enlaces
    expect(ratio("copper-700", "copper-50")).toBeGreaterThanOrEqual(4.5); // menú activo, hover secundario, etiqueta
    expect(ratio("copper-700", "copper-100")).toBeGreaterThanOrEqual(4.5);
    expect(ratio("ink-900", "copper-500")).toBeGreaterThanOrEqual(4.5); // insignia
    expect(ratio("copper-700", "paper-100")).toBeGreaterThanOrEqual(4.5); // sobre el fondo del panel
    // Borrado destructivo: blanco sobre #8f1e18 al pasar el ratón.
    const [a, b] = [luminance("#ffffff"), luminance("#8f1e18")].sort((x, y) => y - x);
    expect((a + 0.05) / (b + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
  it("el hover del primario sale de la paleta, no es un rojo suelto", () => {
    expect(adminCss).toMatch(/--adm-primary-hover:\s*var\(--color-copper-700\)/);
  });
});
