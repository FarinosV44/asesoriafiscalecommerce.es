import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TERMS_VERSION } from "@/content/site";
import { ONBOARDING, resolveAuthCallback, type CallbackDeps, type CallbackSupabase } from "@/lib/auth/callback";
import { SIGNUP_DEFAULT_NEXT } from "@/lib/auth/next";
import { ONBOARDING_DONE, ONBOARDING_PATH } from "@/lib/auth/onboarding";
import { ACCOUNT_PATHS } from "@/server/email/templates";
import * as profileModule from "@/server/app/profile";

const ROOT = path.resolve(import.meta.dirname, "../..");

/** Una sola definición de la ruta y del valor `done` de la incorporación: U4 (acceso) y U6 (área privada) la comparten. */
describe("contrato de la incorporación entre U4 y U6", () => {
  it("los valores son los de siempre", () => {
    expect(ONBOARDING_PATH).toBe("/app/bienvenida/");
    expect(ONBOARDING_DONE).toBe("done");
  });
  it("callback, alta, plantillas de correo y servidor del área privada usan las mismas constantes", () => {
    expect(ONBOARDING).toBe(ONBOARDING_PATH);
    expect(SIGNUP_DEFAULT_NEXT).toBe(ONBOARDING_PATH);
    expect(ACCOUNT_PATHS.welcomeNext).toBe(ONBOARDING_PATH);
    expect(profileModule.ONBOARDING_PATH).toBe(ONBOARDING_PATH);
    expect(profileModule.ONBOARDING_DONE).toBe(ONBOARDING_DONE);
  });
  it("ningún archivo de acceso ni de correo vuelve a escribir la ruta o el valor a mano", () => {
    for (const f of ["src/lib/auth/callback.ts", "src/lib/auth/next.ts", "src/server/email/templates.ts", "src/server/app/profile.ts"]) {
      const src = readFileSync(path.join(ROOT, f), "utf8");
      expect(src, f).not.toMatch(/["'`]\/app\/bienvenida\/["'`]/);
      expect(src, f).not.toMatch(/["']done["']/);
    }
  });
  it("el callback lleva a la incorporación mientras onboarding_step no sea ONBOARDING_DONE, y no después", async () => {
    const deps = (step: string): CallbackDeps => ({
      supabase: { auth: { exchangeCodeForSession: async () => ({ error: null }) }, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { onboarding_step: step, privacy_accepted_at: "2026-12-05T00:00:00Z", terms_version: TERMS_VERSION, business_declared_at: "2026-12-05T00:00:00Z" } }) }) }) }) } as unknown as CallbackSupabase,
      sessionState: async () => ({ user: { id: "u1" }, blocked: false }) as never,
      syncProfile: async () => {},
    });
    const params = { code: "c", next: null, error: null, errorCode: null };
    expect(await resolveAuthCallback(params, deps("start"))).toBe(ONBOARDING_PATH);
    expect(await resolveAuthCallback(params, deps(ONBOARDING_DONE))).toBe("/app/");
  });
  it("los enlaces de los correos de cuenta apuntan a páginas que existen; el de seguridad va directo a la pestaña y la ruta antigua sigue reenviando", () => {
    for (const p of [ACCOUNT_PATHS.security, ACCOUNT_PATHS.home]) {
      const rel = p.replace(/^\/app\/?/, "").replace(/\/$/, "");
      const page = path.join(ROOT, "src/app/(plataforma)/app/(shell)", rel, "page.tsx");
      expect(() => readFileSync(page), p).not.toThrow();
    }
    expect(ACCOUNT_PATHS.security).toBe("/app/seguridad/");
    // Los avisos ya enviados llevan /app/ajustes/seguridad/: esa página queda solo como redirección.
    const redirectPage = readFileSync(path.join(ROOT, "src/app/(plataforma)/app/(shell)/ajustes/seguridad/page.tsx"), "utf8");
    expect(redirectPage).toContain('redirect("/app/seguridad/")');
  });
});
