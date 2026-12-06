/**
 * Estados deshabilitados de los botones de píldora (N7; V1 y V2 de TEAM-UI, ronda 3):
 *  - ningún botón del sitio anula una variante con modificadores `!` (V1: «cancel-flow-confirm» pisaba el estado deshabilitado de «ghost»);
 *  - «danger» y «ghost» llevan estado deshabilitado propio, con el texto legible (4,5:1) y el aro que se ve sobre crema (1,5:1, V2).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buttonClasses } from "@/components/ui/button";
import { root } from "./helpers/pglite";

const css = fs.readFileSync(path.join(root, "src/app/globals.css"), "utf8");
const hex = (token: string): [number, number, number] => {
  const m = new RegExp(String.raw`--color-${token}:[ ]*#([0-9a-f]{6})`, "i").exec(css);
  if (!m) throw new Error(`token ${token} no encontrado`);
  return [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16)) as [number, number, number];
};
const lum = (c: number[]) => {
  const [r, g, b] = c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: number[], b: number[]) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
const over = (fg: number[], bg: number[], alpha: number) => fg.map((v, i) => Math.round(v * alpha + bg[i]! * (1 - alpha)));
const CREAMS = ["cream-50", "cream-100", "cream-200"] as const;

describe("variantes de botón", () => {
  it("«danger» existe y lleva su propio estado deshabilitado (no depende de un override)", () => {
    const c = buttonClasses({ variant: "danger" });
    expect(c).toMatch(/disabled:text-danger-700\/90(\s|$)/);
    expect(c).toMatch(/disabled:ring-danger-700\/30/);
    expect(c).toMatch(/disabled:hover:bg-transparent/);
    expect(c).toContain("disabled:cursor-not-allowed");
  });

  it("el texto deshabilitado de «danger» (danger-700 al 90 %) conserva 4,5:1 sobre las cremas", () => {
    for (const bg of CREAMS) expect(ratio(over(hex("danger-700"), hex(bg), 0.9), hex(bg)), bg).toBeGreaterThanOrEqual(4.5);
  });

  it("el aro deshabilitado de «danger» se distingue del fondo (1,5:1 o más sobre crema) y del activo", () => {
    for (const bg of CREAMS.slice(0, 2)) {
      expect(ratio(over(hex("danger-700"), hex(bg), 0.3), hex(bg)), bg).toBeGreaterThanOrEqual(1.5);
      expect(ratio(over(hex("danger-700"), hex(bg), 0.6), hex(bg)), bg).toBeGreaterThan(ratio(over(hex("danger-700"), hex(bg), 0.3), hex(bg)));
    }
  });

  it("V2: el aro deshabilitado de «ghost» (sand-500 al 60 %) se ve sobre crema: 1,5:1 o más", () => {
    expect(buttonClasses({ variant: "ghost" })).toMatch(/disabled:ring-sand-500\/60/);
    for (const bg of CREAMS.slice(0, 2)) expect(ratio(over(hex("sand-500"), hex(bg), 0.6), hex(bg)), bg).toBeGreaterThanOrEqual(1.5);
  });

  it("ninguna variante usa modificadores `!` (no se pueden pisar desde fuera)", () => {
    for (const v of ["primary", "secondary", "ghost", "danger", "inverse"] as const) expect(buttonClasses({ variant: v })).not.toMatch(/[\w\]/)]!(\s|$)/);
  });
});

describe("sin overrides `!` sobre botones", () => {
  const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const files = walk(path.join(root, "src")).filter((f) => /\.tsx$/.test(f));
  // Un modificador important de Tailwind 4 va como sufijo: `text-danger-700!`, `ring-danger-700/60!`, `disabled:bg-x!`.
  const IMPORTANT = /[a-z0-9\]/)]!(?=[\s"'`])/;
  it("buttonClasses y <Button>/<ButtonLink> no reciben clases con `!`", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const s = fs.readFileSync(f, "utf8");
      for (const m of s.matchAll(/(buttonClasses\(\{[^}]*\}\)|<Button(?:Link)?\b[^>]*className=(?:"[^"]*"|\{[^}]*\}))/g)) if (IMPORTANT.test(m[0])) offenders.push(`${path.relative(root, f)}: ${m[0].slice(0, 80)}`);
    }
    expect(offenders).toEqual([]);
  });
});
