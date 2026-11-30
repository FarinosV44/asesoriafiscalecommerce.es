import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/mcp/route";

const URL_MCP = "https://asesoriafiscalecommerce.es/api/mcp/";
const ping = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" });
const post = (body: BodyInit, headers: Record<string, string> = {}, init: RequestInit = {}) =>
  POST(new Request(URL_MCP, { method: "POST", headers: { "content-type": "application/json", ...headers }, body, ...init }));

describe("ruta MCP", () => {
  it("origen: solo el del sitio; un Origin que coincide con Host pero no con el sitio es 403 (DNS rebinding)", async () => {
    expect((await post(ping, { origin: "https://asesoriafiscalecommerce.es", "x-forwarded-for": "198.51.100.1" })).status).toBe(200);
    const rebinding = await POST(new Request("http://evil.example:3000/api/mcp/", { method: "POST", headers: { origin: "http://evil.example:3000", host: "evil.example:3000", "x-forwarded-for": "198.51.100.2" }, body: ping }));
    expect(rebinding.status).toBe(403);
    expect((await post(ping, { origin: "https://asesoriafiscalecommerce.es.evil.example", "x-forwarded-for": "198.51.100.3" })).status).toBe(403);
    expect((await post(ping, { origin: "null", "x-forwarded-for": "198.51.100.4" })).status).toBe(403);
    // Sin Origin (clientes que no son navegadores) sigue permitido.
    expect((await post(ping, { "x-forwarded-for": "198.51.100.5" })).status).toBe(200);
  });
  it("cuerpo (la ruta sola; con proxy.ts Next ya acota lo que lee a proxyClientMaxBodySize): con transferencia por trozos deja de leer al pasar 64 KB y responde 413", async () => {
    let pulled = 0;
    const chunk = new Uint8Array(1024).fill(97);
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        if (pulled >= 4 * 1024 * 1024) return c.close();
        pulled += chunk.length;
        c.enqueue(chunk);
      },
    });
    const res = await post(stream, { "x-forwarded-for": "198.51.100.10" }, { duplex: "half" } as RequestInit);
    expect(res.status).toBe(413);
    expect(pulled).toBeLessThan(200 * 1024);
  });
  it("cuerpo: el límite es en bytes, no en caracteres", async () => {
    const big = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", params: { x: "ñ".repeat(40_000) } }); // ~80 KB en bytes, 40 K caracteres
    expect((await post(big, { "x-forwarded-for": "198.51.100.11" })).status).toBe(413);
  });
  it("límite por IP: cabeceras X-Forwarded-For falsas delante no se saltan el límite ni bloquean a otra IP real", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 70; i++) codes.push((await post(ping, { "x-forwarded-for": `10.9.${i}.1, 203.0.113.50` })).status);
    expect(codes.filter((c) => c === 429).length).toBeGreaterThanOrEqual(10);
    expect(codes.slice(0, 60).every((c) => c === 200)).toBe(true);
    expect((await post(ping, { "x-forwarded-for": "10.9.0.1, 203.0.113.51" })).status).toBe(200);
  });
});
