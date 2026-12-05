/**
 * Cobertura de la guarda de /admin (U8, auditoría F1 de U3): TODO punto de entrada del panel llama a requireAdmin().
 *  - Estática: recorre src/app/admin y comprueba que cada página, route handler, acción de servidor y layout lo hace, y que
 *    en cada acción lo primero es la comprobación de origen y lo segundo requireAdmin(), antes de cualquier otra llamada.
 *    Así una página, acción o handler NUEVO sin guarda rompe esta prueba.
 *  - Dinámica: cada página del panel, con una sesión que no es de administrador con segundo factor, falla con la 404 o con la
 *    redirección al desafío y no toca el cliente de servicio.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_OK, DENIED, harness, type Harness } from "./helpers/admin-session";

vi.mock("server-only", () => ({}));
let h: Harness;
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: () => h.createSessionClient(), createServiceClient: () => h.createServiceClient() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));

const ROOT = path.resolve(import.meta.dirname, "../../src/app/admin");
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const files = walk(ROOT).map((f) => path.relative(ROOT, f).replace(/\\/g, "/"));
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const isPanel = (rel: string) => rel.startsWith("(panel)/");

const pages = files.filter((f) => /(^|\/)page\.tsx$/.test(f));
const routes = files.filter((f) => /(^|\/)route\.ts$/.test(f));
const actionFiles = files.filter((f) => /\.tsx?$/.test(f) && /^\s*["']use server["']/.test(read(f)));

describe("estructura de /admin", () => {
  it("encuentra lo esperado (control positivo del recorrido)", () => {
    expect(pages.length).toBeGreaterThanOrEqual(14);
    expect(routes).toContain("(panel)/usuarios/export/route.ts");
    expect(actionFiles).toEqual(expect.arrayContaining(["(panel)/actions.ts", "(panel)/expedientes/actions.ts", "(panel)/encargos/actions.ts"]));
  });

  it("páginas, handlers y acciones viven solo bajo (panel), cuyo layout está guardado; fuera solo hay layout, 404 y estilos", () => {
    for (const f of [...pages, ...routes, ...actionFiles]) expect(isPanel(f), f).toBe(true);
    expect(files.filter((f) => !isPanel(f)).sort()).toEqual(["admin.css", "layout.tsx", "not-found.tsx"]);
  });

  it("el layout del panel llama a requireAdmin()", () => {
    expect(read("(panel)/layout.tsx")).toMatch(/await requireAdmin\(\)/);
  });

  it("no hay ningún otro archivo de código que defina handlers, acciones o páginas fuera de lo recorrido", () => {
    const code = files.filter((f) => /\.tsx?$/.test(f));
    for (const f of code) {
      if (pages.includes(f) || routes.includes(f) || actionFiles.includes(f) || f === "layout.tsx" || f === "(panel)/layout.tsx" || f === "not-found.tsx") continue;
      throw new Error(`archivo sin clasificar en /admin: ${f}`);
    }
  });
});

describe("cada página llama a requireAdmin() y no pone título propio sin guarda", () => {
  for (const f of pages) {
    it(f, () => {
      const src = read(f);
      expect(src, "requireAdmin()").toMatch(/await requireAdmin\(\)/);
      // Los metadatos de una página no pueden ser estáticos: viajarían en la 404 de quien no es admin.
      expect(src, "metadata estática").not.toMatch(/export const metadata\b/);
      expect(src, "generateMetadata con adminMetadata").toMatch(/export const generateMetadata = adminMetadata\(/);
    });
  }
});

describe("cada route handler llama a requireAdmin() como primera operación", () => {
  for (const f of routes) {
    it(f, () => {
      const src = read(f);
      const handlers = [...src.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b[^{]*\{([\s\S]*?)\n\}/g)];
      expect(handlers.length).toBeGreaterThan(0);
      for (const [, verb, body] of handlers) {
        const firstAwait = body.match(/await\s+([A-Za-z_.]+)\(/);
        expect(firstAwait?.[1], `${verb}: lo primero que se espera es requireAdmin()`).toBe("requireAdmin");
      }
    });
  }
});

describe("cada acción de servidor: origen propio, requireAdmin() y solo después el resto", () => {
  for (const f of actionFiles) {
    const src = read(f);
    const exported = [...src.matchAll(/export async function (\w+)\s*\([^)]*\)[^{]*\{([\s\S]*?)\n\}/g)];
    it(`${f}: solo exporta funciones asíncronas y las encuentra`, () => {
      const names = [...src.matchAll(/^export\s+(?!async function)(.+)$/gm)];
      expect(names.map((m) => m[0]), "un archivo 'use server' solo puede exportar funciones asíncronas").toEqual([]);
      expect(exported.length).toBeGreaterThan(0);
      expect(exported.length).toBe([...src.matchAll(/^export async function/gm)].length);
    });
    for (const [, name, body] of exported) {
      it(`${f} → ${name}`, () => {
        const awaits = [...body.matchAll(/await\s+([A-Za-z_.]+)\(/g)].map((m) => m[1]);
        expect(awaits[0], "primero la comprobación de origen").toBe("assertSameOrigin");
        expect(awaits[1], "después requireAdmin()").toBe("requireAdmin");
        // Nada que dependa de la persona o escriba puede ir antes: el resto de llamadas están después en el texto.
        expect(body.indexOf("requireAdmin()")).toBeLessThan(body.search(/\b(replyToCase|setCaseStatus|assignCase|markMessageEmailed|updateAdvisoryRequest|updateStatus|listLeads|updateNotification|logAdmin)\(/));
      });
    }
  }
});

describe("cada página del panel rechaza a quien no es admin con segundo factor y no toca el servicio", () => {
  const ID = "11111111-1111-4111-8111-111111111111";
  const props = { params: Promise.resolve({ id: ID, ref: "ECC-20261128-AAAAAA" }), searchParams: Promise.resolve({}) };
  const digestOf = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      return String((e as { digest?: string }).digest ?? e);
    }
    return "ok";
  };
  const loaders = import.meta.glob("../../src/app/admin/**/page.tsx");
  const loaderOf = (rel: string) => loaders[`../../src/app/admin/${rel}`];

  // Importar las páginas (catálogo de contenido, reglas…) tarda; se hace una vez, fuera del tiempo de cada prueba.
  beforeAll(async () => {
    await Promise.all(Object.values(loaders).map((load) => load()));
  }, 120_000);

  beforeEach(() => {
    h = harness(ADMIN_OK);
  });

  it("el recorrido de módulos coincide con el del disco", () => {
    expect(Object.keys(loaders).length).toBe(pages.length);
  });

  for (const rel of pages) {
    describe(rel, () => {
      for (const s of DENIED) {
        it(s.name, async () => {
          h = harness(s);
          const mod = (await loaderOf(rel)()) as { default: (p: typeof props) => Promise<unknown> };
          const d = await digestOf(mod.default(props));
          expect(d, d).not.toBe("ok");
          expect(d.startsWith("NEXT_HTTP_ERROR_FALLBACK;404") || d.startsWith("NEXT_REDIRECT"), d).toBe(true);
          expect(h.serviceTouched()).toBe(false);
        });
      }
    });
  }
});
