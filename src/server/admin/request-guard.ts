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
 * Como Next, se toma el PRIMER valor de X-Forwarded-Host; se acepta el origen que coincida con él o con Host (detrás de un
 * proxy que reescribe Host, el navegador manda Origin con el dominio público, que viene en X-Forwarded-Host).
 */
export function sameOriginRequest(origin: string | null, host: string | null, forwardedHost?: string | null): boolean {
  if (!origin) return false;
  const allowed = [firstValue(forwardedHost), firstValue(host)].filter((v): v is string => v !== null).map((v) => v.toLowerCase());
  if (allowed.length === 0) return false;
  try {
    return allowed.includes(new URL(origin).host.toLowerCase());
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
