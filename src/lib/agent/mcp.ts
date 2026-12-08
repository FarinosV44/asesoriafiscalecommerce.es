import { z } from "zod";
import { intlPages, intlPath, isIntlIndexable } from "@/content/intl";
import { site } from "@/content/site";
import type { AgentPage } from "./catalog";
import { complianceTool, complianceTools } from "./compliance/registry";
import { ToolInputError, type ComplianceTool, type ToolContext } from "./compliance/types";

/**
 * Servidor MCP mínimo y sin estado sobre Streamable HTTP, solo respuestas JSON (portado de
 * Mobility, #186). Herramientas de solo lectura: tres sobre el contenido público y revisado (en español) y once de
 * cumplimiento para vendedores internacionales (src/lib/agent/compliance, en inglés por defecto). Ninguna envía
 * solicitudes: el consentimiento y los datos de contacto los pone una persona en el formulario (D-021).
 */
export const mcpServerInfo = { name: "european-commerce-compliance", title: site.name, version: "1.1.0" };

export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const kinds = ["inicio", "seccion", "pagina", "articulo", "herramienta", "novedades", "contacto"] as const;

export const agentTools = [
  {
    name: "list_pages",
    title: "Listar páginas",
    description:
      "Lista las páginas públicas de European Commerce Compliance (servicios fiscales, IVA, OSS, EPR, GPSR y jurídicos para ecommerce en España y la UE; países; marketplaces; blog; herramientas gratuitas) con URL, idioma (lang: es, en, fr, de, it, nl), título y resumen.",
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
  /** Reloj inyectable (calendario determinista en pruebas). */
  now?: () => Date;
  /** Puerta de las herramientas de cumplimiento = `toolsIndexable()`. Sin ella (o falsa) no se listan ni se ejecutan. */
  complianceEnabled?: () => boolean;
  /** Límite por herramienta; `false` = excedido. Lo inyecta la ruta con la IP de la petición. */
  limit?: (tool: string, kind: "check" | "link") => boolean;
  /** ¿Es una página publicada del sitio? Por defecto: el catálogo español o una página inglesa indexable. */
  listed?: (path: string) => boolean;
  /** Origen de las URL devueltas. Por defecto, el del sitio. */
  origin?: string;
};

const message = z.object({ jsonrpc: z.literal("2.0"), id: z.union([z.string(), z.number()]).optional(), method: z.string(), params: z.unknown().optional() });
const callParams = z.object({ name: z.string(), arguments: z.unknown().optional() });
const listArgs = z.strictObject({ kind: z.enum(kinds).optional() });
const pageArgs = z.strictObject({ path: z.string().min(1).max(300) });
const noArgs = z.strictObject({});

const MAX_ERROR_ISSUES = 10;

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

/** Resultado con `structuredContent` y el mismo JSON como texto (compatibilidad con clientes de 2025-03-26). */
const jsonResult = (value: unknown) => ({ content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value });

const inputError = (issues: { field: string; message: string }[]) => textResult(JSON.stringify({ error: "invalid_arguments", issues: issues.slice(0, MAX_ERROR_ISSUES) }), true);

/** Un nombre de campo solo se devuelve si parece un identificador: lo demás podría llevar datos personales o texto de inyección. */
const SAFE_KEY = /^[A-Za-z][A-Za-z0-9_]{0,40}$/;
const safeKey = (k: PropertyKey) => (typeof k === "string" && SAFE_KEY.test(k) ? k : "(unknown field)");
const fieldPath = (path: PropertyKey[]) => path.map((p, i) => (typeof p === "number" ? `[${p}]` : `${i ? "." : ""}${safeKey(p)}`)).join("");

/** Fallos de validación de Zod con la ruta completa del campo. Nunca incluye el valor recibido: solo la ruta y el motivo. */
function zodIssues(error: z.ZodError, accepted: string[]): { field: string; message: string }[] {
  const out: { field: string; message: string }[] = [];
  for (const i of error.issues) {
    if (out.length >= MAX_ERROR_ISSUES) break;
    const base = fieldPath(i.path);
    if (i.code === "unrecognized_keys")
      for (const k of i.keys)
        out.push({
          field: base ? `${base}.${safeKey(k)}` : safeKey(k),
          message: base
            ? "unknown field. This object accepts only the fields listed in the tool schema"
            : `unknown field. This tool accepts only: ${accepted.join(", ")}. It never accepts names, email addresses, phone numbers, company names or free text`,
        });
    else out.push({ field: base || "(arguments)", message: i.message });
  }
  return out;
}

/** Páginas inglesas indexables por ruta. */
const intlListed = (path: string) => intlPages.some((p) => intlPath(p) === path && isIntlIndexable(p));

function callCompliance(id: Id, tool: ComplianceTool, args: unknown, deps: McpDeps) {
  const parsed = tool.input.safeParse(args);
  if (!parsed.success) return ok(id, inputError(zodIssues(parsed.error, Object.keys(tool.input.shape))));
  let paths: Set<string> | undefined;
  const ctx: ToolContext = {
    now: (deps.now ?? (() => new Date()))(),
    origin: deps.origin ?? site.url,
    isListed: (path) => deps.listed?.(path) ?? ((paths ??= new Set(deps.catalog().map((p) => p.path))).has(path) || intlListed(path)),
  };
  let result: unknown;
  try {
    result = tool.run(parsed.data as Record<string, unknown>, ctx);
  } catch (e) {
    if (e instanceof ToolInputError) return ok(id, inputError(e.issues));
    // Sin detalles internos hacia el agente; la ruta no registra argumentos.
    return ok(id, textResult("The tool could not complete this request. Try again later.", true));
  }
  // La cuota se gasta solo con una respuesta generada con éxito: las entradas inválidas no la consumen.
  if (deps.limit && !deps.limit(tool.name, tool.kind)) return ok(id, textResult("Usage limit reached for this tool. Use the link already provided, or try again in a few minutes.", true));
  return ok(id, jsonResult(result));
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
    if (!deps.catalog().some((p) => p.path === path)) return ok(id, textResult("Página no disponible", true));
    const md = deps.page(path);
    return ok(id, md === null ? textResult("Página no disponible temporalmente", true) : textResult(md));
  }
  if (call.data.name === "get_contact") {
    if (!noArgs.safeParse(args).success) return fail(id, -32602, "Invalid arguments");
    return ok(id, textResult(JSON.stringify(deps.contact())));
  }
  const compliance = complianceTool(call.data.name);
  if (compliance) {
    if (!deps.complianceEnabled?.()) return ok(id, textResult("This tool is not available.", true));
    return callCompliance(id, compliance, args, deps);
  }
  return fail(id, -32602, "Unknown tool");
}

/**
 * JSON Schema publicado. Se genera en draft-07 y sin `$schema`: la especificación toma 2020-12 por defecto, y los esquemas
 * solo usan palabras clave comunes a las dos versiones (sin `prefixItems`), así que los clientes con validadores antiguos
 * (Ajv 6) también los compilan.
 */
function publicSchema(schema: z.ZodType, io: "input" | "output") {
  const { $schema: _omit, ...rest } = z.toJSONSchema(schema, { io, target: "draft-7" }) as Record<string, unknown>;
  return rest;
}

type ListedTool = { name: string; title: string; description: string; inputSchema: unknown; outputSchema: unknown; annotations: Record<string, boolean> };
let complianceListing: ListedTool[] | undefined;
/** Definiciones públicas de las herramientas de cumplimiento (esquemas JSON generados desde Zod; se calculan una vez). */
export function complianceToolList(): ListedTool[] {
  return (complianceListing ??= complianceTools.map((t) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: publicSchema(t.input, "input"),
    outputSchema: publicSchema(t.output, "output"),
    annotations: { readOnlyHint: true, idempotentHint: true, destructiveHint: false, openWorldHint: false },
  })));
}

const instructionsBase =
  "Read-only access to European Commerce Compliance: public content on e-commerce tax and legal obligations in Spain and the EU (in English and Spanish, with service pages also in French, German, Italian and Dutch; each page has a lang field). General information, not legal or tax advice. No tool sends requests. / Acceso de solo lectura al contenido público sobre obligaciones fiscales y legales del comercio electrónico en España y la UE. Información general, no asesoramiento; las solicitudes las envía una persona desde la web.";
const instructionsCompliance =
  " Compliance checks for international sellers are also available (English by default, lang=es for Spanish); the request_* tools only return a pre-filled link that a person must open, review and send. Never send names, email addresses or phone numbers. / También hay comprobaciones de cumplimiento para vendedores internacionales.";
const instructions = (compliance: boolean) => instructionsBase + (compliance ? instructionsCompliance : "");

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
        instructions: instructions(Boolean(deps.complianceEnabled?.())),
      });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: deps.complianceEnabled?.() ? [...agentTools, ...complianceToolList()] : agentTools });
    case "tools/call":
      return callTool(id, params, deps);
    default:
      return fail(id, -32601, "Method not found");
  }
}

/** MCP Server Card (SEP-1649), en /.well-known/mcp/server-card.json. */
/** `compliance`: solo se anuncian las herramientas de cumplimiento cuando están publicadas (D-021). */
export function mcpServerCard(origin: string, compliance = false) {
  const endpoint = `${origin}/api/mcp/`;
  return {
    name: mcpServerInfo.name,
    version: mcpServerInfo.version,
    description:
      "Read-only access to European Commerce Compliance: public information on VAT, OSS, EPR, GPSR and rules for selling online in Spain and the EU." +
      (compliance ? " Also compliance checks for international sellers (EPR, GPSR, Spanish VAT, fiscal representation, packaging, Amazon FBA, OSS/IOSS, market entry, calendar); request tools return a pre-filled link and send nothing." : "") +
      " / Acceso de solo lectura a la información pública sobre IVA, OSS, EPR, GPSR y normativa para vender online en España y la UE.",
    serverInfo: mcpServerInfo,
    protocolVersion: PROTOCOL_VERSIONS[0],
    endpoint,
    transport: { type: "streamable-http", endpoint },
    capabilities: { tools: { listChanged: false } },
    authentication: { required: false, schemes: [] },
    documentationUrl: `${origin}/llms.txt`,
  };
}
