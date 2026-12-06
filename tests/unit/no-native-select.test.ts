/**
 * Ningún `<select>` nativo en el área privada ni en el panel de superadmin (unidad SELECTS).
 *
 * El propietario quiere el mismo acabado que en Asesoría Fiscal Digital: todo selector de la plataforma y del panel es el
 * selector premium (src/components/app/ui/premium-select.tsx), con su etiqueta, ayuda y error. Esta prueba recorre las
 * carpetas de la plataforma y del panel y falla si aparece un `<select` (o un `createElement("select")`) en el código, o si
 * alguien vuelve a poner un selector nativo en el campo común `SelectField` (src/components/ui/form.tsx).
 *
 * Quedan fuera, a propósito, las herramientas y formularios PÚBLICOS (src/components/tools, forms/quick-quote,
 * intl/intl-quote): son páginas de la web comercial que no cargan el kit de la plataforma. Si alguna otra pieza necesitara un
 * `<select>` nativo, hay que añadirla a EXCEPTIONS con el motivo: la lista está vacía a propósito.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(import.meta.dirname, "../../src");
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/;

/** Carpetas (y ficheros sueltos) que se recorren, relativas a src/. */
const SCOPE = ["app/(plataforma)", "app/admin", "components/app", "components/admin", "components/auth", "components/ui", "components/team", "components/plans"];

/** Excepciones justificadas: ruta relativa a src/ → motivo. Vacía: no hay ninguna. */
const EXCEPTIONS: Record<string, string> = {};

const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

/**
 * Quita comentarios (de bloque y de línea) para no tropezar con una mención en la documentación. Recorre el código y respeta las
 * cadenas (comillas dobles, simples y plantillas): un `/*` o un `//` dentro de una cadena (una ruta glob, una URL) no abre un
 * comentario. Una cadena de comillas simples o dobles termina al final de la línea, así que un apóstrofo suelto en un texto JSX
 * solo afecta a esa línea.
 */
function stripComments(code: string): string {
  const QUOTES = ["'", '"', "`"];
  let out = "";
  let i = 0;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === "/" && next === "/") {
      while (i < n && code[i] !== "\n") i++;
    } else if (ch === "/" && next === "*") {
      const close = code.indexOf("*/", i + 2);
      i = close < 0 ? n : close + 2;
      out += " ";
    } else if (QUOTES.includes(ch)) {
      out += ch;
      i++;
      while (i < n) {
        const c = code[i];
        out += c;
        i++;
        if (c === "\\" && i < n) {
          out += code[i];
          i++;
        } else if (c === ch || (c === "\n" && ch !== "`")) break;
      }
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

/** `<select` seguido de espacio, `>` o `/` (también `<select/>`), o la llamada a `createElement` / `jsx` con "select". */
const NATIVE = /<select[\s>/]|createElement\(\s*["']select["']|jsx[s]?\(\s*["']select["']/;

const files = SCOPE.flatMap((s) => walk(path.join(SRC, s)))
  .filter((f) => CODE.test(f))
  .map((f) => path.relative(SRC, f).replace(/\\/g, "/"));

describe("selectores nativos", () => {
  it("recorre un número razonable de archivos (la prueba no puede quedarse vacía)", () => {
    expect(files.length).toBeGreaterThan(100);
    expect(files).toContain("components/app/ui/premium-select.tsx");
    expect(files).toContain("components/admin/offer-form.tsx");
    expect(files.some((f) => f.startsWith("app/(plataforma)/app/(shell)/paises/"))).toBe(true);
    expect(files.some((f) => f.startsWith("app/admin/(panel)/auditoria/"))).toBe(true);
  });

  it("ningún archivo de la plataforma ni del panel usa un <select> nativo", () => {
    const offenders = files.filter((rel) => !(rel in EXCEPTIONS) && NATIVE.test(stripComments(readFileSync(path.join(SRC, rel), "utf8"))));
    expect(offenders, `selector nativo en: ${offenders.join(", ")}. Usa PremiumSelect (components/app/ui) o, si es imprescindible, añade la excepción con su motivo.`).toEqual([]);
  });

  it("cada excepción apunta a un archivo que existe y lleva motivo", () => {
    for (const [rel, why] of Object.entries(EXCEPTIONS)) {
      expect(files, rel).toContain(rel);
      expect(why.trim().length, rel).toBeGreaterThan(10);
    }
  });

  it("SelectField (campo común de los formularios) delega en PremiumSelect", () => {
    const form = readFileSync(path.join(SRC, "components/ui/form.tsx"), "utf8");
    const select = form.slice(form.indexOf("export function SelectField"), form.indexOf("/** Aviso de error de todo el formulario"));
    expect(select).toContain("<PremiumSelect");
    expect(select).not.toMatch(/<select[\s>]/);
  });

  it("detecta de verdad un selector nativo (la expresión no es letra muerta)", () => {
    expect(NATIVE.test(`<select name="a"><option/></select>`)).toBe(true);
    expect(NATIVE.test(`<select\n  id="x"`)).toBe(true);
    expect(NATIVE.test(`createElement("select", null)`)).toBe(true);
    expect(NATIVE.test(stripComments(`// <select> nativo\n/* <select> */ const a = 1;`))).toBe(false);
    expect(NATIVE.test(`<SelectField label="x" />`)).toBe(false);
  });

  it("detecta <select/> autocerrado y <select> sin atributos", () => {
    expect(NATIVE.test(`<select/>`)).toBe(true);
    expect(NATIVE.test(`<select />`)).toBe(true);
    expect(NATIVE.test(`<select>`)).toBe(true);
    expect(NATIVE.test(`<selection />`)).toBe(false);
  });

  it("stripComments: quita comentarios, pero un /* o // dentro de una cadena no abre uno ni esconde un <select> posterior", () => {
    expect(NATIVE.test(stripComments(`const g = "src/**/*.ts"; const x = <select name="a" />;`))).toBe(true);
    expect(NATIVE.test(stripComments(`const g = 'a/*b'; return <select />; /* fin */`))).toBe(true);
    expect(NATIVE.test(stripComments("const t = `/* ${x} `; <select>"))).toBe(true);
    expect(NATIVE.test(stripComments(`const u = "https://x.test/a"; <select />`))).toBe(true);
    expect(NATIVE.test(stripComments(`const e = "a \\" /* b"; <select />`))).toBe(true);
    expect(stripComments("const a = 1; // <select>\nconst b = 2;")).not.toContain("<select");
    expect(stripComments("/* <select> \n varios renglones */ const b = 2;")).not.toContain("<select");
    expect(stripComments("/* sin cerrar <select>")).not.toContain("<select");
    expect(stripComments('const s = "/* no es comentario */";')).toBe('const s = "/* no es comentario */";');
  });
});
