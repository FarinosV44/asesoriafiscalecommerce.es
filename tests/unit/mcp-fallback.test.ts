import { describe, expect, it, vi } from "vitest";
import { agentCatalog } from "@/lib/agent/catalog";
import { pageMarkdown } from "@/lib/agent/markdown";
import { handleMcpMessage, type McpDeps } from "@/lib/agent/mcp";

// Un idioma sin catálogo (aquí el inglés, con el registro vaciado): el texto sale en español y la respuesta lo dice.
vi.mock("@/rules/i18n", async () => {
  const idx = await vi.importActual<typeof import("@/rules/i18n")>("@/rules/i18n");
  const core = await vi.importActual<typeof import("@/rules/i18n/core")>("@/rules/i18n/core");
  return {
    ...idx,
    getCatalog: () => undefined,
    disclaimer: (l: "es" | "en", v: string) => core.disclaimer(l, v, undefined),
    localiseFinding: (f: Parameters<typeof core.localiseFinding>[0], l: "es" | "en") => core.localiseFinding(f, l, undefined),
    localiseQuick: (f: Parameters<typeof core.localiseQuick>[0], l: "es" | "en") => core.localiseQuick(f, l, undefined),
    localiseLabellingRule: (r: Parameters<typeof core.localiseLabellingRule>[0], l: "es" | "en") => core.localiseLabellingRule(r, l, undefined),
    localiseOption: (list: Parameters<typeof core.localiseOption>[0], code: string, l: "es" | "en", fb: string) => core.localiseOption(list, code, l, fb, undefined),
    localiseDeadline: (d: Parameters<typeof core.localiseDeadline>[0], l: "es" | "en") => core.localiseDeadline(d, l, undefined),
  };
});

const deps: McpDeps = { catalog: agentCatalog, page: pageMarkdown, contact: () => ({}), now: () => new Date("2027-03-10T10:00:00Z"), complianceEnabled: () => true, listed: () => true, origin: "https://asesoriafiscalecommerce.es" };
const call = (name: string, args: unknown) => (handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, deps) as { result: { isError?: boolean; structuredContent: any } }).result;

const base = { establishment: "NON_EU", markets: ["ES", "DE"], products: ["electronics"] };

describe("sin catálogo inglés: texto en español con langFallback:true", () => {
  it("reglas del motor, aviso y fuentes", () => {
    const r = call("check_epr_obligations", base);
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent.langFallback).toBe(true);
    expect(r.structuredContent.findings[0].title).toMatch(/Registro de envases/);
    expect(r.structuredContent.disclaimer).toMatch(/no un dictamen/);
    expect(call("check_epr_obligations", { ...base, lang: "es" }).structuredContent.langFallback).toBe(false);
  });
  it("herramientas rápidas, etiquetado, calendario y plan de expansión", () => {
    expect(call("check_fiscal_representation", { establishment: "NON_EU", targets: ["ES"] }).structuredContent.langFallback).toBe(true);
    expect(call("check_gpsr_requirements", { markets: ["DE"], products: ["electronics"], role: "importer", labellingCategories: ["electric"] }).structuredContent.langFallback).toBe(true);
    expect(call("get_compliance_calendar", { oss: true, year: 2027 }).structuredContent.langFallback).toBe(true);
    const plan = call("assess_european_market_entry", { ...base, stockMarkets: ["DE"] });
    expect(plan.structuredContent.langFallback).toBe(true);
    expect(plan.structuredContent.extra.expansion.length).toBeGreaterThan(0);
  });
});
