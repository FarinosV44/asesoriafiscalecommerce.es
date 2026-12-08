/**
 * «Añadir del catálogo» (D-088): los importes salen SIEMPRE de la fuente única de honorarios (fees.ts, prices.ts, service-catalog.ts);
 * nada de precios escritos a mano en el catálogo de ofertas.
 */
import { afterEach, describe, expect, it } from "vitest";
import { feesByEsSlug, feesByIntent } from "@/content/fees";
import { feeOf, isClosedPrice, SERVICE_CATALOG } from "@/content/service-catalog";
import { pricesByEsSlug } from "@/content/prices";
import { catalogFormItem } from "@/lib/offers/catalog";
import { buildOfferCatalog, OFFER_EXTRA_PRICE_REFS } from "@/server/offers/catalog-data";

describe("buildOfferCatalog", () => {
  const catalog = buildOfferCatalog();

  it("incluye todos los servicios del catálogo de la plataforma con ids únicos y válidos como item_id", () => {
    const ids = catalog.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SERVICE_CATALOG) expect(ids).toContain(s.id);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]{1,60}$/);
  });

  it("cada importe es el publicado en la fuente única (desde × 100, enteros) y un servicio a medida no lleva cifra", () => {
    for (const s of SERVICE_CATALOG) {
      const e = catalog.find((c) => c.id === s.id)!;
      const fee = feeOf(s.price);
      expect(e.cents).toBe(fee ? fee.from * 100 : null);
      if (e.cents !== null) expect(Number.isSafeInteger(e.cents)).toBe(true);
      expect(e.approximate).toBe(!!fee && !isClosedPrice(fee));
    }
    // Una modalidad sin precio publicado (a medida) entra sin cifra: no se inventa ninguno.
    expect(feesByEsSlug["gpsr-seguridad-productos"]![0]).toBeNull();
  });

  it("las modalidades extra apuntan a entradas que existen en la fuente única", () => {
    for (const x of OFFER_EXTRA_PRICE_REFS) {
      expect(feeOf(x.price), x.id).toBeTruthy();
      expect(catalog.find((c) => c.id === x.id)?.cents).toBe(feeOf(x.price)!.from * 100);
    }
  });

  it("tiene texto en español e inglés y el precio publicado en cada idioma", () => {
    for (const c of catalog) {
      expect(c.label.es.length).toBeGreaterThan(3);
      expect(c.label.en.length).toBeGreaterThan(3);
      expect(c.label.es).not.toBe(c.label.en);
      expect(c.priceText.es).toBeTruthy();
      expect(c.priceText.en).toBeTruthy();
    }
    const vat = catalog.find((c) => c.id === "vat-registration")!;
    expect(vat.priceText.es).toMatch(/IVA/);
    expect(vat.priceText.en).toMatch(/VAT/);
  });

  describe("un cambio de precio en la fuente única llega al catálogo sin tocar nada más", () => {
    const original = feesByIntent.vat![0]!.from;
    afterEach(() => {
      feesByIntent.vat![0]!.from = original;
    });
    it("cambiar fees.ts cambia la partida", () => {
      feesByIntent.vat![0]!.from = 999;
      const e = buildOfferCatalog().find((c) => c.id === "vat-registration")!;
      expect(e.cents).toBe(99_900);
      expect(catalogFormItem(e, "es").price).toBe("999,00");
      // El mismo objeto de fees.ts alimenta prices.ts: también la ve la lista de precios.
      expect(pricesByEsSlug["iva-internacional"]![0]!.fee!.from).toBe(999);
    });
  });
});

describe("catalogFormItem", () => {
  const e = buildOfferCatalog().find((c) => c.id === "roi-registration")!;
  it("crea un honorario editable con la etiqueta en el idioma de la oferta y el precio vigente", () => {
    expect(catalogFormItem(e, "es")).toEqual({ description: e.label.es, quantity: "1", price: `${feeOf(SERVICE_CATALOG.find((s) => s.id === "roi-registration")!.price)!.from},00`, kind: "fee" });
    expect(catalogFormItem(e, "en").description).toBe(e.label.en);
    expect(catalogFormItem(e, "en").description).not.toBe(e.label.es);
  });
  it("un servicio a presupuesto entra con el importe vacío", () => {
    const quote = buildOfferCatalog().find((c) => c.cents === null);
    if (quote) expect(catalogFormItem(quote, "es").price).toBe("");
  });
});
