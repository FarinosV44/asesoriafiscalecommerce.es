import { site } from "@/content/site";
import { agentCatalog, toolsIndexable } from "@/lib/agent/catalog";
import { pageMarkdown } from "@/lib/agent/markdown";
import { handleMcpMessage, type McpDeps } from "@/lib/agent/mcp";
import { limitIp } from "@/lib/client-ip";
import { allow } from "@/lib/leads/rate-limit";
import { groupIpKey } from "@/server/auth/ip-group";

/** Endpoint MCP de solo lectura: sin estado, sin autenticación, solo contenido público. No se registran cuerpos ni argumentos. */
const MAX_BODY = 64 * 1024;
const noStore = { "Cache-Control": "no-store" };
/** Límites (architecture.md 1.8): peticiones por minuto, llamadas a herramientas por día y herramientas de enlace por 10 minutos, todos por IP. */
const PER_MINUTE = 60;
const CALLS_PER_DAY = 1000;
const LINKS_PER_10_MIN = 20;
/** Techos compartidos por todos los clientes sin IP identificable. */
const ANON_PER_MINUTE = 1200;
const ANON_LINKS_PER_10_MIN = 400;

const baseDeps: McpDeps = {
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
  // Las herramientas de cumplimiento se ofrecen solo si las herramientas web son indexables (D-021, D-039).
  complianceEnabled: toolsIndexable,
};

/** Dependencias de una petición: añade el límite de las herramientas de enlace, que depende de la IP. */
const depsFor = (ip: string | null): McpDeps => ({
  ...baseDeps,
  limit: (_tool, kind) => kind === "check" || (ip ? allow(`mcp-link:${groupIpKey(ip, 56)}`, LINKS_PER_10_MIN, 10 * 60_000) : allow("mcp-anon-link", ANON_LINKS_PER_10_MIN, 10 * 60_000)),
});

/**
 * Orígenes de navegador permitidos: el del sitio y, para desarrollo, los de MCP_ALLOWED_ORIGINS (separados por comas).
 * Comparar el Origin con la cabecera Host no protege del rebinding de DNS (el atacante controla las dos), de ahí la lista fija.
 */
const allowedOrigins = new Set(
  [site.url, ...(process.env.MCP_ALLOWED_ORIGINS ?? "").split(",")]
    .map((o) => {
      try {
        return new URL(o.trim()).origin;
      } catch {
        return "";
      }
    })
    .filter(Boolean),
);

/** Lee el cuerpo como mucho `MAX_BODY` bytes (no caracteres). `null` = demasiado grande; se deja de leer y se cancela la conexión. */
async function readBody(req: Request): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export async function POST(req: Request) {
  // Protección contra DNS rebinding (transporte MCP): un navegador solo puede llamar desde un origen permitido.
  const origin = req.headers.get("origin");
  if (origin !== null) {
    let normalised = "";
    try {
      normalised = new URL(origin).origin;
    } catch {}
    if (!allowedOrigins.has(normalised)) return new Response("Forbidden origin\n", { status: 403, headers: noStore });
  }
  // Sin IP identificable (cadena de proxies inesperada) no hay límite por IP: se aplica un techo compartido, alto, solo a este endpoint.
  const ip = limitIp(req.headers);
  if (!(ip ? allow(`mcp:${groupIpKey(ip, 56)}`, PER_MINUTE, 60_000) : allow("mcp-anon", ANON_PER_MINUTE, 60_000))) return new Response("Too many requests\n", { status: 429, headers: { ...noStore, "Retry-After": "60" } });
  const text = await readBody(req);
  if (text === null) return new Response("Payload too large\n", { status: 413, headers: noStore });
  let msg: unknown;
  try {
    msg = JSON.parse(text);
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400, headers: noStore });
  }
  if ((msg as { method?: unknown } | null)?.method === "tools/call" && ip && !allow(`mcp-day:${groupIpKey(ip, 56)}`, CALLS_PER_DAY, 24 * 60 * 60_000))
    return new Response("Too many requests\n", { status: 429, headers: { ...noStore, "Retry-After": "3600" } });
  const reply = handleMcpMessage(msg, depsFor(ip));
  if (reply === null) return new Response(null, { status: 202, headers: noStore });
  return Response.json(reply, { headers: noStore });
}

/** Sin streams iniciados por el servidor ni sesiones: el transporte pide 405 aquí. */
export function GET() {
  return new Response("Method not allowed\n", { status: 405, headers: { ...noStore, Allow: "POST" } });
}
