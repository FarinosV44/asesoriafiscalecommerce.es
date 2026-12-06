import "server-only";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { sameOriginRequest } from "@/lib/security/same-origin";

/**
 * Comprobación de origen para las acciones de servidor fuera del panel (usuarios de la empresa, aceptar una invitación): añade a la
 * protección CSRF de Next la misma regla explícita que las acciones de /admin. Una petición de otro origen recibe la 404 de cualquier
 * ruta. Va ANTES de leer la sesión.
 */
export async function assertSameOrigin(): Promise<void> {
  const h = await headers();
  if (!sameOriginRequest(h.get("origin"), h.get("host"), h.get("x-forwarded-host"))) notFound();
}
