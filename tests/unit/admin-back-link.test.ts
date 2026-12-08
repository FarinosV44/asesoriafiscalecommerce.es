/**
 * «Volver al superadmin» del área privada (D-094). Solo lo ve un administrador verificado, se decide en el SERVIDOR y a
 * cualquier otra persona no se le entrega ni el enlace ni la palabra «superadmin» ni «/admin» (D-084: nadie debe poder saber
 * que el panel existe). Con una sesión de Supabase simulada, la misma que usa la prueba de la guarda de /admin.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ADMIN_OK, DENIED, harness, type Harness } from "./helpers/admin-session";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

vi.mock("server-only", () => ({}));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T extends (...a: never[]) => unknown>(fn: T) => fn }));

let h: Harness;
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: () => h.createSessionClient(), createServiceClient: () => h.createServiceClient() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }) }));

const { AdminBackLink } = await import("@/components/app/AdminBackLink");
const { isAdminViewer } = await import("@/server/admin/viewer");

/**
 * Admin verificado al que solo le falta el segundo factor reciente (mfa-required): ve el enlace (el panel lo lleva al desafío).
 * Los de factor sin vincular, con uno de más o sin ninguno (mfa-bootstrap) NO lo ven: sin enlace, se entra por /admin/.
 */
const ONLY_MFA_PENDING = new Set([
  "administrador con sesión aal1 (sin segundo factor)",
  "administrador aal2 con el TOTP de hace 13 horas",
  "administrador aal2 sin marca de tiempo del TOTP",
]);

const root = path.resolve(import.meta.dirname, "../..");
const render = async (lang: "es" | "en" = "es") => renderToStaticMarkup(await AdminBackLink({ lang }));

/** Una sesión que cuenta las llamadas a getClaims y a la tabla de staff (lo que un cliente corriente no debe provocar). */
const counted = (s: Parameters<typeof harness>[0], staffError = false) => {
  const inner = harness(s);
  let calls = 0;
  const create = async () => {
    const sess = (await inner.createSessionClient()) as { auth: { getUser: () => Promise<unknown>; getClaims: () => Promise<unknown> }; from: (t: string) => unknown };
    return {
      auth: { getUser: sess.auth.getUser, getClaims: async () => (calls++, sess.auth.getClaims()) },
      from: (t: string) => {
        calls++;
        return staffError ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { code: "42P01" } }) }) }) } : sess.from(t);
      },
    };
  };
  return { harness: { ...inner, createSessionClient: create } as Harness, calls: () => calls };
};

beforeEach(() => {
  h = harness(ADMIN_OK);
  delete process.env.ADMIN_EMAILS;
});
afterEach(() => {
  delete process.env.ADMIN_EMAILS;
  vi.restoreAllMocks();
});

describe("isAdminViewer: nunca redirige, nunca lanza y no toca el cliente de servicio", () => {
  it("un administrador verificado, sí", async () => {
    await expect(isAdminViewer()).resolves.toBe(true);
    expect(h.serviceTouched()).toBe(false);
  });
  it.each(DENIED.map((s) => [s.name, s] as const))("%s", async (name, scenario) => {
    h = harness(scenario);
    await expect(isAdminViewer()).resolves.toBe(ONLY_MFA_PENDING.has(name));
    expect(h.serviceTouched()).toBe(false);
  });
  it("el correo sin confirmar corta antes de getClaims y de la tabla de staff", async () => {
    const c = counted({ name: "x", staff: { role: "admin", active: true, totp_factor_id: null }, emailConfirmed: false });
    h = c.harness;
    await expect(isAdminViewer()).resolves.toBe(false);
    expect(c.calls()).toBe(0);
  });
  it("con ADMIN_EMAILS definida, un correo que no está corta antes de getClaims y de staff; uno que está sigue su camino", async () => {
    process.env.ADMIN_EMAILS = "otra@example.org";
    const out = counted(ADMIN_OK);
    h = out.harness;
    await expect(isAdminViewer()).resolves.toBe(false);
    expect(out.calls()).toBe(0);
    process.env.ADMIN_EMAILS = "Admin@Example.test, otra@example.org";
    const inn = counted(ADMIN_OK);
    h = inn.harness;
    await expect(isAdminViewer()).resolves.toBe(true);
    expect(inn.calls()).toBeGreaterThan(0);
  });
  it("un fallo al leer staff se deniega sin registrar nada (se pasa por cada página del área privada)", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    h = counted(ADMIN_OK, true).harness;
    await expect(isAdminViewer()).resolves.toBe(false);
    expect(spy).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
  it("si la lectura de la sesión falla, responde que no", async () => {
    h = { ...harness(ADMIN_OK), createSessionClient: async () => Promise.reject(new Error("caída")) };
    await expect(isAdminViewer()).resolves.toBe(false);
  });
});

describe("AdminBackLink: lo que recibe cada visitante", () => {
  it("a un cliente no se le entrega nada: ni el enlace, ni «/admin», ni «superadmin»", async () => {
    for (const s of DENIED.filter((d) => !ONLY_MFA_PENDING.has(d.name))) {
      h = harness(s);
      const html = await render();
      expect(html, s.name).toBe("");
      expect(html, s.name).not.toMatch(/\/admin|superadmin/i);
    }
  });
  it("a un administrador verificado se le ofrece la vuelta al panel", async () => {
    const html = await render();
    expect(html).toContain('href="/admin/"');
    expect(html).toContain("Volver al superadmin");
  });
  it("el texto sigue el idioma de la plataforma", async () => {
    const en = await render("en");
    expect(en).toContain("Back to superadmin");
    expect(en).not.toContain("Volver");
  });
  it("a un administrador con el segundo factor pendiente también (el panel lo lleva al desafío)", async () => {
    h = harness(DENIED.find((s) => s.name === "administrador con sesión aal1 (sin segundo factor)")!);
    expect(await render()).toContain('href="/admin/"');
  });
  it("un administrador con el factor sin vincular (mfa-bootstrap) no ve el enlace", async () => {
    h = harness(DENIED.find((s) => s.name === "administrador sin ningún factor")!);
    expect(await render()).toBe("");
  });
});

describe("el enlace nunca viaja en un paquete de cliente", () => {
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const src = (f: string) => readFileSync(f, "utf8");

  it("AdminBackLink es un componente de servidor y el área privada lo monta en la barra lateral y en el menú móvil", () => {
    const back = src(path.join(root, "src/components/app/AdminBackLink.tsx"));
    expect(back).not.toMatch(/["']use client["']/);
    expect(back).toMatch(/^import "server-only";/m);
    const layout = src(path.join(root, "src/app/(plataforma)/app/(shell)/layout.tsx"));
    expect(layout).toContain('import { AdminBackLink } from "@/components/app/AdminBackLink"');
    expect(layout.match(/<AdminBackLink\b/g)).toHaveLength(2);
    expect(layout).not.toMatch(/superadmin/i);
  });
  it("ningún componente de cliente de la web, la plataforma o los componentes compartidos nombra «superadmin»", () => {
    const files = walk(path.join(root, "src")).filter((f) => /\.(tsx?|jsx?)$/.test(f) && !/[\\/](admin)[\\/]/.test(f.slice(root.length)));
    const clients = files.filter((f) => /^\s*["']use client["']/m.test(src(f).slice(0, 400)));
    expect(clients.length).toBeGreaterThan(10);
    for (const f of clients) expect(src(f), path.relative(root, f)).not.toMatch(/superadmin/i);
  });
  it("isAdminViewer no redirige, no lanza notFound(), no registra ni crea el cliente de servicio", () => {
    const code = src(path.join(root, "src/server/admin/viewer.ts")).replace(/\/\*[\s\S]*?\*\//g, "");
    expect(code).toContain("catch");
    expect(code).not.toMatch(/\bredirect\(|\bnotFound\(|console\.|createServiceClient|server-only/);
  });
});
