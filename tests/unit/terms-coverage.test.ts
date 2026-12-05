/**
 * LEGAL-2: la excepción `allowPendingTerms` de requireSessionUser (deja pasar a quien aún no ha aceptado las condiciones) solo la
 * usan las rutas pensadas para aceptar o recuperar la contraseña, y todo lo que se añada a /app (layouts y acciones de servidor)
 * pasa por requireSessionUser sin esa excepción. Si algún día se añade una ruta de /app sin la guarda, esta prueba falla.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { root } from "./helpers/pglite";

const src = path.join(root, "src");
const walk = (dir: string): string[] =>
  fs.existsSync(dir)
    ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]))
    : [];
const rel = (f: string) => path.relative(root, f).split(path.sep).join("/");
const read = (f: string) => fs.readFileSync(f, "utf8");
const all = walk(src).filter((f) => /\.(ts|tsx)$/.test(f));

const ALLOWED = new Set([
  "src/app/(plataforma)/(acceso)/aceptar-condiciones/page.tsx",
  "src/app/(plataforma)/(acceso)/aceptar-condiciones/actions.ts",
  "src/app/(plataforma)/(acceso)/recuperar/nueva/page.tsx",
]);

describe("allowPendingTerms (excepción de la guarda de aceptación)", () => {
  it("solo la usan la pantalla de aceptación, su acción y la recuperación de contraseña", () => {
    const users = all.filter((f) => /allowPendingTerms\s*:\s*true/.test(read(f))).map(rel);
    expect(users.sort()).toEqual([...ALLOWED].sort());
  });

  it("requireSessionUser aplica la guarda por defecto (la excepción es opt-in)", () => {
    const s = read(path.join(src, "server/session.ts"));
    expect(s).toMatch(/if \(!opts\.allowPendingTerms\) await requireCurrentAcceptance\(/);
    expect(s).toMatch(/opts: SessionOptions = \{\}/);
  });
});

describe("rutas de /app (cuando existan)", () => {
  const appDirs = ["src/app/app", "src/app/(plataforma)/app", "src/app/(app)", "src/app/(plataforma)/(app)"].map((d) => path.join(root, d));
  const files = appDirs.flatMap(walk).filter((f) => /\.(ts|tsx)$/.test(f));

  it("cada layout y cada archivo «use server» de /app llama a requireSessionUser sin la excepción", () => {
    for (const f of files) {
      const text = read(f);
      const isLayout = /(^|\/)layout\.tsx$/.test(rel(f));
      const isAction = /^\s*["']use server["']/m.test(text);
      if (!isLayout && !isAction) continue;
      expect(text, rel(f)).toMatch(/requireSessionUser\(/);
      expect(text, rel(f)).not.toMatch(/allowPendingTerms/);
    }
  });

  it("las acciones de servidor del cobro llaman a requireSessionUser sin la excepción", () => {
    const text = read(path.join(src, "server/billing/actions.ts"));
    expect(text.match(/requireSessionUser\(/g)?.length).toBeGreaterThanOrEqual(3);
    expect(text).not.toMatch(/allowPendingTerms/);
  });
});
