/**
 * I1 (auditoría TEAM-UI, ronda 3): `AcceptedSession` es un tipo marcado (símbolo único) para que solo `verifiedAcceptedSession` pueda
 * fabricarlo. Un `as AcceptedSession` (o `as unknown as AcceptedSession`) fuera de `src/server/app/guard.ts` esquivaría la marca y con ella
 * la comprobación de que las condiciones vigentes están aceptadas. Esta prueba recorre `src/` y lo prohíbe, como terms-coverage.test.ts.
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
const all = walk(src).filter((f) => /\.(ts|tsx)$/.test(f));

const ONLY_HERE = "src/server/app/guard.ts";
// Cubre `as AcceptedSession`, `as unknown as AcceptedSession` y la forma antigua `<AcceptedSession>x`.
// `<AcceptedSession>x` solo cuenta si el `<` no sigue a un identificador (`Promise<AcceptedSession>` es un genérico, no una aserción).
const FORGE = /\bas\s+AcceptedSession\b|(?<![\w$])<AcceptedSession>/;

describe("AcceptedSession solo se fabrica en guard.ts", () => {
  it("el detector reconoce las dos formas de forzar el tipo", () => {
    expect(FORGE.test("const s = x as AcceptedSession;")).toBe(true);
    expect(FORGE.test("const s = x as unknown as AcceptedSession;")).toBe(true);
    expect(FORGE.test("const s = <AcceptedSession>x;")).toBe(true);
    expect(FORGE.test("const s: AcceptedSession | null = null;")).toBe(false);
    expect(FORGE.test("const s: Promise<AcceptedSession> = p; type T = Array<AcceptedSession>;")).toBe(false);
  });

  it("ningún fichero de src/ fuera de guard.ts fuerza el tipo", () => {
    const offenders = all.filter((f) => rel(f) !== ONLY_HERE && FORGE.test(fs.readFileSync(f, "utf8"))).map(rel);
    expect(offenders).toEqual([]);
  });

  it("guard.ts sí lo hace una vez, en verifiedAcceptedSession (la prueba no es vacía)", () => {
    const s = fs.readFileSync(path.join(root, ONLY_HERE), "utf8");
    expect(s.match(/\bas\s+AcceptedSession\b/g)?.length).toBe(1);
  });
});
