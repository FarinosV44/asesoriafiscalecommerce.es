import { describe, expect, it } from "vitest";
import { appCopy } from "@/content/platform/app-copy";
import { PLATFORM_LANGS } from "@/lib/platform-lang";

/** Recorre el catálogo: mismas claves en los dos idiomas, sin cadenas vacías (las funciones se evalúan con datos de prueba). */
function shape(v: unknown, path = ""): string[] {
  if (typeof v === "string") return v.trim() === "" ? [`${path}:vacío`] : [`${path}:string`];
  if (typeof v === "function") {
    const out = (v as (...a: string[]) => unknown)("x", "y", "z");
    return shape(out, `${path}()`);
  }
  if (Array.isArray(v)) return v.flatMap((x, i) => shape(x, `${path}[${i}]`));
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => shape(x, path ? `${path}.${k}` : k));
  return [`${path}:tipo`];
}

describe("catálogo del área privada (D-066)", () => {
  it("inglés y español tienen exactamente la misma forma y ninguna cadena vacía", () => {
    const en = shape(appCopy("en"));
    const es = shape(appCopy("es"));
    expect(en).toEqual(es);
    expect(en.filter((s) => s.endsWith(":vacío") || s.endsWith(":tipo"))).toEqual([]);
  });
  it("los textos difieren entre idiomas (no hay una copia sin traducir)", () => {
    const flat = (l: "en" | "es") => JSON.stringify(appCopy(l), (_k, v) => (typeof v === "function" ? v("x", "y", "z") : v));
    expect(flat("en")).not.toBe(flat("es"));
    for (const k of ["title", "lead"] as const) expect(appCopy("en").settings[k]).not.toBe(appCopy("es").settings[k]);
  });
  it("hay catálogo para cada idioma de la plataforma", () => {
    for (const l of PLATFORM_LANGS) expect(appCopy(l)).toBeDefined();
  });
});
