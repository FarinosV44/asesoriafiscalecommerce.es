/**
 * Red de seguridad de la superficie de /admin en TODO src (U8, auditoría F1): no basta con recorrer src/app/admin, porque un
 * punto de entrada sin guarda puede estar fuera de esa carpeta. Cuatro comprobaciones:
 *  (a) toda ruta que se sirva en /admin o debajo (con grupos «(x)» y ranuras «@x» quitados de la URL) vive bajo
 *      src/app/admin/(panel)/, cuyo layout llama a requireAdmin(); fuera de ahí solo la raíz neutra de la 404;
 *  (b) lista cerrada de quién puede importar el cliente de service_role, @/server/admin/*, @/lib/leads/store y @/lib/admin/*;
 *  (c) el conjunto de módulos «use server» de src es una lista revisada, y ninguno vive en src/server/admin;
 *  (d) una página del panel exporta solo default, generateMetadata = adminMetadata(...) y configuración de segmento.
 * Las listas son constantes REVISADAS: añadir un módulo nuevo obliga a editar este archivo, es decir, a que alguien lo revise.
 */
import { describe, expect, it } from "vitest";
import {
  ADMIN_ROOT_FILES,
  CODE,
  PANEL_PREFIX,
  SEGMENT_CONFIG,
  appServesAdmin,
  appUrlSegments,
  hasDynamicSpecifier,
  hasUseServer,
  importSpecifiers,
  importsOf,
  isUnder,
  moduleExports,
  pagesServeAdmin,
  readSrc,
  resolveSpecifier,
  srcFiles,
  stripComments,
  usesServiceClient,
} from "./helpers/admin-coverage-scan";

const all = srcFiles();
const code = all.filter((f) => CODE.test(f));
const inPanel = (f: string) => f.startsWith(PANEL_PREFIX);

// ---------------------------------------------------------------------------------------------------------------------
// Listas revisadas
// ---------------------------------------------------------------------------------------------------------------------

/** Archivos que pueden crear o usar el cliente de service_role. Ninguna página, acción ni ruta fuera de esta lista. */
const SERVICE_CLIENT_ALLOWED = [
  "lib/supabase/server.ts", // define createServiceClient
  "server/admin/guard.ts", // lo crea DESPUÉS de superar requireAdmin()
  "server/admin/system.ts", // solo comprueba si la clave existe (booleano), nunca la lee
  "server/auth/access-live.ts", // enlaces de acceso por Resend (auth.admin.generateLink)
  "server/email/service-db.ts", // registro de envíos (email_log)
  "server/email/account-emails.ts", // usa service-db
];
/**
 * Lo mismo, de unidades que aún no están en esta rama y que el integrador encontrará al fusionar (rutas vistas en las
 * ramas de U7 y del cron). No es obligatorio que existan; si existen, se admiten. Al fusionar, el integrador revisa
 * que cada una siga siendo una ruta de servidor sin acceso de visitantes y mueve la que proceda a la lista de arriba.
 */
const SERVICE_CLIENT_PENDING_MERGE = [
  "app/api/stripe/webhook/route.ts", // U7: webhook de Stripe (firma comprobada)
  "app/api/stripe/reconcile/route.ts", // U7: conciliación (secreto de cron)
  "server/billing/deps.ts", // U7: dependencias de cobro de servidor
  "app/api/cron/housekeeping/route.ts", // cron: arrendamiento en base de datos (secreto de cron)
];

/** Quién puede importar @/server/admin/* además de app/admin/(panel), server/admin y components/admin. */
const SERVER_ADMIN_EXCEPTIONS: { file: string; module: string }[] = [
  // La pantalla del desafío MFA lee solo la constante de vigencia (módulo puro, sin Next ni Supabase).
  { file: "app/(plataforma)/(acceso)/acceso/mfa/page.tsx", module: "server/admin/access" },
  // El proxy decide con la MISMA función pura que la guarda (paridad de la 404, F2): decisión y hechos, sin service_role.
  { file: "lib/supabase/proxy.ts", module: "server/admin/access" },
  { file: "lib/supabase/proxy.ts", module: "server/admin/facts" },
];
/** Quién puede importar el almacén de solicitudes web (ficheros en disco: datos personales). Además de app/admin/(panel). */
const LEADS_STORE_ALLOWED = [
  "app/(es)/interno/reenviar/route.ts", // Basic Auth
  "app/(es)/interno/solicitudes/page.tsx", // Basic Auth
  "app/api/leads/route.ts", // alta pública (solo escribe)
  "lib/admin/overview.ts", // solo tipos
  "lib/leads/format.ts", // solo tipos
  "lib/leads/notify.ts", // solo tipos
];
/** Quién puede importar @/lib/admin/* (cifras del panel). Además de app/admin/(panel). */
const LIB_ADMIN_ALLOWED: string[] = [];

/** Módulos «use server» de src: lista revisada. Cada uno se invoca por POST desde fuera, así que cada acción es una puerta. */
const USE_SERVER_REVIEWED = [
  // Plataforma pública (acceso): validan su entrada y no usan administración ni el cliente de servicio salvo access-live.
  "app/(plataforma)/(acceso)/acceso/mfa/activar/actions.ts",
  "app/(plataforma)/(acceso)/aceptar-condiciones/actions.ts",
  "app/(plataforma)/(acceso)/recuperar/actions.ts",
  "app/(plataforma)/(acceso)/recuperar/nueva/actions.ts",
  "app/(plataforma)/(acceso)/registro/actions.ts",
  "app/(plataforma)/actions.ts",
  // Panel: cada acción llama a assertSameOrigin() y requireAdmin() (admin-coverage.test.ts).
  "app/admin/(panel)/actions.ts",
  "app/admin/(panel)/encargos/actions.ts",
  "app/admin/(panel)/expedientes/actions.ts",
];
/** Idem, de unidades aún no integradas en esta rama. */
const USE_SERVER_PENDING_MERGE = ["server/billing/actions.ts"]; // U7: acciones de cobro (sesión del usuario, sin administración)

// ---------------------------------------------------------------------------------------------------------------------
// (a) rutas en /admin
// ---------------------------------------------------------------------------------------------------------------------

describe("(a) todo lo que se sirve en /admin vive bajo app/admin/(panel)", () => {
  it("el cálculo de la URL quita grupos y ranuras y reconoce rutas interceptoras (controles)", () => {
    expect(appUrlSegments("(es)/admin/fuga/page.tsx")).toEqual(["admin", "fuga"]);
    expect(appUrlSegments("(es)/(a)/(b)/admin/page.tsx")).toEqual(["admin"]);
    expect(appUrlSegments("@modal/(.)admin/x/page.tsx")).toEqual(["admin", "x"]);
    expect(appUrlSegments("(es)/@slot/(..)admin/page.tsx")).toEqual(["admin"]);
    expect(appUrlSegments("(es)/Admin/page.tsx")).toEqual(["admin"]);
    expect(appUrlSegments("(es)/%61dmin/page.tsx")).toEqual(["admin"]);
    expect(appUrlSegments("(plataforma)/(acceso)/acceso/page.tsx")).toEqual(["acceso"]);
    expect(appUrlSegments("page.tsx")).toEqual([]);
    expect(appServesAdmin("(es)/admin/fuga/page.tsx")).toBe(true);
    expect(appServesAdmin("admin/(panel)/page.tsx")).toBe(true);
    expect(appServesAdmin("(es)/administracion/page.tsx")).toBe(false);
    expect(appServesAdmin("api/admin-x/route.ts")).toBe(false);
    expect(appServesAdmin("(es)/interno/solicitudes/page.tsx")).toBe(false);
    expect(pagesServeAdmin("admin/index.tsx")).toBe(true);
    expect(pagesServeAdmin("admin.tsx")).toBe(true);
    expect(pagesServeAdmin("api/x.ts")).toBe(false);
  });

  it("control positivo: el recorrido ve las páginas del panel", () => {
    expect(all.filter((f) => f.startsWith("app/") && appServesAdmin(f.slice("app/".length))).length).toBeGreaterThanOrEqual(20);
  });

  it("ningún archivo de src/app que se sirva en /admin queda fuera de app/admin/(panel), salvo la raíz neutra", () => {
    const outside = all.filter((f) => f.startsWith("app/") && appServesAdmin(f.slice("app/".length)) && !inPanel(f) && !ADMIN_ROOT_FILES.includes(f));
    expect(outside, "una ruta de /admin fuera de (panel) no pasa por el layout guardado ni por el recorrido de requireAdmin()").toEqual([]);
  });

  it("src/pages, si existe, no sirve nada en /admin", () => {
    const pages = all.filter((f) => f.startsWith("pages/")).map((f) => f.slice("pages/".length));
    expect(pages.filter(pagesServeAdmin)).toEqual([]);
  });

  it("de la raíz neutra de /admin solo hay layout, 404 y estilos (y existen)", () => {
    for (const f of ADMIN_ROOT_FILES) expect(all, f).toContain(f);
    expect(all.filter((f) => f.startsWith("app/admin/") && !inPanel(f)).sort()).toEqual([...ADMIN_ROOT_FILES].sort());
  });

  it("bajo (panel) solo hay código (nada de iconos, imágenes ni otros archivos estáticos que se servirían sin guarda)", () => {
    const nonCode = all.filter((f) => inPanel(f) && !CODE.test(f));
    expect(nonCode).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// (b) importaciones privilegiadas
// ---------------------------------------------------------------------------------------------------------------------

describe("(b) lista cerrada de quién importa el cliente de servicio, la administración y los datos de solicitudes", () => {
  it("el análisis de importaciones resuelve alias y rutas relativas (controles)", () => {
    expect(resolveSpecifier("app/api/fuga/route.ts", "@/server/admin/data")).toBe("server/admin/data");
    expect(resolveSpecifier("app/api/fuga/route.ts", "../../../server/admin")).toBe("server/admin");
    expect(resolveSpecifier("app/api/fuga/route.ts", "@/server/admin/index.ts")).toBe("server/admin");
    expect(resolveSpecifier("app/x/page.tsx", "react")).toBeNull();
    expect(importSpecifiers(`import a from "@/a"; import type { B } from '@/b'; export * from "./c"; export { d } from "./d"; import "./e"; const f = await import("@/f"); const g = require("./g");`).sort()).toEqual(["./c", "./d", "./e", "./g", "@/a", "@/b", "@/f"]);
    expect(importSpecifiers(`import {\n  a,\n  b,\n} from "@/multi";`)).toEqual(["@/multi"]);
    expect(usesServiceClient(`import { createServiceClient } from "@/lib/supabase/server";`)).toBe(true);
    expect(usesServiceClient(`const k = process.env.SUPABASE_SERVICE_ROLE_KEY;`)).toBe(true);
    expect(usesServiceClient(`import { createEmailServiceClient } from "./service-db";`)).toBe(true);
    expect(usesServiceClient(`import { x } from "../email/service-db";`)).toBe(true);
    expect(usesServiceClient(`// createServiceClient solo en comentarios\nconst s = "SUPABASE_SERVICE_ROLE_KEY";`)).toBe(false);
    expect(hasDynamicSpecifier(`const m = await import(name);`)).toBe(true);
    expect(hasDynamicSpecifier(`const m = await import("./x"); // import(otra)`)).toBe(false);
    expect(stripComments(`const u = "https://x.test"; // c\n/* d */ const v = 1;`)).toContain("https://x.test");
  });

  it("ningún import() o require() con argumento dinámico (el análisis no podría seguirlo)", () => {
    expect(code.filter((f) => hasDynamicSpecifier(readSrc(f)))).toEqual([]);
  });

  it("control positivo: encuentra a los importadores reales", () => {
    expect(code.filter((f) => usesServiceClient(readSrc(f)))).toEqual(expect.arrayContaining(["server/admin/guard.ts", "lib/supabase/server.ts"]));
    expect(code.filter((f) => importsOf(f).some((m) => isUnder(m, "server/admin"))).length).toBeGreaterThan(10);
    expect(code.filter((f) => importsOf(f).includes("lib/leads/store"))).toEqual(expect.arrayContaining(["app/api/leads/route.ts", "app/admin/(panel)/actions.ts"]));
  });

  it("el cliente de service_role solo en la lista revisada (y la lista no tiene entradas muertas)", () => {
    const users = code.filter((f) => usesServiceClient(readSrc(f)));
    const allowed = new Set([...SERVICE_CLIENT_ALLOWED, ...SERVICE_CLIENT_PENDING_MERGE]);
    expect(users.filter((f) => !allowed.has(f)), "una página, acción o ruta con service_role se salta RLS: pasa por server/admin tras requireAdmin()").toEqual([]);
    for (const f of SERVICE_CLIENT_ALLOWED) expect(all, `${f}: entrada de la lista que ya no existe`).toContain(f);
  });

  it("@/server/admin/* solo desde app/admin/(panel), server/admin y components/admin (más las excepciones revisadas)", () => {
    const offenders: string[] = [];
    for (const f of code) {
      if (inPanel(f) || f.startsWith("server/admin/") || f.startsWith("components/admin/")) continue;
      for (const m of importsOf(f)) {
        if (!isUnder(m, "server/admin")) continue;
        if (SERVER_ADMIN_EXCEPTIONS.some((e) => e.file === f && e.module === m)) continue;
        offenders.push(`${f} → ${m}`);
      }
    }
    expect(offenders).toEqual([]);
    for (const e of SERVER_ADMIN_EXCEPTIONS) expect(importsOf(e.file), e.file).toContain(e.module);
  });

  it("los módulos puros que importan fuera del panel no usan el cliente de servicio ni «server-only»", () => {
    for (const e of SERVER_ADMIN_EXCEPTIONS) {
      const src = readSrc(`${e.module}.ts`);
      expect(usesServiceClient(src), e.module).toBe(false);
      expect(stripComments(src), e.module).not.toMatch(/server-only/);
      expect(importsOf(`${e.module}.ts`).filter((m) => m.startsWith("server/") && !SERVER_ADMIN_EXCEPTIONS.some((x) => x.module === m)), e.module).toEqual([]);
    }
  });

  it("la raíz neutra de /admin (layout y 404) no importa administración ni el cliente de servicio", () => {
    for (const f of ADMIN_ROOT_FILES.filter((x) => CODE.test(x))) {
      expect(importsOf(f).filter((m) => isUnder(m, "server") || isUnder(m, "lib/leads") || isUnder(m, "lib/admin")), f).toEqual([]);
      expect(usesServiceClient(readSrc(f)), f).toBe(false);
    }
  });

  it("@/lib/leads/store solo desde su lista revisada y app/admin/(panel)", () => {
    const offenders = code.filter((f) => importsOf(f).includes("lib/leads/store") && !inPanel(f) && !LEADS_STORE_ALLOWED.includes(f));
    expect(offenders, "las solicitudes web son datos personales en disco: solo el panel guardado y /interno (Basic Auth)").toEqual([]);
    for (const f of LEADS_STORE_ALLOWED) expect(importsOf(f), f).toContain("lib/leads/store");
  });

  it("@/lib/admin/* solo desde app/admin/(panel) (más su lista revisada)", () => {
    const offenders = code.filter((f) => importsOf(f).some((m) => isUnder(m, "lib/admin")) && !inPanel(f) && !f.startsWith("lib/admin/") && !LIB_ADMIN_ALLOWED.includes(f));
    expect(offenders).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// (c) módulos «use server»
// ---------------------------------------------------------------------------------------------------------------------

describe("(c) los módulos «use server» de src son una lista revisada", () => {
  it("detecta la directiva de módulo y la en línea, no un comentario ni una cadena (controles)", () => {
    expect(hasUseServer(`"use server";\nexport async function a() {}`)).toBe(true);
    expect(hasUseServer(`/* nota */\n'use server'\nexport async function a() {}`)).toBe(true);
    expect(hasUseServer(`export default function P() {\n  async function act() {\n    "use server";\n  }\n}`)).toBe(true);
    expect(hasUseServer(`// un fichero "use server" solo exporta funciones\nexport const a = 1;`)).toBe(false);
    expect(hasUseServer(`const s = "use server";`)).toBe(false);
  });

  const found = code.filter((f) => hasUseServer(readSrc(f))).sort();

  it("el conjunto encontrado es exactamente la lista revisada (más lo pendiente de fusionar)", () => {
    const extra = found.filter((f) => !USE_SERVER_REVIEWED.includes(f) && !USE_SERVER_PENDING_MERGE.includes(f));
    expect(extra, "un módulo «use server» nuevo se invoca por POST desde cualquier sitio: revísalo y añádelo a la lista").toEqual([]);
    expect(USE_SERVER_REVIEWED.filter((f) => !found.includes(f)), "entrada de la lista que ya no es «use server» o no existe").toEqual([]);
  });

  it("ninguno vive en src/server/admin (datos de administración devueltos por una acción pública)", () => {
    expect(found.filter((f) => f.startsWith("server/admin/"))).toEqual([]);
  });

  it("ninguno fuera de app/admin/(panel) importa administración, el almacén de solicitudes ni el cliente de servicio", () => {
    const offenders = found.filter(
      (f) => !inPanel(f) && !SERVICE_CLIENT_ALLOWED.concat(SERVICE_CLIENT_PENDING_MERGE).includes(f) && (usesServiceClient(readSrc(f)) || importsOf(f).some((m) => isUnder(m, "server/admin") || m === "lib/leads/store" || isUnder(m, "lib/admin"))),
    );
    expect(offenders).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// (d) exportaciones de las páginas del panel
// ---------------------------------------------------------------------------------------------------------------------

describe("(d) una página del panel exporta solo default, generateMetadata = adminMetadata(...) y configuración de segmento", () => {
  it("el análisis de exportaciones (controles)", () => {
    const names = (t: string) => moduleExports(t).map((e) => e.name);
    expect(names(`export default async function P() {}\nexport const generateMetadata = adminMetadata("X");\nexport const dynamic = "force-dynamic";`)).toEqual(["default", "generateMetadata", "dynamic"]);
    expect(names(`export async function generateViewport() { return {}; }`)).toEqual(["generateViewport"]);
    expect(names(`export const metadata = {};\nexport { a } from "./a";\nexport * from "./b";`)[0]).toBe("metadata");
    expect(moduleExports(`export { a } from "./a";`)[0].name).toMatch(/^export \{/);
    expect(names(`export type Props = {};\nexport interface I {}\n// export const x = 1;`)).toEqual([]);
  });

  const panelPages = code.filter((f) => inPanel(f) && /(^|\/)page\.[a-z]+$/.test(f));
  it("control positivo", () => expect(panelPages.length).toBeGreaterThanOrEqual(14));

  for (const f of panelPages) {
    it(f, () => {
      const src = readSrc(f);
      const ex = moduleExports(src);
      const bad = ex.filter((e) => e.name !== "default" && e.name !== "generateMetadata" && !SEGMENT_CONFIG.includes(e.name));
      expect(bad.map((e) => e.line), "una exportación como generateViewport, generateStaticParams o metadata se evalúa aunque la página acabe en 404: solo default, generateMetadata y configuración de segmento").toEqual([]);
      expect(ex.filter((e) => e.name === "default")).toHaveLength(1);
      const gm = ex.filter((e) => e.name === "generateMetadata");
      expect(gm).toHaveLength(1);
      expect(gm[0].line).toMatch(/^export const generateMetadata = adminMetadata\(/);
    });
  }

  it("el layout del panel exporta solo default y generateMetadata = adminLayoutMetadata", () => {
    const ex = moduleExports(readSrc("app/admin/(panel)/layout.tsx"));
    expect(ex.map((e) => e.name).sort()).toEqual(["default", "generateMetadata"]);
    expect(ex.find((e) => e.name === "generateMetadata")!.line).toMatch(/^export const generateMetadata = adminLayoutMetadata;?$/);
  });
});
