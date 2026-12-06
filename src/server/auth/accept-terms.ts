import { PRIVACY_POLICY_VERSION, TERMS_VERSION } from "@/content/site";
import { hasCurrentAcceptance, type LegalAcceptanceProfile } from "@/lib/auth/terms";

/**
 * Aceptación por quien ya tiene sesión y aún no tiene aceptación vigente (alta con Google, inicio de sesión sin aceptación o subida
 * de TERMS_VERSION; LEGAL-2). Lógica sin Next: la acción de /aceptar-condiciones/ le pasa el cliente de sesión; la prueba, un doble.
 * La hora y el usuario los pone la base de datos: RPC accept_terms (solo la versión vigente, solo con la declaración empresarial,
 * solo para quien llama, con aal2 si hay segundo factor y nunca una sesión anónima) y, si aún no constaba, accept_privacy_policy.
 */
export type AcceptState = {
  error: "terms" | "business" | "privacy" | "rejected" | null;
  /** Destino que el cliente abre con una navegación completa (la invitación: su cookie no viaja en la acción). */
  hardNavigateTo?: string;
};

/** Valores del formulario (`"1"` = casilla marcada). Nada más se lee: la versión la fija el servidor. */
export interface AcceptInput {
  terms: unknown;
  business: unknown;
  /** Solo se exige si la política de privacidad aún no consta. */
  privacy: unknown;
}

export interface AcceptDeps {
  rpc(fn: "accept_privacy_policy" | "accept_terms", args: { p_version: string; p_business?: boolean }): PromiseLike<{ data: unknown; error: unknown | null }>;
  /** Estado legal del perfil (null si no existe o no se pudo leer). Se vuelve a leer tras un `false` de la RPC (doble envío). */
  readProfile(): Promise<LegalAcceptanceProfile | null>;
  /** Primera aceptación de la política: bienvenida (una sola vez por titular; la clave única del registro de envíos lo garantiza). */
  onFirstAcceptance(): void;
}

const safeRead = async (deps: AcceptDeps): Promise<LegalAcceptanceProfile | null> => {
  try {
    return await deps.readProfile();
  } catch {
    return null;
  }
};

/** `ok: true` = adelante (el llamante redirige a la app). */
export async function acceptTermsCore(deps: AcceptDeps, input: AcceptInput): Promise<{ ok: true } | { ok: false; state: AcceptState }> {
  if (input.terms !== "1") return { ok: false, state: { error: "terms" } };
  if (input.business !== "1") return { ok: false, state: { error: "business" } };
  const before = await safeRead(deps);
  const needsPrivacy = !before?.privacy_accepted_at;
  if (needsPrivacy && input.privacy !== "1") return { ok: false, state: { error: "privacy" } };
  const REJECTED = { ok: false, state: { error: "rejected" } } as const;

  let privacyDone = !needsPrivacy;
  let termsDone: boolean;
  try {
    if (needsPrivacy) {
      const res = await deps.rpc("accept_privacy_policy", { p_version: PRIVACY_POLICY_VERSION });
      if (res.error) return REJECTED;
      privacyDone = res.data === true;
      if (privacyDone) deps.onFirstAcceptance();
      // Falso también si ya constaba (doble envío): se comprueba al final con el perfil.
    }
    const res = await deps.rpc("accept_terms", { p_version: TERMS_VERSION, p_business: true });
    if (res.error) return REJECTED;
    termsDone = res.data === true;
  } catch {
    return REJECTED;
  }
  if (privacyDone && termsDone) return { ok: true };
  // Algún `false` (ya constaba, o la base de datos lo rechazó): solo se avanza si el perfil ya tiene todo lo vigente.
  return hasCurrentAcceptance(await safeRead(deps)) ? { ok: true } : REJECTED;
}
