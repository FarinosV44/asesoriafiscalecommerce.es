import { describe, expect, it, vi } from "vitest";
import { authCopy } from "@/content/platform/auth-copy";
import { authErrorMessage, callbackUrl, googleAuthEnabled, startGoogleSignIn, type OAuthApi } from "@/lib/auth/google";
import { buildCsp } from "@/lib/security/csp";

describe("bandera NEXT_PUBLIC_AUTH_GOOGLE_ENABLED", () => {
  it("solo «true» la enciende", () => {
    expect(googleAuthEnabled({ NEXT_PUBLIC_AUTH_GOOGLE_ENABLED: "true" } as never)).toBe(true);
    for (const v of [undefined, "", "1", "TRUE", "false", "yes"]) expect(googleAuthEnabled({ NEXT_PUBLIC_AUTH_GOOGLE_ENABLED: v } as never)).toBe(false);
  });
});

describe("inicio del flujo OAuth (PKCE)", () => {
  it("callbackUrl lleva el destino codificado", () => {
    expect(callbackUrl("https://asesoriafiscalecommerce.es", "/app/paises/?y=1&z=2")).toBe("https://asesoriafiscalecommerce.es/auth/callback/?next=%2Fapp%2Fpaises%2F%3Fy%3D1%26z%3D2");
  });

  it("pide Google con redirectTo propio y select_account", async () => {
    const signInWithOAuth = vi.fn(async (_p: unknown) => ({ error: null }));
    const api: OAuthApi = { signInWithOAuth };
    expect(await startGoogleSignIn(api, "https://x.es", "/app/")).toEqual({ failed: false });
    expect(signInWithOAuth).toHaveBeenCalledWith({ provider: "google", options: { redirectTo: "https://x.es/auth/callback/?next=%2Fapp%2F", queryParams: { prompt: "select_account" } } });
  });

  it("un error o una excepción de Supabase → failed (el formulario muestra el mensaje localizado)", async () => {
    expect(await startGoogleSignIn({ signInWithOAuth: async () => ({ error: { message: "x" } }) }, "https://x.es", "/app/")).toEqual({ failed: true });
    expect(
      await startGoogleSignIn(
        {
          signInWithOAuth: async () => {
            throw new Error("red");
          },
        },
        "https://x.es",
        "/app/",
      ),
    ).toEqual({ failed: true });
  });
});

describe("mensajes de /acceso/?error=", () => {
  it("solo códigos conocidos, en el idioma de la persona; un código desconocido no muestra nada", () => {
    for (const lang of ["en", "es"] as const) {
      const copy = authCopy(lang);
      for (const code of ["enlace", "google", "google_cancelado"]) expect(authErrorMessage(code, copy)).toBe(copy.urlErrors[code as "enlace"]);
    }
    expect(authErrorMessage("enlace", authCopy("en"))).not.toBe(authErrorMessage("enlace", authCopy("es")));
    for (const code of ["", null, undefined, "toString", "__proto__", "constructor", "<script>"]) expect(authErrorMessage(code as string, authCopy("en"))).toBeNull();
  });
});

describe("CSP: el acceso con Google no la cambia", () => {
  it("la política estricta no menciona Google (signInWithOAuth navega con window.location, no envía formularios)", () => {
    const csp = buildCsp({ nonce: "abc", dev: false, production: true, supabaseUrl: "https://p.supabase.co" });
    expect(csp).not.toMatch(/google/i);
    expect(csp).toContain("connect-src 'self' https://p.supabase.co");
  });
});
