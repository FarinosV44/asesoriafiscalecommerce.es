import { describe, expect, it } from "vitest";
import { feesByEsSlug, formatFee } from "@/content/fees";
import { pricesByEsSlug } from "@/content/prices";
import { pages } from "@/content/registry";

describe("tarifas del resto de servicios (D-040)", () => {
  const slugs = new Set(pages.map((p) => p.slug));
  it("cada tarifa apunta a una página existente sin bloque de oferta", () => {
    for (const s of Object.keys(pricesByEsSlug)) {
      expect(slugs.has(s), s).toBe(true);
      expect(feesByEsSlug[s], s).toBeUndefined();
    }
  });
  it("etiquetas únicas por página e importes con IVA aparte", () => {
    for (const [s, items] of Object.entries(pricesByEsSlug)) {
      expect(new Set(items.map((i) => i.label)).size, s).toBe(items.length);
      for (const i of items) if (i.fee) expect(formatFee(i.fee, "es")).toMatch(/\+ IVA$/);
    }
  });
  it("todos los servicios tienen precio publicado o bloque de oferta", () => {
    for (const p of pages.filter((p) => p.kind === "servicio")) expect(!!(pricesByEsSlug[p.slug] || feesByEsSlug[p.slug]), p.slug).toBe(true);
  });
});

describe("FAQ de representación EPR (revisión final H5)", () => {
  it("toma los importes de fees.ts, sin cifras escritas a mano", async () => {
    const { pageByPath } = await import("@/content/registry");
    const { feesByIntent } = await import("@/content/fees");
    const page = pageByPath("/servicios/representante-autorizado-epr/");
    const faq = page?.faqs?.find((q) => q.a.startsWith("Como referencia, el alta cuesta"));
    expect(faq).toBeDefined();
    const [alta, anual, decl, paquete] = feesByIntent["epr-rep"]!;
    const n = (v: number) => new Intl.NumberFormat("es-ES").format(v);
    expect(faq!.a).toContain(`el alta cuesta ${n(alta!.from)} €`);
    expect(faq!.a).toContain(`entre ${n(anual!.from)} y ${n(anual!.to!)} €`);
    expect(faq!.a).toContain(`cada declaración ${n(decl!.from)} €`);
    expect(faq!.a).toContain(`entre ${n(paquete!.from)} y ${n(paquete!.to!)} €`);
  });
});
