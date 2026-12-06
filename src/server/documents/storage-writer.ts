import { createServiceClient } from "@/lib/supabase/server";
import { DOCUMENTS_BUCKET, SIGNED_URL_SECONDS, type DocumentRegistration, type DocumentWriter } from "./core";

/**
 * ÚNICO escritor de objetos del bucket `entity-documents` (D8, auditoría F3). Usa la clave de servicio, así que:
 *  - solo lo construyen las dos puertas que ya han comprobado sesión con 2FA y condiciones, pertenencia y rol con la sesión de la
 *    persona: la ruta de subida (`app/api/app/upload/documentos/route.ts`) y las acciones de documentos
 *    (`app/(plataforma)/app/documents-actions.ts`, para el borrado);
 *  - no recibe nunca una ruta, un tipo ni una empresa del navegador: la ruta `<empresa>/<uuid>.<ext>` la construye el servidor con
 *    una empresa ya autorizada y el tipo sale de los bytes;
 *  - hace cuatro cosas y ninguna más: guardar un objeto nuevo (sin sobrescribir), quitarlo, firmar el enlace de descarga de uno
 *    (H3: el cliente no lee el bucket; el servidor firma DESPUÉS de leer la fila con la sesión de la persona) y dar de alta su fila
 *    con `document_register` (que solo admite service_role y comprueba en la base de datos que el objeto existe con ese tamaño).
 * Resultado: `sha256`, `size_bytes` y `verified_at` son hechos comprobados por el servidor, no afirmaciones del cliente (el cliente
 * no tiene INSERT, DELETE ni SELECT en el bucket).
 */
/** Plazo de cada llamada a Storage y a la base: `remove` y `exists` no admiten una señal propia (re-auditoría D8). */
export const STORAGE_TIMEOUT_MS = 30_000;

export function createDocumentWriter(): DocumentWriter | null {
  const admin = createServiceClient({ fetchTimeoutMs: STORAGE_TIMEOUT_MS });
  if (!admin) return null;
  const bucket = () => admin.storage.from(DOCUMENTS_BUCKET);
  return {
    async put(path, bytes, contentType) {
      try {
        const up = await bucket().upload(path, bytes, { contentType, upsert: false, cacheControl: "0" });
        return !up.error;
      } catch {
        return false;
      }
    },
    async remove(path) {
      try {
        const removed = await bucket().remove([path]);
        if (removed.error) return false;
        if (Array.isArray(removed.data) && removed.data.length > 0) return true;
        // `remove` no falla cuando no borra nada: solo `data: false` de `exists` autoriza a seguir.
        // storage-js devuelve `data: false` JUNTO con el error NoSuchKey cuando el objeto ya no está.
        const still = await bucket().exists(path);
        return still.data === false;
      } catch {
        return false;
      }
    },
    async sign(path, downloadName) {
      try {
        const { data, error } = await bucket().createSignedUrl(path, SIGNED_URL_SECONDS, { download: downloadName });
        return error || !data?.signedUrl ? null : data.signedUrl;
      } catch {
        return null;
      }
    },
    async register(r: DocumentRegistration) {
      try {
        const res = await admin.rpc("document_register", {
          p_entity: r.entityId,
          p_user: r.userId,
          p_path: r.path,
          p_title: r.title,
          p_category: r.category,
          p_mime: r.mime,
          p_size: r.size,
          p_sha256: r.sha256,
          p_country: null,
          p_issued_on: null,
          p_expires_on: r.expiresOn,
        });
        if (res.error) return { ok: false, error: res.error };
        return typeof res.data === "string" ? { ok: true, id: res.data } : { ok: false, error: new Error("document_register sin id") };
      } catch (error) {
        return { ok: false, error };
      }
    },
  };
}
