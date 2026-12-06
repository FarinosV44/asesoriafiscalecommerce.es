/**
 * Red de seguridad de las subidas de archivos del área privada (D8, auditoría F8). Las rutas de `src/app/api/app/upload/` quedan FUERA
 * del proxy (su matcher las excluye: el tope de cuerpo de 128 KB truncaría el archivo), así que ninguna guarda del proxy las
 * protege: cada ruta tiene que hacer por sí misma, y en este orden, (1) comprobar el mismo origen, (2) comprobar sesión, pertenencia
 * y rol, y (3) el límite por titular, ANTES de leer el cuerpo. Una ruta nueva que se olvide de alguna de las tres falla aquí.
 */
import { describe, expect, it } from "vitest";
import { importsOf, readSrc, srcFiles, stripComments } from "./helpers/admin-coverage-scan";

const UPLOAD_DIR = "app/api/app/upload";
const routes = srcFiles(UPLOAD_DIR).filter((f) => /(^|\/)route\.(ts|tsx|js|mjs)$/.test(f));
const allFiles = srcFiles("");

const SAME_ORIGIN = /\bsameOrigin(Request)?\s*\(/;
const SESSION = /\b(requireEntityAccess|requireEntity|requireAppSession)\s*\(|\bdeps\.access\s*\(/;
/** El límite se llama (`deps.allow(`, `allowX(`) o se pasa como función al control de acceso, que lo aplica tras verificar la sesión (D7: `deps.access(id, rol, deps.allow)`). */
const LIMIT = /\bdeps\.allow\s*[(,)]|\ballow[A-Z]\w*\s*\(/;
/** Lectura del cuerpo: una LLAMADA (no la definición de la función que lee). */
const BODY = /\bawait\s+(readBytesCapped\s*\(|(req|request)\.(formData|arrayBuffer|json|text|blob)\s*\()/;

/** Posición de la primera aparición (o Infinity). */
const at = (code: string, re: RegExp) => re.exec(code)?.index ?? Number.POSITIVE_INFINITY;

/** Módulos de `server/` y `lib/security/` que importa la ruta (donde vive el manejador), con su código sin comentarios. */
function handlersOf(rel: string): Array<{ rel: string; code: string }> {
  return importsOf(rel)
    .filter((m) => m.startsWith("server/") || m.startsWith("lib/security/"))
    .flatMap((m) => {
      const f = allFiles.find((x) => x.replace(/\.(ts|tsx)$/, "") === m);
      return f ? [{ rel: f, code: stripComments(readSrc(f)) }] : [];
    });
}

describe("rutas de subida bajo app/api/app/upload (fuera del proxy: cada una se protege sola)", () => {
  it("existe al menos la de documentos, y el proxy las excluye de su matcher (sabemos que no cuentan con él)", () => {
    expect(routes).toContain(`${UPLOAD_DIR}/documentos/route.ts`);
    expect(readSrc("proxy.ts")).toMatch(/matcher:\s*\[[^\]]*api\/app\/upload\//);
  });

  it.each(routes)("%s: solo POST; cablea mismo origen, sesión con rol y límite; y el código que lee el cuerpo los aplica antes, en ese orden", (rel) => {
    const own = stripComments(readSrc(rel));
    // Solo POST (cualquier otro método recibe 405 de Next) y nunca cacheada.
    expect(own).toMatch(/export\s+(async\s+)?function\s+POST\b|export\s+const\s+POST\b/);
    expect(own).not.toMatch(/export\s+(async\s+)?function\s+(GET|PUT|PATCH|DELETE|HEAD|OPTIONS)\b|export\s+const\s+(GET|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/);
    expect(own).toMatch(/export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/);

    // La ruta aporta (o llama) a las tres guardas.
    const handlers = handlersOf(rel);
    const reader = [{ rel, code: own }, ...handlers].filter((u) => BODY.test(u.code));
    expect(reader.length, `${rel}: ni la ruta ni los módulos de server/ que importa leen el cuerpo (¿manejador no localizado?)`).toBeGreaterThan(0);
    const wired = [own, ...handlers.map((h) => h.code)].join("\n");
    expect(wired, `${rel}: no comprueba el mismo origen`).toMatch(SAME_ORIGIN);
    expect(wired, `${rel}: no comprueba sesión, pertenencia y rol`).toMatch(SESSION);
    expect(wired, `${rel}: no aplica el límite por titular`).toMatch(LIMIT);

    // Y en el código que lee el cuerpo, las tres van primero y en orden.
    for (const u of reader) {
      const s = at(u.code, SAME_ORIGIN);
      const a = at(u.code, SESSION);
      const l = at(u.code, LIMIT);
      const b = at(u.code, BODY);
      expect(s, `${u.rel}: el mismo origen se comprueba antes de la sesión`).toBeLessThan(a);
      expect(a, `${u.rel}: la sesión se comprueba antes del límite`).toBeLessThan(l);
      expect(l, `${u.rel}: el límite se aplica antes de leer el cuerpo`).toBeLessThan(b);
    }
  });

  it("el control detecta una guarda que falta o fuera de orden (controles del propio test)", () => {
    const order = (src: string) => [at(src, SAME_ORIGIN), at(src, SESSION), at(src, LIMIT), at(src, BODY)];
    const good = order("if (!deps.sameOrigin(req)) return; await deps.access(e); if (!deps.allow(u)) return; await readBytesCapped(req, 1);");
    expect(good).toEqual([...good].sort((x, y) => x - y));
    expect(good.every(Number.isFinite)).toBe(true);
    expect(order("await deps.access(e); await readBytesCapped(req, 1);")[0]).toBe(Number.POSITIVE_INFINITY);
    const wrong = order("await deps.access(e); if (!deps.sameOrigin(req)) return; deps.allow(u); await req.formData();");
    expect(wrong[0]).toBeGreaterThan(wrong[1]!);
    expect(BODY.test("export async function readBytesCapped(req: Request) {")).toBe(false);
    expect(BODY.test("const form = await request.formData();")).toBe(true);
  });
});
