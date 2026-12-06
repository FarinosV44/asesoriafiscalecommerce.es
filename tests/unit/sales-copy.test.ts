import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { IMPORT_ERROR_CODES } from "@/lib/import/types";
import { UPLOAD_ERROR_CODES, salesCopy } from "@/content/platform/sales-copy";

/** Forma de un árbol de textos: claves y tipo de cada hoja (cadena, función o lista de n elementos). */
function shape(v: unknown, path = ""): string[] {
  if (typeof v === "string") return [`${path}:s`];
  if (typeof v === "function") return [`${path}:f`];
  if (Array.isArray(v)) return [`${path}:a${v.length}`, ...v.flatMap((x, i) => (typeof x === "object" ? shape(x, `${path}[${i}]`) : []))];
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => shape(x, `${path}.${k}`));
  return [`${path}:?`];
}
function strings(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(strings);
  if (v && typeof v === "object") return Object.values(v).flatMap(strings);
  return [];
}

describe("sales-copy: inglés y español", () => {
  const en = salesCopy("en");
  const es = salesCopy("es");

  it("las dos lenguas tienen exactamente las mismas claves, funciones y longitudes de lista", () => {
    expect(shape(es)).toEqual(shape(en));
  });

  it("no hay cadenas vacías ni marcas de «próximamente», pendientes ni restos de plantilla", () => {
    for (const c of [en, es]) {
      for (const s of strings(c)) {
        expect(s.trim().length, s).toBeGreaterThan(0);
        expect(s).not.toMatch(/próximamente|coming soon|\bTODO\b|lorem|undefined|\[object/i);
      }
    }
  });

  it("todos los códigos de error del lector y de la ruta tienen texto, también el de «aviso no aceptado» y el de plan", () => {
    for (const c of [en, es]) {
      for (const code of [...IMPORT_ERROR_CODES, ...UPLOAD_ERROR_CODES]) expect((c.importCard.errors as Record<string, string>)[code], code).toBeTruthy();
    }
  });

  it("siempre «estimación, no declaración» y el aviso de encargado con el enlace al contrato de encargo", () => {
    // «Estimación, no declaración» lo lleva la nota del contador (EstimateNote dentro de ThresholdCard, con su prueba en app-d5-ui): la
    // pantalla de ventas tiene que seguir usando esa tarjeta y no una propia sin nota.
    const page = fs.readFileSync("src/app/(plataforma)/app/(shell)/ventas/page.tsx", "utf8");
    expect(page).toContain("<ThresholdCard");
    for (const [c, label] of [[en, "en"], [es, "es"]] as const) {
      const n = c.importCard.notice("/legal/dpa/");
      expect(n.some((p) => "link" in p && p.link.href === "/legal/dpa/"), label).toBe(true);
      expect(strings(n.map((p) => ("text" in p ? p.text : p.link.label))).join(" "), label).toMatch(label === "en" ? /processor/i : /encargad/i);
    }
  });

  it("el español es de España (sin «ustedes», sin voseo) y no deja palabras en inglés sueltas en los textos fijos", () => {
    const text = strings(es).join("\n");
    expect(text).not.toMatch(/\bustedes\b|\bvos\b|\bcomputadora\b|\bsubir el archivo ahora\b/i);
    expect(text).not.toMatch(/\bupload\b|\bdashboard\b/i);
  });
});
