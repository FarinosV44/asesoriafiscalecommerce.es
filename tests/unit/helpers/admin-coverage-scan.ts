/**
 * Análisis estático de src para la red de seguridad de /admin (tests/unit/admin-coverage.test.ts). Sin Next ni Supabase.
 * Son funciones puras sobre rutas y texto, para poder probarlas con casos sintéticos (controles positivos y negativos).
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const SRC = path.resolve(import.meta.dirname, "../../../src");
export const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/;

export const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

/** Rutas relativas a src (con «/»). */
export const srcFiles = (sub = ""): string[] => {
  try {
    return walk(path.join(SRC, sub)).map((f) => path.relative(SRC, f).replace(/\\/g, "/"));
  } catch {
    return [];
  }
};
export const readSrc = (rel: string) => readFileSync(path.join(SRC, rel), "utf8");

/** Quita comentarios respetando cadenas y plantillas (para no tomar `//` de «https://» por un comentario). */
export function stripComments(text: string): string {
  return text.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m, str) => (str ? str : m.startsWith("/*") ? " " : ""));
}

// ---------------------------------------------------------------------------------------------------------------------
// (a) URL de cada archivo de src/app y src/pages
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Segmentos de URL de una ruta de src/app (relativa a src/app): sin grupos «(x)», sin ranuras «@x» y con las rutas
 * interceptoras «(.)x», «(..)x», «(...)x» tomadas por su nombre. Una carpeta privada «_x» no es ruta.
 */
export function appUrlSegments(rel: string): string[] {
  const dirs = rel.split("/").slice(0, -1);
  const out: string[] = [];
  for (const raw of dirs) {
    let seg = raw;
    try {
      seg = decodeURIComponent(raw);
    } catch {
      /* se deja tal cual */
    }
    if (/^\((?!\.)[^)]*\)$/.test(seg)) continue; // grupo
    if (seg.startsWith("@")) continue; // ranura paralela
    seg = seg.replace(/^(\(\.{1,3}\))+/, ""); // ruta interceptora
    if (seg === "") continue;
    out.push(seg.toLowerCase());
  }
  return out;
}

/** ¿Sirve este archivo de src/app algo en /admin o debajo? (también «/Admin»: el proxy ya trata las mayúsculas como /admin). */
export const appServesAdmin = (rel: string): boolean => appUrlSegments(rel)[0] === "admin";

/** Páginas de src/pages: la ruta es el propio camino sin extensión (y «index» es su carpeta). */
export function pagesServeAdmin(rel: string): boolean {
  const segs = rel.replace(CODE, "").split("/").map((s) => s.toLowerCase());
  return segs[0] === "admin";
}

/** Archivos que viven en /admin pero no sirven nada propio: la raíz neutra de la 404 y los estilos del panel. */
export const ADMIN_ROOT_FILES = ["app/admin/admin.css", "app/admin/layout.tsx", "app/admin/not-found.tsx"];
export const PANEL_PREFIX = "app/admin/(panel)/";

// ---------------------------------------------------------------------------------------------------------------------
// (b) importaciones
// ---------------------------------------------------------------------------------------------------------------------

/** Especificadores de importación (estáticos, reexportaciones, import() y require() literales). */
export function importSpecifiers(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/\b(?:import|export)\b[^'"`;]*?\bfrom\s*["']([^"']+)["']/g)) out.add(m[1]);
  for (const m of text.matchAll(/\bimport\s*["']([^"']+)["']/g)) out.add(m[1]);
  for (const m of text.matchAll(/\b(?:import|require)\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g)) out.add(m[1]);
  return [...out];
}

/** import() o require() con un argumento que no es una cadena literal: el análisis no puede seguirlo. */
export function hasDynamicSpecifier(text: string): boolean {
  return /\b(?:import|require)\s*\(\s*(?!["'`])[^)\s]/.test(stripComments(text));
}

/** Ruta de un especificador relativa a src (sin extensión ni «/index»), o null si es un paquete externo. */
export function resolveSpecifier(fromRel: string, spec: string): string | null {
  let target: string;
  if (spec.startsWith("@/")) target = spec.slice(2);
  else if (spec.startsWith(".")) target = path.posix.join(path.posix.dirname(fromRel), spec);
  else return null;
  target = path.posix.normalize(target).replace(/^src\//, "");
  if (target.startsWith("..")) return null;
  return target.replace(CODE, "").replace(/\/index$/, "");
}

export const isUnder = (resolved: string, dir: string) => resolved === dir || resolved.startsWith(`${dir}/`);

/** Importaciones resueltas (relativas a src) de un archivo de src. */
export function importsOf(rel: string, text = readSrc(rel)): string[] {
  return importSpecifiers(text).flatMap((s) => resolveSpecifier(rel, s) ?? []);
}

/** Uso del cliente de service_role: identificadores propios y lectura directa de la clave (no su mera mención en una cadena). */
export function usesServiceClient(text: string): boolean {
  const code = stripComments(text);
  return /\bcreate(?:Email)?ServiceClient\b/.test(code) || /\.SUPABASE_SERVICE_ROLE_KEY\b|\[\s*["']SUPABASE_SERVICE_ROLE_KEY["']\s*\]/.test(code) || importSpecifiers(text).some((s) => /(^|\/)service-db$/.test(s));
}

// ---------------------------------------------------------------------------------------------------------------------
// (c) acciones de servidor
// ---------------------------------------------------------------------------------------------------------------------

/** «use server» como directiva (de módulo o en línea) en el código, no en un comentario. */
export const hasUseServer = (text: string): boolean => /(^\s*|[\n;{]\s*)["']use server["']\s*;?/.test(stripComments(text));

// ---------------------------------------------------------------------------------------------------------------------
// (d) exportaciones de una página del panel
// ---------------------------------------------------------------------------------------------------------------------

/** Configuración de segmento que puede exportar una página (no es ruta ni datos). */
export const SEGMENT_CONFIG = ["dynamic", "revalidate", "fetchCache", "runtime", "preferredRegion", "maxDuration", "dynamicParams"];

export interface ExportInfo {
  /** Nombre exportado («default» para export default; los `export {…}` y `export *` se devuelven tal cual). */
  name: string;
  line: string;
}

/** Todas las exportaciones de nivel de módulo, sin tipos. Se leen las líneas que empiezan por `export` (código con formato). */
export function moduleExports(text: string): ExportInfo[] {
  const out: ExportInfo[] = [];
  for (const m of stripComments(text).matchAll(/^[ \t]*export\b[^\n]*/gm)) {
    const line = m[0].trim();
    let r: RegExpMatchArray | null;
    if (/^export\s+(type|interface)\b/.test(line) || /^export\s+type\s*\{/.test(line)) continue;
    if (/^export\s+default\b/.test(line)) out.push({ name: "default", line });
    else if ((r = line.match(/^export\s+(?:async\s+)?function\s*\*?\s*(\w+)/))) out.push({ name: r[1], line });
    else if ((r = line.match(/^export\s+(?:const|let|var)\s+(\w+)/))) out.push({ name: r[1], line });
    else if ((r = line.match(/^export\s+(?:abstract\s+)?class\s+(\w+)/))) out.push({ name: r[1], line });
    else if ((r = line.match(/^export\s+enum\s+(\w+)/))) out.push({ name: r[1], line });
    else out.push({ name: line, line }); // export { … } / export * from …
  }
  return out;
}
