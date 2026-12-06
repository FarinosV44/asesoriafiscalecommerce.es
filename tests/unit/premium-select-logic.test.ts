/**
 * Lógica pura del selector premium (src/components/app/ui/premium-select-logic.ts) y compromisos de accesibilidad que el
 * componente debe seguir cumpliendo (se leen del propio código: no hay entorno de DOM en las pruebas unitarias; el
 * comportamiento real del foco lo cubren las pruebas E2E del área privada).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PremiumSelect } from "@/components/app/ui";
import { filterOptions, firstEnabled, initialActive, lastEnabled, resultsText, stepFrom, typeAheadIndex } from "@/components/app/ui/premium-select-logic";

const opts = [
  { value: "a", label: "Alemania", disabled: true },
  { value: "b", label: "Bélgica" },
  { value: "c", label: "Chipre", disabled: true },
  { value: "d", label: "Dinamarca" },
  { value: "e", label: "Estonia", disabled: true },
];

describe("lógica del selector", () => {
  it("la opción activa inicial es la elegida; si está deshabilitada o no hay, la primera elegible", () => {
    expect(initialActive(opts, "d")).toBe(3);
    expect(initialActive(opts, "a")).toBe(1); // elegida pero deshabilitada
    expect(initialActive(opts, "")).toBe(1); // sin elegir
    expect(initialActive(opts, "zz")).toBe(1);
    expect(initialActive([], "x")).toBe(0);
  });
  it("primera y última elegibles saltan las deshabilitadas", () => {
    expect(firstEnabled(opts)).toBe(1);
    expect(lastEnabled(opts)).toBe(3);
    expect(firstEnabled([{ value: "x", label: "X", disabled: true }])).toBe(0);
  });
  it("las flechas saltan deshabilitadas y se detienen en los extremos", () => {
    expect(stepFrom(opts, 1, 1)).toBe(3);
    expect(stepFrom(opts, 3, 1)).toBe(3);
    expect(stepFrom(opts, 3, -1)).toBe(1);
    expect(stepFrom(opts, 1, -1)).toBe(1);
  });
  it("buscar ignora tildes y mayúsculas, y la escritura rápida no cae en una deshabilitada", () => {
    expect(filterOptions(opts, "  BELG ").map((o) => o.value)).toEqual(["b"]);
    expect(filterOptions(opts, "")).toBe(opts);
    expect(typeAheadIndex(opts, "a")).toBe(-1); // «Alemania» está deshabilitada
    expect(typeAheadIndex(opts, "d")).toBe(3);
    expect(typeAheadIndex(opts, "bel")).toBe(1);
  });
  it("tras filtrar, la primera elegible del resultado es la activa", () => {
    const shown = filterOptions(opts, "n"); // Alemania, Dinamarca, Estonia
    expect(shown.map((o) => o.value)).toEqual(["a", "d", "e"]);
    expect(firstEnabled(shown)).toBe(1);
  });
  it("el aviso de resultados sustituye {n}", () => {
    expect(resultsText("Resultados disponibles: {n}", 3)).toBe("Resultados disponibles: 3");
  });
});

const many = Array.from({ length: 9 }, (_, i) => ({ value: String(i), label: `Opción ${i}` }));
const html = (props: Record<string, unknown>) => renderToStaticMarkup(createElement(PremiumSelect, { label: "País", options: many, ...props }));

describe("selector premium: marcado accesible", () => {
  it("el botón no apunta a la lista con aria-activedescendant (el foco real pasa a la lista al abrir)", () => {
    expect(html({ defaultValue: "1" })).not.toContain("aria-activedescendant");
  });
  it("lleva una región aria-live polite siempre presente para anunciar resultados", () => {
    const out = html({});
    expect(out).toMatch(/<div aria-live="polite" aria-atomic="true" class="sr-only"/);
  });
  it("con hint lo describe (aria-describedby) y con testId expone la región", () => {
    const out = html({ hint: "Recarga la página", testId: "sel" });
    expect(out).toContain("Recarga la página");
    expect(out).toContain('aria-describedby=');
    expect(out).toContain('data-testid="sel-live"');
  });

  const src = readFileSync(path.resolve(import.meta.dirname, "../../src/components/app/ui/premium-select.tsx"), "utf8").split("\r\n").join("\n");
  it("el buscador es un combobox con aria-expanded, aria-autocomplete, aria-controls y nombre propio", () => {
    const input = src.slice(src.indexOf("<input\n                  ref={search}"), src.indexOf("className=\"app-menu-search"));
    for (const needle of ['role="combobox"', 'aria-expanded="true"', 'aria-autocomplete="list"', "aria-controls={listId}", "aria-label={searchPlaceholder}", "aria-labelledby="]) expect(input, needle).toContain(needle);
    expect(src).not.toContain('role="searchbox"');
  });
  it("la lista recibe el foco (tabIndex -1) y lleva aria-activedescendant", () => {
    const ul = src.slice(src.indexOf("<ul\n"), src.indexOf("{shown.map("));
    expect(ul).toContain("tabIndex={-1}");
    expect(ul).toContain("aria-activedescendant=");
    expect(ul).toContain("onKeyDown={onKey}");
  });
  it("Tab devuelve el foco al selector sin cancelar la tecla; Inicio y Fin con buscador son del cursor; el táctil no abre el teclado", () => {
    const tab = src.slice(src.indexOf('case "Tab":'), src.indexOf("default:", src.indexOf('case "Tab":')));
    expect(tab).toContain("close(true)");
    expect(tab).not.toContain("preventDefault");
    expect(src).toContain("if (searchable && !e.ctrlKey && !e.metaKey) break;");
    expect(src).toContain("(pointer: coarse)");
  });
  it("con submitOnChange, escribir con el menú cerrado abre el menú en lugar de elegir", () => {
    expect(src).toMatch(/else if \(submitOnChange\) openMenu\(i\);/);
  });
});
