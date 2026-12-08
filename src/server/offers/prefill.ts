import "server-only";
import { cookies, headers } from "next/headers";
import { limitIp } from "@/lib/client-ip";
import { isWellFormedLinkToken } from "@/lib/security/link-token";
import { offerPublicDeps } from "./deps";
import { OFFER_CONTINUE_PATH, offerCookieName, singleOfferCookie } from "./links";
import { allowOfferLookup } from "./rate-limits";
import { offerRecipientEmail } from "./service";

/**
 * Correo del destinatario de una oferta para precargar el acceso o el alta (docs/OFFERS.md, O3: «correo prerrellenado»). Solo cuando la
 * página va de vuelta a la oferta (`next` = /oferta/continuar/), con la cookie httpOnly de la oferta (una sola) y tras el limitador. La
 * base solo lo da mientras la oferta está enviada o vista con el enlace vigente. El correo va al formulario de ESA página, renderizada
 * en el servidor; nunca a una URL, a un registro ni a otra respuesta. Cualquier fallo devuelve cadena vacía (el campo queda en blanco).
 */
export async function offerPrefillEmail(next: string | null | undefined): Promise<string> {
  if (next !== OFFER_CONTINUE_PATH) return "";
  const h = await headers();
  const token = singleOfferCookie(h.get("cookie"), (await cookies()).get(offerCookieName())?.value);
  if (!isWellFormedLinkToken(token)) return "";
  if (!allowOfferLookup(limitIp(h))) return "";
  const deps = offerPublicDeps();
  if (!deps) return "";
  try {
    const email = await offerRecipientEmail(deps, token);
    return typeof email === "string" && email.length <= 254 ? email : "";
  } catch {
    return "";
  }
}
