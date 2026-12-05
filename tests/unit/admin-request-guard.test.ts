/**
 * Comprobación de origen de las acciones del panel (U8, revisión): X-Forwarded-Host se interpreta como Next (primer valor
 * de una lista encadenada) y el origen vale si coincide con él o con Host.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
let hdrs: Record<string, string> = {};
vi.mock("next/headers", () => ({ headers: async () => new Headers(hdrs) }));

const { sameOriginRequest, assertSameOrigin } = await import("@/server/admin/request-guard");

describe("sameOriginRequest", () => {
  it("Host propio", () => {
    expect(sameOriginRequest("https://ecc.test", "ecc.test")).toBe(true);
    expect(sameOriginRequest("https://ECC.test", "ecc.test")).toBe(true);
    expect(sameOriginRequest("https://evil.example", "ecc.test")).toBe(false);
  });

  it("proxy que reescribe Host: vale el dominio público de X-Forwarded-Host", () => {
    expect(sameOriginRequest("https://ecc.test", "internal:3000", "ecc.test")).toBe(true);
  });

  it("X-Forwarded-Host encadenado: se toma el primer valor, como Next", () => {
    expect(sameOriginRequest("https://ecc.test", "internal:3000", "ecc.test, proxy.internal")).toBe(true);
    expect(sameOriginRequest("https://ecc.test", "internal:3000", " ecc.test ,cdn.example")).toBe(true);
    // El segundo valor de la cadena no es el origen del navegador.
    expect(sameOriginRequest("https://proxy.internal", "internal:3000", "ecc.test, proxy.internal")).toBe(false);
  });

  it("una cadena en Host tampoco vale entera", () => {
    expect(sameOriginRequest("https://ecc.test", "ecc.test, evil.example")).toBe(true);
    expect(sameOriginRequest("https://evil.example", "ecc.test, evil.example")).toBe(false);
  });

  it("X-Forwarded-Host manda sobre Host (regla exacta de Next)", () => {
    expect(sameOriginRequest("https://ecc.test", "ecc.test", "otro.example")).toBe(false);
    expect(sameOriginRequest("https://otro.example", "ecc.test", "otro.example")).toBe(true);
    // Vacío o solo espacios: no cuenta como cabecera y se cae a Host.
    expect(sameOriginRequest("https://ecc.test", "ecc.test", " ")).toBe(true);
  });

  it("sin Origin, sin host o con un Origin ilegible, no", () => {
    expect(sameOriginRequest(null, "ecc.test")).toBe(false);
    expect(sameOriginRequest("https://ecc.test", null, null)).toBe(false);
    expect(sameOriginRequest("https://ecc.test", "", "")).toBe(false);
    expect(sameOriginRequest("no es una url", "ecc.test")).toBe(false);
    expect(sameOriginRequest("null", "ecc.test")).toBe(false);
  });
});

describe("assertSameOrigin", () => {
  const digest = async () => {
    try {
      await assertSameOrigin();
    } catch (e) {
      return String((e as { digest?: string }).digest ?? e);
    }
    return "ok";
  };
  beforeEach(() => {
    hdrs = {};
  });

  it("acepta con Host o con X-Forwarded-Host encadenado y rechaza el resto con la 404", async () => {
    hdrs = { origin: "https://ecc.test", host: "ecc.test" };
    expect(await digest()).toBe("ok");
    hdrs = { origin: "https://ecc.test", host: "internal:3000", "x-forwarded-host": "ecc.test, proxy.internal" };
    expect(await digest()).toBe("ok");
    // Como Next: si hay X-Forwarded-Host, manda él y Host no se mira (un proxy que lo añade con otro valor no abre el origen).
    hdrs = { origin: "https://ecc.test", host: "ecc.test", "x-forwarded-host": "otro.example" };
    expect((await digest()).startsWith("NEXT_HTTP_ERROR_FALLBACK;404")).toBe(true);
    hdrs = { origin: "https://evil.example", host: "ecc.test", "x-forwarded-host": "ecc.test, evil.example" };
    expect((await digest()).startsWith("NEXT_HTTP_ERROR_FALLBACK;404")).toBe(true);
    hdrs = { host: "ecc.test" };
    expect((await digest()).startsWith("NEXT_HTTP_ERROR_FALLBACK;404")).toBe(true);
  });
});
