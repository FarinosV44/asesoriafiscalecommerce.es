import { createServiceClient } from "@/lib/supabase/server";
import type { CommitPayload } from "@/lib/import/commit-rows";

/**
 * ÚNICO escritor de importaciones de ventas (D7): llama a `sales_import_commit`, que solo admite `service_role` (comprueba dentro
 * que el usuario es miembro con rol member o superior, el plan, el cupo mensual y una importación en curso por empresa, y escribe
 * todo en una transacción). Usa la clave de servicio, así que:
 *  - solo lo construye la ruta `app/api/app/upload/ventas/route.ts`, DESPUÉS de comprobar con la sesión de la persona origen, 2FA y
 *    condiciones, pertenencia, rol y plan (`handleSalesUpload`);
 *  - no recibe nunca una empresa ni un usuario del navegador: `entityId` y `userId` salen de la comprobación de acceso;
 *  - hace una sola cosa: llamar a esa función con los agregados ya validados y sumados (`toCommitPayload`).
 * El resultado de la base de datos no sale tal cual: quien llama clasifica el error con `classifyDbError`.
 */
export interface SalesCommitter {
  commit(entityId: string, userId: string, payload: CommitPayload): Promise<{ ok: true; importId: string; outcome: "created" | "duplicate" } | { ok: false; error: unknown }>;
}

export function createSalesCommitter(): SalesCommitter | null {
  const admin = createServiceClient();
  if (!admin) return null;
  return {
    async commit(entityId, userId, p) {
      try {
        const { data, error } = await admin.rpc("sales_import_commit", {
          p_entity: entityId,
          p_user: userId,
          p_source: p.source,
          p_parser_version: p.parserVersion,
          p_file_sha256: p.fileSha256,
          p_file_bytes: p.fileBytes,
          p_periods: p.periods,
          p_rows_read: p.rowsRead,
          p_rows_used: p.rowsUsed,
          // Los avisos que no descartan filas (ImportNotes) viajan en el mismo jsonb de recuentos: `parseSkipped` los ignora y `parseImportNotes` los lee.
          p_skipped: { ...p.skipped, ...p.notes },
          p_rows: p.rows,
        });
        if (error) return { ok: false, error };
        const row = Array.isArray(data) ? (data[0] as { import_id?: unknown; outcome?: unknown } | undefined) : undefined;
        if (!row || typeof row.import_id !== "string" || (row.outcome !== "created" && row.outcome !== "duplicate")) return { ok: false, error: { code: "unexpected_response" } };
        return { ok: true, importId: row.import_id, outcome: row.outcome };
      } catch (error) {
        return { ok: false, error };
      }
    },
  };
}
