import { randomUUID } from "node:crypto";
import { limitIp } from "@/lib/client-ip";
import { platformLang } from "@/lib/platform-i18n";
import { loadEntityEntitlements } from "@/server/billing/entitlements";
import { requireEntityAccess } from "@/server/app/entity";
import { sameOriginRequest } from "@/lib/security/same-origin";
import { allowDocumentUpload } from "@/server/auth/limiters";
import { createDocumentWriter } from "@/server/documents/storage-writer";
import { handleDocumentUpload } from "@/server/documents/upload";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Subida de documentos de una empresa (D8). Esta ruta no pasa por el proxy (matcher de `src/proxy.ts`: el tope de cuerpo de 128 KB
 * truncaría el archivo), así que la guarda es entera de `handleDocumentUpload`: mismo origen, sesión con 2FA y condiciones,
 * pertenencia y rol, límite por titular, tipo real por los bytes; tras eso, el servidor escribe el objeto y da de alta la fila con la
 * clave de servicio (`storage-writer.ts`, único escritor del bucket; el cliente no tiene INSERT en el bucket).
 * Solo POST: cualquier otro método recibe 405 de Next.
 */
export async function POST(req: Request) {
  return handleDocumentUpload(req, {
    lang: platformLang,
    sameOrigin: (r) => sameOriginRequest(r.headers.get("origin"), r.headers.get("host"), r.headers.get("x-forwarded-host")),
    access: async (entityId, minRole) => {
      const a = await requireEntityAccess(entityId, minRole);
      return a ? { supabase: a.supabase, userId: a.user.id, role: a.role } : null;
    },
    allow: (userId) => allowDocumentUpload(userId),
    storageLimit: async (a, entityId) => {
      const e = await loadEntityEntitlements(a.supabase, entityId);
      return { enforced: e.enforced, limitMb: e.limits.storageMb };
    },
    newId: randomUUID,
    // Único escritor del bucket (clave de servicio): el manejador llama a la fábrica DESPUÉS de sesión, 2FA, rol y límites.
    writer: createDocumentWriter,
    // H5: tope de subidas simultáneas por IP (null si no hay una IP identificable: entonces valen el de la persona y el global).
    ip: (r) => limitIp(r.headers),
  });
}
