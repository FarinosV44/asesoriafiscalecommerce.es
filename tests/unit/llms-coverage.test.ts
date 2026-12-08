import { afterEach, describe, expect, it, vi } from "vitest";

// Cada caso recarga los módulos y reconstruye el mapa del sitio y el catálogo: con toda la batería en paralelo pasa de los 5 s por defecto.
vi.setConfig({ testTimeout: 60_000 });

/**
 * llms.txt, Markdown y sitemap salen del mismo catálogo (src/lib/agent/catalog.ts): lo que el sitemap oculta, llms.txt no
 * lo lista, y al revés. Única diferencia deliberada: las condiciones y el encargo de tratamiento (/condiciones/,
 * /encargo-tratamiento/, /en/terms/, /en/dpa/) están en el sitemap cuando la plataforma está abierta, pero son borradores
 * contractuales sin interés para un asistente y no se publican en Markdown.
 */
const LEGAL_DOCS = new Set(["/condiciones/", "/encargo-tratamiento/", "/en/terms/", "/en/dpa/"]);

type Mode = { holdUnreviewed: boolean; rulesApproved: boolean };

async function load(opts: Mode) {
  vi.resetModules();
  vi.stubEnv("HOLD_UNREVIEWED", String(opts.holdUnreviewed));
  vi.doMock("@/rules/engine", async (original) => {
    const real = (await original()) as typeof import("@/rules/engine");
    const status = opts.rulesApproved ? "approved" : "pending";
    return Object.assign({ }, real, { RULES_REVIEW_STATUS: status });
  });
  const sitemap = (await import("@/app/sitemap")).default;
  const md = await import("@/lib/agent/markdown");
  const catalog = await import("@/lib/agent/catalog");
  return { sitemap, md, catalog };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.doUnmock("@/rules/engine");
});

const pathOf = (url: string) => new URL(url).pathname;
/** Las rutas que lista llms.txt, deshaciendo el prefijo /api/md/ (la portada es /api/md/index/). */
const llmsPaths = (txt: string) =>
  [...txt.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)]
    .map((m) => pathOf(m[1]))
    .filter((p) => p.startsWith("/api/md/"))
    .map((p) => (p === "/api/md/index/" ? "/" : p.slice("/api/md".length)));

const modes = [
  { name: "abierto (HOLD_UNREVIEWED=false)", holdUnreviewed: false, rulesApproved: false },
  { name: "cerrado (HOLD_UNREVIEWED=true, reglas pendientes)", holdUnreviewed: true, rulesApproved: false },
  { name: "cerrado con reglas aprobadas", holdUnreviewed: true, rulesApproved: true },
];

for (const mode of modes) {
  describe("llms.txt frente al sitemap, " + mode.name, () => {
    it("las mismas URL, salvo los documentos legales", async () => {
      const { sitemap, md } = await load(mode);
      const fromSitemap = sitemap()
        .map((e) => pathOf(e.url))
        .filter((p) => !LEGAL_DOCS.has(p));
      const fromLlms = llmsPaths(md.llmsTxt());
      expect(new Set(fromLlms).size, "sin duplicados en llms.txt").toBe(fromLlms.length);
      expect(new Set(fromSitemap).size, "sin duplicados en el sitemap").toBe(fromSitemap.length);
      expect([...fromLlms].sort()).toEqual([...fromSitemap].sort());
    });
    it("cada URL de llms.txt tiene versión Markdown y llms-full las incluye todas", async () => {
      const { md } = await load(mode);
      const paths = llmsPaths(md.llmsTxt());
      const full = md.llmsFullTxt();
      for (const p of paths) {
        const page = md.pageMarkdown(p);
        expect(page, p).not.toBeNull();
        expect(full.includes(page!), p).toBe(true);
      }
    });
  });
}

const ENGLISH_ENTRY_POINTS = [
  "/en/",
  "/en/vat-registration-spain/",
  "/en/fiscal-representative-spain/",
  "/en/countries/",
  "/en/marketplaces/",
  "/en/solutions/",
  "/en/about/",
  "/en/contact/",
  "/en/quote/",
  "/en/plans/",
  "/en/quote/instant/",
  "/en/tools/vies-vat-number-checker/",
  "/en/tools/eu-ecommerce-launch-roadmap/",
];

const OPEN: Mode = { holdUnreviewed: false, rulesApproved: false };
const HELD: Mode = { holdUnreviewed: true, rulesApproved: false };

async function mdRoute(path: string[]) {
  const { GET } = await import("@/app/api/md/[...path]/route");
  return GET(new Request("https://ecc.test/api/md/" + path.join("/") + "/"), { params: Promise.resolve({ path }) });
}

describe("cobertura inglesa con el contenido abierto", () => {
  it("lista las páginas comerciales inglesas y devuelve Markdown de cada una", async () => {
    const { sitemap, md } = await load(OPEN);
    const paths = new Set(llmsPaths(md.llmsTxt()));
    const sitemapEn = sitemap()
      .map((e) => pathOf(e.url))
      .filter((p) => p.startsWith("/en/") && !LEGAL_DOCS.has(p));
    expect(sitemapEn.length).toBeGreaterThan(55);
    for (const p of sitemapEn) expect(paths.has(p), p).toBe(true);
    for (const p of ENGLISH_ENTRY_POINTS) {
      expect(paths.has(p), p).toBe(true);
      expect(md.pageMarkdown(p), p).toMatch(/^# \S/);
    }
  });
  it("la ruta /api/md/ responde con Markdown para una página de servicio inglesa", async () => {
    await load(OPEN);
    const res = await mdRoute(["en", "vat-registration-spain"]);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/markdown");
    expect(await res.text()).toMatch(/^# /);
  });
  it("con HOLD_UNREVIEWED=true no sirve en Markdown lo que el sitemap oculta", async () => {
    await load(HELD);
    expect((await mdRoute(["en", "vat-registration-spain"])).status).toBe(404);
  });
});

describe("cabecera y secciones de llms.txt", () => {
  it("resumen en inglés primero (D-066), con quién atiende, puntos de entrada y contacto, y conserva el español", async () => {
    const { md } = await load(OPEN);
    const t = md.llmsTxt();
    const lines = t.split("\n");
    expect(lines[0]).toMatch(/^# European Commerce Compliance/);
    expect(lines[2]).toMatch(/^> .*foreign.*Spain.*Europe/i);
    expect(t).toContain("/api/md/en/");
    expect(t).toContain("/api/md/en/vat-registration-spain/");
    expect(t).toContain("Contact:");
    expect(t).toMatch(/Resumen en español/);
    expect(t).toContain("## Secciones");
    expect(t).toContain("/llms-full.txt");
    expect(t.indexOf("## Services (English")).toBeLessThan(t.indexOf("## Secciones"));
  });
  it("el concentrador de herramientas menciona hoja de ruta, VIES y presupuesto al instante", async () => {
    const { catalog } = await load(OPEN);
    const all = catalog.agentCatalog();
    const hub = all.find((p) => p.path === "/herramientas/")!;
    expect(hub.description).toMatch(/hoja de ruta/i);
    expect(hub.description).toMatch(/VIES/);
    expect(hub.description).toMatch(/presupuesto al instante/i);
    const hubEn = all.find((p) => p.path === "/en/tools/")!;
    expect(hubEn.description).toMatch(/roadmap/i);
    expect(hubEn.description).toMatch(/VIES/);
  });
  it("cada entrada del catálogo declara su idioma", async () => {
    const { catalog } = await load(OPEN);
    for (const p of catalog.agentCatalog()) {
      const first = p.path.split("/")[1];
      expect(p.lang, p.path).toBe(["en", "fr", "de", "it", "nl"].includes(first) ? first : "es");
    }
  });
});
