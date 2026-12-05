import type { SupabaseClient } from "@supabase/supabase-js";
import { DbError } from "../db-errors";
import type { RpRegistrationInput } from "@/rules/gpsr-checklist";
import type { ProductFields } from "./validate";
import type { ProductRow, ProductsRepo } from "./service";

/**
 * Repositorio de productos sobre el cliente de Supabase DE SESIÓN del usuario (la RLS de `products` y `country_registrations`
 * es la autorización). Nunca el cliente con service role: con él no habría RLS. Tipo mínimo del cliente, para poder probarlo.
 */
type PgError = { code?: string; message?: string } | null;
type Res<T> = PromiseLike<{ data: T; error: PgError }>;
export interface SupabaseLike {
  from(table: string): {
    select(cols: string): Filterable;
    insert(row: Record<string, unknown>): { select(cols: string): { single(): Res<{ id: string } | null> } };
    update(patch: Record<string, unknown>): Filterable;
    delete(): Filterable;
  };
}
export interface Filterable extends Res<unknown> {
  eq(col: string, v: unknown): Filterable;
  order(col: string, o?: { ascending?: boolean }): Filterable;
  range(from: number, to: number): Filterable;
  select(cols: string): Filterable;
}

const PAGE = 1000;
const MAX_ROWS = 2000; // tope duro de la base por empresa
const COLUMNS =
  "id, entity_id, name, sku, category, countries_sold, own_brand, manufacturer_in_eu, has_eu_responsible_person, responsible_person_registration_id, manufacturer_identified, safety_information, traceability, technical_documentation, listing_information, notes";

function check<T>(res: { data: T; error: PgError }): T {
  if (res.error) throw new DbError(res.error.code, res.error.message ?? "");
  return res.data;
}

/** Acepta el cliente de sesión de `@supabase/supabase-js` o un doble con el tipo mínimo. */
export function supabaseProductsRepo(sessionClient: SupabaseClient | SupabaseLike): ProductsRepo {
  const client = sessionClient as unknown as SupabaseLike;
  return {
    async insertProduct(entityId, fields: ProductFields) {
      const data = check(await client.from("products").insert({ entity_id: entityId, ...fields }).select("id").single());
      if (!data) throw new DbError(undefined, "sin fila devuelta");
      return { id: data.id };
    },
    async updateProduct(entityId, id, fields: ProductFields) {
      const rows = check(await client.from("products").update({ ...fields }).eq("entity_id", entityId).eq("id", id).select("id")) as { id: string }[] | null;
      return rows && rows.length ? { id: rows[0].id } : null;
    },
    async deleteProduct(entityId, id) {
      const rows = check(await client.from("products").delete().eq("entity_id", entityId).eq("id", id).select("id")) as unknown[] | null;
      return Boolean(rows && rows.length);
    },
    async listProducts(entityId, filter) {
      // Se pagina hasta una página VACÍA o el tope duro, avanzando por lo recibido: con `db-max-rows` de PostgREST por debajo de PAGE
      // la primera página ya es corta aunque falten filas, y parar ahí truncaría la lista sin avisar (F8).
      const out: ProductRow[] = [];
      while (out.length < MAX_ROWS) {
        let q = client.from("products").select(COLUMNS).eq("entity_id", entityId);
        if (filter?.id) q = q.eq("id", filter.id);
        const page = check(await q.order("name").order("id").range(out.length, Math.min(out.length + PAGE, MAX_ROWS) - 1)) as ProductRow[] | null;
        if (!page || page.length === 0) break;
        out.push(...page);
      }
      return out;
    },
    async listRpRegistrations(entityId) {
      const rows = check(await client.from("country_registrations").select("id, country, status").eq("entity_id", entityId).eq("kind", "gpsr_rp").order("country").range(0, 199)) as RpRegistrationInput[] | null;
      return rows ?? [];
    },
  };
}
