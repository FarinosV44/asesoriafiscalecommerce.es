import "server-only";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { sameOriginRequest } from "@/lib/security/same-origin";

// La regla vive en `lib/security/same-origin.ts` (pura) para que también la usen las rutas de subida del área privada sin importar `server/admin`.
export { sameOriginRequest };

/** En las acciones del panel, antes de requireAdmin(): una petición de otro origen recibe la 404 de cualquier ruta. */
export async function assertSameOrigin(): Promise<void> {
  const h = await headers();
  if (!sameOriginRequest(h.get("origin"), h.get("host"), h.get("x-forwarded-host"))) notFound();
}

/**
 * ¿Navegación del propio sitio (clic en «Exportar CSV») o escrita a mano (none)? Otro sitio no puede provocar la descarga
 * ni leerla. Sin la cabecera (cliente que no es un navegador), no.
 */
export function sameSiteNavigation(secFetchSite: string | null): boolean {
  return secFetchSite === "same-origin" || secFetchSite === "none";
}
