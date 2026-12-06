import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

/** Redes estructurales de /app/epr/ (APP-DESIGN §2.12, F6): el derecho del plan se comprueba en el servidor y antes de leer o escribir. */
describe("/app/epr/: el plan se comprueba en el servidor antes de tocar datos", () => {
  const page = read("src/app/(plataforma)/app/(shell)/epr/page.tsx");
  const actions = read("src/app/(plataforma)/app/epr-actions.ts");

  it("la página pide el derecho `epr` y solo después lee los datos de EPR", () => {
    expect(page).toMatch(/featureAccess\(await loadEntityEntitlements\(supabase, entity\.id\), "epr"\)/);
    expect(page.indexOf('"epr"')).toBeGreaterThan(-1);
    expect(page.indexOf("featureAccess(")).toBeLessThan(page.indexOf("loadEprView("));
    // Sin derecho se devuelve la oferta ANTES de la lectura.
    const denied = page.indexOf("if (!access.allowed)");
    expect(denied).toBeGreaterThan(-1);
    expect(denied).toBeLessThan(page.indexOf("loadEprView("));
    expect(page.slice(denied, page.indexOf("loadEprView("))).toMatch(/return \(/);
  });

  it("la página entra por requireEntity (sesión, 2FA, condiciones y empresa activa)", () => {
    expect(page).toMatch(/requireEntity\("\/app\/epr\/"\)/);
  });

  it("las acciones usan la sesión verificada con condiciones aceptadas, el límite por titular y el derecho `epr`", () => {
    expect(actions.startsWith('"use server";')).toBe(true);
    expect(actions).toMatch(/verifiedAcceptedSession\(\)/);
    expect(actions).toMatch(/allowEprWrite\(/);
    expect(actions).toMatch(/featureAccess\(await loadEntityEntitlements\(s\.supabase, id\), "epr"\)/);
    // Cliente de sesión: nunca la clave de servicio.
    expect(actions).not.toMatch(/service[-_ ]?role|createServiceClient|createAdminClient/i);
  });

  it("las dos acciones comprueban el origen de la petición antes de nada (I3)", () => {
    expect(actions).toContain(`import { assertSameOrigin } from "@/server/request-origin"`);
    for (const name of ["saveEprMaterials", "removeEprQuantity"]) {
      const body = actions.slice(actions.indexOf(`export async function ${name}(`));
      expect(body.indexOf("assertSameOrigin()"), name).toBeGreaterThan(-1);
      expect(body.indexOf("assertSameOrigin()"), name).toBeLessThan(body.indexOf("depsFor()"));
    }
  });

  it("guardar comprueba los solapes (lectura) antes de la primera escritura", () => {
    const core = read("src/server/epr/actions-core.ts");
    const save = core.slice(core.indexOf("export async function saveMaterialsCore("));
    expect(save.indexOf(".listQuantities(")).toBeGreaterThan(-1);
    expect(save.indexOf(".listQuantities(")).toBeLessThan(save.indexOf("saveEprQuantity("));
  });

  it("el núcleo comprueba rol y plan antes de crear los servicios de EPR", () => {
    const core = read("src/server/epr/actions-core.ts");
    const guard = core.slice(core.indexOf("async function guard("), core.indexOf("function serviceFailure("));
    expect(guard.indexOf("deps.signedIn")).toBeLessThan(guard.indexOf("deps.allow()"));
    expect(guard.indexOf("deps.allow()")).toBeLessThan(guard.indexOf("deps.roleOf("));
    expect(guard.indexOf("deps.roleOf(")).toBeLessThan(guard.indexOf("deps.planAllowsEpr("));
    expect(guard).toMatch(/roleAtLeast\(role, "admin"\)/);
    // Ninguna llamada a los servicios sale de `guard`: los crea quien ya pasó las guardas.
    expect(guard).not.toMatch(/deps\.epr\(\)/);
  });
});
