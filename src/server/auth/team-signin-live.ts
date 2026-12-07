import "server-only";
import { headers } from "next/headers";
import { limitIp } from "@/lib/client-ip";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createSessionClient } from "@/lib/supabase/server";
import { loadAdminFacts } from "@/server/admin/facts";
import { allowTeamSignIn } from "./limiters";
import { teamSignInCore } from "./team-signin";

/**
 * Cableado real del acceso del equipo (D-084) con Supabase y las cookies de sesión. Devuelve solo «¿entró?»: la acción decide la
 * redirección (fija, a /admin/) y nunca recibe un motivo de fallo. Va aparte de la acción «use server» para que esta no importe
 * administración (tests/unit/admin-surface.test.ts); aquí solo se leen hechos de la sesión con el cliente de la propia persona
 * (nunca service_role).
 */
export async function runTeamSignIn(input: unknown): Promise<boolean> {
  const session = await createSessionClient();
  // Sin Supabase configurado no hay nada que probar: misma respuesta que cualquier otro fallo.
  if (!session) return false;
  const h = await headers();
  const result = await teamSignInCore(
    {
      auth: session.auth,
      // El MISMO cliente que inicia sesión y verifica el código: sus cookies son las que se escriben en esta respuesta. Cada lectura
      // pide un usuario y unas claims frescas (el cliente olvida el usuario memorizado cuando cambia la sesión).
      loadFacts: async () => loadAdminFacts(session, await sessionMfaState(session)),
      allow: (scope, key) => allowTeamSignIn(scope, key),
      ip: limitIp(h),
      now: () => Date.now(),
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      // El paso y, si la cuenta ya es del equipo, su id de usuario (sin correo, contraseña ni código): permite rastrear «contraseña
      // buena y código malo».
      log: (event, data) => console.warn(`[team-signin] ${event} ${data.step}${data.user ? ` user=${data.user.slice(0, 64)}` : ""}`),
    },
    input,
  );
  return result.ok;
}
