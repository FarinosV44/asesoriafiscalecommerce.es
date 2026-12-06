import { planLimitText } from "@/content/plan-limits";
import { authCopy } from "@/content/platform/auth-copy";
import { productsCopy } from "@/content/platform/products-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import { roleAtLeast, UUID_RE, type EntityRole } from "@/server/app/entity-core";
import { createProduct, deleteProduct, updateProduct, type ProductsDeps } from "./service";

/**
 * Acciones de `/app/productos/` sin Next ni Supabase (unidad GPSR, interfaz): los efectos entran como parámetro y se prueban con dobles
 * (mismo patrón que `epr/actions-core.ts`). Comprueban, por este orden y SIEMPRE antes de llamar a los servicios de productos:
 *   1. sesión verificada con condiciones aceptadas y límite por titular;
 *   2. `entityId` explícito (nunca la cookie de empresa activa) y rol owner o admin en ESA empresa, como la RLS de `products`;
 *   3. el derecho `productos` del plan de la empresa (APP-DESIGN §2.12, F6: ocultar el botón no es una comprobación; sin derecho no se
 *      toca el repositorio).
 * Los servicios validan la forma de cada campo (esquema estricto: un campo de estado o conformidad se rechaza) y la base de datos lo
 * repite (RLS, `check`, claves foráneas y disparadores): esto es la primera capa.
 */
export type ProductActionCode = "sign_in" | "too_many" | "not_found" | "forbidden" | "plan" | "invalid" | "conflict" | "limit" | "failed";
export type ProductActionFailure = {
  ok: false;
  code: ProductActionCode;
  message: string;
  /** Campo del formulario que falla (`name`, `sku`, `countries`, `rp_registration`…), para enfocarlo. */
  field?: string;
};
export type ProductSaveResult = { ok: true; id: string } | ProductActionFailure;
export type ProductRemoveResult = { ok: true } | ProductActionFailure;

export interface ProductActionDeps {
  lang: PlatformLang;
  /** Hay sesión verificada (con el segundo factor superado si lo tiene) y condiciones aceptadas. */
  signedIn: boolean;
  /** Límite por titular: true si se permite. */
  allow(): boolean;
  /** Rol de la persona en ESA empresa, de `entity_members` con su propia sesión; null si no es miembro. */
  roleOf(entityId: string): Promise<EntityRole | null>;
  /** El plan de la empresa incluye la función `productos` (`featureAccess`, derechos de la base de datos). */
  planAllowsProducts(entityId: string): Promise<boolean>;
  /** Servicios de productos con el cliente de sesión de la persona (se crean solo cuando las guardas ya pasaron). */
  products(): ProductsDeps;
}

const fail = (code: ProductActionCode, message: string, field?: string): ProductActionFailure => ({ ok: false, code, message, ...(field ? { field } : {}) });
const asRecord = (raw: unknown): Record<string, unknown> => (raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {});

/** Texto del derecho de plan según lo que se intenta: guardar enseña «cambia de plan para añadir»; quitar no. */
type Intent = "save" | "remove";
const planFailure = (lang: PlatformLang, intent: Intent): ProductActionFailure => fail("plan", intent === "remove" ? productsCopy(lang).errors.planRemove : planLimitText("productos", lang));

/** Campo de la base de datos → campo del formulario. */
const FORM_FIELD: Record<string, string> = { countries_sold: "countries", responsible_person_registration_id: "rp_registration" };
const formField = (f: string | undefined): string | undefined => (f ? (FORM_FIELD[f] ?? f) : undefined);

async function guard(deps: ProductActionDeps, raw: Record<string, unknown>, intent: Intent): Promise<{ entityId: string } | ProductActionFailure> {
  const c = productsCopy(deps.lang);
  const server = authCopy(deps.lang).server;
  if (!deps.signedIn) return fail("sign_in", server.signInAgain);
  if (!deps.allow()) return fail("too_many", server.tooMany);
  const entityId = typeof raw.entityId === "string" && UUID_RE.test(raw.entityId) ? raw.entityId.toLowerCase() : null;
  if (!entityId) return fail("not_found", c.errors.notFound);
  let role: EntityRole | null;
  try {
    role = await deps.roleOf(entityId);
  } catch {
    return fail("failed", server.failed);
  }
  if (!role) return fail("not_found", c.errors.notFound);
  if (!roleAtLeast(role, "admin")) return fail("forbidden", c.errors.forbidden);
  try {
    if (!(await deps.planAllowsProducts(entityId))) return planFailure(deps.lang, intent);
  } catch {
    // Sin poder leer el plan se aplica Gratis: falla cerrado respecto a lo de pago.
    return planFailure(deps.lang, intent);
  }
  return { entityId };
}

/** Un error de dominio de los servicios → fallo de la pantalla. */
function serviceFailure(lang: PlatformLang, intent: Intent, r: { error: string; detail?: string; fields?: string[] }): ProductActionFailure {
  const c = productsCopy(lang);
  const server = authCopy(lang).server;
  switch (r.error) {
    case "forbidden":
      return fail("forbidden", c.errors.forbidden);
    case "not_found":
      return fail("not_found", c.errors.notFound);
    case "plan_limit":
      return planFailure(lang, intent);
    case "limit":
      return fail("limit", c.errors.limit);
    case "conflict":
      // La única clave única de `products` que puede repetir la persona es empresa + SKU.
      return r.detail === "duplicate" ? fail("conflict", c.errors.skuTaken, "sku") : fail("failed", server.failed);
    case "invalid": {
      if (r.detail === "reference") return fail("invalid", c.errors.registrationUnavailable, "rp_registration");
      return fail("invalid", c.errors.invalid, formField(r.fields?.[0]));
    }
    default:
      return fail("failed", server.failed);
  }
}

/**
 * Crea (sin `id`) o reemplaza (con `id`) un producto de la empresa `entityId`. `values` lleva los nombres de columna de `products`; el
 * servidor pone él mismo `entityId` e `id` (lo que venga dentro de `values` no los puede sustituir).
 */
export async function saveProductCore(deps: ProductActionDeps, raw: unknown): Promise<ProductSaveResult> {
  const input = asRecord(raw);
  const g = await guard(deps, input, "save");
  if ("ok" in g) return g;
  const c = productsCopy(deps.lang);
  const values = asRecord(input.values);
  const hasId = input.id !== undefined && input.id !== null;
  if (hasId && (typeof input.id !== "string" || !UUID_RE.test(input.id))) return fail("not_found", c.errors.notFound);
  const r = hasId ? await updateProduct(deps.products(), { ...values, entityId: g.entityId, id: (input.id as string).toLowerCase() }) : await createProduct(deps.products(), { ...values, entityId: g.entityId });
  return r.ok ? { ok: true, id: r.data.id } : serviceFailure(deps.lang, "save", r);
}

/** Quita un producto de la empresa. Repetirlo no falla. */
export async function removeProductCore(deps: ProductActionDeps, raw: unknown): Promise<ProductRemoveResult> {
  const input = asRecord(raw);
  const g = await guard(deps, input, "remove");
  if ("ok" in g) return g;
  // Un id mal formado no se distingue de uno que no existe.
  if (typeof input.id !== "string" || !UUID_RE.test(input.id)) return fail("not_found", productsCopy(deps.lang).errors.notFound);
  const r = await deleteProduct(deps.products(), { entityId: g.entityId, id: input.id.toLowerCase() });
  return r.ok ? { ok: true } : serviceFailure(deps.lang, "remove", r);
}
