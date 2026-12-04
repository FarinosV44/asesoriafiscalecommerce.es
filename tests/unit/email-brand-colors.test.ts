import { describe, expect, it } from "vitest";
import { EMAIL_COLORS as C, EMAIL_DARK as D, renderEmailHtml } from "@/server/email/layout";

const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const WHITE = "#ffffff";

/** Los correos usan los colores de la marca (docs/DESIGN.md): tinta #1B1512, coral #F2462E, crema #FBF5EC. */
describe("correos: colores de la marca", () => {
  it("son los de la marca", () => {
    expect(C.tinta).toBe("#1b1512");
    expect(C.coral).toBe("#f2462e");
    expect(C.crema).toBe("#fbf5ec");
  });

  it("el HTML no contiene restos del tema azul tinta y cobre", () => {
    const html = renderEmailHtml({ preheader: "p", heading: "h", paragraphs: ["a"], primary: { label: "Ir", href: "https://asesoriafiscalecommerce.es/" }, alert: { title: "t", text: "x" }, code: "123456", card: { title: "c", rows: [{ label: "a", value: "b" }] }, checks: ["ok"] });
    for (const old of ["#12233f", "#0b1730", "#a8541f", "#8c4217", "#f6e9df", "#f5f3ef", "#1c2230", "#3d4a5e", "#5a6578", "#d9dce2", "#0a1220", "#101d33", "#16294a", "#2a3d66"]) expect(html, old).not.toContain(old);
    expect(html).toContain(C.coral);
    expect(html).toContain(C.tinta);
  });

  const light: [string, string, string][] = [
    ["texto de párrafo (tinta2) sobre blanco", C.tinta2, WHITE],
    ["titular (tinta) sobre blanco", C.tinta, WHITE],
    ["gris de apoyo (tinta3) sobre blanco", C.tinta3, WHITE],
    ["gris de apoyo (tinta3) sobre crema (pie y ficha)", C.tinta3, C.crema],
    ["texto (tinta) sobre crema", C.tinta, C.crema],
    ["enlace coral oscuro sobre blanco", C.coralOscuro, WHITE],
    ["enlace coral oscuro sobre crema (pie y ficha)", C.coralOscuro, C.crema],
    ["botón: texto tinta sobre coral", C.tinta, C.coral],
    ["botón al pasar el ratón: blanco sobre coral oscuro", WHITE, C.coralOscuro],
    ["código: tinta sobre coral claro", C.tinta, C.coralClaro],
    ["aviso sobre su fondo", C.aviso, C.avisoClaro],
    ["texto del aviso (tinta) sobre su fondo", C.tinta, C.avisoClaro],
  ];
  it.each(light)("modo claro: %s llega a 4,5:1", (_n, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("el botón tiene texto tinta sobre coral (el blanco sobre coral-500 no llega a 4,5:1)", () => {
    expect(ratio(WHITE, C.coral)).toBeLessThan(4.5);
    expect(ratio(C.tinta, C.coral)).toBeCloseTo(4.9, 1);
    const html = renderEmailHtml({ preheader: "p", heading: "h", paragraphs: [], primary: { label: "Ir", href: "https://asesoriafiscalecommerce.es/" } });
    expect(html).toMatch(new RegExp(`class="ecc-button"[^>]*color:${C.tinta}`));
    expect(html).toMatch(new RegExp(`<center style="color:${C.tinta}`));
  });

  const dark: [string, string, string][] = [
    ["texto sobre tarjeta", D.texto, D.tarjeta],
    ["gris de apoyo sobre tarjeta", D.apagado, D.tarjeta],
    ["acento sobre tarjeta", D.acento, D.tarjeta],
    ["texto sobre caja", D.texto, D.caja],
    ["gris de apoyo sobre caja", D.apagado, D.caja],
    ["acento sobre caja", D.acento, D.caja],
    ["titular sobre tarjeta", D.encabezado, D.tarjeta],
    ["gris de apoyo sobre el pie", D.apagado, D.fondo],
    ["acento sobre el pie", D.acento, D.fondo],
    ["aviso sobre su fondo", D.aviso, D.avisoFondo],
    ["texto sobre el fondo del aviso", D.texto, D.avisoFondo],
  ];
  it.each(dark)("modo oscuro: %s llega a 4,5:1", (_n, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
});
