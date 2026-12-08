import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/herramientas/hoja-ruta-vender-europa/", useRouter: () => ({ replace: () => {}, refresh: () => {}, push: () => {} }), useSearchParams: () => new URLSearchParams() }));

const { RoadmapTool } = await import("@/components/tools/roadmap-tool");

const html = () => renderToStaticMarkup(createElement(RoadmapTool));

describe("hoja de ruta: HTML estático (L6)", () => {
  it("se genera con los pasos pero sin plazos con fecha: el día real solo se conoce en el navegador", () => {
    const out = html();
    expect(out).toContain('data-testid="roadmap-step"');
    expect(out).not.toContain("roadmap-deadlines");
    expect(out).not.toContain("Plazos con fecha");
    expect(out).not.toContain("no hay plazos con fecha fija");
    // el botón del calendario existe, pero sin plazos no se puede pulsar
    expect(out).toMatch(/<button[^>]*disabled[^>]*>[^<]*(<[^>]+>[^<]*)*Añadir los plazos a mi calendario/);
  });
  it("no deja fechas relativas a «hoy» en el HTML compilado", () => {
    const out = html();
    // ni el 349 del último trimestre ni el 1 de junio de LUCID: salen del día del visitante
    expect(out).not.toMatch(/<time /);
  });
  it("el país de establecimiento de una empresa de otro país de la UE solo se pide cuando se elige esa opción (en España no aparece)", () => {
    expect(html()).not.toContain("¿En qué país de la UE?");
  });
});
