import { NextResponse, type NextRequest } from "next/server";
import { isWellFormedLinkToken } from "@/lib/security/link-token";
import { INVITATION_CONTINUE_PATH, clearInvitationCookies, invitationCookieName, invitationCookieOptions } from "@/server/team/links";

export const dynamic = "force-dynamic";

/**
 * Enlace del correo de invitación: `/invitacion/<token>/`. El token va en el camino (para que el enlace del correo funcione) y sale de
 * la URL en el acto: esta ruta lo cambia por la cookie de invitación (`__Host-ecc_invite` con https, `ecc_invite` en local; httpOnly, SameSite=Lax, 2 h; ver links.ts) y redirige
 * (303) a `/invitacion/continuar/`, que no lleva ningún secreto. Un GET NO escribe en la base de datos ni acepta nada: los escáneres
 * de correo y los previsualizadores abren los enlaces (docs/TEAM.md, M2). La invitación se muestra y se acepta (POST explícito) en la
 * página siguiente. Ni se consulta la base de datos ni se registra el token; la respuesta no se cachea y lleva `no-referrer` (el
 * proxy también lo pone). Un token mal formado no guarda nada y borra una cookie anterior: la página siguiente dirá «no encontrada».
 * El destino es relativo: nunca se construye con la cabecera Host ni con otra que pueda controlar quien hace la petición.
 */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ token: string }> }): Promise<NextResponse> {
  const { token } = await ctx.params;
  const res = new NextResponse(null, {
    status: 303,
    headers: { Location: INVITATION_CONTINUE_PATH, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" },
  });
  if (isWellFormedLinkToken(token)) res.cookies.set(invitationCookieName(), token, invitationCookieOptions());
  else clearInvitationCookies((name, value, options) => res.cookies.set(name, value, options));
  return res;
}
