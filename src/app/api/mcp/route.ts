import { site } from "@/content/site";
import { agentCatalog } from "@/lib/agent/catalog";
import { pageMarkdown } from "@/lib/agent/markdown";
import { handleMcpMessage, type McpDeps } from "@/lib/agent/mcp";
import { allow } from "@/lib/leads/rate-limit";

/** Endpoint MCP de solo lectura: sin estado, sin autenticación, solo contenido público. No se registran cuerpos ni argumentos. */
const MAX_BODY = 64 * 1024;
const noStore = { "Cache-Control": "no-store" };

const deps: McpDeps = {
  catalog: agentCatalog,
  page: pageMarkdown,
  contact: () => ({
    brand: site.name,
    legalBacking: site.legalBacking,
    phone: site.phone,
    email: site.email,
    quoteUrl: `${site.url}/presupuesto/`,
    contactUrl: `${site.url}/contacto/`,
    toolsUrl: `${site.url}/herramientas/`,
    note: "La solicitud de presupuesto la envía una persona desde la web; el resultado de las herramientas es orientativo.",
  }),
};

export async function POST(req: Request) {
  // Protección contra DNS rebinding (transporte MCP): un navegador solo puede llamar desde este sitio.
  const origin = req.headers.get("origin");
  if (origin) {
    let host: string | null = null;
    try {
      host = new URL(origin).host;
    } catch {}
    if (host !== new URL(site.url).host && host !== req.headers.get("host")) return new Response("Forbidden origin\n", { status: 403, headers: noStore });
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!allow(`mcp:${ip}`, 60, 60_000)) return new Response("Too many requests\n", { status: 429, headers: { ...noStore, "Retry-After": "60" } });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return new Response("Payload too large\n", { status: 413, headers: noStore });
  const text = await req.text();
  if (text.length > MAX_BODY) return new Response("Payload too large\n", { status: 413, headers: noStore });
  let msg: unknown;
  try {
    msg = JSON.parse(text);
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400, headers: noStore });
  }
  const reply = handleMcpMessage(msg, deps);
  if (reply === null) return new Response(null, { status: 202, headers: noStore });
  return Response.json(reply, { headers: noStore });
}

/** Sin streams iniciados por el servidor ni sesiones: el transporte pide 405 aquí. */
export function GET() {
  return new Response("Method not allowed\n", { status: 405, headers: { ...noStore, Allow: "POST" } });
}
