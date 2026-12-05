/**
 * Lectura del cuerpo de una petición con tope propio. Next no rechaza lo que pasa de `proxyClientMaxBodySize` (128 KB): lo trunca
 * en silencio, y el webhook de Stripe queda fuera del proxy (src/proxy.ts, matcher) porque sus eventos pueden pesar más. Por eso
 * la ruta pone su tope (512 KB) y lo hace cumplir leyendo el flujo: una petición sin Content-Length o que lo falsee tampoco
 * puede hacer retener más memoria que el tope.
 */
export const WEBHOOK_MAX_BODY = 512 * 1024;

export type CappedBody = { ok: true; text: string } | { ok: false; reason: "too_large" | "unreadable" };

export async function readBodyCapped(req: Request, max: number = WEBHOOK_MAX_BODY): Promise<CappedBody> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > max) return { ok: false, reason: "too_large" };
  if (!req.body) return { ok: true, text: "" };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: "too_large" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: "unreadable" };
  }
  const all = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    all.set(c, offset);
    offset += c.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(all) };
}
