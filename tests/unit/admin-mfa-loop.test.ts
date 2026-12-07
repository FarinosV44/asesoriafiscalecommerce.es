/**
 * Bucle del segundo factor hacia /admin (U8, revisión): un administrador con sesión aal2 pero con el último TOTP de más de
 * 12 h (o sin marca de tiempo) es enviado por requireAdmin() a /acceso/mfa/?next=/admin/. Esa pantalla NO puede devolverlo
 * a /admin/ por ser aal2 (bucle infinito): tiene que enseñar el desafío; y tras verificar de nuevo, el amr nuevo deja entrar.
 * Se encadenan los dos saltos con las dos piezas reales (guarda y página).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BOUND_FACTOR, harness, type Harness } from "./helpers/admin-session";

// Pruebas que recorren todo src o importan módulos en frío: con la suite completa en paralelo superaban los 5 s por defecto (R2-4).
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

vi.mock("server-only", () => ({}));
let h: Harness;
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: () => h.createSessionClient(), createServiceClient: () => h.createServiceClient() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "ecc.test", "accept-language": "es" }),
  cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }),
}));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));

const HOUR = 3600;
const staff = { role: "admin", active: true, totp_factor_id: BOUND_FACTOR };

const outcome = async (p: Promise<unknown>): Promise<{ kind: "ok"; value: unknown } | { kind: "throw"; digest: string }> => {
  try {
    return { kind: "ok", value: await p };
  } catch (e) {
    return { kind: "throw", digest: String((e as { digest?: string }).digest ?? e) };
  }
};
const redirectTarget = (d: string) => decodeURIComponent(d.split(";")[2] ?? "");

async function hops(next: string) {
  const { requireAdmin } = await import("@/server/admin/guard");
  const mfaPage = (await import("@/app/(plataforma)/(acceso)/acceso/mfa/page")).default;
  return { hop1: await outcome(requireAdmin()), hop2: await outcome(mfaPage({ searchParams: Promise.resolve({ next }) })) };
}

beforeEach(() => vi.resetModules());

describe("administrador aal2 con el segundo factor caducado: sin bucle", () => {
  for (const [label, totpAgeS] of [["TOTP de hace 13 h", 13 * HOUR], ["amr sin marca de tiempo del TOTP", null]] as const) {
    it(label, async () => {
      h = harness({ name: label, staff, aal: "aal2", totpAgeS });
      const { hop1, hop2 } = await hops("/admin/");
      expect(hop1.kind === "throw" && redirectTarget(hop1.digest)).toBe("/acceso/mfa/?next=/admin/");
      // La pantalla del desafío se pinta (no redirige a /admin/).
      expect(hop2.kind, JSON.stringify(hop2)).toBe("ok");
    });

    it(`${label}: tras verificar otra vez (amr nuevo) la guarda deja entrar y la pantalla redirige al destino`, async () => {
      h = harness({ name: "reverificado", staff, aal: "aal2", totpAgeS: 30 });
      const { hop1, hop2 } = await hops("/admin/");
      expect(hop1.kind).toBe("ok");
      expect(hop2.kind === "throw" && redirectTarget(hop2.digest)).toBe("/admin/");
    });
  }

  it("fuera de /admin, aal2 sigue yendo directo al destino (sin exigir TOTP reciente)", async () => {
    h = harness({ name: "cliente aal2 con TOTP viejo", staff: null, aal: "aal2", totpAgeS: 20 * HOUR });
    const { hop2 } = await hops("/app/");
    expect(hop2.kind === "throw" && redirectTarget(hop2.digest)).toBe("/app/");
  });

  it("admin aal2 con TOTP verificado pero sin vincular (producción 07/12/2026): sin bucle; sin contraseña de emergencia, a /app/", async () => {
    vi.stubEnv("ADMIN_BACKUP_PASSWORD", "");
    h = harness({ name: "sin vincular", staff: { ...staff, totp_factor_id: null }, aal: "aal2", totpAgeS: 30 });
    const { hop1, hop2 } = await hops("/admin/");
    expect(hop1.kind === "throw" && redirectTarget(hop1.digest)).toBe("/acceso/mfa/?next=/admin/");
    expect(hop2.kind === "throw" && redirectTarget(hop2.digest)).toBe("/app/");
    vi.unstubAllEnvs();
  });

  it("admin aal2 con TOTP sin vincular y contraseña de emergencia configurada: se pinta la pantalla (no vuelve a /admin/)", async () => {
    vi.stubEnv("ADMIN_BACKUP_PASSWORD", "contraseña-de-emergencia-de-prueba-larga");
    vi.stubEnv("ADMIN_BACKUP_HMAC_KEY", "k".repeat(40));
    h = harness({ name: "sin vincular", staff: { ...staff, totp_factor_id: null }, aal: "aal2", totpAgeS: 30 });
    const { hop2 } = await hops("/admin/");
    expect(hop2.kind, JSON.stringify(hop2)).toBe("ok");
    vi.unstubAllEnvs();
  });

  it("una sesión aal1 con factor ve el desafío hacia /admin/", async () => {
    h = harness({ name: "aal1", staff, aal: "aal1", totpAgeS: null });
    const { hop2 } = await hops("/admin/");
    expect(hop2.kind).toBe("ok");
  });

  it("el desafío ofrece cerrar la sesión (un administrador bloqueado no queda atrapado)", async () => {
    h = harness({ name: "TOTP 13 h", staff, aal: "aal2", totpAgeS: 13 * HOUR });
    const { hop2 } = await hops("/admin/");
    expect(hop2.kind).toBe("ok");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const html = renderToStaticMarkup((hop2 as { value: { props: { footer: never } } }).value.props.footer);
    expect(html).toMatch(/<form[^>]*>[\s\S]*Cerrar sesión|Sign out/);
  });
});
