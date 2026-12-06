import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  generateLinkToken,
  hashLinkToken,
  isLinkTokenHash,
  isWellFormedLinkToken,
  LINK_TOKEN_BYTES,
  LINK_TOKEN_LENGTH,
  linkTokenHashesEqual,
  verifyLinkToken,
} from "@/lib/security/link-token";

describe("link-token", () => {
  it("genera 32 bytes aleatorios en base64url sin relleno (43 caracteres) y su sha256 hex", () => {
    const { token, hash } = generateLinkToken();
    expect(token).toHaveLength(LINK_TOKEN_LENGTH);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, "base64url")).toHaveLength(LINK_TOKEN_BYTES);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(hash).not.toContain(token);
  });

  it("dos tokens nunca coinciden y la huella es determinista", () => {
    const seen = new Set(Array.from({ length: 200 }, () => generateLinkToken().token));
    expect(seen.size).toBe(200);
    const { token, hash } = generateLinkToken();
    expect(hashLinkToken(token)).toBe(hash);
  });

  it("el generador es inyectable y se rechaza una fuente que no da 32 bytes", () => {
    const fixed = generateLinkToken(() => Buffer.alloc(32, 7));
    expect(fixed.token).toBe(Buffer.alloc(32, 7).toString("base64url"));
    expect(() => generateLinkToken(() => Buffer.alloc(16))).toThrow("link_token_entropy");
  });

  it("hashLinkToken no hashea entradas con otra forma", () => {
    for (const bad of ["", "abc", "a".repeat(42), "a".repeat(44), `${"a".repeat(42)}=`, `${"a".repeat(42)} `, `${"a".repeat(42)}+`]) {
      expect(() => hashLinkToken(bad)).toThrow("link_token_malformed");
      expect(isWellFormedLinkToken(bad)).toBe(false);
    }
    expect(isWellFormedLinkToken(undefined)).toBe(false);
    expect(isWellFormedLinkToken(42)).toBe(false);
  });

  it("verifica un token contra la huella guardada y rechaza todo lo demás", () => {
    const { token, hash } = generateLinkToken();
    const other = generateLinkToken();
    expect(verifyLinkToken(token, hash)).toBe(true);
    expect(verifyLinkToken(other.token, hash)).toBe(false);
    expect(verifyLinkToken(token, other.hash)).toBe(false);
    expect(verifyLinkToken("corto", hash)).toBe(false);
    expect(verifyLinkToken(token, "no-es-hash")).toBe(false);
    expect(verifyLinkToken(null, hash)).toBe(false);
    expect(verifyLinkToken(token, undefined)).toBe(false);
  });

  it("compara huellas en tiempo constante (timingSafeEqual) y exige hexadecimal minúsculo de 64", () => {
    const { hash } = generateLinkToken();
    expect(linkTokenHashesEqual(hash, hash)).toBe(true);
    expect(linkTokenHashesEqual(hash, hash.toUpperCase())).toBe(false);
    expect(linkTokenHashesEqual(hash, hash.slice(0, 62))).toBe(false);
    const flipped = `${hash.slice(0, 63)}${hash.endsWith("0") ? "1" : "0"}`;
    expect(linkTokenHashesEqual(hash, flipped)).toBe(false);
    expect(isLinkTokenHash(hash)).toBe(true);
    expect(isLinkTokenHash("g".repeat(64))).toBe(false);
  });
});
