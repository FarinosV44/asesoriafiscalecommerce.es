import { createHash, timingSafeEqual } from "node:crypto";
import { isAdminAreaPath, isInternalPath, isInvitationSessionPath, isNoindexPath, isOfferSessionPath, isPrivateAreaPath, isStagingExemptPath } from "./private-paths";

/**
 * Decisión del proxy (src/proxy.ts) como función pura, para probarla sin Next ni Supabase (ECC-U3, D-062). Solo servidor
 * (runtime Node del proxy: usa node:crypto).
 *
 * Orden:
 *  1. /interno: Basic Auth con ADMIN_USER / ADMIN_PASSWORD (D-028). Sin credenciales configuradas, 404.
 *  2. /admin: solo la sesión de Supabase (privateAreaProxy), que al anónimo y a quien no es admin le reescribe una 404 fija
 *     (D-086: se retira la Basic Auth de la transición D-062).
 *     /interno y /admin no piden además la contraseña de staging: el navegador solo envía una cabecera Authorization.
 *  3. Staging (STAGING_USER y STAGING_PASSWORD): todo pide contraseña salvo STAGING_EXEMPT_PATHS.
 *  4. /app: sesión obligatoria (privateAreaProxy redirige a /acceso/?next= o a /acceso/mfa/).
 *  5. Markdown por Accept: text/markdown en las páginas públicas (no en las de la plataforma).
 * Toda ruta con Basic Auth responde 429 si la IP ya ha agotado sus intentos fallidos (`authBlocked`), aunque esta vez
 * traiga la contraseña buena: así un ataque de fuerza bruta no distingue el acierto.
 */
export interface ProxyEnv {
  adminUser?: string;
  adminPassword?: string;
  stagingUser?: string;
  stagingPassword?: string;
}

export interface ProxyInput {
  pathname: string;
  method: string;
  accept: string | null;
  authorization: string | null;
  /** La IP del cliente ha agotado los intentos fallidos de Basic Auth (src/proxy.ts, BASIC_AUTH_MAX_FAILURES). */
  authBlocked?: boolean;
}

export type ProxyDecision =
  | { action: "challenge"; realm: "ECC interno" | "ECC staging" }
  | { action: "too-many-attempts" }
  | { action: "internal-disabled" }
  | { action: "admin-not-found" }
  | { action: "private"; area: "app" | "admin" | "invitation" | "offer" }
  | { action: "markdown"; target: string }
  | { action: "next" };

/** Intentos fallidos de Basic Auth por IP y ventana antes de responder 429. */
export const BASIC_AUTH_MAX_FAILURES = 10;
export const BASIC_AUTH_WINDOW_MS = 10 * 60_000;

export function proxyEnv(env: NodeJS.ProcessEnv = process.env): ProxyEnv {
  return { adminUser: env.ADMIN_USER, adminPassword: env.ADMIN_PASSWORD, stagingUser: env.STAGING_USER, stagingPassword: env.STAGING_PASSWORD };
}

const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();

/**
 * ¿La cabecera Authorization trae exactamente estas credenciales Basic? Compara resúmenes SHA-256 de longitud fija con
 * timingSafeEqual y evalúa siempre usuario y contraseña, para que el tiempo no revele cuánto coincide.
 */
export function basicAuthorized(authorization: string | null, user: string, pass: string): boolean {
  const [scheme, encoded] = (authorization ?? "").split(" ");
  if (scheme !== "Basic" || !encoded) return false;
  let decoded: string;
  try {
    decoded = Buffer.from(encoded, "base64").toString("utf8");
  } catch {
    return false;
  }
  const i = decoded.indexOf(":");
  if (i < 0) return false;
  const userOk = timingSafeEqual(digest(decoded.slice(0, i)), digest(user));
  const passOk = timingSafeEqual(digest(decoded.slice(i + 1)), digest(pass));
  return userOk && passOk;
}

/** Ruta interna que sirve la versión Markdown de una página pública. */
export function markdownTarget(pathname: string): string {
  return pathname === "/" ? "/api/md/index/" : `/api/md${pathname.endsWith("/") ? pathname : `${pathname}/`}`;
}

/**
 * ¿Página pública cuya respuesta depende de Accept (HTML o Markdown)? Esas respuestas llevan `Vary: Accept`, en las
 * dos variantes, para que ninguna caché sirva Markdown a un navegador ni HTML a un agente.
 */
export function negotiatesMarkdown(pathname: string, method: string): boolean {
  return (
    (method === "GET" || method === "HEAD") &&
    !pathname.startsWith("/api/") &&
    !pathname.startsWith("/_next/") &&
    !/\.[a-z0-9]+$/i.test(pathname) &&
    !isNoindexPath(pathname) &&
    !isInternalPath(pathname)
  );
}

export function decideProxy(input: ProxyInput, env: ProxyEnv): ProxyDecision {
  const { pathname, method, accept, authorization, authBlocked = false } = input;

  if (isInternalPath(pathname)) {
    if (!env.adminUser || !env.adminPassword) return { action: "internal-disabled" };
    if (authBlocked) return { action: "too-many-attempts" };
    if (!basicAuthorized(authorization, env.adminUser, env.adminPassword)) return { action: "challenge", realm: "ECC interno" };
    return { action: "next" };
  }

  // D-086 (propietario, 07/12/2026): /admin sin Basic Auth, como en AFD. La guarda es la sesión de Supabase (privateAreaProxy):
  // al anónimo y a quien no es admin, 404 fija; al admin sin segundo factor, /acceso/mfa/ (código o contraseña de emergencia).
  // La ventana del navegador delataba que la ruta existe.
  if (isAdminAreaPath(pathname)) return { action: "private", area: "admin" };

  if (env.stagingUser && env.stagingPassword && !isStagingExemptPath(pathname)) {
    if (authBlocked) return { action: "too-many-attempts" };
    if (!basicAuthorized(authorization, env.stagingUser, env.stagingPassword)) return { action: "challenge", realm: "ECC staging" };
  }

  if (isPrivateAreaPath(pathname)) return { action: "private", area: "app" };

  // Invitación a una empresa: la página lee la sesión si la hay (un anónimo es normal), así que solo se refrescan las cookies; nunca redirige.
  if (isInvitationSessionPath(pathname)) return { action: "private", area: "invitation" };
  // Oferta personalizada (docs/OFFERS.md, O3): igual que la invitación. La página enseña la oferta a un anónimo y pide la sesión al aceptar.
  if (isOfferSessionPath(pathname)) return { action: "private", area: "offer" };

  // Agentes de IA: la misma URL en Markdown si lo piden con Accept: text/markdown (como en Mobility).
  if (method === "GET" && negotiatesMarkdown(pathname, method) && /\btext\/markdown\b/.test(accept ?? "")) {
    return { action: "markdown", target: markdownTarget(pathname) };
  }
  return { action: "next" };
}
