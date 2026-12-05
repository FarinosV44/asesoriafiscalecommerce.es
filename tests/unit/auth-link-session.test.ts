import { describe, expect, it } from "vitest";
import { RECOVERY_SESSION_WINDOW_MS, recentLinkSession } from "@/server/email/amr";

const NOW = Date.parse("2026-12-05T12:00:00Z");
const entry = (method: string, ago: number) => ({ method, timestamp: Math.floor((NOW - ago) / 1000) });

describe("S2: recentLinkSession (sesión nacida de un enlace del correo)", () => {
  it.each(["recovery", "otp", "email/signup"])("«%s» reciente vale", (m) => {
    expect(recentLinkSession([entry(m, 60_000)], NOW)).toBe(true);
  });

  it.each(["password", "oauth", "magiclink", "anonymous", "sso/saml"])("«%s» no vale, por reciente que sea", (m) => {
    expect(recentLinkSession([entry(m, 1000)], NOW)).toBe(false);
  });

  it("caduca a los 15 minutos", () => {
    expect(recentLinkSession([entry("recovery", RECOVERY_SESSION_WINDOW_MS)], NOW)).toBe(true);
    expect(recentLinkSession([entry("recovery", RECOVERY_SESSION_WINDOW_MS + 2000)], NOW)).toBe(false);
  });

  it("cuenta la autenticación primaria MÁS RECIENTE: contraseña después del enlace invalida; el TOTP posterior no cambia nada", () => {
    expect(recentLinkSession([entry("recovery", 600_000), entry("password", 60_000)], NOW)).toBe(false);
    expect(recentLinkSession([entry("password", 600_000), entry("recovery", 60_000)], NOW)).toBe(true);
    expect(recentLinkSession([entry("recovery", 120_000), entry("totp", 30_000)], NOW)).toBe(true);
    expect(recentLinkSession([entry("password", 120_000), entry("totp", 30_000)], NOW)).toBe(false);
  });

  it("amr ausente, mal formado o con marca de tiempo en el futuro: no vale (falla cerrado)", () => {
    for (const amr of [undefined, null, "recovery", {}, [], [{ method: "recovery" }], [{ method: "recovery", timestamp: "x" }], ["recovery"]]) {
      expect(recentLinkSession(amr, NOW)).toBe(false);
    }
    expect(recentLinkSession([entry("recovery", -3_600_000)], NOW)).toBe(false);
  });
});
