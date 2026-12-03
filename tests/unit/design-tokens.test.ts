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
