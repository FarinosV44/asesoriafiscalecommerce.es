import "server-only";
import { createServiceClient } from "@/lib/supabase/server";
import { serviceClientConfigured } from "@/lib/supabase/service-config";

/**
 * Sonda de la tabla de solicitudes web (D-087): «configurado» no basta, la tabla tiene que contestar (la migración puede estar sin
 * aplicar o la clave puede estar mal). Una consulta solo de cabeceras (head, limit 1: ninguna fila viaja) con un plazo corto.
 *  - "ok": la tabla contestó. "unconfigured": falta URL o claves (no se hace ninguna petición). "failed": configurado pero no contesta.
 * El resultado de /api/health/ (público) se memoriza 60 s y las consultas simultáneas comparten una sola petición: la ruta es pública y
 * no debe poder usarse para golpear la base. El panel de ajustes pide el estado actual (`fresh`).
 */
export type LeadsDbState = "ok" | "unconfigured" | "failed";

const PROBE_TIMEOUT_MS = 3000;
export const PROBE_CACHE_MS = 60_000;

let cache: { at: number; state: LeadsDbState } | null = null;
let inflight: Promise<LeadsDbState> | null = null;

async function probe(): Promise<LeadsDbState> {
  if (!serviceClientConfigured()) return "unconfigured";
  try {
    const c = createServiceClient({ fetchTimeoutMs: PROBE_TIMEOUT_MS });
    if (!c) return "unconfigured";
    const { error } = await c.from("web_leads").select("reference", { head: true }).limit(1);
    if (error) {
      // Solo el código (PGRST205 = tabla inexistente, 42501 = permiso): nunca el mensaje.
      const code = (error as { code?: unknown }).code;
      console.error("lead_db_probe_failed", typeof code === "string" && /^[A-Za-z0-9_]{1,12}$/.test(code) ? code : "error");
      return "failed";
    }
    return "ok";
  } catch {
    console.error("lead_db_probe_failed", "error");
    return "failed";
  }
}

export async function probeLeadsDb(opts: { fresh?: boolean; nowMs?: number } = {}): Promise<LeadsDbState> {
  const now = opts.nowMs ?? Date.now();
  if (!opts.fresh && cache && now >= cache.at && now - cache.at < PROBE_CACHE_MS) return cache.state;
  if (!inflight) {
    inflight = probe()
      .then((state) => {
        cache = { at: now, state };
        return state;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** Solo para las pruebas. */
export function resetLeadsDbProbe(): void {
  cache = null;
  inflight = null;
}
