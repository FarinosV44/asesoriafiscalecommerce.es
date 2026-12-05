import type { CronDb } from "./housekeeping";

/** Lo que usamos del cliente de Supabase: `rpc` devuelve un constructor al que se le puede poner una señal de aborto. */
interface RpcBuilder extends PromiseLike<{ data: unknown; error: { code?: string } | null }> {
  abortSignal(signal: AbortSignal): RpcBuilder;
}
export interface RpcClient {
  rpc(fn: string, args?: Record<string, unknown>): RpcBuilder;
}

/** Adapta el cliente con service role de Supabase a `CronDb`: cada `rpc` lleva la señal de aborto del trabajo. */
export function cronDb(client: RpcClient | null): CronDb | null {
  if (!client) return null;
  return { rpc: (fn, args, signal) => (signal ? client.rpc(fn, args).abortSignal(signal) : client.rpc(fn, args)) };
}
