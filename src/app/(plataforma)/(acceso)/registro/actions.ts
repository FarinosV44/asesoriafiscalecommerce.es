"use server";

import { liveAccessDeps } from "@/server/auth/access-live";
import { signUpWithEmailCore, type AccessResult } from "@/server/auth/email-access";

/**
 * Alta con correo y contraseña, y «Reenviar el correo» (resend: true). Todo se valida en el servidor (no se confía en el
 * formulario): correo, contraseña, empresa, país, NIF-IVA y aceptación del aviso legal y la política de privacidad. El idioma
 * es el de la petición, no el del cuerpo. La respuesta no revela si el correo ya tenía cuenta.
 */
export async function signUpWithEmail(input: {
  email: string;
  password: string;
  consent: boolean;
  companyName: string;
  country: string;
  vatNumber?: string | null;
  resend?: boolean;
  /** Destino tras confirmar (el `?next=` de /registro/); el servidor lo vuelve a validar con safeNext. */
  next?: string | null;
}): Promise<AccessResult> {
  return signUpWithEmailCore(await liveAccessDeps(), input);
}
