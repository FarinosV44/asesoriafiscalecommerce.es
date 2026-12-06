import { describe, expect, it } from "vitest";
import {
  COUNTRIES_MAX,
  NAME_MAX,
  NOTES_MAX,
  PRODUCTS_PAGE_SIZE,
  PRODUCT_CATEGORY_CODES,
  SALE_COUNTRIES,
  TRI_FIELDS,
  countryChips,
  countryOptions,
  emptyProductForm,
  formFromProduct,
  pageOf,
  productPayload,
  productStatus,
  summariseProducts,
  validateProductForm,
} from "@/lib/app/product-input";
import { isIsoCountry } from "@/rules/countries";
import { gpsrChecklist, PRODUCT_CATEGORIES, type ProductInput } from "@/rules/gpsr-checklist";
import { createProductSchema } from "@/server/products/validate";

const E1 = "11111111-1111-4111-8111-111111111111";
const RP = "22222222-2222-4222-8222-222222222222";

const valid = () => ({ ...emptyProductForm(), name: "Sneaker", category: "general", countries: ["ES", "FR"] });
const product = (over: Partial<ProductInput> = {}): ProductInput => ({ id: "p1", name: "Sneaker", category: "general", countries_sold: ["ES"], ...over });

describe("entradas de /app/productos/: formulario y servidor hablan de lo mismo", () => {
  it("las categorías del formulario son exactamente las de la base de datos", () => {
    expect([...PRODUCT_CATEGORY_CODES]).toEqual([...PRODUCT_CATEGORIES]);
  });

  it("todo país que ofrece el formulario lo acepta el servidor", () => {
    expect(SALE_COUNTRIES.length).toBeGreaterThan(27);
    for (const c of SALE_COUNTRIES) expect(isIsoCountry(c), c).toBe(true);
  });

  it("el cuerpo que se envía pasa el esquema estricto del servicio (sin campos de estado ni de conformidad)", () => {
    const body = productPayload({ ...valid(), sku: " SKU-1 ", own_brand: "yes", manufacturer_in_eu: "no", has_eu_responsible_person: "yes", rp_registration: RP, notes: "  nota " });
    const parsed = createProductSchema.safeParse({ entityId: E1, ...body });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toMatchObject({ name: "Sneaker", sku: "SKU-1", own_brand: true, manufacturer_in_eu: false, has_eu_responsible_person: true, responsible_person_registration_id: RP, notes: "nota" });
      expect(parsed.data.safety_information).toBeNull();
    }
    expect(Object.keys(body).sort()).toEqual(
      ["category", "countries_sold", "has_eu_responsible_person", "listing_information", "manufacturer_identified", "manufacturer_in_eu", "name", "notes", "own_brand", "responsible_person_registration_id", "safety_information", "sku", "technical_documentation", "traceability"].sort(),
    );
    for (const k of Object.keys(body)) expect(k).not.toMatch(/status|conform|review|approved/i);
  });

  it("el registro enlazado solo viaja con «sí hay persona responsable» (lo exige también la base de datos)", () => {
    for (const has of ["no", "unknown"] as const) {
      expect(productPayload({ ...valid(), has_eu_responsible_person: has, rp_registration: RP }).responsible_person_registration_id).toBeNull();
    }
    expect(productPayload({ ...valid(), has_eu_responsible_person: "yes", rp_registration: "" }).responsible_person_registration_id).toBeNull();
    expect(productPayload({ ...valid(), has_eu_responsible_person: "yes", rp_registration: RP }).responsible_person_registration_id).toBe(RP);
  });

  it("formFromProduct es la inversa de productPayload para los tres valores", () => {
    const form = formFromProduct({
      name: "Lamp",
      sku: null,
      category: "electronics",
      countries_sold: ["DE", "ES"],
      own_brand: true,
      manufacturer_in_eu: false,
      has_eu_responsible_person: null,
      manufacturer_identified: undefined,
      safety_information: true,
      traceability: false,
      technical_documentation: null,
      listing_information: null,
      responsible_person_registration_id: null,
      notes: null,
    });
    expect(form).toMatchObject({ own_brand: "yes", manufacturer_in_eu: "no", has_eu_responsible_person: "unknown", manufacturer_identified: "unknown", safety_information: "yes", traceability: "no", sku: "", notes: "", rp_registration: "" });
    expect(createProductSchema.safeParse({ entityId: E1, ...productPayload(form) }).success).toBe(true);
    // Un formulario vacío tiene todos los puntos sin responder.
    for (const k of TRI_FIELDS) expect(emptyProductForm()[k]).toBe("unknown");
  });
});

describe("validateProductForm", () => {
  it("acepta un producto mínimo", () => {
    expect(validateProductForm(valid())).toEqual({ ok: true });
  });

  it("señala el primer campo que falla, en el orden del formulario", () => {
    expect(validateProductForm({ ...valid(), name: "   " })).toEqual({ ok: false, field: "name", code: "name_required" });
    expect(validateProductForm({ ...valid(), name: "x".repeat(NAME_MAX + 1) })).toEqual({ ok: false, field: "name", code: "name_long" });
    expect(validateProductForm({ ...valid(), name: "a\u0000b" })).toEqual({ ok: false, field: "name", code: "name_chars" });
    expect(validateProductForm({ ...valid(), sku: "s".repeat(65) })).toEqual({ ok: false, field: "sku", code: "sku_long" });
    expect(validateProductForm({ ...valid(), category: "" })).toEqual({ ok: false, field: "category", code: "category_required" });
    expect(validateProductForm({ ...valid(), category: "digital" })).toEqual({ ok: false, field: "category", code: "category_required" });
    expect(validateProductForm({ ...valid(), countries: Array.from({ length: COUNTRIES_MAX + 1 }, () => "ES") })).toEqual({ ok: false, field: "countries", code: "countries_max" });
    expect(validateProductForm({ ...valid(), notes: "n".repeat(NOTES_MAX + 1) })).toEqual({ ok: false, field: "notes", code: "notes_long" });
    // El nombre falla antes que la categoría.
    expect(validateProductForm({ ...valid(), name: "", category: "" })).toMatchObject({ field: "name" });
  });

  it("las notas admiten saltos de línea pero no otros caracteres de control", () => {
    expect(validateProductForm({ ...valid(), notes: "uno\ndos" })).toEqual({ ok: true });
    expect(validateProductForm({ ...valid(), notes: "uno\u0007dos" })).toEqual({ ok: false, field: "notes", code: "notes_chars" });
  });
});

describe("países del formulario", () => {
  it("las opciones excluyen los ya añadidos y van por orden alfabético del idioma", () => {
    const en = countryOptions("en", ["ES"]);
    expect(en.some((o) => o.value === "ES")).toBe(false);
    expect(en.find((o) => o.value === "FR")?.label).toBe("France");
    expect(countryOptions("es", []).find((o) => o.value === "DE")?.label).toBe("Alemania");
    const labels = countryOptions("en", []).map((o) => o.label);
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b, "en")));
  });

  it("los chips salen con nombre y ordenados por el nombre del idioma", () => {
    expect(countryChips(["FR", "DE", "ES"], "es").map((c) => c.label)).toEqual(["Alemania", "España", "Francia"]);
    expect(countryChips(["FR", "DE", "ES"], "en").map((c) => c.label)).toEqual(["France", "Germany", "Spain"]);
  });
});

describe("estado de cada producto y resumen", () => {
  it("complete solo con los seis puntos marcados; pending con cualquier otro; sin países y fuera de la UE aparte", () => {
    const all = gpsrChecklist({ product: product({ manufacturer_in_eu: true, manufacturer_identified: true, safety_information: true, traceability: true, technical_documentation: true, listing_information: true }) });
    expect(productStatus(all)).toBe("complete");
    expect(productStatus(gpsrChecklist({ product: product({ manufacturer_in_eu: true }) }))).toBe("pending");
    expect(productStatus(gpsrChecklist({ product: product({ countries_sold: [] }) }))).toBe("no_countries");
    expect(productStatus(gpsrChecklist({ product: product({ countries_sold: ["GB", "US"] }) }))).toBe("out_of_scope");
  });

  it("un punto marcado como ausente no cuenta como completo", () => {
    const c = gpsrChecklist({ product: product({ manufacturer_in_eu: true, manufacturer_identified: true, safety_information: true, traceability: true, technical_documentation: false, listing_information: true }) });
    expect(productStatus(c)).toBe("pending");
  });

  it("el resumen cuenta cada producto una sola vez (sin países cuenta como pendiente; fuera de la UE, aparte)", () => {
    const done = { manufacturer_in_eu: true, manufacturer_identified: true, safety_information: true, traceability: true, technical_documentation: true, listing_information: true };
    const list = [
      gpsrChecklist({ product: product({ id: "a", ...done }) }),
      gpsrChecklist({ product: product({ id: "b" }) }),
      gpsrChecklist({ product: product({ id: "c", countries_sold: [] }) }),
      gpsrChecklist({ product: product({ id: "d", countries_sold: ["US"] }) }),
    ];
    expect(summariseProducts(list)).toEqual({ total: 4, complete: 1, pending: 2, outOfScope: 1 });
    expect(summariseProducts([])).toEqual({ total: 0, complete: 0, pending: 0, outOfScope: 0 });
  });
});

describe("paginación", () => {
  it("1 por defecto, lleva a la última si se pasa y no acepta basura", () => {
    expect(pageOf(undefined, 0)).toEqual({ page: 1, pages: 1 });
    expect(pageOf("2", PRODUCTS_PAGE_SIZE * 3)).toEqual({ page: 2, pages: 3 });
    expect(pageOf("99", PRODUCTS_PAGE_SIZE * 3)).toEqual({ page: 3, pages: 3 });
    expect(pageOf(["2", "3"], PRODUCTS_PAGE_SIZE * 3)).toEqual({ page: 2, pages: 3 });
    for (const bad of ["0", "-1", "abc", "1e3", "2.5", ""]) expect(pageOf(bad, PRODUCTS_PAGE_SIZE * 3).page, bad).toBe(1);
  });
});
