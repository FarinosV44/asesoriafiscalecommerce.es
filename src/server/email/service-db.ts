import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente con service role SOLO para el registro de envíos (`email_log`): reservar, anotar el resultado. Nunca importarlo desde
 * código de cliente. Devuelve null si falta la configuración (sin registro no se envía nada: no se podría garantizar «una sola
 * vez»).
 *
 * Provisional: lee las variables estándar de Supabase directamente porque el módulo común de clientes (`src/lib/supabase/*`)
 * lo aporta la unidad de cimientos. Al integrar, sustituir el cuerpo por `createServiceClient()` de ese módulo.
 */
export function createEmailServiceClient(env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env): SupabaseClient | null {
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
