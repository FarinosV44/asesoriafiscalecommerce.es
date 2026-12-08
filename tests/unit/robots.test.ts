import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import { agentCatalog } from "@/lib/agent/catalog";
import { llmsTxt } from "@/lib/agent/markdown";
import { robotsTxt } from "@/lib/robots";
import { PRIVATE_ROBOTS_PREFIXES } from "@/lib/security/private-paths";

// ECC-U3 (D-062): las rutas de la plataforma no se anuncian nunca a buscadores ni agentes, con o sin HOLD_UNREVIEWED.
const PLATFORM = ["/app/", "/admin/", "/acceso/", "/registro/", "/recuperar/", "/aceptar-condiciones/", "/invitacion/", "/oferta/", "/auth/", "/nf-404/"];

describe("robots.txt", () => {
  const body = robotsTxt(true, "https://ecc.test");
  it.each(PLATFORM)("producción: Disallow %s", (p) => {
    expect(body.split("\n")).toContain(`Disallow: ${p}`);
  });
  it("conserva lo que ya había: Content-Signal, MCP y Markdown abiertos, /api, /interno y /embed cerrados, sitemap", () => {
    for (const l of ["Content-Signal: search=yes, ai-input=yes, ai-train=no", "Allow: /", "Allow: /api/mcp/", "Allow: /api/md/", "Disallow: /api/", "Disallow: /interno/", "Disallow: /embed/", "Sitemap: https://ecc.test/sitemap.xml"]) {
      expect(body.split("\n")).toContain(l);
    }
    expect(body.split("\n").filter((l) => l === "Disallow: /admin/")).toHaveLength(1);
    expect(body).not.toMatch(/^Disallow: \/$/m);
  });
  it("fuera de producción, cerrado a todos", () => {
    expect(robotsTxt(false, "https://ecc.test")).toBe("User-Agent: *\nDisallow: /\n");
  });
  it("la lista de robots cubre las mismas rutas que el noindex del proxy", () => {
    expect(PRIVATE_ROBOTS_PREFIXES.map((p) => `${p}/`).sort()).toEqual([...PLATFORM].sort());
  });
});

describe("sitemap, llms.txt y catálogo de agentes", () => {
  const paths = (urls: string[]) => urls.map((u) => new URL(u).pathname);
  const isPlatform = (p: string) => PLATFORM.some((x) => p === x.slice(0, -1) || p.startsWith(x));

  it("ninguna ruta de la plataforma en el sitemap", () => {
    const all = paths(sitemap().map((e) => e.url));
    expect(all.length).toBeGreaterThan(0);
    expect(all.filter(isPlatform)).toEqual([]);
  });
  it("ninguna en el catálogo (Markdown, MCP) ni en llms.txt", () => {
    expect(agentCatalog().map((p) => p.path).filter(isPlatform)).toEqual([]);
    const links = [...llmsTxt().matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThan(0);
    expect(paths(links).filter(isPlatform)).toEqual([]);
  });
});
