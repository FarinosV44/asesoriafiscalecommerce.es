/**
 * `fetch` con plazo: cada petición lleva `AbortSignal.timeout(ms)`, combinada con la señal que ya traiga. El cliente de storage de
 * supabase-js (`remove`, `exists`…) no admite una señal por llamada, así que el plazo se pone en el `fetch` del cliente (D8,
 * re-auditoría: un Storage que no responde no deja colgada la acción de borrado de la persona).
 */
export function fetchWithTimeout(ms: number, base: typeof fetch = fetch): typeof fetch {
  return ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const timeout = AbortSignal.timeout(ms);
    const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    return base(input, { ...init, signal });
  }) as typeof fetch;
}
