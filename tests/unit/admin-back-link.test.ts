/**
 * «Volver al superadmin» del área privada (D-094). Solo lo ve un administrador verificado, se decide en el SERVIDOR y a
 * cualquier otra persona no se le entrega ni el enlace ni la palabra «superadmin» ni «/admin» (D-084: nadie debe poder saber
 * que el panel existe). Con una sesión de Supabase simulada, la misma que usa la prueba de la guarda de /admin.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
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

/** Admin verificado al que solo le falta el segundo factor reciente: ve el enlace (el panel lo lleva al desafío). */
const ONLY_MFA_PENDING = new Set([
  "administrador con sesión aal1 (sin segundo factor)",
  "administrador aal2 con el TOTP de hace 13 horas",
  "administrador aal2 sin marca de tiempo del TOTP",
  "administrador con un segundo factor TOTP inscrito después del rol",
  "administrador cuyo único factor no es el vinculado",
  "administrador con la fila de staff sin factor vinculado",
  "administrador sin ningún factor",
]);

const root = path.resolve(import.meta.dirname, "../..");
const render = async () => renderToStaticMarkup(await AdminBackLink({}));

beforeEach(() => {
  h = harness(ADMIN_OK);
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
  it("a un administrador con el segundo factor pendiente también (el panel lo lleva al desafío)", async () => {
    h = harness(DENIED.find((s) => s.name === "administrador con sesión aal1 (sin segundo factor)")!);
    expect(await render()).toContain('href="/admin/"');
  });
});

describe("el enlace nunca viaja en un paquete de cliente", () => {
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const src = (f: string) => readFileSync(f, "utf8");

  it("AdminBackLink es un componente de servidor y el área privada lo monta en la barra lateral y en el menú móvil", () => {
    expect(src(path.join(root, "src/components/app/AdminBackLink.tsx"))).not.toMatch(/["']use client["']/);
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
