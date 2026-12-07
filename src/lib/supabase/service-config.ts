import "server-only";
import { supabaseConfig } from "./config";

/**
 * ¿Hay cliente de servicio posible (URL, clave pública y clave de servicio)? Solo un booleano para /api/health/ y el panel: nunca lee el
 * valor de la clave más allá de comprobar que existe, ni crea ningún cliente. Aparte de server.ts para poder importarlo sin arrastrar
 * las cookies de sesión.
 */
export function serviceClientConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return supabaseConfig(env) !== null && !!env.SUPABASE_SERVICE_ROLE_KEY;
}
