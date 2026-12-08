/**
 * Aceptación de las condiciones (LEGAL-2): reglas puras, sin Next ni Supabase (las usan el servidor, el retorno de Google y las
 * pruebas). La fuente de la versión vigente es TERMS_VERSION (src/content/site.ts); la base de datos tiene la suya
 * (app_private.current_terms_version) y una prueba las ata. Subir la versión deja sin efecto toda aceptación anterior.
 */
import { TERMS_VERSION } from "@/content/site";
import { safeNext } from "@/lib/safe-next";

export const ACCEPT_TERMS_PATH = "/aceptar-condiciones/";

/** Lo que se lee del perfil para decidir (columnas de supabase/migrations/20261206170000_terms.sql y de los cimientos). */
export interface LegalAcceptanceProfile {
  privacy_accepted_at?: string | null;
  terms_version?: string | null;
  business_declared_at?: string | null;
}

/** Columnas que lee la guarda: una sola consulta, solo lo necesario. */
export const LEGAL_PROFILE_COLUMNS = "privacy_accepted_at, terms_version, business_declared_at";

/**
 * ¿Puede usar /app/? Solo con la política de privacidad aceptada, la declaración empresarial y las condiciones en EXACTAMENTE la
 * versión vigente (no «una anterior» ni «una posterior»). Sin perfil (no existe o no se pudo leer) no hay aceptación: falla cerrado.
 */
export function hasCurrentAcceptance(profile: LegalAcceptanceProfile | null | undefined, currentTerms: string = TERMS_VERSION): boolean {
  if (!profile) return false;
  return Boolean(profile.privacy_accepted_at) && Boolean(profile.business_declared_at) && profile.terms_version === currentTerms;
}

/** ¿Ruta del área privada? (`/app`, `/app/…`, con consulta o ancla; no `/application/`). */
export const isAppPath = (path: string): boolean => /^\/app(?:[/?#]|$)/.test(path);

/**
 * Única ruta fuera de /app a la que se vuelve tras aceptar las condiciones: la página de una invitación (TEAM). EXACTA, sin consulta ni
 * ancla y nunca el prefijo /invitacion/: la ruta con el token (/invitacion/<token>/) no puede ser un destino (el token iría en la URL).
 */
export const INVITATION_RETURN_PATH = "/invitacion/continuar/";

/**
 * Página de una oferta personalizada (docs/OFFERS.md, O3): EXACTA, como la invitación. La ruta con el token (/oferta/<token>/) nunca es un
 * destino: el token iría en la URL.
 */
export const OFFER_RETURN_PATH = "/oferta/continuar/";

/** Destinos a los que puede volver la pantalla de aceptación: el área privada, la invitación o la oferta (exactas). */
const isReturnPath = (path: string): boolean => isAppPath(path) || path === INVITATION_RETURN_PATH || path === OFFER_RETURN_PATH;

/** Entrada «normal» a la app: no hace falta recordarla para volver. */
const APP_HOME = "/app/";

/** Pantalla de aceptación; conserva el destino de /app/ al que iba la persona (nada que no sea de /app, salvo /invitacion/continuar/). */
export function acceptTermsUrl(next?: string | null): string {
  const dest = typeof next === "string" && isReturnPath(next) ? safeNext(next, "") : "";
  return dest && isReturnPath(dest) && dest !== APP_HOME && dest !== "/app" ? `${ACCEPT_TERMS_PATH}?next=${encodeURIComponent(dest)}` : ACCEPT_TERMS_PATH;
}

/** A dónde va quien acaba de aceptar: el destino de /app pedido (revalidado) o /app/. Nunca una ruta externa ni de otra área. */
export function acceptanceDestination(raw: unknown): string {
  if (typeof raw !== "string" || raw.length > 500) return APP_HOME;
  const dest = safeNext(raw, APP_HOME);
  return isReturnPath(dest) ? dest : APP_HOME;
}
