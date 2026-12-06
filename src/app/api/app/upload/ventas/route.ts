import type { SupabaseClient } from "@supabase/supabase-js";
import { limitIp } from "@/lib/client-ip";
import { sameOriginRequest } from "@/lib/security/same-origin";
import { platformLang } from "@/lib/platform-i18n";
import { requireEntityAccessLimited } from "@/server/app/entity";
import { allowSalesUpload } from "@/server/auth/limiters";
import { featureAccess, loadEntityEntitlements } from "@/server/billing/entitlements";
import { createSalesCommitter } from "@/server/sales/commit";
import { handleSalesUpload, uploadIpKey } from "@/server/sales/upload";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Importación de ventas de una empresa: CSV genérico (D7), informe de IVA de Amazon y exportación de Shopify (IMPORT-UI). Esta ruta no pasa por el proxy (matcher de `src/proxy.ts`: el tope de
 * cuerpo de 128 KB truncaría el archivo), así que la guarda es entera de `handleSalesUpload`: mismo origen, sesión con 2FA y
 * condiciones, pertenencia y rol, límite por titular, función del plan de la fuente, aviso de encargado aceptado, número de partes del multipart, límites duros del lector. Tras eso,
 * el servidor escribe con `sales_import_commit` y la clave de servicio (`commit.ts`, único escritor; el cliente no puede llamarla).
 * Solo POST: cualquier otro método recibe 405 de Next.
 */
export async function POST(req: Request) {
  return handleSalesUpload(req, {
    lang: platformLang,
    sameOrigin: (r) => sameOriginRequest(r.headers.get("origin"), r.headers.get("host"), r.headers.get("x-forwarded-host")),
    // Sesión, después limitador por titular y al final la pertenencia (el contrato de D4/D9: quien repite no gasta lecturas de la base).
    access: async (entityId, minRole, allow) => {
      const r = await requireEntityAccessLimited(entityId, minRole, allow);
      if (!r.ok) return r.reason === "rate" ? "rate" : null;
      const a = r.access;
      return { userId: a.user.id, role: a.role, country: a.entity.country ?? null, client: a.supabase };
    },
    allow: (userId) => allowSalesUpload(userId),
    // Derechos de la empresa con la sesión de la persona (RPC `entity_entitlements`); con el cobro apagado, abierto.
    csvAllowed: async (access, entityId) => featureAccess(await loadEntityEntitlements(access.client as SupabaseClient, entityId), "csv_generico").allowed,
    // Amazon y Shopify: función `csv_marketplaces` (IMPORT-UI); la base de datos la vuelve a exigir en `sales_import_commit`.
    marketplacesAllowed: async (access, entityId) => featureAccess(await loadEntityEntitlements(access.client as SupabaseClient, entityId), "csv_marketplaces").allowed,
    // Único escritor (clave de servicio): el manejador llama a la fábrica DESPUÉS de sesión, 2FA, rol, plan y cabeceras.
    committer: createSalesCommitter,
    // IPv6 agrupada por /56 (como las claves del calendario de D6): quien controla un /64 cambia de /64 a voluntad.
    ip: (r) => uploadIpKey(limitIp(r.headers)),
    log: (e) => console.error("[sales-upload]", e.op, e.code ?? ""),
  });
}
