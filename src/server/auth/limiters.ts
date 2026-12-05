import { allow, exhausted } from "@/lib/leads/rate-limit";
import type { LimitScope } from "./email-access";

/**
 * Límites en memoria (por instancia) de los correos de acceso y de los cambios de seguridad, sobre el limitador de
 * `src/lib/leads/rate-limit.ts` (ventana fija por clave, con tope de claves). Los mismos valores que en AFD. La clave ya lleva
 * su ámbito; aquí se añade el prefijo de uso para no chocar con `lead:` ni `mcp:`.
 */
const WINDOW_15_MIN = 15 * 60_000;

/** Fracción del tope global por hora que puede gastar una sola IP: 1/5. */
const IP_SHARE_OF_GLOBAL = 5;

/** Tope global por hora de correos de acceso (todas las personas). Se lee en cada llamada: sin variable, 100. */
function globalPerHour(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.RATE_LIMIT_AUTH_EMAIL_PER_HOUR);
  return Number.isInteger(n) && n > 0 ? n : 100;
}

const LIMITS: Record<LimitScope, (env: NodeJS.ProcessEnv) => { max: number; windowMs: number }> = {
  /** Por IP (IPv6 por /48): 10 cada 15 min. */
  ip: () => ({ max: 10, windowMs: WINDOW_15_MIN }),
  /**
   * Por IP (IPv6 por /48) y hora: una quinta parte del tope global (mínimo 1). Una sola IP no puede agotar el presupuesto de
   * todos (auditoría S3); el tope global sigue protegiendo frente a muchas IP.
   */
  ip_hour: (env) => ({ max: Math.max(1, Math.floor(globalPerHour(env) / IP_SHARE_OF_GLOBAL)), windowMs: 60 * 60_000 }),
  /** Por operación y correo normalizado (sin +alias; Gmail sin puntos): 5 cada 15 min. */
  email: () => ({ max: 5, windowMs: WINDOW_15_MIN }),
  /** Sin IP fiable (sin X-Forwarded-For): solo por correo y más estricto, 3 cada 15 min. */
  email_strict: () => ({ max: 3, windowMs: WINDOW_15_MIN }),
  /**
   * Diario por operación y correo normalizado: ACCESS_DAILY_MAX (10), el mismo tope que email_log_claim aplica por titular. Se
   * comprueba antes de generateLink (que rota el token de una cuenta existente): ver auditoría S1.
   */
  email_day: () => ({ max: 10, windowMs: 24 * 60 * 60_000 }),
  /** Enlace de contraseña pedido desde la sesión abierta, por titular (id) y día: 5. Presupuesto propio, aparte de `email_day` de la recuperación pública. */
  user_day: () => ({ max: 5, windowMs: 24 * 60 * 60_000 }),
  /** Global: 100 por hora; si se supera, no se envía (falla cerrado) y el formulario dice «no disponible ahora». */
  global: (env) => ({ max: globalPerHour(env), windowMs: 60 * 60_000 }),
};

export function allowAccess(scope: LimitScope, key: string, env: NodeJS.ProcessEnv = process.env, now = Date.now()): boolean {
  const l = LIMITS[scope](env);
  return allow(`auth-email:${scope}:${key}`, l.max, l.windowMs, now);
}

/** Cambios de seguridad de una cuenta (nueva contraseña, 2FA): 5 por minuto y titular. */
export function allowAccountSecurity(userId: string, op: string, now = Date.now()): boolean {
  return allow(`account-security:${op}:${userId}`, 5, 60_000, now);
}

/** Cambios de los datos de empresa (Ajustes e incorporación): 20 por minuto y titular. */
export function allowProfileUpdate(userId: string, now = Date.now()): boolean {
  return allow(`profile-update:${userId}`, 20, 60_000, now);
}

/** Cambios de empresa activa (selector y lista): 60 por minuto y titular; protege las lecturas de pertenencia de quien repite la acción. */
export function allowEntitySwitch(userId: string, now = Date.now()): boolean {
  return allow(`entity-switch:${userId}`, 60, 60_000, now);
}

/** Acciones del calendario (marcar, plazos propios, recordatorios): 60 por minuto y titular. */
export function allowCalendarAction(userId: string, now = Date.now()): boolean {
  return allow(`calendar-action:${userId}`, 60, 60_000, now);
}

/**
 * Crear, sustituir o desactivar el enlace .ics: 10 por hora y titular (cada rotación invalida el enlace en uso).
 * `RATE_LIMIT_CALENDAR_FEED_PER_HOUR` lo sube solo para las pruebas de navegador (un entero positivo; otro valor vuelve a 10).
 */
export function allowCalendarFeedChange(userId: string, now = Date.now(), env: NodeJS.ProcessEnv = process.env): boolean {
  const n = Number(env.RATE_LIMIT_CALENDAR_FEED_PER_HOUR);
  return allow(`calendar-feed-change:${userId}`, Number.isInteger(n) && n > 0 ? n : 10, 60 * 60_000, now);
}

/**
 * Descargas del .ics por secreto (la clave es el resumen del secreto, nunca el secreto): 120 por hora. Un cliente de calendario
 * consulta cada pocas horas; Google Calendar comparte direcciones, así que las descargas válidas no se limitan por IP.
 */
export function allowCalendarFeedFetch(tokenHash: string, now = Date.now()): boolean {
  return allow(`calendar-feed:${tokenHash}`, 120, 60 * 60_000, now);
}

/** Intentos con un secreto desconocido, por IP (IPv6 por /48): 30 por hora. Frena el sondeo del espacio de secretos. */
export function allowCalendarFeedMiss(ipKey: string, now = Date.now()): boolean {
  return allow(`calendar-feed-miss:${ipKey}`, CALENDAR_FEED_MISS_MAX, 60 * 60_000, now);
}

const CALENDAR_FEED_MISS_MAX = 30;

/** ¿Agotó esta IP sus intentos fallidos? (solo consulta: no cuenta como uso). */
export function calendarFeedMissesExhausted(ipKey: string, now = Date.now()): boolean {
  return exhausted(`calendar-feed-miss:${ipKey}`, CALENDAR_FEED_MISS_MAX, now);
}
