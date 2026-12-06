/**
 * L2 (auditoría TEAM-UI, reproducción de seguridad): token-hash.ts solo exigía el secreto con NODE_ENV === "production". Con SITE_ENV=production
 * y otro NODE_ENV (`next start` lo respeta y solo avisa) usaba en silencio el secreto de desarrollo del repositorio: cualquiera que lea el código
 * puede calcular la huella de un token que elija, que es justo el «enlace plantado» que el HMAC debía cerrar. Requisito: el secreto de desarrollo
 * solo vale si NODE_ENV es development o test Y SITE_ENV no es production (el mismo criterio que mfaRequired); en otro caso lanza y lo registra
 * una vez, sin el valor.
 */
import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateLinkToken } from "@/lib/security/link-token";
import { teamTokenHash } from "@/server/team/token-hash";

const PUBLIC_DEV_SECRET = "ecc-desarrollo-solo-no-usar-en-produccion-team-invite-0000"; // copiado de src/server/team/token-hash.ts
const LOCAL_SUPABASE = "http://127.0.0.1:54321";
// Por defecto el entorno simula un Supabase local (L2, ronda final); los casos remotos lo ponen a mano.
const env = (e: Record<string, string | undefined>) => ({ NEXT_PUBLIC_SUPABASE_URL: LOCAL_SUPABASE, ...e }) as unknown as NodeJS.ProcessEnv;
const REAL = "s".repeat(40);

afterEach(() => vi.restoreAllMocks());

describe("secreto de desarrollo", () => {
  for (const nodeEnv of ["production", "staging", undefined]) {
    for (const siteEnv of ["production", "staging", undefined]) {
      it(`NODE_ENV=${nodeEnv} SITE_ENV=${siteEnv}, sin secreto: falla cerrado`, () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const { token } = generateLinkToken();
        expect(() => teamTokenHash(token, env({ NODE_ENV: nodeEnv, SITE_ENV: siteEnv }))).toThrow(/team_invite_secret_missing/);
      });
    }
  }
  for (const nodeEnv of ["development", "test"]) {
    it(`NODE_ENV=${nodeEnv} con SITE_ENV=production y sin secreto: falla cerrado (el caso de la reproducción)`, () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { token } = generateLinkToken();
      expect(() => teamTokenHash(token, env({ NODE_ENV: nodeEnv, SITE_ENV: "production" }))).toThrow(/team_invite_secret_missing/);
    });
    for (const siteEnv of ["staging", undefined]) {
      it(`NODE_ENV=${nodeEnv} SITE_ENV=${siteEnv}, sin secreto: usa el de desarrollo`, () => {
        const { token } = generateLinkToken();
        const dev = createHmac("sha256", PUBLIC_DEV_SECRET).update(`team-invite:v1:${token}`, "utf8").digest("hex");
        expect(teamTokenHash(token, env({ NODE_ENV: nodeEnv, SITE_ENV: siteEnv }))).toBe(dev);
      });
    }
  }
  it("con un secreto real de 32 caracteres o más no lo cambia el entorno", () => {
    const { token } = generateLinkToken();
    const real = createHmac("sha256", REAL).update(`team-invite:v1:${token}`, "utf8").digest("hex");
    for (const e of [{ NODE_ENV: "production" }, { NODE_ENV: "development", SITE_ENV: "production" }, { NODE_ENV: "development" }]) {
      expect(teamTokenHash(token, env({ ...e, TEAM_INVITE_TOKEN_SECRET: REAL }))).toBe(real);
    }
  });
  it("un secreto corto en producción falla cerrado (no cae al de desarrollo)", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { token } = generateLinkToken();
    expect(() => teamTokenHash(token, env({ NODE_ENV: "development", SITE_ENV: "production", TEAM_INVITE_TOKEN_SECRET: "corto" }))).toThrow(/team_invite_secret_missing/);
  });
  it("registra UNA sola vez que falta el secreto y nunca el valor", async () => {
    vi.resetModules();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { teamTokenHash: fresh } = await import("@/server/team/token-hash");
    const { token } = generateLinkToken();
    const bad = env({ NODE_ENV: "production", TEAM_INVITE_TOKEN_SECRET: "corto-secreto" });
    for (let i = 0; i < 3; i++) expect(() => fresh(token, bad)).toThrow();
    expect(spy).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(spy.mock.calls);
    expect(logged).toContain("TEAM_INVITE_TOKEN_SECRET");
    expect(logged).not.toContain("corto-secreto");
  });
});
