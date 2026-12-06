import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TermsAcceptance } from "@/components/auth/TermsAcceptance";
import { authCopy } from "@/content/platform/auth-copy";
import { firstNext, SIGNUP_DEFAULT_NEXT, withNext } from "@/lib/auth/next";
import { supabaseCookieOptions } from "@/lib/supabase/cookie-options";
import { changePasswordCore } from "@/server/email/security-ops";

const read = (p: string) => readFileSync(p, "utf8");

describe("C1: el destino pedido se conserva entre /acceso/ y /registro/", () => {
  it("withNext añade ?next= codificado solo si es una ruta interna válida", () => {
    expect(withNext("/registro/", "/app/planes/?x=1")).toBe("/registro/?next=%2Fapp%2Fplanes%2F%3Fx%3D1");
    expect(withNext("/acceso/", "/app/")).toBe("/acceso/?next=%2Fapp%2F");
    for (const bad of [null, undefined, "", "https://evil.example/", "//evil.example", "/\\evil.example", "javascript:alert(1)"]) {
      expect(withNext("/acceso/", bad), String(bad)).toBe("/acceso/");
    }
  });
  it("firstNext toma el primer valor y SIGNUP_DEFAULT_NEXT sigue siendo la bienvenida", () => {
    expect(firstNext(["/a/", "/b/"])).toBe("/a/");
    expect(firstNext(undefined)).toBeNull();
    expect(SIGNUP_DEFAULT_NEXT).toBe("/app/bienvenida/");
  });
  it("las páginas de acceso y registro enlazan entre sí con withNext y el formulario usa el destino pedido", () => {
    expect(read("src/app/(plataforma)/(acceso)/acceso/page.tsx")).toContain('withNext("/registro/"');
    expect(read("src/app/(plataforma)/(acceso)/registro/page.tsx")).toContain('withNext("/acceso/"');
    const form = read("src/components/auth/AuthForm.tsx");
    expect(form).toContain("signupDest");
    expect(form).toMatch(/next: wantedNext \|\| null/);
  });
});

describe("H2: cookies de sesión de Supabase con Secure en producción", () => {
  it("Secure solo en producción", () => {
    expect(supabaseCookieOptions("production")).toEqual({ secure: true });
    expect(supabaseCookieOptions("development")).toEqual({ secure: false });
    expect(supabaseCookieOptions("test")).toEqual({ secure: false });
    expect(supabaseCookieOptions(undefined)).toEqual({ secure: false });
  });
  it("los tres clientes (servidor, navegador y proxy) las usan", () => {
    for (const f of ["server", "browser", "proxy"]) expect(read(`src/lib/supabase/${f}.ts`), f).toContain("cookieOptions: supabaseCookieOptions()");
  });
});

describe("casilla de aceptación sin JavaScript", () => {
  it("con name y value, la casilla viaja en un formulario nativo", () => {
    const html = renderToStaticMarkup(createElement(TermsAcceptance, { lang: "en", checked: false, onChange: () => {}, name: "accepted", value: "1" }));
    expect(html).toMatch(/<input[^>]*type="checkbox"[^>]*>/);
    expect(html).toContain('name="accepted"');
    expect(html).toContain('value="1"');
  });
  it("el formulario ya no depende de un campo oculto que solo se rellena con JavaScript", () => {
    const src = read("src/components/auth/AcceptTermsForm.tsx");
    // LEGAL-2: cada casilla (condiciones, declaración empresarial, política) lleva su propio nombre; el único campo oculto es el destino.
    for (const name of ["terms", "business", "privacy"]) {
      expect(src).not.toContain(`type="hidden" name="${name}"`);
      expect(src).toContain(`name="${name}"`);
    }
  });
});

describe("C4: changePasswordCore con mensajes del idioma de quien llama", () => {
  const base = { validatePassword: () => null, updatePassword: async () => ({ error: null as unknown }), onChanged: () => {} };
  it("sin mensajes, el texto español de siempre; con mensajes, los suyos", async () => {
    const def = await changePasswordCore({ ...base, updatePassword: async () => ({ error: true }) }, "x".repeat(12));
    expect(def).toEqual({ ok: false, message: "No se ha podido cambiar. Pide un enlace nuevo." });
    const messages = { invalid: "INVALID", failed: "FAILED" };
    expect(await changePasswordCore({ ...base, messages }, 5)).toEqual({ ok: false, message: "INVALID" });
    expect(await changePasswordCore({ ...base, messages, updatePassword: async () => ({ error: true }) }, "x".repeat(12))).toEqual({ ok: false, message: "FAILED" });
    expect(await changePasswordCore({ ...base, messages, validatePassword: () => "too short" }, "x")).toEqual({ ok: false, message: "too short" });
  });
});

describe("C5 y nits de texto", () => {
  const en = authCopy("en");
  const es = authCopy("es");
  it("el panel lateral no afirma lo que no existe: ni cifrado de almacenamiento ni entrenamiento de modelos ni funciones aún sin construir", () => {
    for (const c of [en, es]) {
      const text = c.shell.points.join(" ");
      expect(text).not.toMatch(/encrypt|train|cifrad|entren|models|modelos/i);
      expect(text).not.toMatch(/Registrations, deadlines|Registros, plazos/i);
      expect(c.shell.points.length).toBeGreaterThan(0);
    }
  });
  it("C3: la contraseña actual vacía tiene su propio mensaje", () => {
    expect(en.validation.currentPasswordRequired).toBe("Enter your password.");
    expect(es.validation.currentPasswordRequired).toBe("Escribe tu contraseña.");
  });
  it("español de España", () => {
    expect(es.reset.footer[0]).toBe("¿Ya la recuerdas?");
    expect(es.confirm.againSignup).toBe("Volver a entrar");
    expect(es.notFound.link).toBe("Volver a entrar");
    expect(es.accept.decline("a@b.es")[0]).toContain("aceptar las condiciones");
    expect(es.accept.decline("a@b.es")[0]).not.toContain("aceptarlas");
  });
  it("inglés natural", () => {
    expect(en.protection.rightsText).toBe("access, erasure and your other rights, at");
    expect(en.signin.deleted).not.toMatch(/We only keep, blocked/);
  });
  it("el correo de «ahora no disponible» existe en los dos idiomas", () => {
    expect(en.server.temporarilyUnavailable).toMatch(/later/);
    expect(es.server.temporarilyUnavailable).toMatch(/más tarde/);
  });
});

describe("documentación y configuración", () => {
  it(".env.example recoge las dos variables nuevas", () => {
    const env = read(".env.example");
    expect(env).toMatch(/^NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=/m);
    expect(env).toMatch(/^RATE_LIMIT_AUTH_EMAIL_PER_HOUR=/m);
  });
  it("la página de cookies recoge ecc_lang como cookie funcional", () => {
    const page = read("src/app/(es)/cookies/page.tsx");
    expect(page).toContain("ecc_lang");
    expect(page).toMatch(/funcionales/i);
  });
  it("C6: la política de privacidad en inglés es /en/privacy-notice/ en la documentación", () => {
    for (const f of ["docs/AUTH-GOOGLE.md", "docs/PLATFORM-PORT.md"]) {
      expect(read(f), f).not.toContain("/en/privacy/");
      expect(read(f), f).toContain("/en/privacy-notice/");
    }
  });
  it("H3: AUTH-GOOGLE.md pide longitud máxima y caducidad corta del Email OTP", () => {
    const doc = read("docs/AUTH-GOOGLE.md");
    expect(doc).toMatch(/Email OTP length/);
    expect(doc).toMatch(/Email OTP expiration/);
  });
  it("C7: platform.ts avisa de no abrir la plataforma antes de U6", () => {
    expect(read("src/lib/platform.ts")).toMatch(/NO encenderlo antes[\s\S]*U6/);
    expect(read("docs/PLATFORM-PORT.md")).toMatch(/NEXT_PUBLIC_PLATFORM_OPEN[^\n]*U6/);
  });
  it("docs/EMAIL.md menciona los correos de acceso en inglés", () => {
    expect(read("docs/EMAIL.md")).toMatch(/inglés y en español/);
  });
});
