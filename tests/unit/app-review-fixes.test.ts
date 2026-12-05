import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { appCopy } from "@/content/platform/app-copy";

const ROOT = path.resolve(import.meta.dirname, "../..");
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const SHELL = "src/app/(plataforma)/app/(shell)";

/**
 * Correcciones de la revisión de U6 que se fijan sobre el código fuente (sin servidor de Next). Las que tienen comportamiento se
 * prueban de verdad: el idioma del layout en `app-layout.test.ts`, el del aviso del 2FA en `app-actions.test.ts` y los ids de
 * `AppNav` en `app-shell-render.test.ts`.
 */
describe("revisión de U6", () => {
  it("las acciones de servidor exigen también las condiciones aceptadas, como las páginas", () => {
    for (const f of ["src/app/(plataforma)/app/actions.ts", `${SHELL}/seguridad/actions.ts`]) {
      const src = read(f);
      expect(src, f).toContain("verifiedAcceptedSession");
      expect(src, f).not.toMatch(/verifiedSession\(/);
    }
  });
  it("error.tsx usa retry (Next 16.3+), no reset, y deriva el idioma sin efecto", () => {
    const src = read(`${SHELL}/error.tsx`);
    expect(src).toMatch(/\bretry\b/);
    expect(src.replace(/\/\*\*[\s\S]*?\*\//, "")).not.toMatch(/\breset\b/);
    expect(src).not.toContain("useEffect");
    expect(src).toContain("useSyncExternalStore");
  });
  it("el botón del menú móvil lleva su texto visible en el nombre accesible (los ids únicos de AppNav se prueban en app-shell-render.test.ts)", () => {
    const src = read("src/components/app/AppNav.tsx");
    expect(src).toMatch(/aria-label=\{open \? copy\.closeMenu : `\$\{copy\.openMenu\}: \$\{label\}`\}/);
    expect(src).not.toMatch(/<span aria-hidden className="max-w-\[10rem\]/);
  });
  it("no quedan claves de texto sin usar ni la contraseña antigua; el español es natural", () => {
    for (const lang of ["en", "es"] as const) {
      const c = appCopy(lang) as unknown as Record<string, Record<string, unknown>>;
      expect("loading" in c).toBe(false);
      expect("accountLabel" in c.shell!).toBe(false);
      expect("passwordLabel" in c.security!).toBe(false);
      expect("passwordDone" in c.security!).toBe(false);
    }
    expect(appCopy("es").home.titleNamed("Acme")).toBe("Te damos la bienvenida, Acme");
    expect(appCopy("es").onboarding.title).toBe("Háblanos de tu empresa");
    for (const lang of ["en", "es"] as const) expect(appCopy(lang).security.mfaUnavailable).not.toMatch(/environment|entorno/i);
  });
  it("la incorporación muestra «Has entrado como» arriba (SignedInAs) y la página de Seguridad ya no cambia la contraseña desde la sesión", () => {
    const onb = read("src/app/(plataforma)/app/bienvenida/page.tsx");
    expect(onb.indexOf("<SignedInAs")).toBeGreaterThan(-1);
    expect(onb.indexOf("<SignedInAs")).toBeLessThan(onb.indexOf("<CompanyProfileForm"));
    const sec = read(`${SHELL}/seguridad/page.tsx`);
    expect(sec).toContain("PasswordLinkForm");
    expect(sec).not.toContain("ChangePasswordForm");
    expect(read("src/components/app/PasswordLinkForm.tsx")).not.toContain("setNewPassword");
  });
});
