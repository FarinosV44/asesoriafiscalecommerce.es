import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { reachable, rel, SRC } from "./import-graph";

/**
 * `src/rules/status.ts` y sus catálogos son puros (docs/APP-DESIGN.md §4.2): no llegan a React, Next, Supabase, el código de
 * servidor ni a ningún paquete externo salvo zod (esquema del perfil, vía inputs.ts). Y no leen el reloj: `today` se inyecta.
 */
const ENTRIES = ["rules/status.ts", "rules/status-text.ts", "rules/countries.ts", "rules/registrations.ts", "rules/today.ts"];
const FORBIDDEN_DIRS = /^(app|components|server|lib\/supabase|hooks)\//;
const ALLOWED_PACKAGES = new Set(["zod"]);

/** Paquetes externos importados por valor (los `import type` se borran al compilar). */
function externalImports(file: string): string[] {
  const src = fs.readFileSync(file, "utf8");
  const specs: string[] = [];
  for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s+([^;]*?)\s*from\s+"([^"]+)";?/g)) if (!/^type\s/.test(m[1])) specs.push(m[2]);
  for (const m of src.matchAll(/(?:^|\n)\s*import\s+"([^"]+)";?/g)) specs.push(m[1]);
  for (const m of src.matchAll(/\b(?:import|require)\(\s*"([^"]+)"\s*\)/g)) specs.push(m[1]);
  return specs.filter((s) => !s.startsWith(".") && !s.startsWith("@/"));
}

describe("grafo de importaciones del estado por país", () => {
  for (const entry of ENTRIES) {
    it(`${entry}: nada de React, Next, Supabase ni servidor`, () => {
      const files = reachable(entry);
      const names = rel(files);
      expect(names).toContain(entry);
      for (const f of names) expect(f, `${entry} alcanza ${f}`).not.toMatch(FORBIDDEN_DIRS);
      for (const f of names) expect(f, f).not.toMatch(/\.tsx$/);
      const external = new Set([...files].flatMap(externalImports));
      for (const p of external) expect(ALLOWED_PACKAGES.has(p), `${entry} importa el paquete «${p}»`).toBe(true);
    });
  }

  it("control positivo: status.ts alcanza el motor, el calendario, las entradas y sus catálogos", () => {
    const names = rel(reachable("rules/status.ts"));
    for (const f of ["rules/engine.ts", "rules/calendar.ts", "rules/inputs.ts", "rules/status-text.ts", "rules/countries.ts", "rules/i18n/en.ts"]) expect(names).toContain(f);
  });

  it("control negativo: el rastreador sí detecta un paquete prohibido", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "status-graph-"));
    const tmp = path.join(dir, "probe.ts");
    fs.writeFileSync(tmp, 'import { useState } from "react";\nimport type { NextRequest } from "next/server";\nexport const x = useState;\n');
    try {
      expect(externalImports(tmp)).toEqual(["react"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("no lee el reloj: today siempre se inyecta", () => {
    for (const entry of ENTRIES) {
      const src = fs.readFileSync(path.join(SRC, entry), "utf8");
      expect(src, entry).not.toMatch(/Date\.now\(|new Date\(\)|performance\.now\(|Math\.random\(/);
      expect(src, entry).not.toMatch(/process\.env|fetch\(|localStorage|document\./);
    }
  });
});
