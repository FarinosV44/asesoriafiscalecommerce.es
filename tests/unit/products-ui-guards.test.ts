import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

describe("ProductForm: un solo envío", () => {
  it("el botón de guardar sigue deshabilitado tras guardar con éxito (hasta que navega): `loading` solo se apaga en las ramas de error", () => {
    const form = read("src/components/app/products/ProductForm.tsx");
    const start = form.indexOf("await saveProduct(");
    const push = form.indexOf("router.push(", start);
    expect(start).toBeGreaterThan(-1);
    expect(push).toBeGreaterThan(start);
    const between = form.slice(start, push);
    // Dos reinicios, cada uno dentro de su rama de error (`!r` y `!r.ok`), y ninguno antes de ellas.
    expect(between.match(/setLoading\(false\)/g)).toHaveLength(2);
    expect(between.indexOf("setLoading(false)")).toBeGreaterThan(between.indexOf("if (!r) {"));
    expect(between).toMatch(/if \(!r\) \{\s*setLoading\(false\);/);
    expect(between).toMatch(/if \(!r\.ok\) \{\s*setLoading\(false\);/);
  });
});

/** Redes estructurales de /app/productos/ (APP-DESIGN §2.12, F6): el derecho del plan se comprueba en el servidor y antes de leer o escribir. */
describe("/app/productos/: el plan se comprueba en el servidor antes de tocar datos", () => {
  const list = read("src/app/(plataforma)/app/(shell)/productos/page.tsx");
  const create = read("src/app/(plataforma)/app/(shell)/productos/nuevo/page.tsx");
  const edit = read("src/app/(plataforma)/app/(shell)/productos/[id]/page.tsx");
  const actions = read("src/app/(plataforma)/app/product-actions.ts");
  const core = read("src/server/products/actions-core.ts");

  it("la lista pide el derecho `productos` y solo después lee los productos; sin derecho devuelve la oferta antes de la lectura", () => {
    expect(list).toMatch(/featureAccess\(await loadEntityEntitlements\(supabase, entity\.id\), "productos"\)/);
    expect(list.indexOf("featureAccess(")).toBeLessThan(list.indexOf("loadProductsView("));
    const denied = list.indexOf("if (!access.allowed)");
    expect(denied).toBeGreaterThan(-1);
    expect(denied).toBeLessThan(list.indexOf("loadProductsView("));
    expect(list.slice(denied, list.indexOf("loadProductsView("))).toMatch(/return \(/);
  });

  it("alta y edición: rol owner/admin y derecho del plan, comprobados antes de leer nada de productos", () => {
    for (const [name, page, read_] of [
      ["nuevo", create, "loadRpOptions("],
      ["editar", edit, "loadProduct("],
    ] as const) {
      expect(page, name).toMatch(/if \(!canManage\) redirect\("\/app\/productos\/"\)/);
      expect(page, name).toMatch(/featureAccess\(await loadEntityEntitlements\(supabase, entity\.id\), "productos"\)\.allowed/);
      expect(page.indexOf("canManage"), name).toBeLessThan(page.indexOf(read_));
      expect(page.indexOf("featureAccess("), name).toBeLessThan(page.indexOf(read_));
    }
  });

  it("las tres páginas entran por requireEntity (sesión, 2FA, condiciones y empresa activa)", () => {
    for (const page of [list, create, edit]) expect(page).toMatch(/requireEntity\("\/app\/productos\//);
  });

  it("la edición valida el id antes de leer y da 404 a lo que no existe o no se ve", () => {
    expect(edit).toMatch(/UUID_RE\.test\(id\)/);
    expect(edit.indexOf("UUID_RE.test(id)")).toBeLessThan(edit.indexOf("loadProduct("));
    expect(edit).toMatch(/if \(!entry\) notFound\(\)/);
  });

  it("las acciones usan la sesión verificada con condiciones aceptadas, el límite por titular y el derecho `productos`", () => {
    expect(actions.startsWith('"use server";')).toBe(true);
    expect(actions).toMatch(/verifiedAcceptedSession\(\)/);
    expect(actions).toMatch(/allowProductWrite\(/);
    expect(actions).toMatch(/featureAccess\(await loadEntityEntitlements\(s\.supabase, id\), "productos"\)/);
    // Cliente de sesión: nunca la clave de servicio.
    expect(actions).not.toMatch(/service[-_ ]?role|createServiceClient|createAdminClient/i);
  });

  it("las dos acciones comprueban el origen de la petición antes de nada", () => {
    expect(actions).toContain(`import { assertSameOrigin } from "@/server/request-origin"`);
    for (const name of ["saveProduct", "removeProduct"]) {
      const body = actions.slice(actions.indexOf(`export async function ${name}(`));
      expect(body.indexOf("assertSameOrigin()"), name).toBeGreaterThan(-1);
      expect(body.indexOf("assertSameOrigin()"), name).toBeLessThan(body.indexOf("depsFor()"));
    }
  });

  it("el núcleo comprueba sesión, límite, rol y plan por ese orden antes de crear los servicios de productos", () => {
    const guard = core.slice(core.indexOf("async function guard("), core.indexOf("function serviceFailure("));
    expect(guard.indexOf("deps.signedIn")).toBeLessThan(guard.indexOf("deps.allow()"));
    expect(guard.indexOf("deps.allow()")).toBeLessThan(guard.indexOf("deps.roleOf("));
    expect(guard.indexOf("deps.roleOf(")).toBeLessThan(guard.indexOf("deps.planAllowsProducts("));
    expect(guard).toMatch(/roleAtLeast\(role, "admin"\)/);
    // Ninguna llamada a los servicios sale de `guard`: los crea quien ya pasó las guardas.
    expect(guard).not.toMatch(/deps\.products\(\)/);
    // El servidor pone la empresa y el id DESPUÉS de lo que llegue en `values`.
    expect(core).toMatch(/\{ \.\.\.values, entityId: g\.entityId, id:/);
    expect(core).toMatch(/\{ \.\.\.values, entityId: g\.entityId \}/);
  });

  it("ningún componente de producto usa un <select> nativo", () => {
    for (const f of ["ProductForm", "ProductCard", "ProductsHelp", "ProductsUpsell", "ProductsStats", "ProductRemoveButton"]) {
      expect(read(`src/components/app/products/${f}.tsx`), f).not.toMatch(/<select[\s>]|<SelectField/);
    }
    expect(read("src/components/app/products/ProductForm.tsx")).toMatch(/PremiumSelect/);
  });
});
