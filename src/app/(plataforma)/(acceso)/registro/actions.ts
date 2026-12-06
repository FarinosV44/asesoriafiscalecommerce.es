"use server";

import { liveAccessDeps } from "@/server/auth/access-live";
import { signUpWithEmailCore, type AccessResult } from "@/server/auth/email-access";

/**
 * Alta con correo y contraseña, y «Reenviar el correo» (resend: true). Todo se valida en el servidor (no se confía en el
 * formulario): correo, contraseña, empresa, país y NIF-IVA. Sin aceptaciones (D-072): las condiciones, la declaración empresarial y
 * la política se aceptan en /aceptar-condiciones/ al entrar. El idioma es el de la petición, no el del cuerpo. La respuesta no revela
 * si el correo ya tenía cuenta.
 */
export async function signUpWithEmail(input: {
  email: string;
  password: string;
  companyName: string;
  country: string;
  vatNumber?: string | null;
  resend?: boolean;
  /** Destino tras confirmar (el `?next=` de /registro/); el servidor lo vuelve a validar con safeNext. */
  next?: string | null;
}): Promise<AccessResult> {
  return signUpWithEmailCore(await liveAccessDeps(), input);
}
