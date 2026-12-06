import { randomBytes } from "node:crypto";
import { authCopy } from "@/content/platform/auth-copy";
import { parseCompany } from "@/lib/auth/company";
import { validateEmail, validateNewPassword } from "@/lib/auth/validate";
import type { PlatformLang } from "@/lib/platform-lang";
import { safeNext } from "@/lib/safe-next";
import { renderAccessEmail } from "@/server/email/auth-templates";
import type { DeliverRequest } from "@/server/email/deliver";
import { emailBaseUrl } from "@/server/email/layout";
import { defaultLog } from "@/server/email/resend";
import { groupIpKey } from "./ip-group";
import { SIGNUP_META_KEYS } from "./profile-sync";

/**
 * Correos de ACCESO (confirmar el alta y crear una contraseña nueva) con nuestra plantilla y por Resend, sin SMTP ni plantillas
 * en el panel de Supabase. Ver docs/EMAIL.md, apartado «Correos de acceso». Portado de AFD (D-062) con tres cambios:
 * idioma (inglés o español, `deps.lang`, D-066), datos de empresa del alta (en los metadatos del usuario) y rutas de ECC.
 *
 * Solo en el modo Resend (hay RESEND_API_KEY y SUPABASE_SERVICE_ROLE_KEY): `auth.admin.generateLink` con service role crea el
 * usuario (alta) o el token (recuperación) SIN enviar correo y devuelve `properties.hashed_token`; enviamos nuestro correo con
 * el enlace propio `/auth/confirm/?token_hash=…&type=…&next=…` (página que verifica desde el navegador al pulsar un botón).
 * Referencias: https://supabase.com/docs/reference/javascript/auth-admin-generatelink y el código de GoTrue
 * (https://github.com/supabase/auth/blob/master/internal/api/mail.go: no envía correo; `email_exists` si el correo ya está
 * confirmado; la contraseña solo se valida si el correo es nuevo; `user_not_found` en la recuperación de un correo desconocido).
 * Sin modo Resend, los formularios llaman a Supabase desde el navegador como siempre (límites de Supabase por IP del usuario) y
 * estas funciones responden «no disponible» sin llamar a nada.
 *
 * No revela si un correo tiene cuenta: misma respuesta y tiempo mínimo igual (ACCESS_MIN_RESPONSE_MS); el envío va después de
 * responder. Límites por IP (/48 en IPv6), por correo normalizado y un tope global que falla cerrado. Sin Next: se prueba con dobles.
 */
export const ACCESS_MIN_RESPONSE_MS = 1200;
/** Tras confirmar el alta: `/auth/continue/` copia los datos de empresa al perfil y lleva a la bienvenida (src/lib/auth/confirm.ts). */
export const SIGNUP_NEXT = "/auth/continue/";
export const RECOVERY_NEXT = "/recuperar/nueva/";
/** Tope diario por titular y tipo en email_log (además de los límites en memoria). */
export const ACCESS_DAILY_MAX = 10;
/**
 * Tope diario del enlace de contraseña pedido desde la sesión abierta (`requestOwnPasswordLinkCore`): holgura sobre ACCESS_DAILY_MAX
 * para que quien agote el tope de la recuperación pública de una dirección no deje sin enlace a su titular conectado.
 */
export const OWN_LINK_DAILY_MAX = ACCESS_DAILY_MAX + 5;
/** Tope diario en email_log de TODO enlace de contraseña (público y propio): la suma de los dos presupuestos en memoria (10 por dirección + 5 por titular). */
const RECOVERY_LOG_DAILY_MAX = OWN_LINK_DAILY_MAX;
const PASSWORD_MAX = 200;
const NEXT_MAX = 500;

/** Claves de empresa a borrar de una cuenta sin confirmar que ya existía (en GoTrue, `null` en user_metadata borra la clave). */
const EMPTY_COMPANY_DATA = { [SIGNUP_META_KEYS.company]: null, [SIGNUP_META_KEYS.country]: null, [SIGNUP_META_KEYS.vat]: null } as const;

/*
 * El alta no lleva ninguna aceptación (D-072): ni casillas en el formulario ni marcas en los metadatos. Quien rellena el alta puede no
 * ser quien controla el buzón, así que las condiciones, la declaración empresarial y la política de privacidad se aceptan en
 * /aceptar-condiciones/, ya con sesión (accept_terms y accept_privacy_policy). La base de datos tampoco lee esas marcas.
 */
export type AccessResult = { ok: true } | { ok: false; field?: "email" | "password" | "company" | "country" | "vat"; message: string };

type AuthError = { message: string; code?: string; status?: number } | null;

/** Lo que usamos de `auth.admin` (service role). El cliente real lo cumple de forma estructural. */
export interface AdminLinkApi {
  generateLink(
    p:
      | { type: "signup"; email: string; password: string; options: { data: Record<string, unknown>; redirectTo: string } }
      | { type: "recovery"; email: string; options: { redirectTo: string } },
  ): Promise<{
    data: { properties: { hashed_token: string } | null; user: AdminLinkUser | null } | null;
    error: AuthError;
  }>;
  updateUserById(id: string, attrs: { password?: string; user_metadata?: Record<string, unknown> }): Promise<{ error: AuthError }>;
}

/** Lo que usamos del usuario que devuelve generateLink (GoTrue: created_at y confirmation_sent_at son ISO 8601). */
export interface AdminLinkUser {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  invited_at?: string | null;
  created_at?: string | null;
  confirmation_sent_at?: string | null;
}

/**
 * ¿Lo ha creado ESTA llamada de generateLink? GoTrue pone `confirmation_sent_at` = ahora en cada llamada y `created_at` solo al
 * crear el usuario: si ambos están a pocos segundos, el usuario es nuevo; si `created_at` es anterior, la cuenta ya existía sin
 * confirmar (quizá creada por otra persona). Sin las dos fechas o con un formato raro se trata como EXISTENTE (falla cerrado:
 * el peor caso es pedir la contraseña al confirmar, nunca fijar la de quien escribe). No verificado contra un GoTrue real.
 */
export const NEW_USER_WINDOW_MS = 3000;
export function createdByThisCall(user: Pick<AdminLinkUser, "created_at" | "confirmation_sent_at">): boolean {
  const created = Date.parse(user.created_at ?? "");
  const sent = Date.parse(user.confirmation_sent_at ?? "");
  if (!Number.isFinite(created) || !Number.isFinite(sent)) return false;
  const gap = sent - created;
  return gap >= -NEW_USER_WINDOW_MS && gap <= NEW_USER_WINDOW_MS;
}

/**
 * Ámbitos de límite: "ip" (clave = IP o prefijo /48, ventana corta), "ip_hour" (la misma clave, por hora y con tope de una
 * fracción del global: una sola IP no agota el presupuesto de todos), "ip_email" (IP o /48 más operación:correo, por día: lo que una
 * sola IP puede gastar sobre la dirección de otra persona, R2), "email" (operación:correo normalizado), "email_strict"
 * (igual, más estricto, cuando no hay IP fiable), "email_day" (el tope diario por titular, ACCESS_DAILY_MAX, comprobado ANTES de
 * llamar a generateLink: esa llamada rota el token de una cuenta existente, así que una dirección con el tope agotado no puede
 * quedarse sin el enlace que ya tenía), "user_day" (presupuesto propio del enlace «enviarme un enlace» de la sesión abierta, por
 * id de titular y día: no toca los de la recuperación pública por dirección) y "global" (todos los envíos de acceso).
 */
export type LimitScope = "ip" | "ip_hour" | "ip_email" | "email" | "email_strict" | "email_day" | "user_day" | "global";

/** Reserva de un envío: `send` lo entrega después de responder; `release` anota la reserva como fallida si el paso intermedio no salió. */
export interface EmailReservation {
  send(render: DeliverRequest["render"]): void;
  release(): void;
}

export interface AccessDeps {
  /** auth.admin con service role: solo en modo Resend; null = sin modo Resend. */
  admin: AdminLinkApi | null;
  /** Programa el envío de nuestro correo DESPUÉS de responder (nunca lanza ni retrasa la respuesta). */
  queueEmail(req: DeliverRequest): void;
  /**
   * Reserva el hueco en email_log ANTES de dar un paso irreversible (generar el enlace rota el token de la cuenta). Solo para quien ya
   * se conoce (el enlace propio de la sesión abierta): la recuperación pública no sabe el titular hasta después de `generateLink`.
   * `ok: false`: `limit` (el presupuesto lo rechaza) o `unavailable` (sin correo ni registro de envíos).
   */
  reserveEmail?(req: Omit<DeliverRequest, "render">): Promise<{ ok: true; reservation: EmailReservation } | { ok: false; reason: "limit" | "unavailable" }>;
  /** Límite: true si se permite. */
  allow(scope: LimitScope, key: string): boolean;
  /**
   * Límite PERSISTENTE por dirección (R1, D-077): cuántos correos de acceso de ese tipo lleva ya HOY la cuenta de esa dirección
   * (recuento en email_log, que sobrevive a reinicios y a una avalancha de claves en memoria). `null` = no se pudo saber (se sigue:
   * los límites en memoria y el tope global siguen vigentes). Sin esta función no hay comprobación persistente.
   */
  sentToday?(kind: "auth_signup" | "auth_recovery", email: string): Promise<number | null>;
  /** IP de clientIp (IPv6 ya agrupada en /64); "unknown" o "invalid" si no hay cabecera fiable. */
  ip: string;
  siteUrl: string;
  /** Idioma de la petición (cookie o Accept-Language), decidido en el servidor: nunca viene del cuerpo. */
  lang: PlatformLang;
  now(): number;
  sleep(ms: number): Promise<void>;
  newId?(): string;
  log?(event: string, data: Record<string, unknown>): void;
}

/** Enlace de nuestros correos: /auth/confirm/ con el hash del token, el tipo y un destino interno (safeNext). */
export function confirmLink(siteUrl: string, tokenHash: string, type: "signup" | "recovery", next: string): string {
  const q = new URLSearchParams({ token_hash: tokenHash, type, next: safeNext(next) });
  return `${emailBaseUrl({ baseUrl: siteUrl })}/auth/confirm/?${q.toString()}`;
}

/** redirectTo de generateLink (no lo usamos en nuestro enlace; Supabase lo exige en la lista de redirecciones o usa el Site URL). */
export function callbackLink(siteUrl: string, next: string): string {
  return `${emailBaseUrl({ baseUrl: siteUrl })}/auth/callback/?next=${encodeURIComponent(safeNext(next))}`;
}

/** Clave de IP para el límite: IPv4 tal cual; IPv6 (ya en /64 por clientIp) agrupada en /48. */
export function ipLimitKey(ip: string): string {
  return groupIpKey(ip, 48);
}

/** Correo normalizado SOLO para la clave del límite: minúsculas, sin «+alias» y, en Gmail, sin puntos. */
export function limitEmailKey(email: string): string {
  const lower = email.trim().toLowerCase();
  const at = lower.lastIndexOf("@");
  if (at < 1) return lower;
  let local = lower.slice(0, at).split("+")[0] || lower.slice(0, at);
  let domain = lower.slice(at + 1);
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") local = local.replaceAll(".", "");
  return `${local}@${domain}`;
}

const UNTRUSTED_IPS = new Set(["unknown", "invalid"]);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const newUuid = () => globalThis.crypto.randomUUID();

async function padTo(deps: AccessDeps, started: number) {
  const wait = ACCESS_MIN_RESPONSE_MS - (deps.now() - started);
  if (wait > 0) await deps.sleep(wait);
}

function emailField(raw: unknown, deps: AccessDeps): { email: string } | Extract<AccessResult, { ok: false }> {
  const m = authCopy(deps.lang).validation;
  if (typeof raw !== "string" || raw.length > 320) return { ok: false, field: "email", message: m.emailFormat };
  const email = raw.trim();
  const err = validateEmail(email, m);
  return err ? { ok: false, field: "email", message: err } : { email };
}

/**
 * Límites en memoria por IP y dirección. Sin IP fiable no se usa una clave compartida por todos (bloquearía a todos), sino un
 * límite por correo más estricto.
 *
 * Orden (R1/R2, D-077): primero los ámbitos que SOLO dependen de la IP y se sale en el primero que se agota, sin crear ni gastar
 * ninguna clave por dirección de correo (una IP agotada no puede ocupar mapa ni cupo de las direcciones de otros). Después el cupo de
 * ESA IP sobre ESA dirección (`ip_email`) y el de la dirección en ventana corta (`email`). El diario de la dirección (`email_day`)
 * cuenta solo si pasó todo lo demás: una IP que ya no puede enviar no lo gasta, así que ninguna IP sola puede bloquear 24 h la
 * dirección de otra persona. (La comprobación persistente por dirección va aparte: `overPersistentLimit`.)
 */
function limited(deps: AccessDeps, op: "signup" | "recovery", email: string): boolean {
  const key = `${op}:${limitEmailKey(email)}`;
  if (UNTRUSTED_IPS.has(deps.ip)) {
    (deps.log ?? defaultLog)("auth_access_no_ip", { kind: op });
    // Diario por correo: el mismo tope que aplica email_log_claim al enviar (que solo conoce al titular DESPUÉS de generateLink).
    return !deps.allow("email_strict", key) || !deps.allow("email_day", key);
  }
  const ipKey = ipLimitKey(deps.ip);
  if (!deps.allow("ip", ipKey) || !deps.allow("ip_hour", ipKey)) return true;
  if (!deps.allow("ip_email", `${ipKey}|${key}`) || !deps.allow("email", key)) return true;
  return !deps.allow("email_day", key);
}

/**
 * ¿Lleva esta dirección el tope diario de correos de acceso? Se consulta ANTES de generateLink (que rota el token de una cuenta
 * existente) y de enviar nada. Si lo lleva, no se hace nada y quien llama responde igual que si todo hubiera ido bien: la respuesta
 * no puede distinguir una dirección con tope agotado de una sin cuenta. Si la base de datos no responde, se sigue (falla abierto: lo
 * acotan los límites en memoria y el tope global) y se avisa.
 */
async function overPersistentLimit(deps: AccessDeps, kind: "auth_signup" | "auth_recovery", email: string): Promise<boolean> {
  if (!deps.sentToday) return false;
  const log = deps.log ?? defaultLog;
  let n: number | null;
  try {
    n = await deps.sentToday(kind, email.trim().toLowerCase());
  } catch {
    n = null;
  }
  if (n === null || typeof n !== "number" || !Number.isFinite(n) || n < 0) {
    log("auth_access_persist_unavailable", { kind });
    return false;
  }
  if (n < ACCESS_DAILY_MAX) return false;
  log("auth_access_persist_limit", { kind });
  return true;
}

/**
 * Tope global de envíos de acceso: si se supera, no se llama a Supabase ni se envía nada (falla cerrado) y se responde con un
 * «ahora no está disponible, inténtalo más tarde» sincero: no depende de si el correo tiene cuenta, así que no revela nada, y
 * quien no recibiría el correo no se queda esperando uno que no llegará.
 */
function overGlobal(deps: AccessDeps, kind: "auth_signup" | "auth_recovery"): boolean {
  if (deps.allow("global", "access")) return false;
  (deps.log ?? defaultLog)("auth_access_global_limit", { kind });
  return true;
}

const isExisting = (e: NonNullable<AuthError>) => e.code === "email_exists" || e.code === "user_already_exists" || /already (been )?registered|already exists/i.test(e.message);
/** Errores que GoTrue solo da con correos NUEVOS (valida la contraseña y los datos al crear): se tratan en silencio. */
const isNewOnlyValidation = (e: NonNullable<AuthError>) => e.code === "weak_password" || e.code === "validation_failed" || /password/i.test(e.message);
const isRateLimited = (e: NonNullable<AuthError>) => e.status === 429 || /rate.?limit|too many/i.test(`${e.code ?? ""} ${e.message}`);

/**
 * Alta con correo y contraseña (y «Reenviar el correo» con `resend: true`). Entrada sin confiar en el cliente: { email,
 * password, companyName, country, vatNumber?, resend?, next? } (otras claves, como casillas antiguas, se ignoran).
 */
export async function signUpWithEmailCore(deps: AccessDeps, raw: unknown): Promise<AccessResult> {
  const log = deps.log ?? defaultLog;
  const copy = authCopy(deps.lang);
  const FAILED: AccessResult = { ok: false, message: copy.server.failed };
  const TOO_MANY: AccessResult = { ok: false, message: copy.server.tooMany };
  const OK: AccessResult = { ok: true };
  const UNAVAILABLE_LATER: AccessResult = { ok: false, message: copy.server.temporarilyUnavailable };
  if (!isObject(raw)) return FAILED;
  const e = emailField(raw.email, deps);
  if (!("email" in e)) return e;
  const { email } = e;
  const password = raw.password;
  if (typeof password !== "string" || password.length > PASSWORD_MAX) return { ok: false, field: "password", message: copy.server.passwordRequirements };
  const pwErr = validateNewPassword(password, copy.validation);
  if (pwErr) return { ok: false, field: "password", message: pwErr };
  const company = parseCompany({ companyName: raw.companyName, country: raw.country, vatNumber: raw.vatNumber }, copy.validation);
  if (!company.ok) return { ok: false, field: company.field, message: company.message };
  const admin = deps.admin;
  if (!admin) return { ok: false, message: copy.server.unavailable };
  if (limited(deps, "signup", email)) return TOO_MANY;
  const started = deps.now();

  // Al crear el usuario solo viaja el idioma: GoTrue mezcla estos datos en una cuenta ya existente sin confirmar, así que los de
  // empresa se escriben después y SOLO si el usuario lo ha creado esta llamada (auditoría S1). Ninguna marca de aceptación (D-072).
  const data: Record<string, unknown> = { lang: deps.lang };
  const companyData: Record<string, unknown> = {
    [SIGNUP_META_KEYS.company]: company.value.companyName,
    [SIGNUP_META_KEYS.country]: company.value.country,
    ...(company.value.vatNumber ? { [SIGNUP_META_KEYS.vat]: company.value.vatNumber } : {}),
  };
  // Destino tras confirmar (C1): `next` validado con safeNext; sin él, la bienvenida (/auth/continue/ sin parámetros).
  const wanted = typeof raw.next === "string" && raw.next.length <= NEXT_MAX ? safeNext(raw.next, "") : "";
  const signupNext = wanted ? `${SIGNUP_NEXT}?next=${encodeURIComponent(wanted)}` : SIGNUP_NEXT;

  const result = await (async (): Promise<AccessResult> => {
    // Primero el tope global: con él agotado, la respuesta es la misma tenga la dirección cuenta o no (auditoría R1, F3: al revés,
    // una cuenta con su tope persistente lleno respondía `ok` y una dirección sin cuenta «no disponible»). Después, el tope diario
    // persistente de la dirección: sin rotar ningún token y con la respuesta de siempre.
    if (overGlobal(deps, "auth_signup")) return UNAVAILABLE_LATER;
    if (await overPersistentLimit(deps, "auth_signup", email)) return OK;
    const requestLink = async (
      pwd: string,
      next: string,
    ): Promise<{ ok: true; hash: string; user: AdminLinkUser } | { ok: false; result: AccessResult }> => {
      let r: Awaited<ReturnType<AdminLinkApi["generateLink"]>>;
      try {
        // Correo nuevo: crea el usuario sin confirmar. Ya existente sin confirmar: token nuevo (GoTrue no cambia su contraseña).
        r = await admin.generateLink({ type: "signup", email, password: pwd, options: { data, redirectTo: callbackLink(deps.siteUrl, next) } });
      } catch {
        log("auth_access_error", { kind: "auth_signup", reason: "network" });
        return { ok: false, result: FAILED };
      }
      if (r.error) {
        // Ya confirmado, o un rechazo que solo ocurre con correos nuevos: la misma respuesta que un alta, sin correo.
        if (isExisting(r.error) || isNewOnlyValidation(r.error)) {
          log("auth_access_silent", { kind: "auth_signup", code: String(r.error.code ?? "").slice(0, 40) });
          return { ok: false, result: OK };
        }
        log("auth_access_error", { kind: "auth_signup", code: String(r.error.code ?? "").slice(0, 40), httpStatus: r.error.status });
        return { ok: false, result: isRateLimited(r.error) ? TOO_MANY : FAILED };
      }
      const hash = r.data?.properties?.hashed_token;
      const user = r.data?.user;
      if (!hash || !user?.id) {
        log("auth_access_error", { kind: "auth_signup", reason: "response" });
        return { ok: false, result: FAILED };
      }
      // Una invitación pendiente (invited_at) no se toca ni se le manda enlace de alta: su contraseña la fija quien fue invitado.
      if (user.invited_at) {
        log("auth_access_error", { kind: "auth_signup", reason: "invited" });
        return { ok: false, result: OK };
      }
      // Nunca se toca ni se escribe nada en una cuenta confirmada (GoTrue ya responde email_exists; por si acaso).
      if (user.email_confirmed_at || user.confirmed_at) {
        log("auth_access_silent", { kind: "auth_signup", code: "confirmed" });
        return { ok: false, result: OK };
      }
      return { ok: true, hash, user };
    };

    const first = await requestLink(password, signupNext);
    if (!first.ok) return first.result;
    let { hash, user } = first;
    let next = signupNext;
    if (createdByThisCall(user)) {
      // Cuenta nueva: la contraseña ya es la de quien escribe (generateLink) y el token sigue vigente (escribir metadatos no lo
      // toca). Se añaden los datos de empresa; si falla, no se pierde el alta: la bienvenida los vuelve a pedir.
      try {
        const meta = await admin.updateUserById(user.id, { user_metadata: companyData });
        if (meta.error) log("auth_access_error", { kind: "auth_signup", reason: "metadata_update" });
      } catch {
        log("auth_access_error", { kind: "auth_signup", reason: "metadata_update" });
      }
    } else {
      // Pre-registro (S1): el correo ya tenía una cuenta SIN confirmar, quizá creada por otra persona con SU contraseña y SUS
      // datos. Ni la contraseña ni la empresa de quien escribe ahora se aplican (podría ser un tercero que pisa la cuenta de
      // otro). Se anula la contraseña existente con una aleatoria y se borran los datos de empresa del pre-registro
      // (`null` borra la clave en GoTrue); el enlace lleva a elegir una contraseña nueva: la fija quien controla el buzón.
      //
      // Orden (re-auditoría S1): la actualización de contraseña con auth.admin BORRA todos los tokens de un solo uso del usuario
      // (GoTrue UpdatePassword: admin.go:267-270, user.go:497-526, one_time_token.go:132-134). Por eso el enlace que se envía se
      // genera DESPUÉS, con una segunda llamada a generateLink (el usuario ya existe: solo rota el token y mezcla el
      // idioma). El tope diario ya se comprobó antes de la primera llamada (limited): una dirección con el tope agotado no llega aquí.
      const random = randomBytes(32).toString("base64url");
      let updated: { error: AuthError };
      try {
        updated = await admin.updateUserById(user.id, { password: random, user_metadata: { ...EMPTY_COMPANY_DATA } });
      } catch {
        updated = { error: { message: "network" } };
      }
      if (updated.error) {
        log("auth_access_error", { kind: "auth_signup", reason: "password_reset" });
        // Mismo silencio que en generateLink: un error distinto delataría que la cuenta ya existía (p. ej. contraseña filtrada).
        return isNewOnlyValidation(updated.error) ? OK : FAILED;
      }
      next = RECOVERY_NEXT;
      const second = await requestLink(random, RECOVERY_NEXT);
      if (!second.ok) return second.result;
      if (second.user.id !== user.id) {
        log("auth_access_error", { kind: "auth_signup", reason: "response" });
        return FAILED;
      }
      hash = second.hash;
      user = second.user;
    }
    const url = confirmLink(deps.siteUrl, hash, "signup", next);
    // Al correo guardado en la cuenta (H1), no al escrito: GoTrue lo normaliza y es el único que sabe que es de la cuenta.
    const to = user.email || email;
    deps.queueEmail({
      userId: user.id,
      kind: "auth_signup",
      dedupeKey: `auth_signup:${(deps.newId ?? newUuid)()}`,
      dailyMax: ACCESS_DAILY_MAX,
      to,
      render: () => renderAccessEmail("confirmation", { url, email: to }, { baseUrl: deps.siteUrl, lang: deps.lang }),
    });
    return OK;
  })();
  await padTo(deps, started);
  return result;
}

/** «¿Has olvidado tu contraseña?»: respuesta idéntica exista o no la cuenta (y aunque Supabase falle). Entrada: { email }. */
export async function requestPasswordResetCore(deps: AccessDeps, raw: unknown): Promise<AccessResult> {
  const log = deps.log ?? defaultLog;
  const copy = authCopy(deps.lang);
  const e = emailField(isObject(raw) ? raw.email : undefined, deps);
  if (!("email" in e)) return e;
  const { email } = e;
  const admin = deps.admin;
  if (!admin) return { ok: false, message: copy.server.unavailable };
  if (limited(deps, "recovery", email)) return { ok: false, message: copy.server.tooMany };
  const started = deps.now();

  // Primero el tope global (misma respuesta tenga la dirección cuenta o no, F3); después el persistente de la dirección, sin rotar
  // ningún token y con la respuesta de siempre.
  if (overGlobal(deps, "auth_recovery")) {
    await padTo(deps, started);
    return { ok: false, message: copy.server.temporarilyUnavailable };
  }
  if (await overPersistentLimit(deps, "auth_recovery", email)) {
    await padTo(deps, started);
    return { ok: true };
  }
  try {
    const r = await admin.generateLink({ type: "recovery", email, options: { redirectTo: callbackLink(deps.siteUrl, RECOVERY_NEXT) } });
    const hash = r.data?.properties?.hashed_token;
    const userId = r.data?.user?.id;
    if (!r.error && hash && userId) {
      const url = confirmLink(deps.siteUrl, hash, "recovery", RECOVERY_NEXT);
      // Al correo guardado en la cuenta (H1), no al escrito.
      const to = r.data?.user?.email || email;
      deps.queueEmail({
        userId,
        kind: "auth_recovery",
        dedupeKey: `auth_recovery:${(deps.newId ?? newUuid)()}`,
        dailyMax: RECOVERY_LOG_DAILY_MAX,
        to,
        render: () => renderAccessEmail("recovery", { url, email: to }, { baseUrl: deps.siteUrl, lang: deps.lang }),
      });
    } else if (r.error?.code !== "user_not_found") {
      log("auth_access_error", { kind: "auth_recovery", code: String(r.error?.code ?? "response").slice(0, 40), httpStatus: r.error?.status });
    }
  } catch {
    log("auth_access_error", { kind: "auth_recovery", reason: "network" });
  }
  await padTo(deps, started);
  return { ok: true };
}

/**
 * «Enviarme un enlace para poner una contraseña nueva» desde la sesión abierta (pestaña Seguridad). A diferencia de
 * `requestPasswordResetCore` (formulario público, anónimo: misma respuesta pase lo que pase), aquí la persona ya está identificada
 * y el correo sale de su sesión, así que NO hay nada que ocultar: los fallos se cuentan de verdad (tope, servicio no disponible,
 * Auth rechaza la petición) en vez de un «enviado» que no llegaría. Presupuesto propio por id de titular y día (`user_day`), más
 * el tope global; no gasta ni depende de los límites por IP ni por dirección de `/recuperar/`.
 */
export async function requestOwnPasswordLinkCore(deps: AccessDeps, input: { userId: string; email: string }): Promise<AccessResult> {
  const log = deps.log ?? defaultLog;
  const copy = authCopy(deps.lang);
  const admin = deps.admin;
  if (!admin) return { ok: false, message: copy.server.unavailable };
  if (!deps.allow("user_day", `pw-link:${input.userId}`)) return { ok: false, message: copy.server.tooMany };
  if (overGlobal(deps, "auth_recovery")) return { ok: false, message: copy.server.temporarilyUnavailable };
  // G2: el hueco en email_log se reserva ANTES de generar el enlace. `generateLink` rota el token de la cuenta: si el presupuesto
  // rechazara el envío después, el enlace que la persona ya tenía quedaría muerto y la respuesta diría «enviado» sin que llegue nada.
  const to = input.email;
  const reserved = deps.reserveEmail
    ? await deps.reserveEmail({ userId: input.userId, kind: "auth_recovery", dedupeKey: `auth_recovery:${(deps.newId ?? newUuid)()}`, dailyMax: OWN_LINK_DAILY_MAX, to })
    : ({ ok: false, reason: "unavailable" } as const);
  if (!reserved.ok) return { ok: false, message: reserved.reason === "limit" ? copy.server.tooMany : copy.server.temporarilyUnavailable };
  const { reservation } = reserved;
  try {
    const r = await admin.generateLink({ type: "recovery", email: input.email, options: { redirectTo: callbackLink(deps.siteUrl, RECOVERY_NEXT) } });
    const hash = r.data?.properties?.hashed_token;
    const userId = r.data?.user?.id;
    if (r.error || !hash || !userId || userId !== input.userId) {
      log("auth_access_error", { kind: "auth_recovery", scope: "own", code: String(r.error?.code ?? "response").slice(0, 40), httpStatus: r.error?.status });
      reservation.release();
      return { ok: false, message: copy.server.failed };
    }
    const url = confirmLink(deps.siteUrl, hash, "recovery", RECOVERY_NEXT);
    const dest = r.data?.user?.email || input.email;
    reservation.send(() => renderAccessEmail("recovery", { url, email: dest }, { baseUrl: deps.siteUrl, lang: deps.lang }));
    return { ok: true };
  } catch {
    log("auth_access_error", { kind: "auth_recovery", scope: "own", reason: "network" });
    reservation.release();
    return { ok: false, message: copy.server.failed };
  }
}
