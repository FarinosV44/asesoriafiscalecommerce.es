/**
 * Política de seguridad de contenido (CSP), portada de AFD (D-062; ECC-U3). Sin imports de Next ni alias `@/`: la usan
 * `next.config.ts` (por ruta relativa), `src/proxy.ts` y las pruebas.
 *
 * Dos políticas:
 *  - Estricta: rutas con sesión, datos personales o pago (STRICT_CSP_PREFIXES). `script-src` con nonce por petición y
 *    'strict-dynamic', sin 'unsafe-inline' en scripts. El nonce lo genera `src/proxy.ts` y Next lo lee de la cabecera
 *    `content-security-policy` de la PETICIÓN para marcar sus scripts. Esas páginas tienen que renderizarse en dinámico.
 *  - Laxa (next.config.ts): el resto del sitio es estático y cacheable, así que no puede llevar nonce; conserva
 *    'unsafe-inline' en scripts (los de hidratación de Next) y los orígenes de Google Analytics, que el cargador solo usa
 *    tras el consentimiento (src/components/layout/analytics-loader.tsx).
 *
 * `style-src` NUNCA lleva nonce: un nonce en style-src anula 'unsafe-inline' y rompe los estilos en línea.
 */
export {
  STRICT_CSP_PREFIXES,
  isAdminAreaPath,
  isAnalyticsExcludedPath,
  isNoindexPath,
  isPrivateAreaPath,
  isStrictCspPath,
} from "./private-paths";

/** Nonce de 128 bits, aleatorio por petición, en base64 (Web Crypto: válido en Node y en Edge). */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export interface CspOptions {
  /** Si se indica, política estricta con ese nonce; si no, la laxa. */
  nonce?: string;
  /** Desarrollo: React/Next necesitan 'unsafe-eval'. */
  dev: boolean;
  /** Producción (SITE_ENV, D-027: sin definir, un build es producción): añade upgrade-insecure-requests. */
  production: boolean;
  /** URL de Supabase para connect-src (se usa solo su origen). Por defecto, NEXT_PUBLIC_SUPABASE_URL. */
  supabaseUrl?: string;
  /** Orígenes de Google Analytics (gtag). Las rutas de isAnalyticsExcludedPath nunca los llevan. */
  analytics?: boolean;
  /** Foto de la cuenta de Google en la cabecera pública con sesión (img-src). Solo las páginas públicas; por defecto, cerrado. */
  avatars?: boolean;
  /** `*` solo para los widgets de /embed/, que se insertan en webs de terceros. */
  frameAncestors?: "'none'" | "*";
}

/** gtag.js y sus destinos de medición. Sin iframe noscript (cargaría sin consentimiento): no hay frame-src. */
const GA_SCRIPT = "https://www.googletagmanager.com";
const GA_CONNECT = "https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com";
const GA_IMG = "https://www.googletagmanager.com https://*.google-analytics.com";
/** Foto de la cuenta de Google en la cabecera pública con sesión (solo la sirve el CDN de avatares de Google). */
const GOOGLE_AVATAR_IMG = "https://*.googleusercontent.com";

/** Destinos permitidos para formularios: el propio sitio, Stripe Checkout y el portal de facturación. */
const FORM_ACTION = "'self' https://checkout.stripe.com https://billing.stripe.com";

/** Origen (esquema, host y puerto) de una URL http(s), o cadena vacía si no es válida: nada más entra en la cabecera. */
export function cspOrigin(url: string | undefined): string {
  if (!url) return "";
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : "";
  } catch {
    return "";
  }
}

export function buildCsp({
  nonce,
  dev,
  production,
  supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
  analytics = false,
  avatars = false,
  frameAncestors = "'none'",
}: CspOptions): string {
  if (nonce !== undefined && !/^[A-Za-z0-9+/]+={0,2}$/.test(nonce)) {
    // Un nonce con comillas o espacios permitiría inyectar fuentes en la cabecera.
    throw new Error("Nonce de CSP no válido");
  }
  const evalSrc = dev ? " 'unsafe-eval'" : "";
  // Con 'strict-dynamic' el navegador ignora los orígenes: gtag.js lo inserta un script con nonce. El origen solo
  // sirve a navegadores antiguos y es inocuo (el cargador no inserta nada sin consentimiento).
  const gaScript = analytics ? ` ${GA_SCRIPT}` : "";
  const script =
    nonce !== undefined ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${gaScript}${evalSrc}` : `script-src 'self' 'unsafe-inline'${gaScript}${evalSrc}`;
  const supabase = cspOrigin(supabaseUrl);
  const directives = [
    "default-src 'self'",
    // Va antes que script-src-attr: Next toma el nonce de la primera directiva que empieza por "script-src".
    script,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${avatars ? ` ${GOOGLE_AVATAR_IMG}` : ""}${analytics ? ` ${GA_IMG}` : ""}`,
    "font-src 'self' data:",
    `connect-src 'self'${supabase ? ` ${supabase}` : ""}${analytics ? ` ${GA_CONNECT}` : ""}`,
    `frame-ancestors ${frameAncestors}`,
    "base-uri 'none'",
    `form-action ${FORM_ACTION}`,
    "object-src 'none'",
  ];
  if (production) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}
