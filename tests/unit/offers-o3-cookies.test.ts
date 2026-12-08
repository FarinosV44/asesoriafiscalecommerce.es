/**
 * L2 de la revisión de seguridad de O3: la cookie de la oferta (las dos variantes, `__Host-ecc_offer` y `ecc_offer`) se borra al cerrar la
 * sesión de la plataforma, y la página la borra (acción del navegador) cuando enseña un estado final o la vuelta de un pago (`pago=ok`).
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OFFER_COOKIE, OFFER_COOKIE_HOST } from "@/server/offers/links";

const set = vi.fn();
const del = vi.fn();
const assertSameOrigin = vi.fn(async () => undefined);
const signOutSupabase = vi.fn(async () => ({}));
const redirect = vi.fn((to: string) => {
  throw new Error(`NEXT_REDIRECT:${to}`);
});

vi.mock("next/headers", () => ({ cookies: async () => ({ delete: del, set, get: () => undefined }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: async () => ({ auth: { signOut: signOutSupabase } }) }));
vi.mock("@/server/request-origin", () => ({ assertSameOrigin }));

beforeEach(() => {
  set.mockClear();
  del.mockClear();
  assertSameOrigin.mockClear();
});

const cleared = () => set.mock.calls.filter((c) => c[1] === "" && (c[2] as { maxAge?: number }).maxAge === 0).map((c) => c[0]);

describe("borrado de la cookie de la oferta", () => {
  it("cerrar la sesión de la plataforma borra las dos variantes", async () => {
    const { signOut } = await import("@/app/(plataforma)/actions");
    await expect(signOut()).rejects.toThrow("NEXT_REDIRECT:/acceso/");
    expect(cleared().sort()).toEqual([OFFER_COOKIE_HOST, OFFER_COOKIE].sort());
  });

  it("la acción de la página comprueba el origen y borra las dos variantes", async () => {
    const { clearOfferCookieAction } = await import("@/app/(plataforma)/(acceso)/oferta/actions");
    await clearOfferCookieAction();
    expect(assertSameOrigin).toHaveBeenCalledTimes(1);
    expect(cleared().sort()).toEqual([OFFER_COOKIE_HOST, OFFER_COOKIE].sort());
  });

  it("la página la borra al enseñar un estado final y la vuelta de un pago", () => {
    const src = readFileSync("src/app/(plataforma)/(acceso)/oferta/continuar/page.tsx", "utf8");
    // Estado final, vuelta de un pago con la oferta ya cerrada o la cookie caducada, y vuelta de un pago con la oferta abierta.
    expect(src.match(/<OfferCookieClear \/>/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  });
});
