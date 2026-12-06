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

describe("rutas de /app (U6)", () => {
  const appDirs = ["src/app/app", "src/app/(plataforma)/app", "src/app/(app)", "src/app/(plataforma)/(app)"].map((d) => path.join(root, d));
  const files = appDirs.flatMap(walk).filter((f) => /\.(ts|tsx)$/.test(f));
  // Guardas que acaban en requireSessionUser (con aceptación vigente): sesión de páginas y layouts, y sesión de acciones.
  // requireEntity (D4) empieza por requireAppUser: la cadena la fija la prueba «requireEntity (D4) pasa por requireAppUser».
  const PAGE_GUARDS = /\b(requireSessionUser|requireAppUser|requireAppSession|requireEntity)\(/;
  // requireEntityAccess (D4, acciones con empresa explícita como las de documentos, D8) es verifiedAcceptedSession + pertenencia: la
  // prueba «requireEntityAccess por verifiedAcceptedSession» (abajo) fija esa cadena, así que vale como guarda de acción.
  // requireEntityAccessLimited (D9) es la variante con limitador de requireEntityAccess y pasa por verifiedAcceptedSession (prueba de entity.ts, abajo).
  const ACTION_GUARDS = /\b(requireSessionUser|verifiedAcceptedSession|requireEntityAccess|requireEntityAccessLimited)\(/;
  // Sin datos ni sesión propia: solo 404 (el layout del marco ya exige la guarda).
  const NO_DATA = new Set(["src/app/(plataforma)/app/(shell)/[...rest]/page.tsx"]);
  // Reexporta el marco ligero de acceso; la página de la incorporación lleva su propia guarda.
  const REEXPORT = new Set(["src/app/(plataforma)/app/bienvenida/layout.tsx"]);

  it("hay archivos reales de U6 que comprobar", () => {
    expect(files.some((f) => rel(f).endsWith("app/(shell)/layout.tsx"))).toBe(true);
    expect(files.some((f) => rel(f).endsWith("app/actions.ts"))).toBe(true);
  });

  it("cada layout y cada page de /app llama a una guarda que pasa por requireSessionUser, sin la excepción", () => {
    for (const f of files) {
      const r = rel(f);
      if (!/(^|\/)(layout|page)\.tsx$/.test(r) || NO_DATA.has(r) || REEXPORT.has(r)) continue;
      const text = read(f);
      expect(text, r).toMatch(PAGE_GUARDS);
      expect(text, r).not.toMatch(/allowPendingTerms/);
    }
  });

  it("cada archivo «use server» de /app llama a requireSessionUser o verifiedAcceptedSession, nunca a la sesión sin aceptación", () => {
    for (const f of files) {
      const text = read(f);
      if (!/^\s*["']use server["']/m.test(text)) continue;
      expect(text, rel(f)).toMatch(ACTION_GUARDS);
      expect(text, rel(f)).not.toMatch(/allowPendingTerms/);
      expect(text, rel(f)).not.toMatch(/\bverifiedSession\(/);
      // Única excepción: cerrar sesiones en todos los dispositivos (signOutEverywhere) debe poder hacerlo quien aún no aceptó; solo
      // revoca sesiones propias, no lee ni escribe datos. Las demás acciones de ese archivo sí pasan por verifiedAcceptedSession.
      if (rel(f) === "src/app/(plataforma)/app/actions.ts") {
        expect((text.match(/createSessionClient\(/g) ?? []).length).toBe(1);
        expect(text).toMatch(/export async function signOutEverywhere[\s\S]*createSessionClient\(/);
        continue;
      }
      expect(text, rel(f)).not.toMatch(/createSessionClient\(/);
    }
  });

  it("nada fuera del guard de U6 usa verifiedSession (la sesión sin comprobar la aceptación)", () => {
    const offenders = all.filter((f) => rel(f) !== "src/server/app/guard.ts" && /\bverifiedSession\(/.test(read(f))).map(rel);
    expect(offenders).toEqual([]);
  });

  it("guard.ts es UNA sola guarda: requireAppSession pasa por requireSessionUser y verifiedAcceptedSession falla cerrado con hasCurrentAcceptance", () => {
    const g = read(path.join(src, "server/app/guard.ts"));
    expect(g).toMatch(/requireAppSession[\s\S]*await requireSessionUser\(next\)/);
    expect(g).not.toMatch(/requirePrivacyAccepted/);
    expect(g).toMatch(/hasCurrentAcceptance\(await readLegalProfile\(/);
    expect(g).not.toMatch(/privacy_accepted_at/);
  });

  it("requireEntity (D4) pasa por requireAppUser y requireEntityAccess por verifiedAcceptedSession", () => {
    const e = read(path.join(src, "server/app/entity.ts"));
    expect(e).toMatch(/export async function requireEntity\([^)]*\)[^{]*\{\s*const s = await requireAppUser\(next\);/);
    expect(e).toMatch(/export async function requireEntityAccessLimited\([\s\S]*?const s = await verifiedAcceptedSession\(\);\s*if \(!s\) return \{ ok: false, reason: "denied" \};/);
    // requireEntityAccess no cambia de contrato: delega en la variante con limitador (sin limitador, siempre permitido).
    expect(e).toMatch(/export async function requireEntityAccess\([\s\S]*?await requireEntityAccessLimited\(entityId, minRole\)/);
    expect(e).not.toMatch(/allowPendingTerms/);
  });

  it("las acciones de servidor del cobro llaman a requireSessionUser sin la excepción", () => {
    const text = read(path.join(src, "server/billing/actions.ts"));
    expect(text.match(/requireSessionUser\(/g)?.length).toBeGreaterThanOrEqual(3);
    expect(text).not.toMatch(/allowPendingTerms/);
  });
});
