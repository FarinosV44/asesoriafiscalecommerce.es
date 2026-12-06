import "server-only";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { sameOriginRequest } from "@/lib/security/same-origin";

/**
 * Comprobación de origen para acciones de servidor (además de la protección CSRF propia de Next). La usan el panel (/admin, a
 * través de src/server/admin/request-guard.ts) y la pantalla de aceptación de condiciones (LEGAL-2). Sin dependencias de /admin.
 */

// La regla (pura) vive en lib/security/same-origin.ts para que también la usen las rutas de subida del área privada.
export { sameOriginRequest };

/** Antes de leer la sesión o escribir nada: una petición de otro origen recibe la 404 de cualquier ruta. */
export async function assertSameOrigin(): Promise<void> {
  const h = await headers();
  if (!sameOriginRequest(h.get("origin"), h.get("host"), h.get("x-forwarded-host"))) notFound();
}
