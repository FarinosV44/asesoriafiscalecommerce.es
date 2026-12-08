/**
 * Clasificación de rutas para el proxy, la CSP, robots y la analítica (portado de AFD, D-062; ECC-U3).
 * Módulo puro, sin imports: lo usan `src/proxy.ts`, `src/lib/security/csp.ts`, `next.config.ts` (por ruta relativa),
 * robots.txt, el catálogo de agentes y el cargador de analítica del navegador.
 *
 * Todas las comprobaciones fallan cerrado: cuentan la ruta en bruto, la decodificada una vez (Next decodifica antes de
 * enrutar: `/%61pp/` llega a `/app/`), en minúsculas y sin barras repetidas, y coinciden por segmento (`/applet/` no es `/app`).
 */

/** Rutas con la CSP estricta (nonce por petición). Toda página bajo ellas debe renderizarse en dinámico. */
// /interno: listado de solicitudes con datos personales de los leads (D-028); se renderiza por petición.
// /planes y /en/plans: públicas e indexables, pero con CSP estricta (form-action a Stripe) y render por petición (U7).
export const STRICT_CSP_PREFIXES = ["/app", "/admin", "/interno", "/acceso", "/registro", "/recuperar", "/aceptar-condiciones", "/invitacion", "/oferta", "/auth/confirm", "/planes", "/en/plans"] as const;

/**
 * Rutas de la plataforma que nunca se indexan ni se cachean en compartido (X-Robots-Tag noindex y Cache-Control
 * private, no-store), quedan fuera de robots.txt, sitemap y llms.txt, y nunca cargan analítica. No dependen de
 * HOLD_UNREVIEWED (D-039): eso solo afecta al contenido público.
 */
export const PRIVATE_ROBOTS_PREFIXES = ["/app", "/admin", "/acceso", "/registro", "/recuperar", "/aceptar-condiciones", "/invitacion", "/oferta", "/auth", "/nf-404"] as const;

/**
 * Rutas que staging (STAGING_USER / STAGING_PASSWORD) deja pasar sin Basic Auth: las llaman Supabase (enlaces de correo,
 * vuelta de Google), Stripe, el planificador de tareas (CRON_SECRET) o la comprobación de despliegue, que no conocen la contraseña de staging. Cada una se
 * protege por sí misma (firma de Stripe, secreto de la tarea, código de un solo uso). Coincidencia exacta.
 */
export const STAGING_EXEMPT_PATHS = ["/api/health", "/auth/callback", "/auth/confirm", "/api/stripe/webhook", "/api/stripe/reconcile", "/api/cron/housekeeping"] as const;

/**
 * Variantes de la ruta que Next podría enrutar: tal cual y decodificada hasta tres veces (`/%2561dmin/`), cada una
 * también en minúsculas, con las barras invertidas como barras normales y sin barras repetidas (hotfix 0.12.1).
 */
export function pathVariants(pathname: string): string[] {
  const raw: string[] = [pathname];
  let current = pathname;
  for (let i = 0; i < 3; i++) {
    let next: string;
    try {
      next = decodeURIComponent(current);
    } catch {
      break; // Secuencia mal formada: se quedan las variantes ya obtenidas.
    }
    if (next === current) break;
    raw.push(next);
    current = next;
  }
  return [...new Set(raw.flatMap((p) => [p, p.toLowerCase().replace(/\\/g, "/").replace(/\/{2,}/g, "/")]))];
}

function matchesPrefix(pathname: string, prefixes: readonly string[]): boolean {
  // Por segmento (`/applet/` no es `/app`), y también `/admin.rsc` o `/admin;x` por si algún enrutador los normaliza.
  return pathVariants(pathname).some((v) => prefixes.some((p) => v === p || v.startsWith(`${p}/`) || v.startsWith(`${p}.`) || v.startsWith(`${p};`)));
}

/** ¿Recibe la política estricta con nonce? */
export function isStrictCspPath(pathname: string): boolean {
  return matchesPrefix(pathname, STRICT_CSP_PREFIXES);
}

/** ¿Es un área privada con sesión (/app, /admin)? */
export function isPrivateAreaPath(pathname: string): boolean {
  return matchesPrefix(pathname, ["/app", "/admin"]);
}

/** ¿Es el backoffice (/admin)? Nunca redirige al anónimo a /acceso/ (delataría la ruta): 404 fija. */
export function isAdminAreaPath(pathname: string): boolean {
  return matchesPrefix(pathname, ["/admin"]);
}

/**
 * ¿Es una ruta de invitación a una empresa (`/invitacion/<token>/`, `/invitacion/continuar/`)? El token va en el camino: estas rutas
 * responden siempre con `Referrer-Policy: no-referrer` (el proxy lo pone), para que ni la URL ni el origen salgan hacia otro sitio.
 */
export function isInvitationPath(pathname: string): boolean {
  return matchesPrefix(pathname, ["/invitacion"]);
}

/**
 * ¿Es la página `/invitacion/continuar/` (exacta)? Lee la sesión si la hay, pero un anónimo es un caso normal: el proxy solo refresca las
 * cookies de Supabase (sin redirigir) para que una sesión caducada no se vea como «sin sesión» al llegar desde el correo.
 */
export function isInvitationSessionPath(pathname: string): boolean {
  return pathVariants(pathname).some((v) => v === "/invitacion/continuar" || v === "/invitacion/continuar/");
}

/**
 * ¿Es una ruta de oferta personalizada (`/oferta/<token>/`, `/oferta/continuar/`)? Como las invitaciones: el token va en el camino de la
 * primera, así que estas rutas responden siempre con `Referrer-Policy: no-referrer` (lo pone el proxy) y nunca se indexan ni llevan analítica.
 */
export function isOfferPath(pathname: string): boolean {
  return matchesPrefix(pathname, ["/oferta"]);
}

/** ¿Es la página `/oferta/continuar/` (exacta)? Lee la sesión si la hay; un anónimo es normal: el proxy solo refresca las cookies. */
export function isOfferSessionPath(pathname: string): boolean {
  return pathVariants(pathname).some((v) => v === "/oferta/continuar" || v === "/oferta/continuar/");
}

/** ¿Es el listado interno de solicitudes (/interno), protegido solo con Basic Auth (D-028)? */
export function isInternalPath(pathname: string): boolean {
  return matchesPrefix(pathname, ["/interno"]);
}

/** ¿Ruta de la plataforma que nunca se indexa ni se cachea en compartido? */
export function isNoindexPath(pathname: string): boolean {
  return matchesPrefix(pathname, PRIVATE_ROBOTS_PREFIXES);
}

/** ¿Ruta donde nunca se carga analítica? Las que no se indexan y /interno (datos personales de los leads). */
export function isAnalyticsExcludedPath(pathname: string): boolean {
  return isNoindexPath(pathname) || isInternalPath(pathname);
}

/**
 * ¿La deja pasar staging sin contraseña? Solo la ruta exacta, con o sin barra final, y en bruto: una variante
 * codificada (`/auth/%63onfirm/`) no se exime y pide contraseña (falla cerrado).
 */
export function isStagingExemptPath(pathname: string): boolean {
  const p = pathname.endsWith("/") && pathname.length > 1 ? pathname.slice(0, -1) : pathname;
  return (STAGING_EXEMPT_PATHS as readonly string[]).includes(p);
}
