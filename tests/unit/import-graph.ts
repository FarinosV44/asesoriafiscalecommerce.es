import fs from "node:fs";
import path from "node:path";

/** Carpeta `src` del proyecto. */
export const SRC = path.resolve(import.meta.dirname, "../../src");

function resolveModule(from: string, spec: string): string | undefined {
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : undefined;
  if (!base) return undefined; // paquete externo
  return [".ts", ".tsx", "/index.ts", "/index.tsx"].map((e) => base + e).find((f) => fs.existsSync(f));
}

/**
 * Módulos de `src` alcanzables desde `entry` (ruta relativa a `src`) por importaciones de valor: `import … from`, `export … from`,
 * `import "x"` y `import("x")` (también dentro de `next/dynamic`). Los `import type` y `export type` se borran al compilar y no
 * cuentan. Es un análisis de texto, no un empaquetador: sirve para fijar qué módulos NO llegan a una página, no para medir tamaños.
 */
export function reachable(entry: string): Set<string> {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const src = fs.readFileSync(file, "utf8");
    const specs: string[] = [];
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s+([^;]*?)\s*from\s+"([^"]+)";?/g)) if (!/^type\s/.test(m[1])) specs.push(m[2]);
    for (const m of src.matchAll(/(?:^|\n)\s*import\s+"([^"]+)";?/g)) specs.push(m[1]);
    for (const m of src.matchAll(/\bimport\(\s*"([^"]+)"\s*\)/g)) specs.push(m[1]);
    for (const spec of specs) {
      const target = resolveModule(file, spec);
      if (target) visit(target);
    }
  };
  visit(path.join(SRC, entry));
  return seen;
}

/** Rutas relativas a `src`, con `/`. */
export const rel = (s: Set<string>): string[] => [...s].map((f) => path.relative(SRC, f).replace(/\\/g, "/"));
