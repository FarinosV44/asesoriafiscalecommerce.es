import { describe, expect, it } from "vitest";
import { VAT_FORMATS, vatFormatTable } from "@/content/vat-formats";
import { VAT_SHAPES, VIES_COUNTRIES, viesCode } from "@/lib/vies/format";
import { getEnPost } from "@/content/intl/en-blog";
import { getPage } from "@/content/registry";

describe("formatos de número de IVA (D-102)", () => {
  it("cubre todos los países del comprobador VIES, sin repetir", () => {
    expect(new Set(VAT_FORMATS.map((f) => f.iso))).toEqual(new Set(VIES_COUNTRIES));
    expect(VAT_FORMATS).toHaveLength(VIES_COUNTRIES.length);
  });

  for (const f of VAT_FORMATS) {
    it(`${f.iso}: el ejemplo lleva el prefijo del VIES y cumple la forma`, () => {
      expect(f.prefix).toBe(viesCode(f.iso));
      expect(f.example.startsWith(f.prefix)).toBe(true);
      expect(VAT_SHAPES[f.iso].test(f.example.slice(2))).toBe(true);
    });
  }

  it("las tablas tienen una fila por país en los dos idiomas", () => {
    expect(vatFormatTable("es").rows).toHaveLength(VAT_FORMATS.length);
    expect(vatFormatTable("en").rows).toHaveLength(VAT_FORMATS.length);
  });

  it("los ejemplos españoles del artículo inglés cumplen la forma española", () => {
    const post = getEnPost("spanish-vat-number-format");
    expect(post).toBeTruthy();
    const examples = post!.sections[0].table!.rows.map((r) => r[2]);
    for (const e of examples) expect(VAT_SHAPES.ES.test(e.slice(2)), e).toBe(true);
    expect(post!.review.status).toBe("approved");
    expect(post!.review.reviewer).toMatch(/13\.981/);
  });

  it("el artículo español ampliado está aprobado (D-103) y enlaza el comprobador", () => {
    const page = getPage("articulo", "numero-iva-intracomunitario");
    expect(page?.review.status).toBe("approved");
    expect(page?.tools).toContain("comprobar-nif-iva-vies");
    expect(page?.sections.some((s) => s.table?.rows.length === VAT_FORMATS.length)).toBe(true);
  });
});
