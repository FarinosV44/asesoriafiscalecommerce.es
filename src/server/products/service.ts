import { failure, type DomainLog, type DomainResult } from "../db-errors";
import { gpsrChecklist, type GpsrChecklist, type ProductInput, type RpRegistrationInput } from "@/rules/gpsr-checklist";
import {
  checklistSchema,
  createProductSchema,
  crossFieldErrors,
  deleteProductSchema,
  failedFields,
  listProductsSchema,
  updateProductSchema,
  type ProductFields,
} from "./validate";

/**
 * Operaciones de productos GPSR del área privada (fichas y lista de comprobación), sin Next ni Supabase: todo lo externo entra
 * por `ProductsDeps`.
 *
 * Autorización: el repositorio de producción (`supabase-repo.ts`) usa el cliente de SESIÓN del usuario, así que la RLS de
 * `products` decide (lectura para miembros y profesional asignado; escritura solo owner y admin; segundo factor). El servicio
 * traduce el resultado de la base: alta denegada = `forbidden`; cambio o borrado sin fila visible = `not_found`.
 *
 * LÍMITE LEGAL: ningún resultado de este servicio dice que un producto sea conforme, seguro o esté revisado: la ficha son datos
 * que declara la empresa y la lista de comprobación (`gpsr-checklist.ts`) los refleja con un texto neutro.
 *
 * Reintentos: `deleteProduct` repetido devuelve `deleted: false`. `createProduct` NO es idempotente por sí solo: con SKU, repetir
 * el alta devuelve `conflict` (clave única empresa + SKU); sin SKU crearía otro producto, y la pantalla debe evitar el doble
 * envío (botón deshabilitado, un solo envío por formulario). `updateProduct` sí lo es (reemplaza los campos editables).
 */
export type ProductRow = ProductInput & ProductFields & { id: string; entity_id: string };

export interface ProductsRepo {
  insertProduct(entityId: string, fields: ProductFields): Promise<{ id: string }>;
  /** `null` si no hay fila visible con ese id en esa empresa. */
  updateProduct(entityId: string, id: string, fields: ProductFields): Promise<{ id: string } | null>;
  deleteProduct(entityId: string, id: string): Promise<boolean>;
  listProducts(entityId: string, filter?: { id?: string }): Promise<ProductRow[]>;
  /** Registros `kind = 'gpsr_rp'` de la empresa. */
  listRpRegistrations(entityId: string): Promise<RpRegistrationInput[]>;
}

export interface ProductsDeps {
  repo: ProductsRepo;
  log?: DomainLog;
}

const invalid = (fields: string[]): DomainResult<never> => ({ ok: false, error: "invalid", fields });

export async function createProduct(deps: ProductsDeps, raw: unknown): Promise<DomainResult<{ id: string }>> {
  const parsed = createProductSchema.safeParse(raw);
  if (!parsed.success) return invalid(failedFields(parsed.error));
  const { entityId, ...fields } = parsed.data;
  const cross = crossFieldErrors(fields);
  if (cross.length) return invalid(cross);
  try {
    return { ok: true, data: await deps.repo.insertProduct(entityId, fields) };
  } catch (e) {
    return failure("products.create", e, deps.log);
  }
}

export async function updateProduct(deps: ProductsDeps, raw: unknown): Promise<DomainResult<{ id: string }>> {
  const parsed = updateProductSchema.safeParse(raw);
  if (!parsed.success) return invalid(failedFields(parsed.error));
  const { entityId, id, ...fields } = parsed.data;
  const cross = crossFieldErrors(fields);
  if (cross.length) return invalid(cross);
  try {
    const row = await deps.repo.updateProduct(entityId, id, fields);
    return row ? { ok: true, data: row } : { ok: false, error: "not_found" };
  } catch (e) {
    return failure("products.update", e, deps.log);
  }
}

export async function deleteProduct(deps: ProductsDeps, raw: unknown): Promise<DomainResult<{ deleted: boolean }>> {
  const parsed = deleteProductSchema.safeParse(raw);
  if (!parsed.success) return invalid(failedFields(parsed.error));
  try {
    return { ok: true, data: { deleted: await deps.repo.deleteProduct(parsed.data.entityId, parsed.data.id) } };
  } catch (e) {
    return failure("products.delete", e, deps.log);
  }
}

export async function listProducts(deps: ProductsDeps, raw: unknown): Promise<DomainResult<ProductRow[]>> {
  const parsed = listProductsSchema.safeParse(raw);
  if (!parsed.success) return invalid(failedFields(parsed.error));
  try {
    return { ok: true, data: await deps.repo.listProducts(parsed.data.entityId) };
  } catch (e) {
    return failure("products.list", e, deps.log);
  }
}

export type ProductChecklistEntry = { product: ProductRow; checklist: GpsrChecklist };

/**
 * Lista de comprobación de uno o de todos los productos de una empresa. Con `productId` que no existe o no se ve: `not_found`.
 */
export async function getProductChecklists(deps: ProductsDeps, raw: unknown): Promise<DomainResult<ProductChecklistEntry[]>> {
  const parsed = checklistSchema.safeParse(raw);
  if (!parsed.success) return invalid(failedFields(parsed.error));
  const { entityId, productId, lang } = parsed.data;
  try {
    const [products, registrations] = await Promise.all([deps.repo.listProducts(entityId, productId ? { id: productId } : undefined), deps.repo.listRpRegistrations(entityId)]);
    if (productId && products.length === 0) return { ok: false, error: "not_found" };
    return { ok: true, data: products.map((product) => ({ product, checklist: gpsrChecklist({ product, registrations, ...(lang ? { lang } : {}) }) })) };
  } catch (e) {
    return failure("products.checklist", e, deps.log);
  }
}
