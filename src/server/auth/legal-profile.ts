import type { SupabaseClient } from "@supabase/supabase-js";
import { LEGAL_PROFILE_COLUMNS, type LegalAcceptanceProfile } from "@/lib/auth/terms";

/**
 * Estado legal del perfil del usuario con su propio cliente de sesión (RLS). Null si no existe la fila o no se puede leer: quien
 * decide con esto (requireSessionUser, verifiedAcceptedSession, la pantalla de aceptación) trata null como NO aceptado (falla cerrado).
 */
export async function readLegalProfile(supabase: Pick<SupabaseClient, "from">, userId: string): Promise<LegalAcceptanceProfile | null> {
  try {
    const { data, error } = await supabase.from("profiles").select(LEGAL_PROFILE_COLUMNS).eq("id", userId).maybeSingle();
    return error ? null : (data as LegalAcceptanceProfile | null);
  } catch {
    return null;
  }
}
