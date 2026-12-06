/** Primer valor de una cabecera que un proxy puede haber encadenado («a.example, b.internal»), como hace Next. */
const firstValue = (v: string | null | undefined): string | null => {
  const first = v?.split(",")[0]?.trim();
  return first ? first : null;
};

/**
 * Origen de la petición = el propio sitio (comprobación explícita añadida a la protección CSRF de las server actions).
 * Regla EXACTA de Next: el host esperado es el primer valor de X-Forwarded-Host y, solo si falta, el de Host; el Origin ha
 * de coincidir con él. No se aceptan los dos a la vez: un proxy que añada un X-Forwarded-Host distinto no abre el origen.
 * Pura y sin imports de servidor: la usan el panel (`server/admin/request-guard.ts`) y las rutas de subida del área privada.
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
