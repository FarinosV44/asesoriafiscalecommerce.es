/**
 * L2, ronda 3 (reproducciones del verificador l2-dev-secret-configured y l2-env-criteria):
 *  (a) copiar el secreto público de desarrollo a la variable de producción debe fallar cerrado (antes se aceptaba por longitud);
 *  (b) un servidor compilado (`isProduction`, src/content/site.ts, con NODE_ENV incrustado como production) no usa el secreto de desarrollo
 *      aunque `next start` respete un NODE_ENV=test o development de ejecución y no haya SITE_ENV;
 *  (c) en desarrollo y pruebas con un Supabase local sigue funcionando sin configurar nada (el de desarrollo puesto a mano en la variable se rechaza desde la ronda final).
 */
import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateLinkToken } from "@/lib/security/link-token";

const PUBLIC_DEV_SECRET = "ecc-desarrollo-solo-no-usar-en-produccion-team-invite-0000"; // copiado de src/server/team/token-hash.ts
const LOCAL_SUPABASE = "http://127.0.0.1:54321";
// Por defecto el entorno simula un Supabase local (L2, ronda final); los casos remotos lo ponen a mano.
const env = (e: Record<string, string | undefined>) => ({ NEXT_PUBLIC_SUPABASE_URL: LOCAL_SUPABASE, ...e }) as unknown as NodeJS.ProcessEnv;
const hmac = (secret: string, token: string) => createHmac("sha256", secret).update(`team-invite:v1:${token}`, "utf8").digest("hex");

async function hashWith(isProduction: boolean) {
  vi.resetModules();
  vi.doMock("@/content/site", async (orig) => ({ ...(await orig<typeof import("@/content/site")>()), isProduction }));
  return (await import("@/server/team/token-hash")).teamTokenHash;
}

afterEach(() => {
  vi.doUnmock("@/content/site");
  vi.restoreAllMocks();
});

describe("(a) el secreto público de desarrollo configurado fuera de desarrollo", () => {
  for (const e of [{ NODE_ENV: "production" }, { NODE_ENV: "production", SITE_ENV: "production" }, { NODE_ENV: "development", SITE_ENV: "production" }, { NODE_ENV: "staging" }, {}]) {
    it(`${JSON.stringify(e)} con TEAM_INVITE_TOKEN_SECRET = el público: falla cerrado y no registra el valor`, async () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      const teamTokenHash = await hashWith(false);
      const { token } = generateLinkToken();
      expect(() => teamTokenHash(token, env({ ...e, TEAM_INVITE_TOKEN_SECRET: PUBLIC_DEV_SECRET }))).toThrow(/team_invite_secret_missing/);
      expect(JSON.stringify(spy.mock.calls)).not.toContain(PUBLIC_DEV_SECRET);
    });
  }
  it("ronda final (L2): ni siquiera en development/test con Supabase local vale el secreto público puesto a mano (solo el implícito, sin variable)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const teamTokenHash = await hashWith(false);
    const { token } = generateLinkToken();
    for (const NODE_ENV of ["development", "test"]) expect(() => teamTokenHash(token, env({ NODE_ENV, TEAM_INVITE_TOKEN_SECRET: PUBLIC_DEV_SECRET }))).toThrow(/team_invite_secret_missing/);
  });
});

describe("(b) isProduction del sitio compilado", () => {
  for (const NODE_ENV of ["development", "test"]) {
    it(`NODE_ENV=${NODE_ENV} de ejecución sin SITE_ENV pero con isProduction: sin secreto falla cerrado`, async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const teamTokenHash = await hashWith(true);
      const { token } = generateLinkToken();
      expect(() => teamTokenHash(token, env({ NODE_ENV }))).toThrow(/team_invite_secret_missing/);
    });
    it(`NODE_ENV=${NODE_ENV} con isProduction y el secreto público configurado: falla cerrado`, async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const teamTokenHash = await hashWith(true);
      const { token } = generateLinkToken();
      expect(() => teamTokenHash(token, env({ NODE_ENV, TEAM_INVITE_TOKEN_SECRET: PUBLIC_DEV_SECRET }))).toThrow(/team_invite_secret_missing/);
    });
  }
  it("con isProduction y un secreto real sigue funcionando", async () => {
    const teamTokenHash = await hashWith(true);
    const { token } = generateLinkToken();
    const real = "r".repeat(40);
    expect(teamTokenHash(token, env({ NODE_ENV: "test", TEAM_INVITE_TOKEN_SECRET: real }))).toBe(hmac(real, token));
  });
});

describe("(c) desarrollo y pruebas", () => {
  it("sin configurar nada, con isProduction falso, usa el de desarrollo", async () => {
    const teamTokenHash = await hashWith(false);
    const { token } = generateLinkToken();
    for (const NODE_ENV of ["development", "test"]) expect(teamTokenHash(token, env({ NODE_ENV }))).toBe(hmac(PUBLIC_DEV_SECRET, token));
  });
});
