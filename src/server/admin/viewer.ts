import { cache } from "react";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createSessionClient } from "@/lib/supabase/server";
import { decideAdminAccess, parseAdminEmails } from "./access";
import { loadAdminFacts } from "./facts";

/**
 * ¿Es quien mira un administrador verificado? Variante BARATA de la guarda de /admin (guard.ts) para decidir si se pinta un
 * enlace hacia el panel desde otra área (el «Volver al superadmin» del área privada, D-094). No es una puerta: no protege nada.
 *
 * - Nunca redirige ni lanza: ante cualquier fallo (sin Supabase, sesión rota, esquema sin migrar) responde `false`.
 * - No registra nada (un cliente corriente pasaría por aquí en cada página; la lectura de staff va en modo silencioso) y no
 *   crea el cliente de service_role: lee solo con la sesión del propio usuario (su fila de staff por RLS), igual que el proxy,
 *   con la MISMA función pura decideAdminAccess.
 * - Corta antes de getClaims y de la consulta de staff con dos condiciones NECESARIAS de decideAdminAccess: correo sin confirmar,
 *   o correo fuera de ADMIN_EMAILS cuando está definida. El resultado no cambia; a un cliente le ahorra las dos llamadas.
 * - Cuenta también al administrador verificado al que solo le falta el segundo factor reciente (mfa-required): el propio /admin/
 *   lo lleva al desafío, y a un no-admin esa razón no le llega nunca (solo se evalúa tras sesión, correo, rol, alta y lista).
 *   El caso mfa-bootstrap (factor sin vincular) NO cuenta: sin enlace, se entra por /admin/ o por el acceso directo.
 *
 * Módulo sin «server-only» a propósito (como access y facts: lo revisa tests/unit/admin-surface.test.ts), pero solo se importa
 * desde componentes de SERVIDOR; lo que devuelve decide si se emite el enlace, y a quien no es admin no se le emite nada.
 */
export const isAdminViewer = cache(async function isAdminViewer(): Promise<boolean> {
  try {
    const session = await createSessionClient();
    if (!session) return false;
    // getUser va memorizado por render (el layout ya lo pidió): no suma una llamada a Auth.
    const { data } = await session.auth.getUser();
    const user = data.user;
    if (!user || user.is_anonymous || !user.email_confirmed_at) return false;
    const allow = parseAdminEmails(process.env.ADMIN_EMAILS);
    if (allow !== null && !allow.includes((user.email ?? "").trim().toLowerCase())) return false;
    const state = await sessionMfaState(session);
    if (!state) return false;
    const decision = decideAdminAccess(await loadAdminFacts(session, state, process.env, undefined, undefined, { quiet: true }));
    return decision.ok || decision.reason === "mfa-required";
  } catch {
    return false;
  }
});
