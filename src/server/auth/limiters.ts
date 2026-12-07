import { allow, exhausted } from "@/lib/leads/rate-limit";
import type { LimitScope } from "./email-access";
import { groupIpKey } from "./ip-group";

/**
 * Límites en memoria (por instancia) de los correos de acceso y de los cambios de seguridad, sobre el limitador de
 * `src/lib/leads/rate-limit.ts` (ventana fija por clave). Los mismos valores que en AFD. El PREFIJO de cada clave es su ámbito y
 * cada ámbito tiene su mapa de claves (R1, D-077): las claves de `auth-ip`, `auth-email_day`, `registration-write`… no comparten
 * mapa con `lead:` ni entre sí, y los ámbitos de alto valor fallan cerrado al llenarse (nunca liberan a quien está limitado).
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
   * Por IP (IPv6 por /48) y dirección (operación:correo normalizado) y día: 4. Es el cupo que una sola IP puede gastar sobre la
   * dirección de otra persona (R2): muy por debajo del diario de la dirección (10), de modo que hacen falta al menos tres IP
   * distintas para agotarlo. Se comprueba ANTES que `email` y `email_day`: quien ya ha agotado el suyo no gasta el de la dirección.
   */
  ip_email: () => ({ max: 4, windowMs: 24 * 60 * 60_000 }),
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
  return allow(`auth-${scope}:${key}`, l.max, l.windowMs, now);
}

/**
 * Pantalla de acceso del equipo (/acceso/equipo/: correo, contraseña y código TOTP en un solo formulario). CADA envío cuenta, acierte
 * o no, y antes de llamar a Supabase: por IP (IPv6 por /48), 10 cada 15 min, y por correo normalizado (limitEmailKey), 6 cada 15 min
 * desde cualquier IP (el tope que frena la adivinación de la contraseña repartida entre IP; a cambio, quien conozca el correo puede
 * bloquear 15 min esa pantalla al titular, que mantiene /acceso/ y /acceso/mfa/). Mapa lleno: `auth-team-email` EXPULSA la más antigua
 * (como `auth-email*`, R1/F1: una avalancha de correos inventados no puede dejar fuera al administrador real; llenarlo exige 50.000
 * claves distintas con ≤ 10 envíos por IP y 15 min y el cubo `noip` compartido), mientras que `auth-team-ip` y `auth-team-noip` fallan
 * cerrado. Sin IP identificable rige `noip`: un solo cubo compartido de 20 cada 15 min (acota, no sustituye al de IP).
 */
export function allowTeamSignIn(scope: "ip" | "noip" | "email", key: string, now = Date.now()): boolean {
  if (scope === "ip") return allow(`auth-team-ip:${key}`, 10, WINDOW_15_MIN, now);
  // Sin IP identificable: UN cubo compartido y estrecho (20 cada 15 min en total, la clave es fija), para que quien no se deja
  // identificar no pueda llenar el mapa de correos ni saltarse el límite por IP.
  if (scope === "noip") return allow("auth-team-noip:shared", 20, WINDOW_15_MIN, now);
  return allow(`auth-team-email:${key}`, 6, WINDOW_15_MIN, now);
}

/** Cambios de seguridad de una cuenta (nueva contraseña, 2FA): 5 por minuto y titular. */
export function allowAccountSecurity(userId: string, op: string, now = Date.now()): boolean {
  return allow(`account-security:${op}:${userId}`, 5, 60_000, now);
}

/** Subidas de documentos (D8): 10 por minuto y titular (cada una retiene hasta 10 MB en memoria). */
export function allowDocumentUpload(userId: string, now = Date.now()): boolean {
  return allow(`doc-upload:${userId}`, 10, 60_000, now);
}

/** Descargas, ediciones y borrados de documentos (D8): 60 por minuto y titular. */
export function allowDocumentAction(userId: string, now = Date.now()): boolean {
  return allow(`doc-action:${userId}`, 60, 60_000, now);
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

/**
 * Cantidades de EPR (`/app/epr/`): 60 ENVÍOS por minuto y titular, aparte de los registros. Un envío de «Guardar cantidades» lleva
 * hasta 6 materiales (una escritura cada uno), así que el techo real son 360 filas por minuto y titular; un borrado cuenta como un
 * envío. Se cuenta por envío y no por línea porque el limitador se consulta una vez, antes de leer la pertenencia (el coste que
 * protege), y la base de datos ya limita por sí sola las filas por empresa y las altas por plan.
 */
export function allowEprWrite(userId: string, now = Date.now()): boolean {
  return allow(`epr-write:${userId}`, 60, 60_000, now);
}

/** Cambios de empresa activa (selector y lista): 60 por minuto y titular; protege las lecturas de pertenencia de quien repite la acción. */
export function allowEntitySwitch(userId: string, now = Date.now()): boolean {
  return allow(`entity-switch:${userId}`, 60, 60_000, now);
}

/**
 * Altas, cambios y borrados de productos GPSR (`/app/productos/`): 60 envíos por minuto y titular, aparte de los registros y de EPR. Un
 * envío es una escritura; el limitador se consulta una vez, antes de leer la pertenencia (el coste que protege), y la base de datos
 * ya limita por sí sola las filas por empresa (2.000 productos) y las altas por plan.
 */
export function allowProductWrite(userId: string, now = Date.now()): boolean {
  return allow(`product-write:${userId}`, 60, 60_000, now);
}

/** Altas, ediciones y borrados de ventas manuales y de importaciones (D7): 60 por minuto y titular. */
export function allowSalesWrite(userId: string, now = Date.now()): boolean {
  return allow(`sales-write:${userId}`, 60, 60_000, now);
}

/**
 * Subidas de ventas (D7 e IMPORT-UI): 10 por minuto y titular. Cada importación son dos envíos (vista previa y guardado) y cada uno retiene
 * hasta 20 MB en memoria mientras se lee; los topes de subidas simultáneas (1 por persona, 2 por IP, 3 en total) acotan la memoria.
 */
export function allowSalesUpload(userId: string, now = Date.now()): boolean {
  return allow(`sales-upload:${userId}`, 10, 60_000, now);
}

/**
 * Descargas de informes en CSV (unidad REPORTS, `/app/informes/csv/`): 20 por minuto y titular. Cada descarga lee las tablas de la empresa
 * con la sesión de la persona; el limitador se consulta después de verificar la sesión y ANTES de leer la pertenencia.
 */
export function allowReportExport(userId: string, now = Date.now()): boolean {
  return allow(`report-export:${userId}`, 20, 60_000, now);
}

/** Solicitudes de servicio de `/app/servicios/` (unidad D9): 6 por minuto y titular, además del tope diario de la base de datos. */
export function allowServiceRequest(userId: string, now = Date.now()): boolean {
  return allow(`service-request:${userId}`, 6, 60_000, now);
}

/** Mensajes en un expediente (unidad D9): 20 por minuto y titular, además del tope por hora y por día de la base de datos. */
export function allowCaseMessage(userId: string, now = Date.now()): boolean {
  return allow(`case-message:${userId}`, 20, 60_000, now);
}

/** Acciones del calendario (marcar, plazos propios, recordatorios): 60 por minuto y titular. */
export function allowCalendarAction(userId: string, now = Date.now()): boolean {
  return allow(`calendar-action:${userId}`, 60, 60_000, now);
}

/**
 * Crear, sustituir o desactivar el enlace .ics: 10 por hora y titular (cada rotación invalida el enlace en uso).
 * `RATE_LIMIT_CALENDAR_FEED_PER_HOUR` lo sube SOLO para las pruebas de navegador: se ignora en producción (`SITE_ENV=production`) a
 * menos que `E2E_ALLOW_RATE_LIMIT_OVERRIDE=true`, y como mucho llega a 1000 (un entero positivo; otro valor vuelve a 10).
 */
export function calendarFeedChangeMax(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.RATE_LIMIT_CALENDAR_FEED_PER_HOUR);
  if (!Number.isInteger(n) || n <= 0) return 10;
  if (env.SITE_ENV === "production" && env.E2E_ALLOW_RATE_LIMIT_OVERRIDE !== "true") return 10;
  return Math.min(n, 1000);
}

export function allowCalendarFeedChange(userId: string, now = Date.now(), env: NodeJS.ProcessEnv = process.env): boolean {
  return allow(`calendar-feed-change:${userId}`, calendarFeedChangeMax(env), 60 * 60_000, now);
}

/**
 * Descargas del .ics por secreto (la clave es el resumen del secreto, nunca el secreto): 120 por hora. Un cliente de calendario
 * consulta cada pocas horas; Google Calendar comparte direcciones, así que las descargas válidas no se limitan por IP.
 */
export function allowCalendarFeedFetch(tokenHash: string, now = Date.now()): boolean {
  return allow(`calendar-feed:${tokenHash}`, 120, 60 * 60_000, now);
}

/**
 * Intentos con un secreto BIEN FORMADO que la base de datos no reconoció, por IP (IPv6 agrupado por /64, como en
 * `src/lib/client-ip.ts`): 30 por hora. Frena el sondeo del espacio de secretos. Un secreto VÁLIDO y conocido se sirve siempre
 * (el cupo solo decide entre 404 y 429 para los que fallan). Sin IP identificable (`null`) NO se aplica este cubo: esas búsquedas
 * ya las limitan el cupo global y el tope en vuelo, y un cubo compartido por todos los anónimos dejaría sin servicio a todo el mundo.
 */
export function allowCalendarFeedMiss(ipKey: string | null, now = Date.now()): boolean {
  if (ipKey === null) return true;
  return allow(missKey(ipKey), CALENDAR_FEED_MISS_MAX, 60 * 60_000, now);
}

/**
 * Peticiones MAL FORMADAS (no son un secreto: ni llegan a la base), en un cubo aparte del anterior: 30 por IP y hora, o 20 por hora
 * globales sin IP. Así el ruido de formato no gasta el cupo de las búsquedas bien formadas ni las bloquea (auditoría D6, L1).
 */
export function allowCalendarFeedMalformed(ipKey: string | null, now = Date.now()): boolean {
  return allow(malformedKey(ipKey), malformedMax(ipKey), 60 * 60_000, now);
}

const CALENDAR_FEED_MISS_MAX = 30;
const CALENDAR_FEED_MALFORMED_MAX = 30;
const CALENDAR_FEED_MALFORMED_MAX_NO_IP = 20;
/** IPv6 agrupada por /56 en las claves del calendario (fallos, mal formadas y hueco en vuelo); IPv4 tal cual. */
const calIp = (ipKey: string) => groupIpKey(ipKey, 56);
const missKey = (ipKey: string) => `calendar-feed-miss:${calIp(ipKey)}`;
const malformedKey = (ipKey: string | null) => (ipKey ? `calendar-feed-malformed:${calIp(ipKey)}` : "calendar-feed-malformed-global:no-ip");
const malformedMax = (ipKey: string | null) => (ipKey ? CALENDAR_FEED_MALFORMED_MAX : CALENDAR_FEED_MALFORMED_MAX_NO_IP);

/**
 * Búsquedas en la base de datos de resúmenes NO conocidos (la memoria de `src/server/calendar/feed-cache.ts` no los reconoce), por
 * proceso y minuto, sea cual sea la IP: muchas IP, cada una dentro de su cupo, no pueden multiplicar la carga sobre
 * `calendar_feed_resolve`. Los enlaces conocidos no gastan este cupo. Un enlace válido pero no visto hace poco (arranque en frío)
 * recibe 429 con Retry-After corto mientras dura el exceso.
 */
export const CALENDAR_FEED_UNKNOWN_LOOKUPS_PER_MINUTE = 600;
export function allowCalendarFeedUnknownLookup(now = Date.now()): boolean {
  return allow("calendar-feed-unknown-lookup", CALENDAR_FEED_UNKNOWN_LOOKUPS_PER_MINUTE, 60_000, now);
}

/**
 * Búsquedas frías EN VUELO por IP (clave `ip ?? "no-ip"`). El cupo de fallos por hora solo se anota cuando la base responde: sin
 * este tope, una ráfaga concurrente de una sola IP pasa toda antes de que se anote ninguna y agota el cupo global para todos
 * (auditoría D6, M1). Se toma ANTES de esperar a la base y se libera en `finally`; devuelve `null` si la IP ya tiene el máximo.
 */
export const CALENDAR_FEED_COLD_INFLIGHT_PER_IP = 3;
const coldInflight = new Map<string, number>();
export function acquireCalendarFeedColdLookup(ipKey: string | null): (() => void) | null {
  const key = ipKey === null ? "no-ip" : calIp(ipKey);
  const n = coldInflight.get(key) ?? 0;
  if (n >= CALENDAR_FEED_COLD_INFLIGHT_PER_IP) return null;
  coldInflight.set(key, n + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const left = (coldInflight.get(key) ?? 1) - 1;
    if (left <= 0) coldInflight.delete(key);
    else coldInflight.set(key, left);
  };
}

/** ¿Agotó esta IP sus intentos fallidos con secretos bien formados? Sin IP, nunca (solo consulta: no cuenta como uso). */
export function calendarFeedMissesExhausted(ipKey: string | null, now = Date.now()): boolean {
  return ipKey === null ? false : exhausted(missKey(ipKey), CALENDAR_FEED_MISS_MAX, now);
}

/** ¿Agotó esta IP (o el cupo global sin IP) sus peticiones mal formadas? (solo consulta: no cuenta como uso). */
export function calendarFeedMalformedExhausted(ipKey: string | null, now = Date.now()): boolean {
  return exhausted(malformedKey(ipKey), malformedMax(ipKey), now);
}
