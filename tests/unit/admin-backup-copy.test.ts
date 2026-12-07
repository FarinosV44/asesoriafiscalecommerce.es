/**
 * Nada de la contraseña de emergencia del backoffice (D-085) llega al JavaScript del navegador de quien no es administrador: el propietario
 * exige que nadie pueda saber que existe un panel. Los textos de la opción viven en un módulo solo de servidor (src/server/admin/backup-copy.ts)
 * y el formulario es genérico y los recibe como propiedades desde la página de servidor, que solo los lee cuando la opción se ofrece.
 * Aquí se recorre el cierre de importaciones de TODOS los módulos «use client» (más el catálogo de textos de acceso) y no puede aparecer nada propio
 * de la opción, ni importarse los módulos del servidor que la implementan.
 */
import { describe, expect, it, vi } from "vitest";
import { CODE, hasUseServer, importsOf, readSrc, srcFiles, stripComments } from "./helpers/admin-coverage-scan";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const code = srcFiles().filter((f) => CODE.test(f));
const all = new Set(srcFiles());
const resolveFile = (m: string): string | null => [`${m}.ts`, `${m}.tsx`, `${m}.js`, `${m}.jsx`, `${m}/index.ts`, `${m}/index.tsx`].find((c) => all.has(c)) ?? null;
const isClient = (text: string) => /^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*["']use client["']/.test(text);

/**
 * Módulos «use client» y todo lo que importan, transitivamente. Un módulo «use server» NO se recorre: el navegador solo recibe una referencia
 * a la acción (su cuerpo y lo que importa se quedan en el servidor).
 */
function clientClosure(): Set<string> {
  const seen = new Set<string>();
  const queue = code.filter((f) => isClient(readSrc(f)));
  while (queue.length) {
    const f = queue.pop()!;
    if (seen.has(f) || hasUseServer(readSrc(f))) continue;
    seen.add(f);
    for (const m of importsOf(f)) {
      const file = resolveFile(m);
      if (file && !seen.has(file)) queue.push(file);
    }
  }
  return seen;
}

/** Cualquier mención propia de la opción (también el nombre de la cookie, las variables y el parámetro de la pantalla). */
const OPTION = /emergenc|backup|ecc_admin_bk|ADMIN_BACKUP|backoffice/i;
/** Lenguaje de administración que no debe estar en el catálogo de textos de acceso (cargado por todos los visitantes). */
const ADMIN_WORDS = /administraci[oó]n|administrator|\badmin\b|\badmins\b|administrador/i;

describe("el JavaScript del navegador no contiene nada de la contraseña de emergencia", () => {
  const closure = clientClosure();

  it("controles: el recorrido encuentra los módulos de cliente y el catálogo de textos de acceso", () => {
    expect(closure.size).toBeGreaterThan(20);
    expect(closure.has("content/platform/auth-copy.ts")).toBe(true);
    expect(closure.has("components/auth/PasswordActionForm.tsx")).toBe(true);
    expect(OPTION.test("Contraseña de emergencia")).toBe(true);
    expect(OPTION.test("ecc_admin_bk")).toBe(true);
    expect(ADMIN_WORDS.test("solo para entrar en la administración")).toBe(true);
  });

  it("ningún módulo de cliente (ni nada de lo que importa) menciona la opción", () => {
    const hits = [...closure].filter((f) => OPTION.test(stripComments(readSrc(f)))).sort();
    expect(hits, "texto, nombre de cookie o variable de la contraseña de emergencia en código que va al navegador").toEqual([]);
  });

  it("el catálogo de textos de acceso no habla de administradores ni de administración", () => {
    expect(ADMIN_WORDS.test(stripComments(readSrc("content/platform/auth-copy.ts")))).toBe(false);
    expect(OPTION.test(stripComments(readSrc("content/platform/auth-copy.ts")))).toBe(false);
  });

  it("los módulos del servidor que implementan la opción no están en el cierre de ningún módulo de cliente", () => {
    for (const f of ["server/admin/backup.ts", "server/admin/backup-copy.ts", "server/admin/access.ts", "server/admin/facts.ts", "app/(plataforma)/(acceso)/acceso/mfa/backup-actions.ts"]) {
      expect(closure.has(f), `${f} lo importa un módulo de cliente`).toBe(false);
    }
  });

  it("el formulario es genérico: recibe la acción y los textos como propiedades y no importa nada de la opción", () => {
    const form = readSrc("components/auth/PasswordActionForm.tsx");
    expect(isClient(form)).toBe(true);
    expect(importsOf("components/auth/PasswordActionForm.tsx").filter((m) => m.startsWith("server/") || m.startsWith("app/") || m.startsWith("content/"))).toEqual([]);
    expect(form).toMatch(/autoComplete="off"/);
  });

  it("la página de servidor lee los textos de la opción solo si se ofrece (no los incrusta si no hay opción)", () => {
    const page = stripComments(readSrc("app/(plataforma)/(acceso)/acceso/mfa/page.tsx"));
    expect(isClient(page)).toBe(false);
    expect(page).toMatch(/const bk = backupAvailable \? backupCopy\(lang\) : null;/);
    // Ni la acción ni el formulario de la opción se pasan si bk es null.
    expect(page).toMatch(/\{bk && showBackup \? <PasswordActionForm /);
  });
});
