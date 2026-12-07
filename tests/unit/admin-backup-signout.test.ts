/**
 * Cerrar sesión borra también la cookie del paso del segundo factor del backoffice (D-085), con la misma ruta (/admin) con la que se fijó.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BACKUP_COOKIE } from "@/server/admin/backup";
import { SECOND_STEP_COOKIE } from "@/lib/auth/second-step-cookie";

const del = vi.fn();
const signOutSupabase = vi.fn(async () => ({}));
const redirect = vi.fn((to: string) => {
  throw new Error(`NEXT_REDIRECT:${to}`);
});

vi.mock("next/headers", () => ({ cookies: async () => ({ delete: del, set: () => {} }) }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: async () => ({ auth: { signOut: signOutSupabase } }) }));

beforeEach(() => {
  del.mockClear();
  signOutSupabase.mockClear();
});

describe("signOut", () => {
  it("cierra la sesión, borra la cookie de /admin y vuelve a /acceso/", async () => {
    const { signOut } = await import("@/app/(plataforma)/actions");
    await expect(signOut()).rejects.toThrow("NEXT_REDIRECT:/acceso/");
    expect(signOutSupabase).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith({ name: BACKUP_COOKIE, path: "/admin" });
    expect(SECOND_STEP_COOKIE).toBe(BACKUP_COOKIE); // la acción de cerrar sesión borra la MISMA cookie que fija la contraseña de emergencia
  });
});
