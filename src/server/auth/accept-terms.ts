import { PRIVACY_POLICY_VERSION } from "@/content/site";

/**
 * Aceptación del aviso legal y de la política de privacidad vigente por quien ya tiene sesión (p. ej. un alta con Google).
 * Lógica sin Next: la acción de /aceptar-condiciones/ le pasa el cliente de sesión; la prueba, un doble. La hora y el usuario
 * los pone la base de datos (RPC accept_privacy_policy: solo la versión vigente, solo si aún no consta, con aal2 si hay
 * segundo factor y nunca una sesión anónima).
 */
export type AcceptState = { error: "consent" | "rejected" | null };

export interface AcceptDeps {
  rpc(fn: "accept_privacy_policy", args: { p_version: string }): PromiseLike<{ data: unknown; error: unknown | null }>;
  /** ¿Consta ya la aceptación del perfil? (doble envío: la RPC devuelve false si ya constaba). */
  alreadyAccepted(): Promise<boolean>;
  /** Primera aceptación: bienvenida (una sola vez por titular; la clave única del registro de envíos lo garantiza). */
  onFirstAcceptance(): void;
}

/** `ok: true` = adelante (el llamante redirige a la app). */
export async function acceptTermsCore(deps: AcceptDeps, accepted: unknown): Promise<{ ok: true } | { ok: false; state: AcceptState }> {
  if (accepted !== "1") return { ok: false, state: { error: "consent" } };
  let res: { data: unknown; error: unknown | null };
  try {
    res = await deps.rpc("accept_privacy_policy", { p_version: PRIVACY_POLICY_VERSION });
  } catch {
    return { ok: false, state: { error: "rejected" } };
  }
  if (res.error) return { ok: false, state: { error: "rejected" } };
  if (res.data === true) {
    deps.onFirstAcceptance();
    return { ok: true };
  }
  // Falso también si ya constaba (doble envío): en ese caso, adelante.
  let already = false;
  try {
    already = await deps.alreadyAccepted();
  } catch {
    already = false;
  }
  return already ? { ok: true } : { ok: false, state: { error: "rejected" } };
}
