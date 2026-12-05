import "server-only";
import pkg from "../../../package.json";
import { RULES_REVIEW_STATUS, RULES_VERSION } from "@/rules/engine";
import { CALENDAR_VERSION } from "@/rules/calendar";
import { indexUnreviewed, isProduction, siteEnv } from "@/content/site";
import { supabaseConfig } from "@/lib/supabase/config";
import { mfaRequired, parseAdminEmails } from "./access";

/**
 * Estado del sistema para /admin/sistema. SOLO booleanos y versiones: nunca el valor de una variable de entorno que pueda
 * ser un secreto (claves, URLs con credenciales, correos).
 */
export interface EnvFlag {
  name: string;
  /** Qué significa que esté definida. */
  meaning: string;
  /** Si la variable es una clave o un secreto (se destaca en la tabla). */
  secret: boolean;
  set: boolean;
}

export interface SystemInfo {
  versions: { rules: string; rulesReview: string; calendar: string };
  app: { name: string; version: string; next: string; node: string; nodeEnv: string; siteEnv: string; production: boolean; indexUnreviewed: boolean; startedAt: string };
  flags: EnvFlag[];
  supabaseConfigured: boolean;
  serviceRoleConfigured: boolean;
  billingEnabled: boolean;
  /** MFA (aal2) exigido hoy para entrar en /admin. */
  mfaRequired: boolean;
  /** Lista adicional de correos de /admin: null = sin restricción; número = cuántos correos válidos contiene. */
  adminAllowlist: number | null;
}

const has = (v: string | undefined) => Boolean(v && v.trim() !== "");

export function systemInfo(env: NodeJS.ProcessEnv = process.env, now = Date.now()): SystemInfo {
  const flag = (name: string, meaning: string, secret: boolean, set = has(env[name])): EnvFlag => ({ name, meaning, secret, set });
  const allow = parseAdminEmails(env.ADMIN_EMAILS);
  return {
    versions: { rules: RULES_VERSION, rulesReview: RULES_REVIEW_STATUS, calendar: CALENDAR_VERSION },
    app: {
      name: pkg.name,
      version: pkg.version,
      next: String(pkg.dependencies.next),
      node: process.version,
      nodeEnv: env.NODE_ENV ?? "desconocido",
      siteEnv,
      production: isProduction,
      indexUnreviewed,
      startedAt: new Date(now - process.uptime() * 1000).toISOString(),
    },
    flags: [
      flag("NEXT_PUBLIC_SUPABASE_URL", "URL del proyecto Supabase de ECC", false),
      flag("NEXT_PUBLIC_SUPABASE_ANON_KEY", "Clave pública (anon) de Supabase", false),
      flag("SUPABASE_SERVICE_ROLE_KEY", "Clave de servicio (solo servidor): sin ella /admin no abre", true),
      flag("NEXT_PUBLIC_AUTH_GOOGLE_ENABLED", "Botón de Google en el acceso (true)", false, env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED === "true"),
      flag("NEXT_PUBLIC_PLATFORM_OPEN", "Plataforma abierta al público (true)", false, env.NEXT_PUBLIC_PLATFORM_OPEN === "true"),
      flag("STRIPE_SECRET_KEY", "Clave restringida de Stripe", true),
      flag("STRIPE_WEBHOOK_SECRET", "Secreto de firma de los webhooks de Stripe", true),
      flag("BILLING_ENABLED", "Cobro abierto al público (true)", false, env.BILLING_ENABLED === "true"),
      flag("RESEND_API_KEY", "Clave de Resend (correo)", true),
      flag("EMAIL_FROM", "Remitente del correo", false),
      flag("EMAIL_TEAM_TO", "Destino de los avisos al equipo", false),
      flag("SEND_CLIENT_CONFIRMATION", "Confirmación al cliente (true)", false, env.SEND_CLIENT_CONFIRMATION === "true"),
      flag("ADMIN_USER", "Usuario de la Basic Auth de /admin e /interno", false),
      flag("ADMIN_PASSWORD", "Contraseña de la Basic Auth de /admin e /interno", true),
      flag("ADMIN_EMAILS", "Lista adicional de correos autorizados para /admin", false, allow !== null),
      flag("ADMIN_REQUIRE_MFA", "Relajar el MFA de /admin (solo en desarrollo local, con «false»)", false),
      flag("HOLD_UNREVIEWED", "Vuelve a cerrar al índice lo pendiente de revisión (true)", false, env.HOLD_UNREVIEWED === "true"),
      flag("SITE_ENV", "Vale «production» (entorno indexable)", false, env.SITE_ENV === "production"),
    ],
    supabaseConfigured: supabaseConfig(env) !== null,
    serviceRoleConfigured: has(env.SUPABASE_SERVICE_ROLE_KEY),
    billingEnabled: env.BILLING_ENABLED === "true" && has(env.STRIPE_SECRET_KEY),
    mfaRequired: mfaRequired(env),
    adminAllowlist: allow === null ? null : allow.length,
  };
}
