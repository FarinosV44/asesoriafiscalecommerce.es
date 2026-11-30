import { describe, expect, it } from "vitest";
import { agentCatalog } from "@/lib/agent/catalog";
import { pageMarkdown } from "@/lib/agent/markdown";
import { complianceToolList, handleMcpMessage, type McpDeps } from "@/lib/agent/mcp";
import { complianceTools } from "@/lib/agent/compliance/registry";
import { complianceResultSchema, complianceToolNames, linkResultSchema } from "@/lib/agent/compliance/types";
import { allow, rateLimitSize } from "@/lib/leads/rate-limit";
import { runEvaluation } from "@/rules/dispatch";
import { emptyAnswers, expansionPlan, RULES_VERSION, type Answers } from "@/rules/engine";
import { getCatalog } from "@/rules/i18n";
import { expansionEn } from "@/lib/agent/compliance/text";

const NOW = new Date("2027-03-10T10:00:00Z");
const ORIGIN = "https://asesoriafiscalecommerce.es";
const baseDeps: McpDeps = { catalog: agentCatalog, page: pageMarkdown, contact: () => ({}), now: () => NOW, complianceEnabled: () => true, listed: () => true, origin: ORIGIN };

type Reply = { result?: any; error?: { code: number } };
const rpc = (method: string, params?: unknown, deps: McpDeps = baseDeps) => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, deps) as Reply;
const call = (name: string, args: unknown, deps: McpDeps = baseDeps) => rpc("tools/call", { name, arguments: args }, deps).result;
const sc = (name: string, args: unknown, deps?: McpDeps) => {
  const r = call(name, args, deps);
  expect(r.isError, JSON.stringify(r.content)).toBeUndefined();
  return r.structuredContent;
};

/** Entradas representativas, válidas para el esquema vigente de cada herramienta. */
const base = { establishment: "NON_EU", markets: ["ES", "DE"], stockMarkets: ["ES"], channels: ["amazon_fba"], crossBorderB2C: "gt10k", products: ["electronics", "batteries"], ownBrand: true, manufacturerOutsideEU: true };
const pick = (name: string) => {
  const fields = Object.keys((complianceTools.find((t) => t.name === name)!.input as any).shape) as string[];
  return Object.fromEntries(Object.entries(base).filter(([k]) => fields.includes(k)));
};
const samples: Record<string, unknown> = {
  check_epr_obligations: pick("check_epr_obligations"),
  check_gpsr_requirements: pick("check_gpsr_requirements"),
  check_spanish_vat_registration: pick("check_spanish_vat_registration"),
  check_fiscal_representation: { establishment: "NON_EU", targets: ["ES", "DE"] },
  check_packaging_registration: { ...pick("check_packaging_registration"), materials: ["paper", "plastic"], tonnes: "1-15", flow: "household", scheme: "no" },
  check_amazon_fba_compliance: { ...pick("check_amazon_fba_compliance"), amazonProgram: "paneu" },
  check_oss_ioss_eligibility: pick("check_oss_ioss_eligibility"),
  assess_european_market_entry: pick("assess_european_market_entry"),
  get_compliance_calendar: { oss: true, esVatNonResident: true, year: 2027 },
  request_authorised_representative: { regime: "packaging_epr", country: "CN", materials: ["paper"] },
  request_compliance_quote: { services: ["epr", "rep"], markets: ["ES", "DE"], establishment: "NON_EU" },
};

describe("publicación de las herramientas de cumplimiento", () => {
  it("lista las once con la puerta abierta y ninguna con la puerta cerrada (HOLD_UNREVIEWED)", () => {
    const on = rpc("tools/list").result.tools.map((t: { name: string }) => t.name);
    expect(on).toEqual(["list_pages", "get_page", "get_contact", ...complianceToolNames]);
    expect(complianceToolNames).toHaveLength(11);
    for (const deps of [{ ...baseDeps, complianceEnabled: () => false }, { ...baseDeps, complianceEnabled: undefined }]) {
      expect(rpc("tools/list", undefined, deps).result.tools.map((t: { name: string }) => t.name)).toEqual(["list_pages", "get_page", "get_contact"]);
    }
  });
  it("una llamada directa con la puerta cerrada da isError «not available»", () => {
    const r = call("check_epr_obligations", samples.check_epr_obligations, { ...baseDeps, complianceEnabled: () => false });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/not available/);
  });
  it("una herramienta que no existe sigue dando -32602", () => {
    expect(rpc("tools/call", { name: "no_existe", arguments: {} }).error?.code).toBe(-32602);
  });
  it("todas son de solo lectura y publican esquema de entrada y de salida", () => {
    for (const t of complianceToolList()) {
      expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
      expect((t.inputSchema as any).type).toBe("object");
      expect((t.outputSchema as any).type).toBe("object");
      expect(t.description).toMatch(/not legal or tax advice/);
    }
  });
});

/** Recorre un esquema JSON y devuelve cada propiedad con su subesquema. */
function walk(schema: any, path = ""): { path: string; node: any }[] {
  const out: { path: string; node: any }[] = [];
  for (const [k, v] of Object.entries<any>(schema?.properties ?? {})) {
    out.push({ path: `${path}${k}`, node: v }, ...walk(v, `${path}${k}.`));
    if (v?.items) out.push(...walk(v.items, `${path}${k}[].`));
  }
  return out;
}

describe("privacidad de los esquemas de entrada (D-021, D-025)", () => {
  const forbidden = /name|e-?mail|mail|phone|tel|mobile|company|empresa|nombre|message|mensaje|comment|notes?|address|nif|vat_?number|text|free/i;
  // Palabras de contacto: «name» solo está prohibido como propiedad suelta, no dentro de enums de códigos.
  it("ninguno de los once admite nombre, correo, teléfono, empresa, mensaje ni texto libre", () => {
    for (const t of complianceToolList()) {
      for (const { path, node } of walk(t.inputSchema)) {
        const leaf = path.split(/[.[\]]+/).filter(Boolean).pop()!;
        expect(leaf, `${t.name}.${path}`).not.toMatch(forbidden);
        void node;
      }
    }
  });
  it("todos son estrictos y toda cadena de texto es un enum de códigos (nunca texto libre)", () => {
    for (const t of complianceToolList()) {
      const root = t.inputSchema as any;
      expect(root.additionalProperties, t.name).toBe(false);
      for (const { path, node } of walk(root)) {
        if (node.type === "object") expect(node.additionalProperties, `${t.name}.${path}`).toBe(false);
        const leaf = node.type === "array" ? node.items : node;
        if (leaf?.type === "string") expect(leaf.enum, `${t.name}.${path} debe ser un enum`).toBeDefined();
        if (node.type === "array") expect(node.maxItems, `${t.name}.${path} sin límite`).toBeDefined();
      }
    }
  });
  it("rechaza campos de contacto con el nombre del campo y sin devolver su valor", () => {
    for (const t of complianceTools) {
      const r = call(t.name, { ...(samples[t.name] as object), email: "secret@example.com", name: "Ana", message: "hola" });
      expect(r.isError, t.name).toBe(true);
      const text: string = r.content[0].text;
      const issues = JSON.parse(text).issues as { field: string }[];
      expect(issues.map((i) => i.field)).toEqual(expect.arrayContaining(["email", "name", "message"]));
      expect(text).not.toContain("secret@example.com");
      expect(text).not.toContain("Ana");
    }
  });
});

describe("herramientas de comprobación", () => {
  const checks = complianceTools.filter((t) => t.kind === "check");
  it.each(checks.map((t) => t.name))("%s: structuredContent válido, texto igual, versión, fuentes y aviso", (name) => {
    const r = call(name, samples[name]);
    expect(r.isError).toBeUndefined();
    const parsed = complianceResultSchema.parse(r.structuredContent);
    expect(JSON.parse(r.content[0].text)).toEqual(r.structuredContent);
    expect(parsed.tool).toBe(name);
    expect(parsed.lang).toBe("en");
    expect(parsed.rules.length).toBeGreaterThan(0);
    expect(parsed.rules.every((x) => x.version.length > 0)).toBe(true);
    expect(parsed.sources.length).toBeGreaterThan(0);
    expect(parsed.disclaimer).toMatch(/not legal or tax advice/i);
    expect(parsed.nextStep.submitted).toBe(false);
    expect(parsed.nextStep.quoteUrl).toContain("utm_source=mcp");
    expect(parsed.nextStep.quoteUrl).toContain(`utm_campaign=${name}`);
    expect(JSON.stringify(parsed)).not.toMatch(/"submitted":true/);
  });
  it("las herramientas con reglas del motor usan la versión vigente y dan el mismo resultado que la web (paridad)", () => {
    const a: Answers = { ...emptyAnswers, ...(base as unknown as Answers) };
    const cases: [string, Parameters<typeof runEvaluation>[0]][] = [
      ["check_spanish_vat_registration", "es-vat"],
      ["check_oss_ioss_eligibility", "oss"],
      ["check_epr_obligations", "epr"],
      ["check_packaging_registration", "packaging"],
      ["assess_european_market_entry", "integral"],
    ];
    for (const [name, kind] of cases) {
      const r = sc(name, samples[name]);
      const fields = Object.keys((complianceTools.find((t) => t.name === name)!.input as any).shape);
      const answers = { ...emptyAnswers, ...Object.fromEntries(Object.entries(base).filter(([k]) => fields.includes(k))) } as Answers;
      expect(r.findings.map((f: { id: string }) => f.id), name).toEqual(runEvaluation(kind, answers).map((f) => f.id));
      expect(r.rules).toEqual([{ id: "engine", version: RULES_VERSION }]);
    }
    void a;
  });
  it("paridad con los valores por defecto reales: una entrada mínima da lo mismo que la web con emptyAnswers", () => {
    const min = { establishment: "NON_EU", markets: ["DE"] };
    const r = sc("check_spanish_vat_registration", min);
    const web = runEvaluation("es-vat", { ...emptyAnswers, ...(min as unknown as Partial<Answers>) });
    expect(r.findings.map((f: { id: string }) => f.id)).toEqual(web.map((f) => f.id));
    // Regresión de U0: el stock por defecto es España, así que una empresa de fuera de la UE que vende a Alemania sigue viendo el alta y la representación en España.
    expect(r.findings.map((f: { id: string }) => f.id)).toEqual(expect.arrayContaining(["vat-ES", "rep-es"]));
  });
  it("las reglas de etiquetado se localizan con localiseLabellingRule (ids rule-*)", () => {
    const r = sc("check_gpsr_requirements", { ...(samples.check_gpsr_requirements as object), role: "importer", labellingCategories: ["electric", "battery"] });
    expect(r.extra.labelling.map((x: { id: string }) => x.id)).toEqual(expect.arrayContaining(["rule-lvd", "rule-battery"]));
    expect(r.notices.join(" ")).toMatch(/not offered today/);
    if (!getCatalog("en")) expect(r.langFallback).toBe(true);
  });
  it("errores de entrada: isError con el campo concreto", () => {
    const r = call("check_epr_obligations", { establishment: "MARS", markets: [], products: ["general"] });
    expect(r.isError).toBe(true);
    const issues = JSON.parse(r.content[0].text).issues as { field: string }[];
    expect(issues.map((i) => i.field)).toEqual(expect.arrayContaining(["establishment", "markets"]));
    const bad = call("check_epr_obligations", { establishment: "ES", markets: ["ES", "XX"], products: ["general"] });
    expect(JSON.parse(bad.content[0].text).issues[0].field).toBe("markets[1]");
  });
  it("lang es: texto de las reglas sin marcar de reserva; lang en sin catálogo cae al español con langFallback", () => {
    const es = sc("check_epr_obligations", { ...(samples.check_epr_obligations as object), lang: "es" });
    expect(es.lang).toBe("es");
    expect(es.langFallback).toBe(false);
    expect(es.disclaimer).toMatch(/no un dictamen/);
    const en = sc("check_epr_obligations", samples.check_epr_obligations);
    // Hasta que U2 aporte el catálogo inglés, las reglas salen en español y se avisa.
    if (!getCatalog("en")) expect(en.langFallback).toBe(true);
    expect(en.disclaimer).toMatch(/not legal or tax advice/i);
  });
  it("RAEE y pilas: la respuesta dice que la representación no se ofrece hoy", () => {
    const r = sc("check_epr_obligations", samples.check_epr_obligations);
    expect(r.findings.map((f: { id: string }) => f.id)).toEqual(expect.arrayContaining(["weee", "batt"]));
    expect(r.notices.join(" ")).toMatch(/not offered today/);
  });
  it("GPSR con rol añade etiquetado y fuentes; sin rol no; categorías sin rol es un error de campo", () => {
    const without = sc("check_gpsr_requirements", samples.check_gpsr_requirements);
    expect(without.extra).toBeUndefined();
    const withRole = sc("check_gpsr_requirements", { ...(samples.check_gpsr_requirements as object), role: "importer" });
    expect(withRole.extra.labelling.length).toBeGreaterThan(0);
    expect(withRole.findings.some((f: { id: string }) => f.id === "lab-ce")).toBe(true);
    expect(withRole.rules.map((x: { id: string }) => x.id)).toEqual(["engine", "quick"]);
    const err = call("check_gpsr_requirements", { ...(samples.check_gpsr_requirements as object), labellingCategories: ["toy"] });
    expect(err.isError).toBe(true);
    expect(JSON.parse(err.content[0].text).issues[0].field).toBe("role");
  });
  it("calendario: determinista con el reloj inyectado, año fuera de rango da error, ics opcional", () => {
    const r = sc("get_compliance_calendar", { oss: true, year: 2027 });
    expect(r.rules[0].id).toBe("calendar");
    expect(r.extra.deadlines.length).toBe(4);
    expect(r.extra.ics).toBeUndefined();
    expect(r.notices[0]).toMatch(/Spanish Tax Agency/);
    const def = sc("get_compliance_calendar", { oss: true });
    expect(def.extra.deadlines.every((d: { date: string }) => d.date.startsWith("2027-"))).toBe(true);
    const ics = sc("get_compliance_calendar", { oss: true, year: 2027, format: "ics" });
    expect(ics.extra.ics).toMatch(/^BEGIN:VCALENDAR/);
    const bad = call("get_compliance_calendar", { oss: true, year: 2031 });
    expect(bad.isError).toBe(true);
    expect(JSON.parse(bad.content[0].text).issues[0].field).toBe("year");
    expect(sc("get_compliance_calendar", { year: 2027 }).extra.deadlines).toEqual([]);
  });
  it("entrada en el mercado: plan por país sin importes y sin textos sin traducir", () => {
    const r = sc("assess_european_market_entry", samples.assess_european_market_entry);
    expect(r.extra.expansion.length).toBeGreaterThan(0);
    expect(JSON.stringify(r.extra.expansion)).not.toMatch(/€|EUR/);
  });
  it("todos los textos del plan de expansión tienen traducción inglesa (matriz de respuestas)", () => {
    const seen = new Set<string>();
    for (const establishment of ["ES", "EU", "GB", "NON_EU"] as const)
      for (const m of [["DE"], ["FR"], ["GB"], ["IT", "NL"], ["PL", "AT"]] as const)
        for (const products of [["general"], ["digital"]] as const) {
          const plan = expansionPlan({ ...emptyAnswers, establishment, markets: [...m], stockMarkets: [...m], products: [...products] });
          for (const row of plan.rows) [...row.setup, ...row.recurring.map((x) => x.label)].forEach((s) => seen.add(s));
        }
    expect(seen.size).toBeGreaterThan(5);
    for (const s of seen) expect(expansionEn[s], s).toBeDefined();
  });
});

describe("herramientas de enlace: nunca envían (D-021)", () => {
  const allowedParams = new Set(["servicios", "mercados", "establecimiento", "canales", "volumen", "situacion", "diagnostico", "respuestas", "need", "country", "materials", "tonnes", "flow", "scheme", "utm_source", "utm_medium", "utm_campaign"]);
  const assertLink = (r: any, name: string) => {
    const parsed = linkResultSchema.parse(r);
    expect(parsed.submitted).toBe(false);
    expect(parsed.method).toBe("prefilled_form");
    expect(parsed.personMustDo.join(" ")).toMatch(/privacy notice|aviso de privacidad/);
    const url = new URL(parsed.url);
    expect(url.origin).toBe(ORIGIN);
    for (const k of url.searchParams.keys()) expect(allowedParams.has(k), k).toBe(true);
    expect(url.searchParams.get("utm_campaign")).toBe(name);
    return { parsed, url };
  };
  it("request_authorised_representative: enlace inglés a la página de la necesidad, con condiciones y honorarios", () => {
    const { parsed, url } = assertLink(sc("request_authorised_representative", samples.request_authorised_representative), "request_authorised_representative");
    expect(parsed.available).toBe(true);
    expect(url.pathname).toBe("/en/epr-authorised-representative-spain/");
    expect(url.hash).toBe("#quote");
    expect(url.searchParams.get("need")).toBe("epr-rep");
    expect(url.searchParams.get("country")).toBe("CN");
    expect(parsed.conditions).toMatch(/written mandate/);
    expect(parsed.indicativeFees.length).toBeGreaterThan(0);
    expect(parsed.indicativeFees.every((f) => /€|EUR/.test(f.fee) || /quote/i.test(f.fee))).toBe(true);
  });
  it("representación fiscal y GPSR llevan sus condiciones; en español el enlace va a /presupuesto/", () => {
    const fiscal = sc("request_authorised_representative", { regime: "fiscal" });
    expect(fiscal.conditions).toMatch(/IOSS intermediary/);
    expect(new URL(fiscal.url).pathname).toBe("/en/fiscal-representative-spain/");
    expect(new URL(sc("check_fiscal_representation", samples.check_fiscal_representation).nextStep.quoteUrl).pathname).toBe("/en/fiscal-representative-spain/");
    const gpsr = sc("request_authorised_representative", { regime: "gpsr" });
    expect(gpsr.conditions).toMatch(/individual assessment/);
    const es = assertLink(sc("request_authorised_representative", { regime: "fiscal", lang: "es", channels: ["amazon_fba"] }), "request_authorised_representative");
    expect(es.url.pathname).toBe("/presupuesto/");
    expect(es.url.searchParams.get("servicios")).toContain("rep");
    expect(es.url.searchParams.get("canales")).toBe("amazon_fba");
  });
  it("RAEE y pilas: hoy no se ofrece, available=false, enlace al presupuesto general y sin honorarios", () => {
    for (const regime of ["weee", "batteries"]) {
      const { parsed, url } = assertLink(sc("request_authorised_representative", { regime }), "request_authorised_representative");
      expect(parsed.available).toBe(false);
      expect(parsed.notice).toMatch(/not offered today/);
      expect(parsed.indicativeFees).toEqual([]);
      expect(url.searchParams.get("need")).toBe("unsure");
    }
    const es = sc("request_authorised_representative", { regime: "weee", lang: "es" });
    expect(es.notice).toMatch(/no se ofrece hoy/);
  });
  it("request_compliance_quote: servicios, códigos y diagnóstico recalculable (solo en español)", () => {
    const en = assertLink(sc("request_compliance_quote", samples.request_compliance_quote), "request_compliance_quote");
    expect(en.url.searchParams.get("need")).toBe("packaging,fiscal-rep");
    const es = assertLink(
      sc("request_compliance_quote", { services: ["vat"], lang: "es", diagnosis: { tool: "evaluador-epr-envases", answers: { establishment: "NON_EU", markets: ["DE"], products: ["general"] } } }),
      "request_compliance_quote",
    );
    expect(es.url.searchParams.get("diagnostico")).toBe("evaluador-epr-envases");
    expect(es.url.searchParams.get("respuestas")).toBeTruthy();
    expect(es.parsed.indicativeFees.length).toBeGreaterThan(0);
    const note = sc("request_compliance_quote", { services: ["vat"], diagnosis: { tool: "evaluador-epr-envases", answers: { establishment: "NON_EU", markets: ["DE"], products: ["general"] } } });
    expect(note.notice).toMatch(/only carried in Spanish/);
  });
  it("request_compliance_quote: sin servicios, demasiados servicios o diagnóstico inválido son errores de campo", () => {
    expect(JSON.parse(call("request_compliance_quote", { services: [] }).content[0].text).issues[0].field).toBe("services");
    expect(call("request_compliance_quote", { services: ["vat", "oss", "tax", "epr", "gpsr", "rep", "legal"] }).isError).toBe(true);
    const bad = call("request_compliance_quote", { services: ["vat"], diagnosis: { tool: "evaluador-epr-envases", answers: { establishment: "NON_EU", markets: ["DE"], products: ["general"], ownBrand: "yes" } } });
    expect(bad.isError).toBe(true);
  });
  it("el límite de las herramientas de enlace llega al agente como isError con el enlace ya dado", () => {
    let n = 0;
    const deps = { ...baseDeps, limit: (_t: string, kind: "check" | "link") => kind === "check" || ++n <= 1 };
    expect(call("request_compliance_quote", samples.request_compliance_quote, deps).isError).toBeUndefined();
    const r = call("request_compliance_quote", samples.request_compliance_quote, deps);
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/link already provided/);
    expect(call("check_epr_obligations", samples.check_epr_obligations, deps).isError).toBeUndefined();
  });
});

describe("límites de uso", () => {
  it("allow barre las claves caducadas para que el mapa no crezca sin límite", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 10_050; i++) allow(`sweep-test:${i}`, 5, 1000, t0);
    expect(rateLimitSize()).toBeGreaterThan(10_000);
    allow("sweep-test:fresh", 5, 1000, t0 + 5000);
    expect(rateLimitSize()).toBeLessThan(100);
  });
  it("allow conserva el límite por ventana", () => {
    const t0 = 5_000_000;
    expect([1, 2, 3].map(() => allow("limit-test", 2, 1000, t0))).toEqual([true, true, false]);
    expect(allow("limit-test", 2, 1000, t0 + 2000)).toBe(true);
  });
});
