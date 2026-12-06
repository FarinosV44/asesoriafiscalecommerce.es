import "server-only";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

/**
 * Comprobación de origen para acciones de servidor (además de la protección CSRF propia de Next). La usan el panel (/admin, a
 * través de src/server/admin/request-guard.ts) y la pantalla de aceptación de condiciones (LEGAL-2). Sin dependencias de /admin.
 */

/** Primer valor de una cabecera que un proxy puede haber encadenado («a.example, b.internal»), como hace Next. */
const firstValue = (v: string | null | undefined): string | null => {
  const first = v?.split(",")[0]?.trim();
  return first ? first : null;
};

/**
 * Origen de la petición = el propio sitio. Regla EXACTA de Next: el host esperado es el primer valor de X-Forwarded-Host y, solo si
 * falta, el de Host; el Origin ha de coincidir con él. No se aceptan los dos a la vez: un proxy que añada un X-Forwarded-Host
 * distinto no abre el origen.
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

/** Antes de leer la sesión o escribir nada: una petición de otro origen recibe la 404 de cualquier ruta. */
export async function assertSameOrigin(): Promise<void> {
  const h = await headers();
  if (!sameOriginRequest(h.get("origin"), h.get("host"), h.get("x-forwarded-host"))) notFound();
}
