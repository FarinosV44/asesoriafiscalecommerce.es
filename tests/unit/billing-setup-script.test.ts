/**
 * scripts/stripe-setup.mjs (se ejecuta a mano contra la cuenta Stripe de ECC; aquí solo se lee, sin llamadas a Stripe):
 * los eventos del webhook coinciden con los que procesa events.ts, los importes con CONTROL_PRICE, el endpoint lleva barra final
 * (trailingSlash) y no queda rastro de la cuenta de Asesoría Fiscal Digital.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CONTROL_PRICE } from "@/content/plans";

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

  it("la descripción del producto sale en inglés y sin funciones que no existen (varios usuarios)", () => {
    const desc = script.match(/desc: "([^"]+)"/)?.[1] ?? "";
    expect(desc).toMatch(/^Compliance platform for ecommerce sellers/);
    expect(desc).not.toMatch(/usuarios|users|seats/i);
    expect(desc).not.toMatch(/[áéíóúñ]/i);
  });

  it("el portal no deja cambiar de plan ni pausar el cobro (A8) y solo cancela al final del periodo", () => {
    expect(script).toMatch(/subscription_update: { enabled: false }/);
    expect(script).toMatch(/subscription_pause: { enabled: false }/);
    expect(script).toContain('mode: "at_period_end"');
  });

  it("no usa la cuenta, los prefijos ni la metadata de Asesoría Fiscal Digital", () => {
    expect(script).not.toMatch(/asesoriafiscaldigital|afd-|app_plan|asesoria-fiscal-digital/i);
  });
});
