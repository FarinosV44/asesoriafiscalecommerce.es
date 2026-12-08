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
const ratioHex = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const ratio = (fg: string, bg: string) => ratioHex(resolve(fg), resolve(bg));

/**
 * El propietario mantiene la paleta original de la marca (coral, crema, tinta cálida): sustituye a la parte de paleta y
 * tipografía de D-064. Los valores se fijan aquí para que un cambio de color no pase desapercibido.
 */
describe("paleta original coral, crema y tinta: valores", () => {
  const expected: Record<string, string> = {
    "coral-50": "#fdeeea",
    "coral-100": "#fbd9d1",
    "coral-500": "#f2462e",
    "coral-600": "#c8341f",
    "coral-700": "#a8291a",
    "cream-50": "#fffbf5",
    "cream-100": "#fbf5ec",
    "cream-200": "#f3e9da",
    "sand-300": "#e8dccb",
    "sand-500": "#8f8172",
    "ink-500": "#6b5f56",
    "ink-700": "#3a312b",
    "ink-900": "#1b1512",
    "success-700": "#1d6b43",
    "warning-700": "#8a5a00",
    "danger-700": "#b3261e",
  };
  it.each(Object.entries(expected))("%s = %s", (name, hex) => {
    expect(resolve(name)).toBe(hex);
  });
  it("no queda ningún token del tema azul tinta y cobre", () => {
    for (const k of raw.keys()) expect(k, k).not.toMatch(/^(copper|paper)-|^ink-(50|100)$/);
    expect(css).not.toMatch(/copper|paper-\d|newsreader|ibm-plex/i);
  });
  it("tipografía original: Outfit para titulares e Inter para texto", () => {
    expect(css).toMatch(/--font-display:\s*"Outfit Variable"/);
    expect(css).toMatch(/--font-sans:\s*"Inter Variable"/);
  });
});

describe("paleta original coral, crema y tinta: contraste WCAG 2.x", () => {
  const text: [string, string][] = [
    ["ink-900", "cream-100"],
    ["ink-900", "cream-50"],
    ["ink-900", "cream-200"],
    ["ink-700", "cream-100"],
    ["ink-700", "cream-50"],
    ["ink-700", "cream-200"],
    ["ink-500", "cream-100"],
    ["ink-500", "cream-50"],
    ["ink-500", "cream-200"],
    ["coral-600", "cream-100"],
    ["coral-600", "cream-50"],
    ["coral-600", "coral-50"],
    ["coral-700", "cream-100"],
    ["coral-700", "coral-50"],
    ["cream-50", "coral-600"],
    ["cream-50", "coral-700"],
    ["ink-900", "coral-500"], // botón principal: 4,90:1
    ["coral-500", "ink-900"], // coral sobre secciones oscuras
    ["success-700", "cream-50"],
    ["success-700", "success-50"],
    ["warning-700", "cream-50"],
    ["warning-700", "warning-50"],
    ["danger-700", "cream-50"],
    ["danger-700", "danger-50"],
  ];
  it.each(text)("texto %s sobre %s llega a 4,5:1", (fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("el botón principal (tinta sobre coral-500) da 4,90:1 y el hover (blanco sobre coral-600) 5,29:1", () => {
    expect(ratio("ink-900", "coral-500")).toBeCloseTo(4.9, 1);
    expect(ratioHex("#ffffff", resolve("coral-600"))).toBeCloseTo(5.29, 1);
  });

  const ui: [string, string][] = [
    ["sand-500", "cream-100"],
    ["sand-500", "cream-50"],
    ["sand-500", "cream-200"],
    ["coral-500", "cream-100"],
  ];
  it.each(ui)("borde o gráfico %s sobre %s llega a 3:1", (fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(3);
  });

  it("coral-500 no se usa como texto sobre crema: no llega a 4,5:1 (va coral-600)", () => {
    expect(ratio("coral-500", "cream-100")).toBeLessThan(4.5);
    expect(ratio("coral-600", "cream-100")).toBeGreaterThanOrEqual(4.5);
  });
});

/** Fuentes: Outfit e Inter autoalojadas, importadas en los tres layouts públicos; sin Newsreader ni IBM Plex. */
describe("tipografía original autoalojada", () => {
  const root = path.resolve(import.meta.dirname, "../..");
  const read = (f: string) => readFileSync(path.join(root, f), "utf8");
  it.each(["src/app/(es)/layout.tsx", "src/app/(intl)/[locale]/layout.tsx", "src/app/global-not-found.tsx"])("%s importa Outfit e Inter", (f) => {
    const s = read(f);
    expect(s).toContain('import "@fontsource-variable/outfit"');
    expect(s).toContain('import "@fontsource-variable/inter"');
  });
  it("package.json depende de Outfit e Inter y no de Newsreader ni IBM Plex Sans", () => {
    const deps = JSON.parse(read("package.json")).dependencies as Record<string, string>;
    expect(deps["@fontsource-variable/outfit"]).toBeTruthy();
    expect(deps["@fontsource-variable/inter"]).toBeTruthy();
    expect(deps["@fontsource-variable/newsreader"]).toBeUndefined();
    expect(deps["@fontsource-variable/ibm-plex-sans"]).toBeUndefined();
  });
  it("themeColor de los layouts públicos es la crema de fondo", () => {
    for (const f of ["src/app/(es)/layout.tsx", "src/app/(intl)/[locale]/layout.tsx"]) expect(read(f), f).toContain('themeColor: "#FBF5EC"');
  });
  it("los botones son píldora y vienen de buttonClasses()", () => {
    const s = read("src/components/ui/button.tsx");
    expect(s).toMatch(/const base =\s*"[^"]*rounded-pill/);
    expect(s).not.toContain("rounded-control");
  });
});

/** El panel /admin conserva su propia paleta (admin.css): no hereda ni referencia los tokens del kit de la plataforma. */
describe("panel /admin con su paleta propia", () => {
  const root = path.resolve(import.meta.dirname, "../../src");
  const adminCss = readFileSync(path.join(root, "app/admin/admin.css"), "utf8");
  const adminFiles = ["app/admin/(panel)/page.tsx", "app/admin/(panel)/seo/page.tsx", "app/admin/(panel)/solicitudes/page.tsx", "app/admin/(panel)/solicitudes/[ref]/page.tsx", "components/admin/shell.tsx", "components/admin/sidebar-nav.tsx", "components/admin/ui.tsx"];
  const start = adminCss.indexOf(".adm {");
  const block = adminCss.slice(start, adminCss.indexOf("}", start));
  const adm = new Map([...block.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\b/g)].map((m) => [m[1], m[2]]));
  // coral-700 y los estados no se redefinen: vienen de globals.css.
  const color = (n: string) => adm.get(n) ?? resolve(n);

  it("redefine su papel, tinta y líneas dentro de `.adm`", () => {
    expect([...adm.keys()].sort()).toEqual(["coral-100", "coral-50", "cream-100", "cream-200", "cream-50", "ink-500", "ink-700", "ink-900", "sand-300", "sand-500", "white"]);
  });
  it("no usa los tokens del tema azul tinta y cobre ni los del kit (copper, paper)", () => {
    expect(adminCss).not.toMatch(/copper|paper-/);
    for (const f of adminFiles) expect(readFileSync(path.join(root, f), "utf8"), f).not.toMatch(/copper|paper-/);
  });
  it("sus colores literales son los de su paleta y sus estados", () => {
    const hex = new Set([...adminCss.matchAll(/#[0-9a-fA-F]{3,6}\b/g)].map((m) => m[0].toLowerCase()));
    for (const h of ["#8f1e18", "#f5e1df", "#fff", "#e7e4dc", "#8c2114"]) expect(hex.has(h), h).toBe(true);
  });
  it("botón principal, hover, secundario, menú activo y enlaces llegan a AA con la paleta del admin", () => {
    expect(ratioHex(color("white"), resolve("coral-700"))).toBeGreaterThanOrEqual(4.5); // primario (blanco-papel sobre coral-700)
    expect(ratioHex(color("white"), "#8c2114")).toBeGreaterThanOrEqual(4.5); // hover del primario
    expect(ratioHex(resolve("coral-700"), color("white"))).toBeGreaterThanOrEqual(4.5); // secundario y enlaces
    expect(ratioHex(resolve("coral-700"), color("coral-50"))).toBeGreaterThanOrEqual(4.5); // menú activo, etiqueta
    expect(ratioHex(resolve("coral-700"), color("coral-100"))).toBeGreaterThanOrEqual(4.5);
    expect(ratioHex(color("ink-900"), resolve("coral-500"))).toBeGreaterThanOrEqual(4.5); // insignia
    expect(ratioHex(resolve("coral-700"), color("cream-100"))).toBeGreaterThanOrEqual(4.5); // sobre el fondo del panel
    expect(ratioHex(color("ink-500"), color("cream-100"))).toBeGreaterThanOrEqual(4.5);
    expect(ratioHex("#ffffff", "#8f1e18")).toBeGreaterThanOrEqual(4.5); // borrado destructivo al pasar el ratón
  });
  it("los bordes de control del admin llegan a 3:1 sobre el papel donde se pintan (campos y tarjetas)", () => {
    expect(ratioHex(color("sand-500"), color("white"))).toBeGreaterThanOrEqual(3);
    expect(ratioHex(color("sand-500"), color("cream-50"))).toBeGreaterThanOrEqual(3);
  });
  // D-094: insignias, avisos y entorno con tinte propio. El texto de cada tono (state-700) y la tinta del aviso llegan a AA sobre su fondo.
  const tint = (n: string) => new RegExp(`--adm-${n}:\\s*(#[0-9a-fA-F]{6})\\b`).exec(block)?.[1] ?? "";
  it.each([
    ["danger", resolve("danger-700")],
    ["warning", resolve("warning-700")],
    ["success", resolve("success-700")],
    ["info", "#1d4569"],
  ])("el tinte %s del admin: su texto, la tinta del aviso y el texto sobre el papel llegan a 4,5:1", (tone, text) => {
    const bg = tint(`${tone}-bg`);
    expect(bg, `--adm-${tone}-bg`).toMatch(/^#[0-9a-f]{6}$/i);
    expect(ratioHex(text, bg)).toBeGreaterThanOrEqual(4.5); // insignia y entorno
    expect(ratioHex(color("ink-900"), bg)).toBeGreaterThanOrEqual(4.5); // título del aviso
    expect(ratioHex(color("ink-700"), bg)).toBeGreaterThanOrEqual(4.5); // texto del aviso
  });
  it("la tinta de la insignia de información de la hoja es la declarada en el tema", () => {
    expect(tint("info-ink").toLowerCase()).toBe("#1d4569");
  });
  it("el texto coral de la insignia y del menú activo llega a AA sobre coral-50 y coral-100", () => {
    expect(ratioHex(resolve("coral-700"), color("coral-50"))).toBeGreaterThanOrEqual(4.5);
    expect(ratioHex(resolve("coral-700"), color("coral-100"))).toBeGreaterThanOrEqual(4.5);
  });
  it("la tabla lleva cabecera fija y la hoja respeta el movimiento reducido", () => {
    expect(adminCss).toMatch(/thead th \{[^}]*position: sticky/);
    expect(adminCss).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    expect(adminCss).toMatch(/\.adm :focus-visible \{\s*outline: 3px solid var\(--color-coral-700\)/);
  });
  it("la escala tipográfica del panel no baja de 14 px en texto de lectura (sm) ni de 12 px en etiquetas (xs)", () => {
    const rem = (n: string) => parseFloat(new RegExp(`--text-${n}:\\s*([\\d.]+)rem`).exec(block)?.[1] ?? "0");
    expect(rem("sm")).toBeGreaterThanOrEqual(0.875);
    expect(rem("xs")).toBeGreaterThanOrEqual(0.75);
    expect(rem("base")).toBeGreaterThanOrEqual(0.9375);
  });
});
