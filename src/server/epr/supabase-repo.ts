import type { SupabaseClient } from "@supabase/supabase-js";
import { DbError } from "../db-errors";
import type { EprRegistrationInput } from "@/rules/epr-summary";
import type { EprQuantityRow, EprRepo, QuantityKey } from "./service";

/**
 * Repositorio de EPR sobre el cliente de Supabase DE SESIÓN del usuario (la RLS de `epr_quantities`, `country_registrations`
 * y `entities` es la autorización). Nunca el cliente con service role: con él no habría RLS.
 *
 * Tipo mínimo del cliente (el de `@supabase/supabase-js` lo cumple): solo lo que se usa, para poder probarlo con un doble.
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
  maybeSingle(): Res<Record<string, unknown> | null>;
}

const PAGE = 1000; // máximo de filas por petición en Supabase por defecto
const MAX_ROWS = 5000; // tope duro de la base por empresa

function check<T>(res: { data: T; error: PgError }): T {
  if (res.error) throw new DbError(res.error.code, res.error.message ?? "");
  return res.data;
}

/** Acepta el cliente de sesión de `@supabase/supabase-js` o un doble con el tipo mínimo. */
export function supabaseEprRepo(sessionClient: SupabaseClient | SupabaseLike): EprRepo {
  // El tipo genérico de SupabaseClient es demasiado profundo para comprobarlo estructuralmente (TS2589): se estrecha aquí.
  const client = sessionClient as unknown as SupabaseLike;
  return {
    async findQuantity(k: QuantityKey) {
      let q = client.from("epr_quantities").select("id");
      for (const [col, v] of Object.entries(k)) q = q.eq(col, v);
      const row = check(await q.maybeSingle());
      return row ? { id: String(row.id) } : null;
    },
    async insertQuantity(row) {
      const data = check(await client.from("epr_quantities").insert(row).select("id").single());
      if (!data) throw new DbError(undefined, "sin fila devuelta");
      return { id: data.id };
    },
    async updateQuantity(entityId, id, patch) {
      const rows = check(await client.from("epr_quantities").update(patch).eq("entity_id", entityId).eq("id", id).select("id")) as { id: string }[] | null;
      return rows && rows.length ? { id: rows[0].id } : null;
    },
    async deleteQuantity(entityId, id) {
      const rows = check(await client.from("epr_quantities").delete().eq("entity_id", entityId).eq("id", id).select("id")) as unknown[] | null;
      return Boolean(rows && rows.length);
    },
    async listQuantities(entityId, filter) {
      // Hasta una página VACÍA o el tope duro, avanzando por lo recibido: con `db-max-rows` por debajo de PAGE una página corta no
      // es el final (F8).
      const out: EprQuantityRow[] = [];
      while (out.length < MAX_ROWS) {
        let q = client.from("epr_quantities").select("id, entity_id, country, stream, category, year, period, unit, quantity").eq("entity_id", entityId);
        if (filter?.year) q = q.eq("year", filter.year);
        const page = check(await q.order("year").order("country").order("stream").order("category").order("period").range(out.length, Math.min(out.length + PAGE, MAX_ROWS) - 1)) as Record<string, unknown>[] | null;
        if (!page || page.length === 0) break;
        for (const r of page) out.push({ ...(r as unknown as EprQuantityRow), quantity: Number(r.quantity) });
      }
      return out;
    },
    async listEprRegistrations(entityId) {
      const rows = check(
        await client.from("country_registrations").select("id, country, kind, stream, status, valid_until").eq("entity_id", entityId).eq("kind", "epr").order("country").range(0, 199),
      ) as EprRegistrationInput[] | null;
      return rows ?? [];
    },
    async getEntityProfile(entityId) {
      const row = check(await client.from("entities").select("country_of_establishment, compliance_profile").eq("id", entityId).maybeSingle());
      return row ? { country_of_establishment: String(row.country_of_establishment), compliance_profile: row.compliance_profile } : null;
    },
  };
}
