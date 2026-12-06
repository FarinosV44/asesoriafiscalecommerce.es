import { allow } from "@/lib/leads/rate-limit";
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

/** Acciones de usuarios de la empresa (invitar, revocar, cambiar rol, quitar, salir): 30 por minuto y titular. Va ANTES de leer pertenencias (docs/TEAM.md). */
export function allowTeamAction(userId: string, now = Date.now()): boolean {
  return allow(`team-action:${userId}`, 30, 60_000, now);
}

/** Aceptar una invitación (POST explícito): 10 por minuto y titular. Va antes de leer la cookie y de llamar a la base. */
export function allowInvitationAccept(userId: string, now = Date.now()): boolean {
  return allow(`invitation-accept:${userId}`, 10, 60_000, now);
}

/**
 * Página pública de la invitación (lee con service_role antes de iniciar sesión): 30 por minuto y por IP (`limitIp`: null si la IP no
 * es fiable, y entonces solo manda el tope global) y 600 por minuto en total. Va ANTES de la lectura de la base de datos.
 */
export function allowInvitationLookup(ip: string | null, now = Date.now()): boolean {
  if (ip && !allow(`invitation-lookup:ip:${ip}`, 30, 60_000, now)) return false;
  return allow("invitation-lookup:global", 600, 60_000, now);
}

/**
 * La misma consulta con sesión iniciada: 30 por minuto y PERSONA, sin tope global. Así quien ya está dentro no gasta (ni agota) el cupo
 * del anónimo, y una avalancha anónima no le impide ver su invitación. Va antes de la lectura de la base de datos.
 */
export function allowInvitationLookupUser(userId: string, now = Date.now()): boolean {
  return allow(`invitation-lookup:user:${userId}`, 30, 60_000, now);
}

/** Altas, ediciones y borrados de registros por país (D5): 60 por minuto y titular, aparte de los cambios de datos de empresa. */
export function allowRegistrationWrite(userId: string, now = Date.now()): boolean {
  return allow(`registration-write:${userId}`, 60, 60_000, now);
}

/** Cambios de empresa activa (selector y lista): 60 por minuto y titular; protege las lecturas de pertenencia de quien repite la acción. */
export function allowEntitySwitch(userId: string, now = Date.now()): boolean {
  return allow(`entity-switch:${userId}`, 60, 60_000, now);
}
