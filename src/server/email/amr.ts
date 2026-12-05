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

/**
 * Métodos con los que GoTrue marca una sesión nacida de un enlace de un solo uso del correo (`verifyOtp` con token_hash): el
 * de recuperación, el OTP genérico y la confirmación de alta (`email/signup`). Una sesión de contraseña (`password`) o de Google
 * (`oauth`) NO es de enlace. https://supabase.com/docs/guides/auth/auth-password-reset (la sesión nace al canjear el enlace).
 */
const LINK_SESSION_METHODS: ReadonlySet<string> = new Set(["recovery", "otp", "email/signup"]);

/** Ventana en la que una sesión de enlace sirve para elegir la contraseña nueva. */
export const RECOVERY_SESSION_WINDOW_MS = 15 * 60_000;

/**
 * ¿La sesión nació hace poco de un enlace del correo (recuperación o confirmación)? Mira la autenticación primaria MÁS RECIENTE
 * del amr verificado: quien entró con contraseña o con Google no puede cambiar la contraseña por la pantalla de recuperación
 * (una sesión robada o abandonada bastaría para fijar una contraseña nueva sin saber la antigua).
 */
export function recentLinkSession(amr: unknown, now: number, windowMs = RECOVERY_SESSION_WINDOW_MS): boolean {
  const last = lastPrimaryAuth(amr);
  return Boolean(last && LINK_SESSION_METHODS.has(last.method) && now - last.at <= windowMs && last.at - now <= 60_000);
}
