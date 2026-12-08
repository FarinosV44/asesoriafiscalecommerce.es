import { NextResponse, type NextRequest } from "next/server";
import { isWellFormedLinkToken } from "@/lib/security/link-token";
import { OFFER_CONTINUE_PATH, clearOfferCookies, offerCookieName, offerCookieOptions } from "@/server/offers/links";

export const dynamic = "force-dynamic";

/**
 * Enlace del correo de una oferta: `/oferta/<token>/` (docs/OFFERS.md, O3). El token va en el camino (para que el enlace del correo
 * funcione) y sale de la URL en el acto: esta ruta lo cambia por la cookie `ecc_offer` (`__Host-ecc_offer` con https; httpOnly,
 * SameSite=Lax, 2 h; ver src/server/offers/links.ts) y redirige (303) a `/oferta/continuar/`, que no lleva ningún secreto. Así el token
 * nunca va en `?next=`, en el historial, en el `Referer` ni en los registros o la analítica de otra página.
 *
 * Un GET NO escribe en la base ni la consulta: los escáneres de correo y los previsualizadores abren los enlaces (ni siquiera la marca de
 * «vista», que es un POST del navegador). La respuesta no se cachea, no se indexa y lleva `no-referrer` (el proxy también lo pone). Un
 * token mal formado no guarda nada y borra una cookie anterior: la página siguiente dirá «no encontrada». El destino es relativo: nunca se
 * construye con la cabecera Host.
 */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ token: string }> }): Promise<NextResponse> {
  const { token } = await ctx.params;
  const res = new NextResponse(null, {
    status: 303,
    headers: { Location: OFFER_CONTINUE_PATH, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" },
  });
  if (isWellFormedLinkToken(token)) res.cookies.set(offerCookieName(), token, offerCookieOptions());
  else clearOfferCookies((name, value, options) => res.cookies.set(name, value, options));
  return res;
}
