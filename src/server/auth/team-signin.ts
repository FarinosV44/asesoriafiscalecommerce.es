/**
 * Acceso del equipo en un solo paso (D-084): correo, contraseña y código TOTP de 6 dígitos en un único formulario
 * (/acceso/equipo/), para llegar a /admin/ sin pasar por /acceso/ y /acceso/mfa/. Lógica sin Next ni Supabase real (recibe
 * dobles), para poder probarla: el cableado vive en src/server/auth/team-signin-live.ts.
 *
 * No debilita D-071: la decisión final la toma la misma función pura que usan la guarda y el proxy, `decideAdminAccess`, con
 * hechos leídos de la sesión real (facts.ts). Esta pantalla solo ahorra un viaje; /admin/ sigue comprobándolo todo por su cuenta.
 *
 * Flujo (cualquier fallo termina igual: se cierra la sesión local y se devuelve `{ ok: false }`, sin motivo):
 *  1. límite por IP y por correo normalizado, ANTES de llamar a Supabase;
 *  2. validación del cuerpo (nunca se confía en el navegador);
 *  3. signInWithPassword con el cliente de sesión (cookies SSR);
 *  4. hechos con la sesión aal1 y decisión PREVIA: la misma decideAdminAccess pero dando por buenos el aal2 y el TOTP reciente.
 *     Si no es administrador activo con el correo en la lista (si hay), o su factor TOTP verificado no es exactamente el vinculado en
 *     staff.totp_factor_id, se deniega SIN intentar ningún código (un cliente con TOTP no puede usar esto de oráculo de su código);
 *  5. desafío y verificación del factor vinculado (el de la fila de staff, no «el primero» de la lista);
 *  6. hechos de nuevo (ahora aal2 con un TOTP recién superado) y decisión real; mismo usuario que en el paso 3.
 * Sin MFA exigido (solo el relajo de desarrollo local de mfaRequired) no se pide el código: lo decide decideAdminAccess.
 *
 * No revela nada: ni si el correo existe, ni si es del equipo, ni qué paso falló (el motivo solo va al registro del servidor, sin
 * correo, contraseña ni código). Los fallos esperan hasta un tiempo mínimo para que la duración no distinga «contraseña mala» de
 * «contraseña buena y código malo».
 */
import { normalizeTotp } from "@/lib/mfa";
import { ipLimitKey, limitEmailKey } from "./email-access";
import { decideAdminAccess, type AdminAccessFacts } from "@/server/admin/access";

/** Tiempo mínimo de una respuesta de fallo (el mismo que el de los correos de acceso). */
export const TEAM_SIGNIN_MIN_FAIL_MS = 1200;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/**
 * Solo ASCII imprimible en el correo de esta pantalla: `toLowerCase` de JavaScript y el de GoTrue (Go) discrepan con algunos caracteres
 * («İ» da dos en JS y «i» en Go), lo que multiplicaría las claves del límite por correo para una misma cuenta.
 */
const ASCII_PRINTABLE = /^[\x21-\x7e]+$/;
const EMAIL_MAX = 320;
/** Tope de la contraseña que se envía a Supabase (GoTrue admite 72 bytes; esto solo acota un cuerpo absurdo). */
const PASSWORD_MAX = 256;

export type TeamSignInResult = { ok: true } | { ok: false };

/** Lo mínimo que usamos de `supabase.auth` (el cliente real lo cumple de forma estructural). */
export interface TeamSignInAuth {
  signInWithPassword(c: { email: string; password: string }): Promise<{ error: unknown }>;
  /** Cierra la sesión de ESTE navegador (scope «local»): no toca las sesiones de la persona en otros dispositivos. */
  signOut(o: { scope: "local" }): Promise<unknown>;
  mfa: { challengeAndVerify(p: { factorId: string; code: string }): Promise<{ error: unknown }> };
}

export interface TeamSignInDeps {
  auth: TeamSignInAuth;
  /** Hechos de acceso de la sesión ACTUAL (facts.ts con el mismo cliente que ha iniciado sesión). Puede lanzar: se deniega. */
  loadFacts(): Promise<AdminAccessFacts>;
  /** Límite: true si se permite. */
  allow(scope: "ip" | "noip" | "email", key: string): boolean;
  /** IP de limitIp (null si no es identificable: rige entonces un cubo compartido y estrecho, `noip`, además del límite por correo). */
  ip: string | null;
  now(): number;
  sleep(ms: number): Promise<void>;
  /** El paso y, solo en los fallos de código y finales (la cuenta ya es del equipo), `user` con su id de usuario: nunca correo, contraseña, código ni id de factor. */
  log?(event: string, data: Record<string, string>): void;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Cuerpo válido o null. El código se normaliza igual que en /acceso/mfa/ («123 456» → «123456»). */
function parseInput(raw: unknown): { email: string; password: string; code: string } | null {
  if (!isObject(raw)) return null;
  const { email, password, code } = raw;
  if (typeof email !== "string" || typeof password !== "string" || typeof code !== "string") return null;
  const e = email.trim();
  if (!e || e.length > EMAIL_MAX || !EMAIL.test(e) || !ASCII_PRINTABLE.test(e)) return null;
  if (!password || password.length > PASSWORD_MAX) return null;
  const c = normalizeTotp(code);
  if (!/^\d{6}$/.test(c)) return null;
  return { email: e, password, code: c };
}

export async function teamSignInCore(deps: TeamSignInDeps, raw: unknown): Promise<TeamSignInResult> {
  const started = deps.now();

  const deny = async (step: string, userId?: string): Promise<TeamSignInResult> => {
    try {
      deps.log?.("team_signin_denied", userId ? { step, user: userId } : { step });
    } catch {
      // el registro no puede romper la respuesta
    }
    // Nunca queda una sesión aal1 (o una anterior) detrás de un intento fallido.
    try {
      await deps.auth.signOut({ scope: "local" });
    } catch {
      // sin sesión o sin red: la respuesta es la misma
    }
    const wait = TEAM_SIGNIN_MIN_FAIL_MS - (deps.now() - started);
    if (wait > 0) await deps.sleep(wait);
    return { ok: false };
  };

  try {
    // Sin IP identificable NO se salta el cubo por IP: un cubo compartido y estrecho (`noip`) acota a quien no se deja identificar.
    if (!(deps.ip ? deps.allow("ip", ipLimitKey(deps.ip)) : deps.allow("noip", "shared"))) return await deny("rate-ip");
    const input = parseInput(raw);
    if (!input) return await deny("input");
    if (!deps.allow("email", limitEmailKey(input.email))) return await deny("rate-email");

    const { error: signInError } = await deps.auth.signInWithPassword({ email: input.email, password: input.password });
    if (signInError) return await deny("credentials");

    const first = await deps.loadFacts();
    // Decisión previa: todo lo de D-071 salvo la frescura del segundo factor, que es lo que se va a comprobar ahora.
    const pre = decideAdminAccess({ ...first, aal: "aal2", totpFresh: true });
    if (!pre.ok) return await deny(`pre-${pre.reason}`);

    if (first.requireMfa) {
      // factorBoundExclusively ya lo garantiza la decisión previa: el factor vinculado existe y es el único verificado.
      const factorId = first.staff?.totpFactorId;
      if (!factorId) return await deny("unbound-factor");
      const { error: mfaError } = await deps.auth.mfa.challengeAndVerify({ factorId, code: input.code });
      if (mfaError) return await deny("code", first.user?.id);
    }

    const final = await deps.loadFacts();
    if (!first.user || final.user?.id !== first.user.id) return await deny("user-changed", first.user?.id);
    const decision = decideAdminAccess(final);
    if (!decision.ok) return await deny(`final-${decision.reason}`, first.user.id);
    return { ok: true };
  } catch {
    return await deny("error");
  }
}
