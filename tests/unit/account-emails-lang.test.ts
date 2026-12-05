import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { processMfaEnabled, processSessionEmails, sendMfaDisabled, sendPasswordChanged, sendWelcome } from "@/server/email/account-emails";
import type { DeliverDeps, DeliverRequest } from "@/server/email/deliver";
import { EMAIL_KINDS, formatMadridDateTime, greeting, renderLoginAlertEmail, renderMfaDisabledEmail, renderMfaEnabledEmail, renderPasswordChangedEmail, renderWelcomeEmail, sampleEmail } from "@/server/email/templates";

const BASE = { baseUrl: "https://asesoriafiscalecommerce.es" };
const AT = new Date("2026-12-03T17:42:00Z");

/** Huellas de la salida en español ANTES de añadir el inglés: el español debe seguir siendo idéntico byte a byte. Base: feat/plataforma 34096b7 (antes de integrar U4; incluye el correo de contacto D-067 y el diseño D-066). La huella original de la rama de U4 era la de 58eefc3. */
const SPANISH_SHA256: Record<(typeof EMAIL_KINDS)[number], string> = {
  welcome: "ef602ed6046f4e34c02eb06f56fca7da3e6324f8c5b725c16f690e5f4744c704",
  login_alert: "8c15cbefe524db89e5a5cf5be15d0491a12fb9aead1401b86e80442c4745f916",
  password_changed: "aa80f562e5e64a8de7e70dd345c1d88d0abe6a5270204b2a7509e71003dfa5bd",
  mfa_enabled: "33c35e2b5f28d832a9b56f8a5846f56f2ad0677e64c48799ef7b7922904b5466",
  mfa_disabled: "de8f7a352e4fb10810b37cb317c35534337aa24a0a9b058f07c949f44719cb71",
  auth_signup: "384389f35c5c562e42b283822483f2667ea9585fdae48ef247499f51746eaff9",
  auth_recovery: "91f76fecea7fb48d62f68f4a85cf9a88ca0cdefde4e30b45f46d6eb3573567f5",
};
const sha = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

describe("C2: el español de los correos de cuenta no cambia (byte a byte)", () => {
  it.each(EMAIL_KINDS)("%s sin idioma y con lang «es» dan la misma salida que antes", (kind) => {
    expect(sha(sampleEmail(kind, BASE))).toBe(SPANISH_SHA256[kind]);
    expect(sha(sampleEmail(kind, { ...BASE, lang: "es" }))).toBe(SPANISH_SHA256[kind]);
  });
});

describe("C2: versiones en inglés", () => {
  const all = [
    renderWelcomeEmail({ name: "Ana" }, { ...BASE, lang: "en" }),
    renderLoginAlertEmail({ at: AT, method: "google", device: "Chrome on Windows" }, { ...BASE, lang: "en" }),
    renderPasswordChangedEmail({ at: AT }, { ...BASE, lang: "en" }),
    renderMfaEnabledEmail({ at: AT }, { ...BASE, lang: "en" }),
    renderMfaDisabledEmail({ at: AT }, { ...BASE, lang: "en" }),
  ];
  const es = [
    renderWelcomeEmail({ name: "Ana" }, BASE),
    renderLoginAlertEmail({ at: AT, method: "google", device: "Chrome on Windows" }, BASE),
    renderPasswordChangedEmail({ at: AT }, BASE),
    renderMfaEnabledEmail({ at: AT }, BASE),
    renderMfaDisabledEmail({ at: AT }, BASE),
  ];

  it("asunto y cuerpo en inglés, <html lang=en>, sin restos de español ni variables sin sustituir", () => {
    expect(all.map((e) => e.subject)).toEqual([
      "Welcome to European Commerce Compliance",
      "New sign-in to your account",
      "Your password was changed",
      "Two-step verification turned on",
      "Two-step verification turned off",
    ]);
    for (const [i, e] of all.entries()) {
      expect(e.html, e.subject).toContain('<html lang="en"');
      expect(e.html + e.text).not.toMatch(/\{\{|Hola|hora de Madrid|¿No has sido tú|contraseña|verificación/i);
      expect(e.subject).not.toBe(es[i]!.subject);
      expect(e.text).not.toBe(es[i]!.text);
    }
  });

  it("las fechas salen en inglés y en hora de Madrid", () => {
    expect(formatMadridDateTime(AT, "en")).toBe("3 December 2026, 18:42 (Madrid time)");
    expect(formatMadridDateTime(AT)).toBe("3 de diciembre de 2026, 18:42 (hora de Madrid)");
    expect(all[2]!.text).toContain("3 December 2026, 18:42 (Madrid time)");
  });

  it("saludo en inglés, escapando el nombre", () => {
    expect(greeting("Ana", "en")).toBe("Hello Ana,");
    expect(greeting(null, "en")).toBe("Hello,");
    expect(greeting("Ana")).toBe("Hola, Ana:");
    expect(renderWelcomeEmail({ name: "<b>x</b>" }, { ...BASE, lang: "en" }).html).not.toContain("<b>x</b>");
  });
});

describe("C2: las funciones de account-emails pasan el idioma de la petición al correo", () => {
  function fake() {
    const sent: DeliverRequest[] = [];
    const rendered: Array<{ subject: string; html: string }> = [];
    const deps: DeliverDeps = {
      isConfigured: () => true,
      store: { claim: async () => ({ id: "r", outcome: "claimed", attempts: 0, createdAt: new Date() }), finish: async () => {} },
      send: vi.fn(async (msg) => {
        rendered.push({ subject: msg.subject, html: msg.html });
        return { ok: true as const, id: "id" };
      }) as unknown as DeliverDeps["send"],
    };
    return { deps, sent, rendered };
  }
  const user = { id: "00000000-0000-4000-8000-000000000001", email: "ana@example.com", created_at: new Date().toISOString(), user_metadata: { full_name: "Ana" } } as never;

  it("bienvenida, contraseña cambiada y 2FA desactivada: inglés con lang «en», español por defecto", async () => {
    const en = fake();
    await sendWelcome(en.deps, user, "en");
    await sendPasswordChanged(en.deps, user, "e1", "en");
    await sendMfaDisabled(en.deps, user, "f1", "en");
    expect(en.rendered.map((r) => r.subject)).toEqual(["Welcome to European Commerce Compliance", "Your password was changed", "Two-step verification turned off"]);
    const es = fake();
    await sendWelcome(es.deps, user);
    await sendPasswordChanged(es.deps, user, "e1", "es");
    expect(es.rendered.map((r) => r.subject)).toEqual(["Te damos la bienvenida a European Commerce Compliance", "Tu contraseña se ha cambiado"]);
  });

  it("2FA activada y aviso de sesión nueva respetan el idioma", async () => {
    const f = fake();
    const withFactor = { ...(user as object), factors: [{ id: "00000000-0000-4000-8000-0000000000aa", factor_type: "totp", status: "verified", updated_at: new Date().toISOString(), created_at: new Date().toISOString() }] } as never;
    await processMfaEnabled(f.deps, withFactor, new Date(), "en");
    expect(f.rendered.map((r) => r.subject)).toEqual(["Two-step verification turned on"]);
    const g = fake();
    const now = new Date();
    const old = { ...(user as object), created_at: "2020-01-01T00:00:00Z" } as never;
    const out = await processSessionEmails(g.deps, { user: old, sessionId: "00000000-0000-4000-8000-0000000000bb", amr: [{ method: "password", timestamp: Math.floor(now.getTime() / 1000) - 5 }], userAgent: "Mozilla/5.0 Chrome", lang: "en" }, now);
    expect(out.login).toBeDefined();
    expect(g.rendered.map((r) => r.subject)).toEqual(["New sign-in to your account"]);
  });
});
