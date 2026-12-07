"use server";

import { redirect } from "next/navigation";
import { runTeamSignIn } from "@/server/auth/team-signin-live";
import { assertSameOrigin } from "@/server/request-origin";

/**
 * Acceso del equipo en un solo paso (D-084): correo, contraseña y código TOTP. Toda la decisión está en teamSignInCore
 * (src/server/auth/team-signin.ts); el cableado, en team-signin-live.ts. El cuerpo llega sin tipar y se valida en el servidor.
 * Éxito: redirección fija a /admin/ (nunca un destino que pida el cliente). Fallo, el que sea: `{ ok: false }`, la misma respuesta
 * siempre, con la sesión local ya cerrada. Antes de nada, el origen de la petición (assertSameOrigin, como el resto de acciones que
 * cambian estado): otro origen recibe la 404 de cualquier ruta.
 */
export async function teamSignIn(input: unknown): Promise<{ ok: false }> {
  await assertSameOrigin();
  if (await runTeamSignIn(input)) redirect("/admin/");
  return { ok: false };
}
