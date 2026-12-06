/**
 * Medidores de uso de «Plan y facturas» (revisión visual de PLANUI): relleno neutro en el uso normal, aviso desde el 80 %, peligro
 * solo al superar el tope; «No incluido en Gratis» con tope 0 (no «0 de 0»); con el cobro cerrado, solo la cifra por fila y UNA nota.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UsageMeters, type Meter } from "@/components/app/plan/PlanParts";
import { planCopy } from "@/content/platform/plan-copy";

const meter = (over: Partial<Meter>): Meter => ({ id: "entities", label: "Companies", used: 1, limit: 2, unit: "count", ...over });
const html = (meters: Meter[], closed = false, lang: "en" | "es" = "en") => renderToStaticMarkup(createElement(UsageMeters, { meters, copy: planCopy(lang).usage, lang, closed, planName: planCopy(lang).yourPlan.free }));

describe("UsageMeters", () => {
  it("uso normal neutro, aviso desde el 80 %, peligro solo por encima del tope (llegar justo al tope no es peligro)", () => {
    expect(html([meter({ used: 1, limit: 4 })])).toContain("bg-ink-700");
    expect(html([meter({ used: 1, limit: 4 })])).not.toMatch(/bg-(coral|danger|warning)/);
    expect(html([meter({ used: 4, limit: 5 })])).toContain("bg-warning-700");
    const atLimit = html([meter({ used: 2, limit: 2 })]);
    expect(atLimit).toContain("bg-warning-700");
    expect(atLimit).not.toContain("bg-danger-700");
    expect(html([meter({ used: 3, limit: 2 })])).toContain("bg-danger-700");
  });
  it("tope 0: «Not included in Free» / «No incluido en Gratis», sin «0 of 0» ni barra", () => {
    const en = html([meter({ id: "imports", used: 0, limit: 0 })]);
    expect(en).toContain("Not included in Free");
    expect(en).not.toMatch(/0 of 0/);
    expect(en).not.toContain("progressbar");
    expect(html([meter({ id: "imports", used: 0, limit: 0 })], false, "es")).toContain("No incluido en Gratis");
  });
  it("cobro cerrado (sin topes): la fila lleva solo la cifra y hay una única nota bajo la lista", () => {
    const out = html([meter({ used: 1, limit: null }), meter({ id: "storage", label: "Storage", used: 4, limit: null, unit: "mb" })], true);
    expect(out).not.toContain("no limit applied");
    expect(out.match(/No limits are applied to your account today\./g)).toHaveLength(1);
    expect(out).toContain("4 MB");
    expect(out).not.toContain("progressbar");
  });
  it("con el cobro abierto y sin tope, cada fila dice «no limit» y no hay nota", () => {
    const out = html([meter({ used: 1, limit: null })], false);
    expect(out).toContain("1 · no limit");
    expect(out).not.toContain("usage-no-limit-note");
  });
});
