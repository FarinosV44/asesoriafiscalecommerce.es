/**
 * Lectura del claim `amr` del JWT de Supabase (ya verificado con getClaims): cuándo y con qué método se autenticó la sesión.
 * Copia mínima de lo que usan los avisos de inicio de sesión (la plataforma de referencia las tiene en su módulo de reautenticación,
 * que llegará aquí con los derechos de datos); cuando exista, estas dos funciones deben salir de un solo sitio.
 */
interface AmrEntry {
  method: string;
  /** Milisegundos desde 1970 (el JWT los lleva en segundos). */
  at: number;
}

/** Entradas válidas del claim amr del JWT: [{ method, timestamp }]. Lo que no se entiende se descarta. */
function parseAmr(amr: unknown): AmrEntry[] {
  if (!Array.isArray(amr)) return [];
  const out: AmrEntry[] = [];
  for (const e of amr) {
    const x = e as { method?: unknown; timestamp?: unknown } | null;
    if (x && typeof x.method === "string" && typeof x.timestamp === "number" && Number.isFinite(x.timestamp) && x.timestamp > 0) {
      out.push({ method: x.method, at: x.timestamp * 1000 });
    }
  }
  return out;
}

const isSecondFactor = (method: string) => method === "totp" || method.startsWith("mfa/");

/**
 * Última autenticación PRIMARIA de la sesión (contraseña, Google, enlace; método y milisegundos). Los segundos factores no
 * cuentan: quien tiene la sesión puede activar un TOTP propio y verificarlo, y eso no demuestra nada sobre el titular.
 */
export function lastPrimaryAuth(amr: unknown): { method: string; at: number } | null {
  const primary = parseAmr(amr).filter((e) => !isSecondFactor(e.method));
  return primary.length ? primary.reduce((a, b) => (b.at > a.at ? b : a)) : null;
}

/** Primera y última autenticación primaria de la sesión (milisegundos), o null si no hay ninguna. */
export function sessionAuthTimes(amr: unknown): { startedAt: number; lastAt: number } | null {
  const primary = parseAmr(amr).filter((e) => !isSecondFactor(e.method));
  if (primary.length === 0) return null;
  return { startedAt: Math.min(...primary.map((e) => e.at)), lastAt: Math.max(...primary.map((e) => e.at)) };
}
