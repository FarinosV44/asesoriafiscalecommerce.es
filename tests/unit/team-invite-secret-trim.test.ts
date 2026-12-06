/**
 * Ronda corta de TEAM-UI, hallazgo 3 (seguridad operativa): la longitud mínima se mide sobre el valor recortado (`trim()`), el valor en bruto
 * sigue siendo la clave del HMAC y el secreto público de desarrollo (o un prefijo suyo) se detecta sin distinguir mayúsculas.
 * Escritas antes del arreglo: con la comprobación sobre el valor en bruto, las cuatro primeras familias se aceptaban.
 */
import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateLinkToken } from "@/lib/security/link-token";

const PUBLIC_DEV_SECRET = "ecc-desarrollo-solo-no-usar-en-produccion-team-invite-0000"; // copiado de src/server/team/token-hash.ts
const env = (e: Record<string, string | undefined>) => ({ NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", NODE_ENV: "test", ...e }) as unknown as NodeJS.ProcessEnv;
const hmac = (secret: string, token: string) => createHmac("sha256", secret).update(`team-invite:v1:${token}`, "utf8").digest("hex");

async function hasher() {
  vi.resetModules();
  vi.doMock("@/content/site", async (orig) => ({ ...(await orig<typeof import("@/content/site")>()), isProduction: false }));
  return (await import("@/server/team/token-hash")).teamTokenHash;
}

afterEach(() => {
  vi.doUnmock("@/content/site");
  vi.restoreAllMocks();
});

describe("longitud mínima sobre el valor recortado", () => {
  const cases: Array<[string, string]> = [
    ["40 espacios", " ".repeat(40)],
    ['"abc" y 29 espacios', `abc${" ".repeat(29)}`],
    ["32 saltos de línea", "\n".repeat(32)],
    ["32 retornos y saltos (CRLF)", "\r\n".repeat(16)],
    ["31 caracteres con un salto final (recortado: 31)", `${"a".repeat(31)}\n`],
  ];
  for (const [name, value] of cases) {
    it(`${name}: falla cerrado y no registra el valor`, async () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      const teamTokenHash = await hasher();
      const { token } = generateLinkToken();
      expect(() => teamTokenHash(token, env({ TEAM_INVITE_TOKEN_SECRET: value }))).toThrow(/team_invite_secret_missing/);
      expect(JSON.stringify(spy.mock.calls)).not.toContain(JSON.stringify(value));
    });
  }

  it("el valor en bruto sigue siendo la clave del HMAC: un secreto real con salto final se acepta y se usa tal cual, sin recortar", async () => {
    const teamTokenHash = await hasher();
    const { token } = generateLinkToken();
    const raw = `${"k3y-".repeat(10)}fin\n`;
    expect(teamTokenHash(token, env({ TEAM_INVITE_TOKEN_SECRET: raw }))).toBe(hmac(raw, token));
    expect(teamTokenHash(token, env({ TEAM_INVITE_TOKEN_SECRET: raw }))).not.toBe(hmac(raw.trim(), token));
  });
});

describe("el secreto público y sus prefijos, sin distinguir mayúsculas", () => {
  const cases: Array<[string, string]> = [
    ["el público en mayúsculas", PUBLIC_DEV_SECRET.toUpperCase()],
    ["el público con mayúsculas mezcladas y espacios", `  ${PUBLIC_DEV_SECRET.replace(/o/g, "O")}\n`],
    ["un prefijo de 40 caracteres", PUBLIC_DEV_SECRET.slice(0, 40)],
    ["un prefijo de 40 caracteres en mayúsculas con CRLF", `${PUBLIC_DEV_SECRET.slice(0, 40).toUpperCase()}\r\n`],
    ["un fragmento de 33 caracteres del público", PUBLIC_DEV_SECRET.slice(10, 43)],
    ["el público incrustado en un valor más largo, en mayúsculas", `x${PUBLIC_DEV_SECRET.toUpperCase()}x`],
  ];
  for (const [name, value] of cases) {
    it(`${name}: falla cerrado en development y test con Supabase local`, async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const teamTokenHash = await hasher();
      const { token } = generateLinkToken();
      for (const NODE_ENV of ["development", "test", "production"]) expect(() => teamTokenHash(token, env({ NODE_ENV, TEAM_INVITE_TOKEN_SECRET: value }))).toThrow(/team_invite_secret_missing/);
    });
  }

  it("un secreto distinto del público, aunque largo, sigue valiendo", async () => {
    const teamTokenHash = await hasher();
    const { token } = generateLinkToken();
    const real = "un-secreto-real-y-largo-que-no-es-el-publico-1234567890";
    expect(teamTokenHash(token, env({ TEAM_INVITE_TOKEN_SECRET: real }))).toBe(hmac(real, token));
  });
});
