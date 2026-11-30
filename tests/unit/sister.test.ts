import { describe, expect, it } from "vitest";
import { needsDomesticReferral, sisterUrl } from "@/lib/sister";
import { pageByPath, pages, pathOf } from "@/content/registry";
import { getTool } from "@/content/tools";

const sel = (s: Partial<Parameters<typeof needsDomesticReferral>[0]>) => ({ establishment: [], markets: [], channels: [], volume: "", ...s });

describe("derivación a Asesoría Fiscal Digital (D-044)", () => {
  it("enlace con UTM de origen y lugar, sin datos personales", () => {
    const u = new URL(sisterUrl("presupuesto"));
    expect(u.origin).toBe("https://asesoriafiscaldigital.es");
    expect(u.pathname).toBe("/");
    expect(Object.fromEntries(u.searchParams)).toEqual({ utm_source: "asesoriafiscalecommerce", utm_medium: "referral", utm_campaign: "cross-sell", utm_content: "presupuesto" });
    expect(new URL(sisterUrl("calendario", "/calendario-fiscal/")).pathname).toBe("/calendario-fiscal/");
  });

  it("deriva al vendedor español con menos de 10.000 € fuera (tramo lt10k)", () => {
    expect(needsDomesticReferral(sel({ establishment: ["ES"], markets: ["ES", "FR"], volume: "lt10k" }))).toBe(true);
  });

  it("deriva al que solo vende en España con Etsy, eBay o tienda propia", () => {
    expect(needsDomesticReferral(sel({ establishment: ["ES"], markets: ["ES"], channels: ["etsy_ebay"] }))).toBe(true);
    expect(needsDomesticReferral(sel({ establishment: ["ES"], markets: ["ES"], channels: ["woocommerce"] }))).toBe(true);
  });

  it("deriva a quien solo vende en España con cualquier canal, también si aún no tiene empresa", () => {
    expect(needsDomesticReferral(sel({ establishment: ["NONE"], markets: ["ES"], channels: ["etsy_ebay"] }))).toBe(true);
    expect(needsDomesticReferral(sel({ establishment: ["ES"], markets: ["ES"], channels: ["shopify"] }))).toBe(true);
    expect(needsDomesticReferral(sel({ establishment: ["ES"], markets: ["ES"] }))).toBe(true);
  });

  it("no deriva con urgencias ni si solo pide servicios propios de ECC", () => {
    expect(needsDomesticReferral(sel({ establishment: ["ES"], volume: "lt10k", situation: ["incident"] }))).toBe(false);
    expect(needsDomesticReferral(sel({ establishment: ["ES"], volume: "lt10k", services: ["epr", "gpsr"] }))).toBe(false);
    expect(needsDomesticReferral(sel({ establishment: ["ES"], volume: "lt10k", services: ["epr", "tax"] }))).toBe(true);
  });

  it("no deriva casos internacionales ni a empresas de fuera de España", () => {
    expect(needsDomesticReferral(sel({ establishment: ["ES"], markets: ["ES", "DE"], volume: "10k_100k" }))).toBe(false);
    expect(needsDomesticReferral(sel({ establishment: ["ES"], volume: "lt10k", channels: ["amazon_paneu"] }))).toBe(false);
    expect(needsDomesticReferral(sel({ establishment: ["NON_EU"], markets: ["ES"], volume: "lt10k", channels: ["etsy_ebay"] }))).toBe(false);
    expect(needsDomesticReferral(sel({ establishment: ["EU"], volume: "lt10k" }))).toBe(false);
    expect(needsDomesticReferral(sel({}))).toBe(false);
  });

  it("solo la página de asesoría fiscal ecommerce lleva el bloque", () => {
    const withReferral = pages.filter((p) => p.referral).map(pathOf);
    expect(withReferral).toEqual(["/servicios/asesoria-fiscal-ecommerce/"]);
    expect(pageByPath("/servicios/asesoria-fiscal-ecommerce/")?.referral?.place).toBe("asesoria-fiscal-ecommerce");
  });

  it("el calendario no compite por «calendario fiscal autónomos»", () => {
    const t = getTool("calendario-fiscal-ecommerce")!;
    for (const s of [t.metaTitle, t.metaDescription, t.h1, t.name]) expect(s.toLowerCase()).not.toMatch(/autónom|irpf|renta/);
  });
});

describe("revisión del PR #66", () => {
  it("«Registro y declaraciones de IVA» solo es de ECC si vende fuera de España (I2)", async () => {
    expect(needsDomesticReferral(sel({ establishment: ["ES"], markets: ["ES"], services: ["vat"] }))).toBe(true);
    expect(needsDomesticReferral(sel({ establishment: ["ES"], markets: ["ES", "DE"], volume: "lt10k", services: ["vat"] }))).toBe(false);
  });

  it("la derivación está apagada hasta que el dominio hermano funcione (B1)", async () => {
    const { parseSisterLive } = await import("@/lib/sister");
    expect(parseSisterLive(undefined)).toBe(false);
    expect(parseSisterLive("false")).toBe(false);
    expect(parseSisterLive("true")).toBe(true);
  });
});
