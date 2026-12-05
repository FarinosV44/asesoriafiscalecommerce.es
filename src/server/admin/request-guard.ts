import "server-only";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

/** Primer valor de una cabecera que un proxy puede haber encadenado («a.example, b.internal»), como hace Next. */
const firstValue = (v: string | null | undefined): string | null => {
  const first = v?.split(",")[0]?.trim();
  return first ? first : null;
};

/**
 * Origen de la petición = el propio sitio (comprobación explícita añadida a la protección CSRF de las server actions).
 * Regla EXACTA de Next: el host esperado es el primer valor de X-Forwarded-Host y, solo si falta, el de Host; el Origin ha
 * de coincidir con él. No se aceptan los dos a la vez: un proxy que añada un X-Forwarded-Host distinto no abre el origen.
 */
export function sameOriginRequest(origin: string | null, host: string | null, forwardedHost?: string | null): boolean {
  const expected = (firstValue(forwardedHost) ?? firstValue(host))?.toLowerCase();
  if (!origin || !expected) return false;
  try {
    return new URL(origin).host.toLowerCase() === expected;
  } catch {
    return false;
  }
}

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
