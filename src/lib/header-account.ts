import { accountInitials } from "@/components/app/initial";
import type { Entitlements } from "@/content/plan-limits";
import { plans } from "@/content/plans";

/**
 * Lo único que la cabecera pública con sesión recibe de /api/account/header/ (D-062: atajo visual, nunca datos de cuenta).
 * Sin correo, nombre completo, identificador ni empresa: solo si hay sesión, el nombre del plan, las iniciales y la foto.
 */
export type HeaderAccount = { signedIn: false } | { signedIn: true; plan: string | null; initials: string; avatarUrl: string | null };

export type HeaderLang = "es" | "en";

export const parseHeaderLang = (v: string | null): HeaderLang => (v === "en" ? "en" : "es");

/**
 * Nombre del plan efectivo (el mismo cálculo de derechos que usa /app/) con los nombres de `plans.ts`: Gratis/Free, Control,
 * Gestión/Managed, Empresa/Enterprise. «Gestión» no es una suscripción: es Control concedido por un encargo con la app incluida
 * (`source: "engagement"`). Con el cobro apagado (`source: "open"`) no hay plan contratado que enseñar.
 */
export function planDisplayName(ent: Pick<Entitlements, "plan" | "source">, lang: HeaderLang): string | null {
  if (ent.source === "open") return null;
  const tierId = ent.source === "engagement" ? "gestion" : ent.plan;
  const tier = plans.find((p) => p.id === tierId);
  if (!tier) return null;
  return lang === "en" ? tier.en.name : tier.name;
}

/** Solo la foto de Google (https, CDN de avatares): el resto de orígenes no pasan la CSP ni deben cargarse. */
export function googleAvatarUrl(meta: Record<string, unknown> | null | undefined): string | null {
  const raw = typeof meta?.avatar_url === "string" ? meta.avatar_url : typeof meta?.picture === "string" ? meta.picture : null;
  if (!raw || raw.length > 600) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && /^[a-z0-9-]+\.googleusercontent\.com$/.test(u.hostname) ? u.toString() : null;
  } catch {
    return null;
  }
}

export function buildHeaderAccount(
  user: { email?: string | null; user_metadata?: Record<string, unknown> | null },
  ent: Pick<Entitlements, "plan" | "source">,
  lang: HeaderLang,
): HeaderAccount {
  const meta = user.user_metadata ?? {};
  const name = typeof meta.full_name === "string" ? meta.full_name : typeof meta.name === "string" ? meta.name : null;
  return { signedIn: true, plan: planDisplayName(ent, lang), initials: accountInitials(name, user.email), avatarUrl: googleAvatarUrl(meta) };
}
