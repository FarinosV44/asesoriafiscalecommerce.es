/**
 * L2, ronda final de TEAM-UI:
 *  - el secreto de desarrollo exige además un Supabase LOCAL (el mismo criterio de host que `mfaRequired`, `isLocalSupabaseUrl`): con un
 *    Supabase remoto y NODE_ENV=development, sin secreto, lanza `team_invite_secret_missing`;
 *  - se rechaza cualquier secreto configurado que tras `trim()` sea el público o lo contenga (salto de línea, espacio, `\r\n`);
 *  - el uso del secreto de desarrollo avisa UNA vez por proceso con `console.warn`, sin el valor.
 */
import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateLinkToken } from "@/lib/security/link-token";
import { isLocalSupabaseUrl } from "@/lib/security/local-supabase";
import { mfaRequired } from "@/server/admin/access";

const PUBLIC_DEV_SECRET = "ecc-desarrollo-solo-no-usar-en-produccion-team-invite-0000"; // copiado de src/server/team/token-hash.ts
const env = (e: Record<string, string | undefined>) => e as unknown as NodeJS.ProcessEnv;
const hmac = (secret: string, token: string) => createHmac("sha256", secret).update(`team-invite:v1:${token}`, "utf8").digest("hex");
const LOCAL_URLS = ["http://localhost:54321", "http://127.0.0.1:54321", "http://[::1]:54321"];
const REMOTE_URLS = ["https://abcdefgh.supabase.co", "https://db.ecc.example", "http://192.168.1.10:54321", "http://localhost.evil.example", undefined, "", "no es una url"];

async function fresh(isProduction = false) {
  vi.resetModules();
  vi.doMock("@/content/site", async (orig) => ({ ...(await orig<typeof import("@/content/site")>()), isProduction }));
  return (await import("@/server/team/token-hash")).teamTokenHash;
}
afterEach(() => {
  vi.doUnmock("@/content/site");
  vi.restoreAllMocks();
});

describe("el secreto de desarrollo exige un Supabase local", () => {
  for (const NODE_ENV of ["development", "test"]) {
    for (const url of REMOTE_URLS) {
      it(`NODE_ENV=${NODE_ENV}, Supabase ${JSON.stringify(url)}, sin secreto: lanza team_invite_secret_missing`, async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const hash = await fresh();
        expect(() => hash(generateLinkToken().token, env({ NODE_ENV, NEXT_PUBLIC_SUPABASE_URL: url }))).toThrow(/team_invite_secret_missing/);
        expect(warn).not.toHaveBeenCalled();
      });
    }
    for (const url of LOCAL_URLS) {
      it(`NODE_ENV=${NODE_ENV}, Supabase ${url}, sin secreto: usa el de desarrollo`, async () => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        const hash = await fresh();
        const { token } = generateLinkToken();
        expect(hash(token, env({ NODE_ENV, NEXT_PUBLIC_SUPABASE_URL: url }))).toBe(hmac(PUBLIC_DEV_SECRET, token));
      });
    }
  }
  it("un secreto real sigue valiendo con un Supabase remoto (producción)", async () => {
    const hash = await fresh();
    const { token } = generateLinkToken();
    const real = "r".repeat(40);
    expect(hash(token, env({ NODE_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: "https://abcdefgh.supabase.co", TEAM_INVITE_TOKEN_SECRET: real }))).toBe(hmac(real, token));
  });
  it("es el MISMO criterio de host que mfaRequired (un helper compartido, no una copia)", () => {
    for (const url of [...LOCAL_URLS, ...REMOTE_URLS]) {
      expect(isLocalSupabaseUrl(url), String(url)).toBe(!mfaRequired({ ADMIN_REQUIRE_MFA: "false", NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: url }));
    }
  });
});

describe("un secreto configurado que es el público o lo contiene se rechaza", () => {
  const variants = ["", "\n", " ", "\r\n", "\t", " \r\n"].flatMap((w) => [PUBLIC_DEV_SECRET + w, w + PUBLIC_DEV_SECRET, w + PUBLIC_DEV_SECRET + w]);
  const containing = [`${PUBLIC_DEV_SECRET}-y-algo-mas`, `prefijo-${PUBLIC_DEV_SECRET}`, `xx${PUBLIC_DEV_SECRET}\n`];
  for (const secret of [...variants, ...containing]) {
    it(`${JSON.stringify(secret).slice(0, 80)}: falla cerrado en producción y en desarrollo local, sin registrar el valor`, async () => {
      const err = vi.spyOn(console, "error").mockImplementation(() => {});
      const hash = await fresh();
      const { token } = generateLinkToken();
      for (const e of [{ NODE_ENV: "production" }, { NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: LOCAL_URLS[1] }, { NODE_ENV: "test", NEXT_PUBLIC_SUPABASE_URL: LOCAL_URLS[0] }]) {
        expect(() => hash(token, env({ ...e, TEAM_INVITE_TOKEN_SECRET: secret }))).toThrow(/team_invite_secret_missing/);
      }
      expect(JSON.stringify(err.mock.calls)).not.toContain(PUBLIC_DEV_SECRET);
    });
  }
  it("un secreto real con espacios alrededor sigue valiendo (solo se rechaza el público)", async () => {
    const hash = await fresh();
    const { token } = generateLinkToken();
    const real = `${"q".repeat(40)}\n`;
    expect(hash(token, env({ NODE_ENV: "production", TEAM_INVITE_TOKEN_SECRET: real }))).toBe(hmac(real, token));
  });
});

describe("aviso de uso del secreto de desarrollo", () => {
  it("avisa UNA vez por proceso con console.warn y sin el valor", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const hash = await fresh();
    const { token } = generateLinkToken();
    for (let i = 0; i < 4; i++) hash(token, env({ NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: LOCAL_URLS[1] }));
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).toContain("TEAM_INVITE_TOKEN_SECRET");
    expect(logged).not.toContain(PUBLIC_DEV_SECRET);
  });
  it("con un secreto real configurado no avisa", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const hash = await fresh();
    hash(generateLinkToken().token, env({ NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: LOCAL_URLS[1], TEAM_INVITE_TOKEN_SECRET: "z".repeat(40) }));
    expect(warn).not.toHaveBeenCalled();
  });
});
