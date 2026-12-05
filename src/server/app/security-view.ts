import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Datos de la pestaña Seguridad que se sacan del usuario de Auth. Puro y sin Next, para probarlo sin servidor. Supabase Auth no
 * deja a la propia persona listar sus sesiones; lo que expone es el último acceso y los proveedores de la cuenta.
 */
export type SignInMethod = "email" | "google" | "other";

/** Proveedores de acceso según Auth (`app_metadata.providers`, o `provider` en cuentas antiguas), reducidos a los que sabemos nombrar. */
export function signInMethods(appMetadata: Record<string, unknown> | undefined): SignInMethod[] {
  const raw = appMetadata?.providers;
  const list: unknown[] = Array.isArray(raw) ? raw : typeof appMetadata?.provider === "string" ? [appMetadata.provider] : [];
  const out = new Set<SignInMethod>();
  for (const p of list) out.add(p === "email" ? "email" : p === "google" ? "google" : "other");
  return [...out];
}

/** Fecha y hora en UTC con la zona a la vista (el servidor no conoce la del navegador). Null si falta o no es una fecha. */
export function formatInstant(iso: string | undefined | null, lang: PlatformLang): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat(lang === "es" ? "es-ES" : "en-GB", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC", timeZoneName: "short" }).format(d);
}

/** Consulta con la que `signOutEverywhere` vuelve a /app/seguridad/ cuando Auth no ha podido cerrar las sesiones. */
export const SIGN_OUT_FAILED_QUERY = "signout=failed";
