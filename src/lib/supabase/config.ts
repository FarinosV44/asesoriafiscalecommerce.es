/**
 * Configuración de Supabase (portado de Asesoría Fiscal Digital, D-062). Proyecto PROPIO de ECC, nunca el de AFD.
 * `null` = no configurado: las áreas privadas muestran un estado «no disponible» en lugar de datos falsos. La anon key es
 * pública por diseño; todas las tablas están protegidas por RLS (supabase/migrations).
 */
export function supabaseConfig(env: NodeJS.ProcessEnv = process.env) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL || undefined;
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || undefined;
  return url && anonKey ? { url, anonKey } : null;
}

export function isSupabaseConfigured(): boolean {
  return supabaseConfig() !== null;
}
