/**
 * Cobertura de la guarda de /admin (U8, auditoría F1 de U3): TODO punto de entrada del panel llama a requireAdmin().
 *  - Estática: recorre src/app/admin (todas las extensiones de código) y comprueba que cada página, route handler, acción de
 *    servidor y layout lo hace; que en cada acción lo primero es la comprobación de origen y lo segundo requireAdmin(); que
 *    ninguna acción es «use server» en línea; que una ruta solo exporta verbos HTTP asíncronos (nada de `export const POST =`
 *    ni reexportaciones); y que en todo src ningún módulo «use server» ajeno al panel llega a @/server/admin ni al cliente de
 *    servicio. Así una página, acción o handler NUEVO sin guarda rompe esta prueba.
 *  - Dinámica: cada página del panel, con una sesión que no es de administrador con segundo factor, falla con la 404 o con la
 *    redirección al desafío y no toca el cliente de servicio. (Acciones y handlers: admin-guard.test.ts, que deriva sus puntos
 *    de entrada de las exportaciones reales.)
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
const SRC = path.resolve(import.meta.dirname, "../../src");
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/;
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const files = walk(ROOT).map((f) => path.relative(ROOT, f).replace(/\\/g, "/"));
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const isPanel = (rel: string) => rel.startsWith("(panel)/");

/** «use server» en cualquier parte del archivo (también dentro de una función: acción en línea). */
const USE_SERVER = /["']use server["']/;
/** Directiva de módulo: primera sentencia del archivo (se admiten comentarios delante). */
const MODULE_DIRECTIVE = /^\s*(?:(?:\/\*[\s\S]*?\*\/|\/\/[^\n]*)\s*)*["']use server["']/;
const HTTP_VERBS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
/** Única configuración de segmento que puede exportar una ruta. */
const ROUTE_CONFIG = ["runtime", "dynamic", "revalidate", "fetchCache", "maxDuration", "preferredRegion", "dynamicParams"];

type Exported = { kind: "async-function" | "function" | "binding" | "other"; name: string; body: string };
/** Exportaciones de nivel de módulo (en columna 0) de un archivo, con el texto de las funciones (firma y cuerpo). */
function exportsOf(src: string): Exported[] {
  const out: Exported[] = [];
  for (const m of src.matchAll(/^export\b[^\n]*/gm)) {
    const head = m[0];
    const body = src.slice(m.index).split(/\n\}/)[0];
    let r: RegExpMatchArray | null;
    if ((r = head.match(/^export\s+async\s+function\s*\*?\s*(\w+)/))) out.push({ kind: "async-function", name: r[1], body });
    else if ((r = head.match(/^export\s+function\s*\*?\s*(\w+)/))) out.push({ kind: "function", name: r[1], body });
    else if ((r = head.match(/^export\s+(?:const|let|var)\s+(\w+)/))) out.push({ kind: "binding", name: r[1], body });
    else if (/^export\s+(type|interface)\b/.test(head)) continue;
    else out.push({ kind: "other", name: head.trim(), body });
  }
  return out;
}
const firstAwait = (body: string) => body.match(/await\s+([A-Za-z_.]+)\(/)?.[1];

const code = files.filter((f) => CODE.test(f));
const pages = code.filter((f) => /(^|\/)page\.[a-z]+$/.test(f));
const routes = code.filter((f) => /(^|\/)route\.[a-z]+$/.test(f));
const actionFiles = code.filter((f) => MODULE_DIRECTIVE.test(read(f)));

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
    for (const f of code) {
      if (pages.includes(f) || routes.includes(f) || actionFiles.includes(f) || f === "layout.tsx" || f === "(panel)/layout.tsx" || f === "not-found.tsx") continue;
      throw new Error(`archivo sin clasificar en /admin: ${f}`);
    }
  });

  it("el layout raíz es neutro (mismo html y body que la 404 fija) y lo propio del panel vive tras la guarda", () => {
    const noComments = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const root = noComments(read("layout.tsx"));
    const nf = noComments(readFileSync(path.resolve(SRC, "app/(nf)/layout.tsx"), "utf8"));
    const shell = (s: string) => ({ html: s.match(/<html[^>]*>/)?.[0], body: s.match(/<body[^>]*>/)?.[0] });
    expect(shell(root)).toEqual(shell(nf));
    expect(root, "tipografías, CSS o tema del panel en la raíz distinguirían la 404 de un no-admin").not.toMatch(/next\/font|admin\.css|\badm\b/);
    const panel = read("(panel)/layout.tsx");
    expect(panel).toMatch(/import "\.\.\/admin\.css"/);
    expect(panel).toMatch(/className=\{`adm /);
    expect(panel.indexOf("await requireAdmin()")).toBeLessThan(panel.indexOf("className={`adm "));
  });

  it("ninguna acción es «use server» en línea (dentro de una página, un componente o una función): solo directiva de módulo", () => {
    const inline = code.filter((f) => USE_SERVER.test(read(f)) && !MODULE_DIRECTIVE.test(read(f)));
    expect(inline, "una acción en línea no pasa por el recorrido de acciones: muévela a un actions.ts de (panel)").toEqual([]);
  });
});

describe("«use server» en todo src: solo (panel) del admin importa @/server/admin o el cliente de servicio", () => {
  const all = walk(SRC).filter((f) => CODE.test(f));
  const servers = all.filter((f) => USE_SERVER.test(readFileSync(f, "utf8")));
  const rel = (f: string) => path.relative(SRC, f).replace(/\\/g, "/");
  const PRIVILEGED = /@\/server\/admin|\/server\/admin\/|createServiceClient|service-db/;

  it("control positivo: encuentra las acciones del panel y las de la plataforma", () => {
    expect(servers.map(rel)).toEqual(expect.arrayContaining(["app/admin/(panel)/actions.ts", "app/(plataforma)/actions.ts"]));
  });

  it("ningún módulo «use server» fuera de app/admin/(panel) llega a código de administración ni al cliente de servicio", () => {
    const offenders = servers.filter((f) => PRIVILEGED.test(readFileSync(f, "utf8")) && !rel(f).startsWith("app/admin/(panel)/")).map(rel);
    expect(offenders, "una acción pública con privilegios de administrador se invoca por POST sin pasar por la guarda del panel").toEqual([]);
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

describe("cada route handler: solo configuración de segmento y verbos HTTP asíncronos que esperan requireAdmin() primero", () => {
  for (const f of routes) {
    it(f, () => {
      const ex = exportsOf(read(f));
      const handlers = ex.filter((e) => e.kind === "async-function" && HTTP_VERBS.includes(e.name));
      expect(handlers.length, "al menos un handler").toBeGreaterThan(0);
      for (const e of ex) {
        if (e.kind === "binding") expect(ROUTE_CONFIG, `«export const ${e.name}»: un handler no puede ser una constante (ni una reexportación) sin guarda`).toContain(e.name);
        else if (e.kind === "async-function") expect(HTTP_VERBS, `${e.name}: una función exportada de una ruta ha de ser un verbo HTTP`).toContain(e.name);
        else throw new Error(`${f}: exportación no permitida en una ruta (${e.kind}): ${e.name}`);
      }
      for (const handler of handlers) expect(firstAwait(handler.body), `${handler.name}: lo primero que se espera es requireAdmin()`).toBe("requireAdmin");
    });
  }
});

describe("cada acción de servidor: origen propio, requireAdmin() y solo después el resto", () => {
  for (const f of actionFiles) {
    const ex = exportsOf(read(f));
    it(`${f}: solo exporta funciones asíncronas y las encuentra`, () => {
      expect(ex.filter((e) => e.kind !== "async-function").map((e) => `${e.kind}: ${e.name}`), "un archivo 'use server' solo puede exportar funciones asíncronas").toEqual([]);
      expect(ex.length).toBeGreaterThan(0);
    });
    for (const { name, body } of ex.filter((e) => e.kind === "async-function")) {
      it(`${f} → ${name}`, () => {
        const awaits = [...body.matchAll(/await\s+([A-Za-z_.]+)\(/g)].map((m) => m[1]);
        expect(awaits[0], "primero la comprobación de origen").toBe("assertSameOrigin");
        expect(awaits[1], "después requireAdmin()").toBe("requireAdmin");
        // Nada que dependa de la persona o escriba puede ir antes: el resto de llamadas están después en el texto.
        const work = body.search(/\b(replyToCase|setCaseStatus|assignCase|markMessageEmailed|updateAdvisoryRequest|updateStatus|listLeads|getLead|updateNotification|logAdmin)\(/);
        if (work >= 0) expect(body.indexOf("requireAdmin()")).toBeLessThan(work);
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
  const loaders = import.meta.glob("../../src/app/admin/**/page.{ts,tsx,js,jsx,mjs}");
  const loaderOf = (rel: string) => loaders[`../../src/app/admin/${rel}`];

  // Importar las páginas (catálogo de contenido, reglas…) tarda; se hace una vez, fuera del tiempo de cada prueba.
  beforeAll(async () => {
    await Promise.all(Object.values(loaders).map((load) => load()));
  }, 120_000);

  beforeEach(() => {
    h = harness(ADMIN_OK);
  });

  it("el recorrido de módulos coincide con el del disco", () => {
    expect(Object.keys(loaders).sort()).toEqual(pages.map((p) => `../../src/app/admin/${p}`).sort());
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
