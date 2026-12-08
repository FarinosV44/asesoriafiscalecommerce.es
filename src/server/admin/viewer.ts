import { cache } from "react";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createSessionClient } from "@/lib/supabase/server";
import { decideAdminAccess } from "./access";
import { loadAdminFacts } from "./facts";

/**
 * ¿Es quien mira un administrador verificado? Variante BARATA de la guarda de /admin (guard.ts) para decidir si se pinta un
 * enlace hacia el panel desde otra área (el «Volver al superadmin» del área privada, D-094). No es una puerta: no protege nada.
 *
 * - Nunca redirige ni lanza: ante cualquier fallo (sin Supabase, sesión rota, esquema sin migrar) responde `false`.
 * - No registra el motivo (un cliente corriente pasaría por aquí en cada página) y no crea el cliente de service_role: lee solo
 *   con la sesión del propio usuario (su fila de staff por RLS), igual que el proxy, con la MISMA función pura decideAdminAccess.
 * - Cuenta también al administrador verificado al que solo le falta el segundo factor reciente: el propio /admin/ lo lleva al
 *   desafío, y a un no-admin esas razones no le llegan nunca (solo se evalúan tras sesión, correo, rol, alta y lista).
 *
 * Módulo sin «server-only» a propósito (como access y facts: lo revisa tests/unit/admin-surface.test.ts), pero solo se importa
 * desde componentes de SERVIDOR; lo que devuelve decide si se emite el enlace, y a quien no es admin no se le emite nada.
 */
export const isAdminViewer = cache(async function isAdminViewer(): Promise<boolean> {
  try {
    const session = await createSessionClient();
    if (!session) return false;
    const state = await sessionMfaState(session);
    if (!state) return false;
    const decision = decideAdminAccess(await loadAdminFacts(session, state, process.env));
    return decision.ok || decision.reason === "mfa-required" || decision.reason === "mfa-bootstrap";
  } catch {
    return false;
  }
});
