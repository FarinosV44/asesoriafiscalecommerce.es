import { describe, expect, it } from "vitest";
import { reachable, rel } from "./import-graph";

/**
 * El catálogo inglés de reglas y los textos de interfaz ingleses no deben llegar a las páginas españolas ni a /embed/.
 * La separación viene de partir los módulos: solo `tool-switch-en.tsx` importa `en.ts`, y solo lo importan las páginas /en/tools/.
 */
const ENGLISH_ONLY = ["rules/i18n/en.ts", "rules/i18n/index.ts", "content/intl/tool-labels-en.ts", "content/intl/roadmap-en.ts", "content/intl/vies-en.ts", "components/tools/tool-switch-en.tsx"];

describe("grafo de importaciones: lo inglés no llega al código español", () => {
  it("el rastreador alcanza lo que debe (controles positivos)", () => {
    const en = rel(reachable("components/tools/tool-switch-en.tsx"));
    expect(en).toContain("rules/i18n/en.ts");
    expect(en).toContain("content/intl/tool-labels-en.ts");
    expect(en).toContain("components/tools/tool-switch.tsx");
    expect(rel(reachable("app/(intl)/[locale]/tools/[slug]/page.tsx"))).toContain("components/tools/tool-switch-en.tsx");
    expect(rel(reachable("rules/i18n/index.ts"))).toContain("rules/i18n/en.ts"); // el registro del servidor sí lo trae
  });

  it("el rastreador sigue los import() dinámicos", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "graph-"));
    try {
      fs.writeFileSync(path.join(dir, "a.ts"), 'export const load = () => import("./b").then((m) => m.b);\n');
      fs.writeFileSync(path.join(dir, "b.ts"), "export const b = 1;\n");
      const seen = new Set<string>();
      // Se usa el mismo análisis sobre un directorio temporal: la ruta es absoluta, no relativa a `src`.
      const { SRC } = await import("./import-graph");
      const entry = path.relative(SRC, path.join(dir, "a.ts"));
      for (const f of reachable(entry)) seen.add(path.basename(f));
      expect([...seen].sort()).toEqual(["a.ts", "b.ts"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  for (const entry of ["components/tools/tool-switch.tsx", "app/(es)/embed/[slug]/page.tsx", "app/(es)/herramientas/[slug]/page.tsx"]) {
    it(`desde ${entry} no se alcanza nada del catálogo inglés ni de sus textos`, () => {
      const files = rel(reachable(entry));
      expect(files.length).toBeGreaterThan(5);
      for (const en of ENGLISH_ONLY) expect(files, en).not.toContain(en);
    });
  }
});
