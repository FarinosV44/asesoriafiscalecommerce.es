import { isAdminAreaPath, isInternalPath, isNoindexPath, isPrivateAreaPath, isStagingExemptPath } from "./private-paths";

/**
 * Decisión del proxy (src/proxy.ts) como función pura, para probarla sin Next ni Supabase (ECC-U3, D-054).
 *
 * Orden:
 *  1. /interno: Basic Auth con ADMIN_USER / ADMIN_PASSWORD (D-028), sin cambios. Sin credenciales configuradas, 404.
 *  2. /admin: doble guarda durante la transición (D-054). Primero la misma Basic Auth; después, la sesión de Supabase
 *     (privateAreaProxy), que al anónimo le reescribe una 404 fija. Sin ADMIN_* configurado, la misma 404 (falla cerrado).
 *     /interno y /admin no piden además la contraseña de staging: el navegador solo envía una cabecera Authorization.
 *  3. Staging (STAGING_USER y STAGING_PASSWORD): todo pide contraseña salvo STAGING_EXEMPT_PATHS.
 *  4. /app: sesión obligatoria (privateAreaProxy redirige a /acceso/?next= o a /acceso/mfa/).
 *  5. Markdown por Accept: text/markdown en las páginas públicas (no en las de la plataforma).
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
}

export type ProxyDecision =
  | { action: "challenge"; realm: "ECC interno" | "ECC staging" }
  | { action: "internal-disabled" }
  | { action: "admin-not-found" }
  | { action: "private"; area: "app" | "admin" }
  | { action: "markdown"; target: string }
  | { action: "next" };

export function proxyEnv(env: NodeJS.ProcessEnv = process.env): ProxyEnv {
  return { adminUser: env.ADMIN_USER, adminPassword: env.ADMIN_PASSWORD, stagingUser: env.STAGING_USER, stagingPassword: env.STAGING_PASSWORD };
}

/** ¿La cabecera Authorization trae exactamente estas credenciales Basic? */
export function basicAuthorized(authorization: string | null, user: string, pass: string): boolean {
  const [scheme, encoded] = (authorization ?? "").split(" ");
  if (scheme !== "Basic" || !encoded) return false;
  try {
    const [u, ...rest] = atob(encoded).split(":");
    return u === user && rest.join(":") === pass;
  } catch {
    return false;
  }
}

/** Ruta interna que sirve la versión Markdown de una página pública. */
export function markdownTarget(pathname: string): string {
  return pathname === "/" ? "/api/md/index/" : `/api/md${pathname.endsWith("/") ? pathname : `${pathname}/`}`;
}

export function decideProxy(input: ProxyInput, env: ProxyEnv): ProxyDecision {
  const { pathname, method, accept, authorization } = input;

  if (isInternalPath(pathname)) {
    if (!env.adminUser || !env.adminPassword) return { action: "internal-disabled" };
    if (!basicAuthorized(authorization, env.adminUser, env.adminPassword)) return { action: "challenge", realm: "ECC interno" };
    return { action: "next" };
  }

  if (isAdminAreaPath(pathname)) {
    if (!env.adminUser || !env.adminPassword) return { action: "admin-not-found" };
    if (!basicAuthorized(authorization, env.adminUser, env.adminPassword)) return { action: "challenge", realm: "ECC interno" };
    return { action: "private", area: "admin" };
  }

  if (env.stagingUser && env.stagingPassword && !isStagingExemptPath(pathname) && !basicAuthorized(authorization, env.stagingUser, env.stagingPassword)) {
    return { action: "challenge", realm: "ECC staging" };
  }

  if (isPrivateAreaPath(pathname)) return { action: "private", area: "app" };

  // Agentes de IA: la misma URL en Markdown si lo piden con Accept: text/markdown (como en Mobility).
  if (
    method === "GET" &&
    /\btext\/markdown\b/.test(accept ?? "") &&
    !pathname.startsWith("/api/") &&
    !pathname.startsWith("/_next/") &&
    !/\.[a-z0-9]+$/i.test(pathname) &&
    !isNoindexPath(pathname)
  ) {
    return { action: "markdown", target: markdownTarget(pathname) };
  }
  return { action: "next" };
}
