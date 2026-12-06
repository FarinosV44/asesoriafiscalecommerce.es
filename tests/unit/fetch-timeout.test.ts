import { describe, expect, it, vi } from "vitest";
import { fetchWithTimeout } from "@/lib/supabase/fetch-timeout";

describe("fetchWithTimeout (plazo de las llamadas de storage del escritor de documentos)", () => {
  it("pone una señal con plazo en cada petición y conserva el resto de opciones", async () => {
    const base = vi.fn(async (_i: unknown, _o?: RequestInit) => new Response("ok"));
    await fetchWithTimeout(30_000, base as never)("https://x.test/storage/v1/object/entity-documents", { method: "DELETE", headers: { a: "b" } });
    const init = base.mock.calls[0]![1]!;
    expect(init.method).toBe("DELETE");
    expect(init.headers).toEqual({ a: "b" });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.signal!.aborted).toBe(false);
  });
  it("la señal vence tras el plazo: una petición que no responde se aborta", async () => {
    const base = vi.fn((_i: unknown, o?: RequestInit) => new Promise<Response>((_res, rej) => o!.signal!.addEventListener("abort", () => rej(new Error("abortada")))));
    await expect(fetchWithTimeout(20, base as never)("https://x.test/")).rejects.toThrow("abortada");
  });
  it("respeta la señal que ya traía la petición", async () => {
    const base = vi.fn(async (_i: unknown, _o?: RequestInit) => new Response("ok"));
    const own = new AbortController();
    await fetchWithTimeout(30_000, base as never)("https://x.test/", { signal: own.signal });
    const signal = base.mock.calls[0]![1]!.signal!;
    expect(signal.aborted).toBe(false);
    own.abort();
    expect(signal.aborted).toBe(true);
  });
});
