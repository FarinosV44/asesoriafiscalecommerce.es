/**
 * La acción del acceso del equipo (D-084) comprueba el origen ANTES de tocar la sesión o los límites: una petición de otro origen
 * recibe la 404 de cualquier ruta y el cableado real no se ejecuta.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

let origin: string | null = "https://ecc.test";
const run = vi.fn(async (_input: unknown) => false);
vi.mock("next/headers", () => ({ headers: async () => new Headers({ ...(origin ? { origin } : {}), host: "ecc.test" }) }));
vi.mock("@/server/auth/team-signin-live", () => ({ runTeamSignIn: (input: unknown) => run(input) }));

const { teamSignIn } = await import("@/app/(plataforma)/(acceso)/acceso/equipo/actions");

const digestOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return String((e as { digest?: string }).digest ?? e);
  }
  return "ok";
};

describe("teamSignIn: origen de la petición", () => {
  beforeEach(() => {
    origin = "https://ecc.test";
    run.mockClear();
    run.mockResolvedValue(false);
  });

  it("otro origen: 404 y no se ejecuta el acceso", async () => {
    origin = "https://evil.test";
    expect(await digestOf(teamSignIn({ email: "a@b.cd", password: "x", code: "123456" }))).toMatch(/^NEXT_HTTP_ERROR_FALLBACK;404/);
    expect(run).not.toHaveBeenCalled();
  });

  it("sin cabecera Origin: 404 y no se ejecuta el acceso", async () => {
    origin = null;
    expect(await digestOf(teamSignIn({}))).toMatch(/^NEXT_HTTP_ERROR_FALLBACK;404/);
    expect(run).not.toHaveBeenCalled();
  });

  it("mismo origen y fallo: `{ ok: false }`", async () => {
    expect(await teamSignIn({ email: "a@b.cd", password: "x", code: "123456" })).toEqual({ ok: false });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("mismo origen y éxito: redirección fija a /admin/", async () => {
    run.mockResolvedValue(true);
    const d = await digestOf(teamSignIn({ email: "a@b.cd", password: "x", code: "123456" }));
    expect(d).toMatch(/^NEXT_REDIRECT;/);
    expect(d).toContain("/admin/");
  });
});
