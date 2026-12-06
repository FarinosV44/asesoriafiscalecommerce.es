import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/server";
import type { TeamDb, TeamDeps } from "./service";

/**
 * Dependencias reales de los usuarios de la empresa. Dos orígenes, a propósito separados:
 *  - `teamSessionDeps(supabase)`: el cliente CON LA SESIÓN de la persona. Es el de todas las acciones (invitar, revocar, cambiar rol,
 *    quitar, salir, aceptar, listar): las funciones `team_*` leen la identidad del JWT (`auth.uid()`) y no hay parámetro de usuario.
 *  - `teamServiceDeps()`: el cliente de service_role, SOLO para `lookupInvitation` en la página previa al inicio de sesión
 *    (`/invitacion/continuar/`), donde no hay JWT. `team_invitation_lookup` solo la ejecuta service_role, no escribe y devuelve lo
 *    mínimo (empresa, rol, estado, nombre de quien invita), nunca identificadores ni correos. Null si falta la clave de servicio.
 * Este archivo está en la lista revisada de quién puede usar el cliente de servicio (tests/unit/admin-surface.test.ts).
 */
export const teamSessionDeps = (supabase: SupabaseClient): TeamDeps => ({ db: supabase as unknown as TeamDb });

export function teamServiceDeps(): TeamDeps | null {
  const db = createServiceClient();
  return db ? { db: db as unknown as TeamDb } : null;
}
