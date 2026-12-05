import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pages, pathOf } from "@/content/registry";
import { hubCopy, intlPages, intlPath } from "@/content/intl";
import { privacyCopy } from "@/content/intl/privacy";
import { intlLocales } from "@/content/intl/types";
import { tools } from "@/content/tools";
import { hubEn, toolEnPath, toolsEn } from "@/content/intl/tools-en";
import { site } from "@/content/site";

/** Google corta la meta description hacia los 155–160 caracteres; por encima de 160 se pierde el final. Las reescritas en 0.12.x quedan en 155 o menos. */
const MAX = 160;

const root = path.resolve(import.meta.dirname, "../..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

/** Descripciones escritas como literal en las páginas fijas (src/app) y en los índices de src/lib/content-route.tsx. */
function literalDescriptions(): [string, string][] {
  const files = [...sourceFiles(path.join(root, "src/app")), path.join(root, "src/lib/content-route.tsx")];
  const out: [string, string][] = [];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/\bdescription:\s*"((?:[^"\\]|\\.)*)"/g)) out.push([path.relative(root, f), JSON.parse(`"${m[1]}"`)]);
  }
  return out;
}

function allDescriptions(): [string, string][] {
  const provider = { ...site.provider, email: site.email };
  return [
    ...pages.map((p): [string, string] => [pathOf(p), p.metaDescription]),
    ...intlPages.map((p): [string, string] => [intlPath(p), p.metaDescription]),
    ...intlLocales.map((l): [string, string] => [`/${l}/`, hubCopy[l].metaDescription]),
    ...intlLocales.map((l): [string, string] => [`/${l}/ (privacidad)`, privacyCopy[l](provider).metaDescription]),
    ...tools.map((t): [string, string] => [`/herramientas/${t.slug}/`, t.metaDescription]),
    ...toolsEn.map((t): [string, string] => [toolEnPath(t), t.metaDescription]),
    ["/en/tools/", hubEn.metaDescription],
    ...literalDescriptions(),
  ];
}

describe("meta descriptions (todas las lenguas)", () => {
  it("se leen las fuentes de contenido y los literales de las páginas", () => {
    expect(literalDescriptions().length).toBeGreaterThanOrEqual(10);
    expect(allDescriptions().length).toBeGreaterThan(100);
  });

  it(`ninguna pasa de ${MAX} caracteres`, () => {
    const long = allDescriptions()
      .filter(([, d]) => [...d].length > MAX)
      .map(([where, d]) => `${[...d].length} ${where}: ${d}`);
    expect(long).toEqual([]);
  });

  it("ninguna está vacía", () => {
    expect(allDescriptions().filter(([, d]) => d.trim().length < 50)).toEqual([]);
  });
});
