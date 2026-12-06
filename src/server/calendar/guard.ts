import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { listMyEntities, type MembershipClient } from "@/server/app/entity";
import { roleAtLeast, UUID_RE, type EntityRef, type EntityRole } from "@/server/app/entity-core";

/**
 * Guarda de las acciones del calendario: sesión verificada (2FA y condiciones) → limitador del titular → pertenencia a `entityId`
 * (explícito, nunca la cookie de empresa activa) → rol mínimo. El limitador va ANTES de leer las pertenencias (como en D4): quien
 * repite la acción no gasta lecturas. Todo lo que falla da `null`: quien llama no distingue «sin sesión», «límite», «no existe» y
 * «no es tuya». Los datos se leen y escriben después con la sesión de la persona, así que la RLS decide de nuevo.
 */
export interface CalendarAccess {
  supabase: SupabaseClient;
  user: User;
  entity: EntityRef;
  role: EntityRole;
}

/** Sesión ya verificada (2FA y condiciones aceptadas): la obtiene la acción con `verifiedAcceptedSession()` (la guarda de LEGAL-2 la exige en cada archivo «use server»). */
export type VerifiedSession = { supabase: SupabaseClient; user: User };

export async function requireCalendarAccess(s: VerifiedSession | null, entityId: unknown, minRole: EntityRole, allow: (userId: string) => boolean): Promise<CalendarAccess | null> {
  if (typeof entityId !== "string" || !UUID_RE.test(entityId)) return null;
  if (!s || !allow(s.user.id)) return null;
  const entities = await listMyEntities(s.supabase as unknown as MembershipClient, s.user.id).catch(() => null);
  const entity = entities?.find((e) => e.id === entityId.toLowerCase());
  return entity && roleAtLeast(entity.role, minRole) ? { supabase: s.supabase, user: s.user, entity, role: entity.role } : null;
}
