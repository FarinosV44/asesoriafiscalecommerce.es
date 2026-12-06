import "server-only";

/**
 * Comprobación de origen (sameOriginRequest, assertSameOrigin): vive en src/server/request-origin.ts, que también usa la pantalla de
 * aceptación de condiciones (LEGAL-2). En las acciones del panel, assertSameOrigin va antes de requireAdmin(): una petición de otro
 * origen recibe la 404 de cualquier ruta.
 */
export { assertSameOrigin, sameOriginRequest } from "@/server/request-origin";

/**
 * ¿Navegación del propio sitio (clic en «Exportar CSV») o escrita a mano (none)? Otro sitio no puede provocar la descarga
 * ni leerla. Sin la cabecera (cliente que no es un navegador), no.
 */
export function sameSiteNavigation(secFetchSite: string | null): boolean {
  return secFetchSite === "same-origin" || secFetchSite === "none";
}
