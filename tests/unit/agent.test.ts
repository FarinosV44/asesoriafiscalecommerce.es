import { describe, expect, it } from "vitest";
import { pages, pathOf } from "@/content/registry";
import { agentCatalog } from "@/lib/agent/catalog";
import { llmsTxt, pageMarkdown } from "@/lib/agent/markdown";
import { handleMcpMessage, mcpServerCard, normalisePath, type McpDeps } from "@/lib/agent/mcp";

const deps: McpDeps = { catalog: agentCatalog, page: pageMarkdown, contact: () => ({ email: "x" }) };
const call = (method: string, params?: unknown, id: number | undefined = 1) => handleMcpMessage({ jsonrpc: "2.0", id, method, params }, deps) as { result?: any; error?: { code: number } } | null;

describe("catálogo para agentes", () => {
  it("no anuncia contenido jurídico sin revisar (INDEX_UNREVIEWED desactivado en pruebas)", () => {
    const paths = new Set(agentCatalog().map((p) => p.path));
    for (const p of pages.filter((p) => p.review.status !== "approved")) expect(paths.has(pathOf(p)), pathOf(p)).toBe(false);
    expect(paths.has("/")).toBe(true);
    expect(paths.has("/presupuesto/")).toBe(true);
  });
  it("rutas únicas y URLs absolutas", () => {
    const cat = agentCatalog();
    expect(new Set(cat.map((p) => p.path)).size).toBe(cat.length);
    for (const p of cat) expect(p.url).toMatch(/^https?:\/\/.+\/$/);
  });
});

describe("Markdown y llms.txt", () => {
  it("da Markdown de las páginas del catálogo y null del resto", () => {
    expect(pageMarkdown("/")).toMatch(/^# European Commerce Compliance/);
    expect(pageMarkdown("/servicios/")).toContain("# Servicios");
    const unreviewed = pages.find((p) => p.review.status !== "approved")!;
    expect(pageMarkdown(pathOf(unreviewed))).toBeNull();
    expect(pageMarkdown("/interno/solicitudes/")).toBeNull();
  });
  it("llms.txt enlaza a Markdown, al MCP y a llms-full", () => {
    const t = llmsTxt();
    expect(t).toContain("/api/md/");
    expect(t).toContain("/api/mcp/");
    expect(t).toContain("/llms-full.txt");
  });
});

describe("servidor MCP", () => {
  it("initialize negocia versión y declara herramientas", () => {
    const r = call("initialize", { protocolVersion: "2025-06-18" })!;
    expect(r.result.protocolVersion).toBe("2025-06-18");
    expect(r.result.capabilities.tools).toBeDefined();
    expect(call("initialize", { protocolVersion: "1999-01-01" })!.result.protocolVersion).toBe("2025-11-25");
  });
  // Cambio de requisito (U1, issue #68, architecture.md 1.11), no una prueba debilitada: el requisito original (D-021) era
  // «solo lectura y ninguna herramienta envía solicitudes». Con el MCP de cumplimiento la lista crece de tres a catorce
  // herramientas, pero el invariante se conserva y se amplía: todas de solo lectura, ninguna envía nada y las nuevas
  // solo salen cuando las herramientas web son indexables (misma puerta que el catálogo para agentes).
  it("sin la puerta de cumplimiento (HOLD_UNREVIEWED) lista solo las tres herramientas de contenido, de solo lectura", () => {
    const tools = call("tools/list")!.result.tools as { name: string; annotations: { readOnlyHint: boolean } }[];
    expect(tools.map((t) => t.name)).toEqual(["list_pages", "get_page", "get_contact"]);
    for (const t of tools) expect(t.annotations.readOnlyHint).toBe(true);
  });
  it("con la puerta abierta lista catorce herramientas, todas de solo lectura; las request_* solo devuelven un enlace", () => {
    const open = handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { ...deps, complianceEnabled: () => true }) as { result: { tools: { name: string; annotations: { readOnlyHint: boolean } }[] } };
    const names = open.result.tools.map((t) => t.name);
    expect(names).toHaveLength(14);
    expect(names.slice(0, 3)).toEqual(["list_pages", "get_page", "get_contact"]);
    expect(names).toEqual(expect.arrayContaining(["check_epr_obligations", "request_authorised_representative", "request_compliance_quote"]));
    for (const t of open.result.tools) expect(t.annotations.readOnlyHint).toBe(true);
  });
  it("get_page sirve páginas del catálogo y rechaza las demás", () => {
    const okR = call("tools/call", { name: "get_page", arguments: { path: "https://example.org/servicios" } })!;
    expect(okR.result.isError).toBeUndefined();
    expect(okR.result.content[0].text).toContain("# Servicios");
    const unreviewed = pathOf(pages.find((p) => p.review.status !== "approved")!);
    expect(call("tools/call", { name: "get_page", arguments: { path: unreviewed } })!.result.isError).toBe(true);
    expect(call("tools/call", { name: "get_page", arguments: { path: "/x", extra: 1 } })!.error?.code).toBe(-32602);
  });
  it("notificaciones sin respuesta, errores JSON-RPC correctos", () => {
    expect(handleMcpMessage({ jsonrpc: "2.0", method: "notifications/initialized" }, deps)).toBeNull();
    expect(call("no/existe")!.error?.code).toBe(-32601);
    expect((handleMcpMessage({ foo: 1 }, deps) as { error: { code: number } }).error.code).toBe(-32600);
  });
  it("normaliza rutas y publica la ficha del servidor", () => {
    expect(normalisePath("servicios")).toBe("/servicios/");
    expect(normalisePath("https://a.es/blog/x?y=1")).toBe("/blog/x/");
    expect(mcpServerCard("https://a.es").endpoint).toBe("https://a.es/api/mcp/");
  });
});
