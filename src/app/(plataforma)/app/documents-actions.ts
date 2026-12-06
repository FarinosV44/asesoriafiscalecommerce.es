"use server";

import { revalidatePath } from "next/cache";
import { platformLang } from "@/lib/platform-i18n";
import { requireEntityAccess } from "@/server/app/entity";
import { allowDocumentAction } from "@/server/auth/limiters";
import { createDocumentWriter } from "@/server/documents/storage-writer";
import { deleteDocumentCore, downloadDocumentCore, updateDocumentCore, type DeleteResult, type DocActionDeps, type DownloadResult, type UpdateResult } from "@/server/documents/core";

/**
 * Acciones de los documentos de la empresa (D8). Una acción de servidor se puede invocar sin pasar por la página: cada una recibe
 * `entityId` explícito (nunca la cookie de empresa activa) y la lógica de `src/server/documents/core.ts` comprueba sesión con 2FA y
 * condiciones, pertenencia y rol, límite por titular y la entrada, y actúa con la sesión de la persona (RLS es la autorización). La
 * única excepción es tocar el bucket (quitar el objeto al borrar y firmar el enlace al descargar, H3): lo hace el escritor del servidor
 * (`storage-writer.ts`, construido por una fábrica), tras esas comprobaciones. Ningún texto de la base de datos llega al navegador.
 */
async function deps(withWriter: boolean): Promise<DocActionDeps> {
  const lang = await platformLang();
  return {
    lang,
    // Fábrica: el borrado y la descarga la llaman después de comprobar sesión, 2FA, rol y que la persona ve ese documento (la edición no
    // la usa). Hasta entonces no se crea el cliente de servicio.
    writer: withWriter ? createDocumentWriter : () => null,
    access: async (entityId, minRole) => {
      const a = await requireEntityAccess(entityId, minRole);
      return a ? { supabase: a.supabase, userId: a.user.id, role: a.role } : null;
    },
    allow: (userId) => allowDocumentAction(userId),
  };
}

/** Enlace de descarga de un minuto, con nombre de archivo seguro. */
export async function downloadDocument(input: { entityId: string; documentId: string }): Promise<DownloadResult> {
  return downloadDocumentCore(await deps(true), input);
}

/** Borra el objeto y después la fila; reintentable si se queda a medias. */
export async function deleteDocument(input: { entityId: string; documentId: string }): Promise<DeleteResult> {
  const result = await deleteDocumentCore(await deps(true), input);
  if (result.ok) revalidatePath("/app/documentos", "layout");
  return result;
}

/** Cambia nombre, categoría y caducidad. */
export async function updateDocument(input: { entityId: string; documentId: string; title: string; category: string; expiresOn: string }): Promise<UpdateResult> {
  const result = await updateDocumentCore(await deps(false), input);
  if (result.ok) revalidatePath("/app/documentos", "layout");
  return result;
}
