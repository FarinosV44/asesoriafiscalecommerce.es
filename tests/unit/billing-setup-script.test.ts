/**
 * scripts/stripe-setup.mjs (se ejecuta a mano contra la cuenta Stripe de ECC; aquí solo se lee, sin llamadas a Stripe):
 * los eventos del webhook coinciden con los que procesa events.ts, los importes con CONTROL_PRICE, el endpoint lleva barra final
 * (trailingSlash) y no queda rastro de la cuenta de Asesoría Fiscal Digital.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CONTROL_PRICE, getPlan, planText } from "@/content/plans";

const root = path.resolve(import.meta.dirname, "../..");
const script = readFileSync(path.join(root, "scripts/stripe-setup.mjs"), "utf8");
const events = readFileSync(path.join(root, "src/server/billing/events.ts"), "utf8");

describe("scripts/stripe-setup.mjs", () => {
  it("el webhook se suscribe exactamente a los eventos que procesa events.ts", () => {
    const list = script.match(/const EVENTS = \[([\s\S]*?)\];/)?.[1] ?? "";
    const inScript = [...list.matchAll(/"([a-z_.]+)"/g)].map((m) => m[1]).sort();
    const handled = [...events.matchAll(/case "([a-z_.]+)"/g)].map((m) => m[1]).sort();
    expect(inScript.length).toBeGreaterThan(5);
    expect(inScript).toEqual(handled);
  });

  it("los importes en céntimos son los mostrados (CONTROL_PRICE) y el IVA lo suma Stripe Tax", () => {
    expect(script).toContain(`monthly: ${CONTROL_PRICE.monthly * 100},`);
    expect(script).toContain(`yearly: ${CONTROL_PRICE.yearly * 100},`);
    expect(script).toContain('tax_behavior: "exclusive"');
    expect(script).not.toMatch(/taxRates\./);
  });

  it("el endpoint termina en barra y todos los Prices llevan ecc_plan", () => {
    expect(script).toContain("/api/stripe/webhook/`");
    expect(script).toContain("ecc_plan: PLAN.id");
  });

  it("los importes de Control son 29 € y 290 € (D-070)", () => {
    expect([CONTROL_PRICE.monthly, CONTROL_PRICE.yearly]).toEqual([29, 290]);
    expect(script).toContain("monthly: 2900,");
    expect(script).toContain("yearly: 29000,");
  });

  it("la descripción del producto sale en inglés y dice exactamente las funciones de la tarjeta de Control, ni una más (D-069)", () => {
    const desc = script.match(/desc: "([^"]+)"/)?.[1] ?? "";
    expect(desc).toMatch(/^Compliance platform for ecommerce sellers: /);
    expect(desc).not.toMatch(/[áéíóúñ]/i);
    // Quitadas las funciones de la tarjeta (en inglés), solo quedan separadores: no hay funciones de más.
    let rest = desc.replace(/^Compliance platform for ecommerce sellers: /, "").toLowerCase();
    for (const f of planText(getPlan("control"), "en").features) {
      expect(rest, `falta «${f}»`).toContain(f.toLowerCase());
      rest = rest.replace(f.toLowerCase(), "");
    }
    expect(rest.replace(/[,.\s]|\band\b/g, ""), "funciones que no están en la tarjeta").toBe("");
  });

  it("el portal no deja cambiar de plan, pausar el cobro (A8) NI dar de baja (PLANUI: la baja es en la app; una cuota de oferta nunca se cancela desde el portal)", () => {
    expect(script).toMatch(/subscription_update: { enabled: false }/);
    expect(script).toMatch(/subscription_pause: { enabled: false }/);
    expect(script).toMatch(/subscription_cancel: { enabled: false }/);
    expect(script).not.toMatch(/subscription_cancel: { enabled: true/);
    expect(script).not.toContain('mode: "at_period_end"');
    // Lo que sí ofrece: método de pago, facturas y datos de facturación; y vuelve a la página que solo lee.
    expect(script).toMatch(/payment_method_update: { enabled: true }/);
    expect(script).toMatch(/invoice_history: { enabled: true }/);
    expect(script).toMatch(/customer_update: { enabled: true/);
    expect(script).toContain("default_return_url: `${SITE}/app/suscripcion/?portal=1`");
  });

  it("no usa la cuenta, los prefijos ni la metadata de Asesoría Fiscal Digital", () => {
    expect(script).not.toMatch(/asesoriafiscaldigital|afd-|app_plan|asesoria-fiscal-digital/i);
  });
});
