import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { intlByKey, intlPath } from "@/content/intl";
import { parseQuotePrefillLight } from "@/lib/prefill-light";
import { intentKeys } from "@/content/intl/types";
import { needCodes } from "@/content/intl/ui";
import { needToService, needsForServices, servicesForNeeds, serviceToNeeds } from "@/content/intl/needs";
import { serviceOptions } from "@/content/catalog";
import { leadSchema } from "@/lib/leads/schema";
import {
  PREFILL_PARAMS,
  QUOTE_PATH_EN,
  QUOTE_PATH_EN_DEFAULT,
  buildQuoteUrl,
  decodeAnswers,
  encodeAnswers,
  eprFunnelCodes,
  parseQuotePrefill,
  type QuotePrefill,
} from "@/lib/prefill";
import { emptyAnswers, type Answers } from "@/rules/engine";

const ORIGIN = "https://asesoriafiscalecommerce.es";
const FORBIDDEN = ["name", "email", "phone", "company", "message", "nombre", "correo", "telefono", "empresa", "mensaje", "findings", "hallazgos"];

const answers: Answers = { ...emptyAnswers, establishment: "NON_EU", markets: ["DE", "FR"], products: ["electronics", "batteries"], ownBrand: true };

const es: QuotePrefill = {
  lang: "es",
  services: ["epr", "rep"],
  markets: ["DE", "FR"],
  establishment: "NON_EU",
  channels: ["amazon_fba"],
  volume: "lt10k",
  situation: "expanding",
  diagnosis: { tool: "evaluador-epr-envases", answers },
  campaign: "check_epr_obligations",
};

describe("buildQuoteUrl / parseQuotePrefill (español)", () => {
  it("construye la URL del formato acordado", () => {
    const u = new URL(buildQuoteUrl(ORIGIN, es));
    expect(u.origin + u.pathname).toBe(`${ORIGIN}/presupuesto/`);
    const q = Object.fromEntries(u.searchParams);
    expect(q.servicios).toBe("epr,rep");
    expect(q.mercados).toBe("DE,FR");
    expect(q.establecimiento).toBe("NON_EU");
    expect(q.canales).toBe("amazon_fba");
    expect(q.diagnostico).toBe("evaluador-epr-envases");
    expect(q.utm_source).toBe("mcp");
    expect(q.utm_medium).toBe("ai-agent");
    expect(q.utm_campaign).toBe("check_epr_obligations");
    expect(u.hash).toBe("");
  });

  it("ida y vuelta: lo que se construye se lee igual, incluido el diagnóstico recalculable", () => {
    const parsed = parseQuotePrefill(new URL(buildQuoteUrl(ORIGIN, es)).searchParams);
    expect(parsed.services).toEqual(["epr", "rep"]);
    expect(parsed.markets).toEqual(["DE", "FR"]);
    expect(parsed.establishment).toBe("NON_EU");
    expect(parsed.channels).toEqual(["amazon_fba"]);
    expect(parsed.volume).toBe("lt10k");
    expect(parsed.situation).toBe("expanding");
    expect(parsed.campaign).toBe("check_epr_obligations");
    // EPR solo pregunta establishment, markets y products: el resto toma emptyAnswers.
    expect(parsed.diagnosis).toEqual({ tool: "evaluador-epr-envases", answers: { ...emptyAnswers, establishment: "NON_EU", markets: ["DE", "FR"], products: ["electronics", "batteries"] } });
  });

  it("acepta los parámetros como objeto de Next (valores string o array) y las comas escapadas", () => {
    const p = parseQuotePrefill({ servicios: "vat,oss",mercados: ["DE", "ZZ"], establecimiento: "ES" });
    expect(p.services).toEqual(["vat", "oss"]);
    expect(p.markets).toEqual(["DE"]);
    expect(parseQuotePrefill(new URLSearchParams("servicios=vat%2Coss")).services).toEqual(["vat", "oss"]);
  });

  it("sigue aceptando `servicio` (singular, D-041) de las herramientas rápidas", () => {
    expect(parseQuotePrefill({ servicio: "rep" }).services).toEqual(["rep"]);
    expect(parseQuotePrefill({ servicio: "rep", servicios: "rep,vat" }).services).toEqual(["rep", "vat"]);
    expect(parseQuotePrefill({ servicio: "inventado" }).services).toEqual([]);
  });

  it("descarta códigos desconocidos, repetidos y valores fuera de catálogo; nunca lanza", () => {
    const p = parseQuotePrefill({
      servicios: "epr,epr,<script>,hack,gpsr",
      mercados: "DE,XX,FR,DE",
      establecimiento: "MARS",
      canales: "amazon_fba,tiktok_x",
      volumen: "enorme",
      situacion: "pánico",
      country: "ZZ",
      need: "vat,nope",
      utm_campaign: "no válida!",
      diagnostico: "no-existe",
      respuestas: "AAAA",
    });
    expect(p.services).toEqual(["epr", "gpsr"]);
    expect(p.markets).toEqual(["DE", "FR"]);
    expect(p.establishment).toBeUndefined();
    expect(p.channels).toEqual(["amazon_fba"]);
    expect(p.volume).toBeUndefined();
    expect(p.situation).toBeUndefined();
    expect(p.country).toBeUndefined();
    expect(p.needs).toEqual(["vat"]);
    expect(p.campaign).toBeUndefined();
    expect(p.diagnosis).toBeUndefined();
    expect(() => parseQuotePrefill({})).not.toThrow();
    expect(parseQuotePrefill({})).toEqual({ services: [], markets: [], channels: [], needs: [] });
  });

  it("respuestas manipuladas: no se adjunta diagnóstico", () => {
    const bad = (o: unknown) => encodeAnswers(o as Partial<Answers>);
    for (const r of [
      bad({ establishment: "ES", markets: ["ES"], email: "a@b.c" }), // campo extra
      bad({ establishment: "XX", markets: ["ES"] }), // código desconocido
      bad({ establishment: "ES", markets: [] }), // vacío
      bad({ establishment: "ES", markets: ["ES"], stockMarkets: ["ES"] }), // campo que EPR no pregunta
      "no-es-base64!", // caracteres inválidos
      "e30", // {} faltan obligatorios
      "A".repeat(2000), // demasiado largo
    ]) {
      expect(parseQuotePrefill({ diagnostico: "evaluador-epr-envases", respuestas: r }).diagnosis, r.slice(0, 20)).toBeUndefined();
    }
    // Herramienta sin pasos: tampoco.
    expect(parseQuotePrefill({ diagnostico: "calendario-fiscal-ecommerce", respuestas: encodeAnswers({ markets: ["ES"] }) }).diagnosis).toBeUndefined();
  });

  it("la campaña debe ser un nombre de herramienta seguro y la ruta no puede salir del sitio", () => {
    expect(() => buildQuoteUrl(ORIGIN, { ...es, campaign: "a b" })).toThrow();
    expect(() => buildQuoteUrl(ORIGIN, { ...es, campaign: "x&utm_source=otro" })).toThrow();
    for (const path of ["//evil.com/", "https://evil.com/", "/../etc/", "/a b/", "/presupuesto"]) expect(() => buildQuoteUrl(ORIGIN, { ...es, path }), path).toThrow();
    expect(new URL(buildQuoteUrl(ORIGIN, { ...es, path: "/servicios/epr-registro-envases/" })).pathname).toBe("/servicios/epr-registro-envases/");
  });

  it("el constructor ignora códigos desconocidos aunque lleguen con tipos forzados", () => {
    const u = new URL(buildQuoteUrl(ORIGIN, { ...es, services: ["epr", "hack" as never], markets: ["XX" as never, "DE"], diagnosis: { tool: "evaluador-epr-envases", answers: { ...answers, establishment: "XX" as never } } }));
    expect(u.searchParams.get("servicios")).toBe("epr");
    expect(u.searchParams.get("mercados")).toBe("DE");
    expect(u.searchParams.has("respuestas")).toBe(false);
    expect(u.searchParams.has("diagnostico")).toBe(false);
  });

  it("solo escribe parámetros del contrato: ningún campo de contacto ni hallazgos", () => {
    const allowed = new Set<string>([...PREFILL_PARAMS.es, ...PREFILL_PARAMS.utm]);
    const u = new URL(buildQuoteUrl(ORIGIN, es));
    for (const k of u.searchParams.keys()) expect(allowed.has(k), k).toBe(true);
    for (const k of FORBIDDEN) expect(u.searchParams.has(k)).toBe(false);
    expect(buildQuoteUrl(ORIGIN, es)).not.toMatch(/@/);
  });
});

describe("buildQuoteUrl / parseQuotePrefill (inglés)", () => {
  const en: QuotePrefill = { lang: "en", services: ["rep"], needs: ["fiscal-rep", "vat"], country: "CN", campaign: "request_authorised_representative" };

  it("construye la URL del formato acordado con #quote", () => {
    const url = buildQuoteUrl(ORIGIN, en);
    const u = new URL(url);
    expect(u.pathname).toBe("/en/fiscal-representative-spain/");
    expect(u.hash).toBe("#quote");
    expect(Object.fromEntries(u.searchParams)).toEqual({ need: "fiscal-rep,vat", country: "CN", utm_source: "mcp", utm_medium: "ai-agent", utm_campaign: "request_authorised_representative" });
    expect(url).toBe(`${ORIGIN}/en/fiscal-representative-spain/?need=fiscal-rep,vat&country=CN&utm_source=mcp&utm_medium=ai-agent&utm_campaign=request_authorised_representative#quote`);
  });

  it("ida y vuelta, con embudo EPR", () => {
    const full: QuotePrefill = { ...en, needs: ["epr-rep"], eprFunnel: { materials: ["plastic", "paper"], tonnes: "1-15", flow: "household", scheme: "no" } };
    const u = new URL(buildQuoteUrl(ORIGIN, full));
    expect(u.pathname).toBe("/en/epr-authorised-representative-spain/");
    const p = parseQuotePrefill(u.searchParams);
    expect(p.needs).toEqual(["epr-rep"]);
    expect(p.country).toBe("CN");
    expect(p.eprFunnel).toEqual({ materials: ["plastic", "paper"], tonnes: "1-15", flow: "household", scheme: "no" });
    expect(p.campaign).toBe("request_authorised_representative");
  });

  it("una petición de representación fiscal sin needs va a la página de representación fiscal, no a la de EPR", () => {
    const u = new URL(buildQuoteUrl(ORIGIN, { lang: "en", services: ["rep"], campaign: "request_authorised_representative" }));
    expect(u.pathname).toBe("/en/fiscal-representative-spain/");
    expect(u.searchParams.get("need")).toBe("fiscal-rep");
    // La representación EPR se pide con needs explícitos.
    const epr = new URL(buildQuoteUrl(ORIGIN, { lang: "en", services: ["epr", "rep"], needs: ["epr-rep"], campaign: "request_authorised_representative" }));
    expect(epr.pathname).toBe("/en/epr-authorised-representative-spain/");
  });

  it("origin debe ser un origen http(s) limpio (la URL fija del sitio): rechaza esquemas raros y rutas", () => {
    for (const o of ["javascript:alert(1)", "ftp://x.es", "no es una url", "https://x.es/ruta", "https://user:pw@x.es", "https://x.es?a=1"]) expect(() => buildQuoteUrl(o, es), o).toThrow();
    expect(buildQuoteUrl("http://localhost:3300", es).startsWith("http://localhost:3300/presupuesto/?")).toBe(true);
    expect(buildQuoteUrl("https://asesoriafiscalecommerce.es/", es).startsWith("https://asesoriafiscalecommerce.es/presupuesto/?")).toBe(true);
  });

  it("sin needs, se derivan de services; sin nada, página general", () => {
    const u = new URL(buildQuoteUrl(ORIGIN, { lang: "en", services: ["gpsr"], campaign: "check_gpsr_requirements" }));
    expect(u.searchParams.get("need")).toBe("gpsr");
    expect(u.pathname).toBe("/en/gpsr-compliance-spain/");
    const none = new URL(buildQuoteUrl(ORIGIN, { lang: "en", services: ["oss"], campaign: "request_compliance_quote" }));
    expect(none.searchParams.has("need")).toBe(false);
    expect(none.pathname).toBe(QUOTE_PATH_EN_DEFAULT);
  });

  it("solo escribe parámetros del contrato inglés", () => {
    const allowed = new Set<string>([...PREFILL_PARAMS.en, ...PREFILL_PARAMS.utm]);
    const u = new URL(buildQuoteUrl(ORIGIN, { ...en, eprFunnel: { materials: ["glass"], tonnes: "gt50", flow: "both", scheme: "yes" } }));
    for (const k of u.searchParams.keys()) expect(allowed.has(k), k).toBe(true);
    for (const k of FORBIDDEN) expect(u.searchParams.has(k)).toBe(false);
  });

  it("descarta valores del embudo EPR fuera de catálogo", () => {
    const p = parseQuotePrefill({ materials: "plastic,uranio", tonnes: "mucho", flow: "both", scheme: "quizá" });
    expect(p.eprFunnel).toEqual({ materials: ["plastic"], flow: "both" });
    expect(parseQuotePrefill({ tonnes: "mucho" }).eprFunnel).toBeUndefined();
  });
});

describe("analizador ligero para el navegador (prefill-light)", () => {
  /** Módulos alcanzables por importaciones de valor (los `import type` se borran al compilar). */
  function reachable(entry: string): Set<string> {
    const seen = new Set<string>();
    const resolve = (from: string, spec: string): string | undefined => {
      const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : undefined;
      if (!base) return undefined; // paquete externo
      return [".ts", ".tsx", "/index.ts", "/index.tsx"].map((e) => base + e).find((f) => fs.existsSync(f));
    };
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const src = fs.readFileSync(file, "utf8");
      for (const m of src.matchAll(/(?:^|\n)(?:import|export)\s+([^;]*?)\s*from\s+"([^"]+)";/g)) {
        if (/^type\s/.test(m[1])) continue;
        const target = resolve(file, m[2]);
        if (target) visit(target);
      }
    };
    visit(path.join(SRC, entry));
    return seen;
  }
  const SRC = path.resolve(import.meta.dirname, "../../src");
  const rel = (s: Set<string>) => [...s].map((f) => path.relative(SRC, f).replace(/\\/g, "/"));

  it("no arrastra reglas, herramientas ni textos de interfaz internacional al bundle del cliente", () => {
    const files = rel(reachable("lib/prefill-light.ts"));
    expect(files).toContain("lib/prefill-light.ts");
    expect(files).toContain("content/catalog.ts");
    for (const heavy of ["rules/engine.ts", "rules/inputs.ts", "rules/quick-tools.ts", "content/tools.ts", "content/intl/ui.ts", "content/intl/index.ts", "lib/prefill.ts"]) expect(files, heavy).not.toContain(heavy);
  });

  it("la parte de servidor sí usa las reglas (comprobación de que el rastreador funciona)", () => {
    expect(rel(reachable("lib/prefill.ts"))).toContain("rules/inputs.ts");
  });

  it("lee necesidad, país y embudo EPR, y no lee el diagnóstico", () => {
    const sp = new URL(buildQuoteUrl(ORIGIN, { lang: "en", services: [], needs: ["epr-rep"], country: "CN", eprFunnel: { materials: ["glass"], tonnes: "gt50" }, campaign: "check_epr_obligations" })).searchParams;
    expect(parseQuotePrefillLight(sp)).toEqual({ services: [], markets: [], channels: [], needs: ["epr-rep"], country: "CN", eprFunnel: { materials: ["glass"], tonnes: "gt50" }, campaign: "check_epr_obligations" });
    const esLight = parseQuotePrefillLight(new URL(buildQuoteUrl(ORIGIN, es)).searchParams);
    expect(esLight).not.toHaveProperty("diagnosis");
    expect(esLight.services).toEqual(["epr", "rep"]);
  });

  it("la parte de servidor devuelve lo mismo que la ligera más el diagnóstico", () => {
    const sp = new URL(buildQuoteUrl(ORIGIN, es)).searchParams;
    const { diagnosis, ...rest } = parseQuotePrefill(sp);
    expect(rest).toEqual(parseQuotePrefillLight(sp));
    expect(diagnosis?.tool).toBe("evaluador-epr-envases");
  });
});

describe("el contrato sigue alineado con el resto del sitio", () => {
  it("las páginas inglesas de QUOTE_PATH_EN existen y coinciden con el registro de contenido", () => {
    for (const key of intentKeys) {
      const page = intlByKey("en", key);
      expect(page, key).toBeDefined();
      expect(QUOTE_PATH_EN[key]).toBe(intlPath(page!));
    }
    expect(Object.keys(QUOTE_PATH_EN).sort()).toEqual([...intentKeys].sort());
  });

  it("los códigos del embudo EPR son los que acepta el esquema de solicitudes", () => {
    const base = { funnel: "intl", name: "Ana", email: "a@b.es", privacy: true } as const;
    const ok = (intl: object) => leadSchema.safeParse({ ...base, intl }).success;
    for (const m of eprFunnelCodes.materials) expect(ok({ materials: [m] }), m).toBe(true);
    for (const t of eprFunnelCodes.tonnes) expect(ok({ tonnes: t }), t).toBe(true);
    for (const f of eprFunnelCodes.flow) expect(ok({ flow: f }), f).toBe(true);
    for (const s of eprFunnelCodes.scheme) expect(ok({ scheme: s }), s).toBe(true);
    expect(ok({ materials: ["uranio"] })).toBe(false);
  });

  it("encodeAnswers/decodeAnswers hacen ida y vuelta con Unicode", () => {
    const a = { markets: ["ES"], nota: "ñandú €" };
    expect(decodeAnswers(encodeAnswers(a as never))).toEqual(a);
    expect(encodeAnswers(a as never)).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});

describe("needs.ts: necesidad ⇄ servicio", () => {
  it("cubre todas las necesidades y todos los servicios son del catálogo", () => {
    expect(Object.keys(needToService).sort()).toEqual([...needCodes].sort());
    const services = new Set<string>(serviceOptions.map((s) => s.code));
    for (const list of Object.values(needToService)) for (const s of list) expect(services.has(s)).toBe(true);
  });
  it("servicesForNeeds reproduce el cálculo anterior de intl-quote.tsx", () => {
    const legacy = (needs: string[]) => Array.from(new Set(needs.flatMap((n) => (needToService as Record<string, string[]>)[n] ?? [])));
    for (const needs of [[], ["epr-rep"], ["epr-rep", "packaging", "vat"], ["unsure", "lawyer", "amazon"], ["x", "gpsr"]]) expect(servicesForNeeds(needs)).toEqual(legacy(needs));
  });
  it("el inverso completo es coherente", () => {
    expect(serviceToNeeds.epr).toEqual(["epr-rep", "packaging"]);
    expect(serviceToNeeds.rep).toEqual(["epr-rep", "fiscal-rep"]);
    for (const [service, needs] of Object.entries(serviceToNeeds)) for (const n of needs!) expect(needToService[n]).toContain(service);
  });
  it("needsForServices elige la necesidad más específica de cada servicio: representación fiscal no acaba en la página EPR", () => {
    expect(needsForServices(["rep"])).toEqual(["fiscal-rep"]);
    expect(needsForServices(["epr"])).toEqual(["packaging"]);
    expect(needsForServices(["rep", "vat", "oss", "tax"])).toEqual(["fiscal-rep", "vat"]);
    expect(needsForServices(["legal", "marketplace", "gpsr", "other", "legal"])).toEqual(["lawyer", "amazon", "gpsr", "unsure"]);
    expect(needsForServices([])).toEqual([]);
    // epr-rep solo se pide explícitamente (needs), nunca se deduce de un servicio.
    for (const s of serviceOptions) expect(needsForServices([s.code])).not.toContain("epr-rep");
    expect(needsForServices(["rep"])).not.toContain("epr-rep");
  });
});
