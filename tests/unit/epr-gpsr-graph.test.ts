import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { reachable, rel, SRC } from "./import-graph";

/**
 * `src/rules/epr-summary.ts` y `src/rules/gpsr-checklist.ts` son puros (docs/APP-DESIGN.md §2.8): no llegan a React, Next,
 * Supabase, el código de servidor ni a ningún paquete externo, y no leen el reloj, el entorno ni la red. La fecha de hoy se
 * inyecta. Reutilizan el motor (`engine.ts`) y los catálogos, pero no tocan sus reglas.
 */
const ENTRIES = ["rules/epr-summary.ts", "rules/gpsr-checklist.ts"];
const FORBIDDEN_DIRS = /^(app|components|server|lib\/supabase|hooks)\//;

function externalImports(file: string): string[] {
  const src = fs.readFileSync(file, "utf8");
  const specs: string[] = [];
  for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s+([^;]*?)\s*from\s+"([^"]+)";?/g)) if (!/^type\s/.test(m[1])) specs.push(m[2]);
  for (const m of src.matchAll(/(?:^|\n)\s*import\s+"([^"]+)";?/g)) specs.push(m[1]);
  return specs.filter((s) => !s.startsWith(".") && !s.startsWith("@/"));
}

describe("grafo de importaciones de los módulos EPR y GPSR", () => {
  for (const entry of ENTRIES) {
    it(`${entry}: nada de React, Next, Supabase ni servidor, y ningún paquete externo`, () => {
      const files = reachable(entry);
      const names = rel(files);
      expect(names).toContain(entry);
      for (const f of names) {
        expect(f, `${entry} alcanza ${f}`).not.toMatch(FORBIDDEN_DIRS);
        expect(f, f).not.toMatch(/\.tsx$/);
      }
      const external = new Set([...files].flatMap(externalImports));
      expect([...external], `${entry} importa paquetes`).toEqual([]);
    });

    it(`${entry}: no lee el reloj, el entorno ni la red`, () => {
      const src = fs.readFileSync(path.join(SRC, entry), "utf8");
      expect(src).not.toMatch(/Date\.now\(|new Date\(\)|performance\.now\(|Math\.random\(/);
      expect(src).not.toMatch(/process\.env|fetch\(|localStorage|\bdocument\.(cookie|body|getElement|querySelector|createElement)|\bwindow\./);
    });
  }

  it("control positivo: gpsr-checklist alcanza el motor y no toca sus reglas (engine.ts sigue sin importarla)", () => {
    expect(rel(reachable("rules/gpsr-checklist.ts"))).toContain("rules/engine.ts");
    expect(rel(reachable("rules/engine.ts"))).not.toContain("rules/gpsr-checklist.ts");
    expect(rel(reachable("rules/engine.ts"))).not.toContain("rules/epr-summary.ts");
  });
});
