/**
 * LEGAL-2 (auditoría, menor): la acción de /aceptar-condiciones/ comprueba el origen de la petición ANTES de leer la sesión o
 * escribir nada, como las acciones del panel (assertSameOrigin, regla exacta de Next). Una petición de otro origen recibe la 404.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { root } from "./helpers/pglite";

const h = vi.hoisted(() => ({
  headers: {} as Record<string, string>,
  session: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(h.headers), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw Object.assign(new Error("NEXT_NOT_FOUND"), { notFound: true });
  },
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));
vi.mock("@/lib/platform-i18n", () => ({ platformLang: async () => "en" }));
vi.mock("@/server/email/account-emails", () => ({ queueWelcomeEmail: () => undefined }));
vi.mock("@/server/session", () => ({
  requireSessionUser: h.session,
  readLegalProfile: async () => null,
}));

const { acceptTerms } = await import("@/app/(plataforma)/(acceso)/aceptar-condiciones/actions");

const form = () => {
  const f = new FormData();
  f.set("terms", "1");
  f.set("business", "1");
  f.set("privacy", "1");
  return f;
};

beforeEach(() => {
  h.session.mockReset();
  h.rpc.mockReset();
  h.session.mockResolvedValue({ supabase: { rpc: h.rpc }, user: { id: "u1", email: "a@example.test" } });
  h.rpc.mockResolvedValue({ data: true, error: null });
});

describe("acceptTerms: comprobación de origen", () => {
  it.each([
    [{ host: "ecc.test", origin: "https://evil.example" }],
    [{ host: "ecc.test" }], // sin Origin
    [{ host: "ecc.test", "x-forwarded-host": "otro.example", origin: "https://ecc.test" }],
  ])("%j: 404 sin leer la sesión ni llamar a la base de datos", async (hdrs) => {
    h.headers = hdrs;
    await expect(acceptTerms({ error: null }, form())).rejects.toMatchObject({ notFound: true });
    expect(h.session).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("del propio sitio: sigue (sesión con allowPendingTerms, RPC de aceptación y redirección)", async () => {
    h.headers = { host: "ecc.test", origin: "https://ecc.test" };
    await expect(acceptTerms({ error: null }, form())).rejects.toMatchObject({ to: "/app/" });
    expect(h.session).toHaveBeenCalledWith("/aceptar-condiciones/", { allowPendingTerms: true });
    expect(h.rpc).toHaveBeenCalledWith("accept_terms", expect.objectContaining({ p_business: true }));
  });

  it("en el código, assertSameOrigin es lo primero que se espera en la acción", () => {
    const src = fs.readFileSync(path.join(root, "src/app/(plataforma)/(acceso)/aceptar-condiciones/actions.ts"), "utf8");
    const body = src.slice(src.indexOf("export async function acceptTerms"));
    expect(body.match(/await (\w+)\(/)?.[1]).toBe("assertSameOrigin");
  });
});
