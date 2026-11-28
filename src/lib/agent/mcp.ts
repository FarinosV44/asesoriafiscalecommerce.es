import { z } from "zod";
import { site } from "@/content/site";
import type { AgentPage } from "./catalog";

/**
 * Servidor MCP mínimo y sin estado sobre Streamable HTTP, solo respuestas JSON (portado de
 * Mobility, #186). Herramientas de solo lectura sobre el contenido público y revisado. Ninguna
 * envía solicitudes: el consentimiento y los datos de contacto los pone una persona en el formulario.
 */
export const mcpServerInfo = { name: "european-commerce-compliance", title: site.name, version: "1.0.0" };

export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const kinds = ["inicio", "seccion", "pagina", "articulo", "herramienta", "novedades", "contacto"] as const;

export const agentTools = [
  {
    name: "list_pages",
    title: "Listar páginas",
    description:
      "Lista las páginas públicas de European Commerce Compliance (servicios fiscales, IVA, OSS, EPR, GPSR y jurídicos para ecommerce en España y la UE; países; marketplaces; blog; herramientas gratuitas) con URL, título y resumen.",
    inputSchema: {
      type: "object",
      properties: { kind: { type: "string", enum: kinds, description: "Tipo de página. Omítelo para todas." } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "get_page",
    title: "Leer una página",
    description: "Devuelve en Markdown una página de las que da list_pages. Es información general, no asesoramiento.",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string", description: "Ruta o URL, p. ej. /servicios/oss-ioss/" } },
      required: ["path"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "get_contact",
    title: "Datos de contacto",
    description: "Datos de contacto del despacho y enlaces donde una persona puede pedir presupuesto o usar las herramientas.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  },
] as const;

export type McpDeps = {
  catalog: () => AgentPage[];
  page: (path: string) => string | null;
  contact: () => unknown;
};

const message = z.object({ jsonrpc: z.literal("2.0"), id: z.union([z.string(), z.number()]).optional(), method: z.string(), params: z.unknown().optional() });
const callParams = z.object({ name: z.string(), arguments: z.unknown().optional() });
const listArgs = z.strictObject({ kind: z.enum(kinds).optional() });
const pageArgs = z.strictObject({ path: z.string().min(1).max(300) });
const noArgs = z.strictObject({});

type Id = string | number | null;
const ok = (id: Id, result: unknown) => ({ jsonrpc: "2.0", id, result });
const fail = (id: Id, code: number, text: string) => ({ jsonrpc: "2.0", id, error: { code, message: text } });
const textResult = (text: string, isError = false) => ({ content: [{ type: "text", text }], ...(isError ? { isError } : {}) });

export function normalisePath(path: string): string {
  let p = path.trim();
  try {
    if (/^https?:\/\//.test(p)) p = new URL(p).pathname;
  } catch {}
  if (!p.startsWith("/")) p = `/${p}`;
  return p.endsWith("/") ? p : `${p}/`;
}

function callTool(id: Id, params: unknown, deps: McpDeps) {
  const call = callParams.safeParse(params);
  if (!call.success) return fail(id, -32602, "Invalid params");
  const args = call.data.arguments ?? {};
  if (call.data.name === "list_pages") {
    const parsed = listArgs.safeParse(args);
    if (!parsed.success) return fail(id, -32602, "Invalid arguments");
    return ok(id, textResult(JSON.stringify(deps.catalog().filter((p) => !parsed.data.kind || p.kind === parsed.data.kind))));
  }
  if (call.data.name === "get_page") {
    const parsed = pageArgs.safeParse(args);
    if (!parsed.success) return fail(id, -32602, "Invalid arguments");
    const path = normalisePath(parsed.data.path);
    // Solo páginas del catálogo: así no sale contenido sin revisar ni zonas privadas.
    if (!deps.catalog().some((p) => p.path === path)) return ok(id, textResult(`Página no disponible: ${path}`, true));
    const md = deps.page(path);
    return ok(id, md === null ? textResult("Página no disponible temporalmente", true) : textResult(md));
  }
  if (call.data.name === "get_contact") {
    if (!noArgs.safeParse(args).success) return fail(id, -32602, "Invalid arguments");
    return ok(id, textResult(JSON.stringify(deps.contact())));
  }
  return fail(id, -32602, "Unknown tool");
}

/** Responde a un mensaje JSON-RPC; null = sin cuerpo (notificación). */
export function handleMcpMessage(raw: unknown, deps: McpDeps) {
  const parsed = message.safeParse(raw);
  if (!parsed.success) return fail(null, -32600, "Invalid request");
  const { id, method, params } = parsed.data;
  if (id === undefined) return null;
  switch (method) {
    case "initialize": {
      const requested = (params as { protocolVersion?: unknown } | undefined)?.protocolVersion;
      return ok(id, {
        protocolVersion: typeof requested === "string" && PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: mcpServerInfo,
        instructions:
          "Acceso de solo lectura al contenido público de European Commerce Compliance sobre obligaciones fiscales y legales del comercio electrónico en España y la UE. Información general, no asesoramiento; las solicitudes las envía una persona desde la web.",
      });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: agentTools });
    case "tools/call":
      return callTool(id, params, deps);
    default:
      return fail(id, -32601, "Method not found");
  }
}

/** MCP Server Card (SEP-1649), en /.well-known/mcp/server-card.json. */
export function mcpServerCard(origin: string) {
  const endpoint = `${origin}/api/mcp/`;
  return {
    name: mcpServerInfo.name,
    version: mcpServerInfo.version,
    description: "Acceso de solo lectura a la información pública de European Commerce Compliance sobre IVA, OSS, EPR, GPSR y normativa para vender online en España y la UE.",
    serverInfo: mcpServerInfo,
    protocolVersion: PROTOCOL_VERSIONS[0],
    endpoint,
    transport: { type: "streamable-http", endpoint },
    capabilities: { tools: { listChanged: false } },
    authentication: { required: false, schemes: [] },
    documentationUrl: `${origin}/llms.txt`,
  };
}
