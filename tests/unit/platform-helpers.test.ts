/**
 * Utilidades portadas de AFD para la plataforma (D-054): destino seguro tras iniciar sesión, reglas puras del segundo
 * factor en el servidor, validación de los formularios de acceso y configuración de Supabase.
 */
import { describe, expect, it } from "vitest";
import { PASSWORD_MAX_BYTES, PASSWORD_MIN, validateCurrentPassword, validateEmail, validateNewPassword, validateRequired } from "@/lib/form-validation";
import { hasVerifiedTotp, mfaBlocked, mfaChallengeUrl, totpAgeSeconds, totpFresh } from "@/lib/mfa-gate";
import { safeNext } from "@/lib/safe-next";
import { supabaseConfig } from "@/lib/supabase/config";

describe("safeNext: sin redirecciones abiertas", () => {
  it.each(["https://evil.com", "javascript:alert(1)", "evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "/\r/evil.com", "", null, undefined])(
    "rechaza %j",
    (n) => expect(safeNext(n as string | null)).toBe("/app/"),
  );
  it("conserva rutas internas con consulta y fragmento, y respeta otro destino por defecto", () => {
    expect(safeNext("/app/ajustes/?q=1#x")).toBe("/app/ajustes/?q=1#x");
    expect(safeNext(null, "/admin/")).toBe("/admin/");
  });
  it.each(["/%09/evil.com", "/%0A/evil.com", "/./\\evil.com", "/\t\\evil.com"])("%j nunca sale del sitio", (n) => {
    const out = safeNext(n);
    expect(out.startsWith("/") && !out.startsWith("//")).toBe(true);
    expect(new URL(out, "https://a.es").origin).toBe("https://a.es");
  });
});

describe("segundo factor en el servidor", () => {
  const verified = [{ factor_type: "totp", status: "verified" }];
  it("con un TOTP verificado solo pasa aal2; sin factor, o sin verificar, no bloquea", () => {
    expect(mfaBlocked(verified, "aal1")).toBe(true);
    expect(mfaBlocked(verified, null)).toBe(true); // claims sin verificar: falla cerrado
    expect(mfaBlocked(verified, "aal2")).toBe(false);
    expect(mfaBlocked([], "aal1")).toBe(false);
    expect(mfaBlocked([{ factor_type: "totp", status: "unverified" }], "aal1")).toBe(false);
    expect(hasVerifiedTotp(null)).toBe(false);
  });
  it("edad del último TOTP según el amr del JWT", () => {
    const now = 1_000_000;
    const amr = [{ method: "password", timestamp: now - 900 }, { method: "totp", timestamp: now - 120 }, { method: "mfa/totp", timestamp: now - 60 }];
    expect(totpAgeSeconds(amr, now)).toBe(60);
    expect(totpAgeSeconds("x", now)).toBeNull();
    expect(totpFresh(amr, now, 300)).toBe(true);
    expect(totpFresh(amr, now, 30)).toBe(false);
    expect(totpFresh([{ method: "totp", timestamp: now + 3600 }], now, 300)).toBe(false); // marca en el futuro lejano
  });
  it("URL del desafío con el destino codificado", () => {
    expect(mfaChallengeUrl("/app/?a=1&b=2")).toBe("/acceso/mfa/?next=%2Fapp%2F%3Fa%3D1%26b%3D2");
  });
});

describe("validación de los formularios de acceso", () => {
  it("correo", () => {
    expect(validateEmail("  ana@empresa.com ")).toBeNull();
    expect(validateEmail("")).toMatch(/Escribe/);
    for (const bad of ["ana", "ana@", "ana@empresa", "ana @empresa.com"]) expect(validateEmail(bad), bad).toMatch(/Revisa/);
  });
  it("contraseña nueva: mínimo de caracteres y máximo de bytes de bcrypt", () => {
    expect(validateNewPassword("")).toMatch(/Elige/);
    expect(validateNewPassword("a".repeat(PASSWORD_MIN - 1))).toMatch(String(PASSWORD_MIN));
    expect(validateNewPassword("a".repeat(PASSWORD_MIN))).toBeNull();
    expect(validateNewPassword("ñ".repeat(PASSWORD_MAX_BYTES / 2 + 1))).toMatch(/demasiado larga/);
  });
  it("contraseña actual y campos obligatorios", () => {
    expect(validateCurrentPassword("")).not.toBeNull();
    expect(validateCurrentPassword("x")).toBeNull();
    expect(validateRequired("  a ", "falta", 2)).toBe("falta");
    expect(validateRequired("ab", "falta", 2)).toBeNull();
  });
});

describe("configuración de Supabase", () => {
  it("null si falta la URL o la clave pública", () => {
    expect(supabaseConfig({} as NodeJS.ProcessEnv)).toBeNull();
    expect(supabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(supabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "k" } as unknown as NodeJS.ProcessEnv)).toEqual({ url: "https://x.supabase.co", anonKey: "k" });
  });
});
