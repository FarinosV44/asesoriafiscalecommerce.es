import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { APP_NAV } from "@/components/app/nav-config";
import { planLimitText } from "@/content/plan-limits";
import { productsCopy } from "@/content/platform/products-copy";
import { getIntlPage } from "@/content/intl";
import { services } from "@/content/pages/services";
import { emptyProductForm, PRODUCTS_SERVICE_LINKS, RESPONSIBLE_PERSON_REQUEST, formFromProduct } from "@/lib/app/product-input";
import { PLATFORM_LANGS } from "@/lib/platform-lang";
import { GPSR_ITEMS, gpsrChecklist, gpsrChecklistTexts, type ProductInput } from "@/rules/gpsr-checklist";
import type { ProductChecklistEntry, ProductRow } from "@/server/products/service";

vi.mock("next/navigation", () => ({ usePathname: () => "/app/productos/", useRouter: () => ({ replace: () => {}, refresh: () => {}, push: () => {} }), useSearchParams: () => new URLSearchParams() }));

const { ProductCard } = await import("@/components/app/products/ProductCard");
const { ProductsStats } = await import("@/components/app/products/ProductsStats");
const { ProductsUpsell } = await import("@/components/app/products/ProductsUpsell");
const { ProductsHelp } = await import("@/components/app/products/ProductsHelp");
const { ProductForm } = await import("@/components/app/products/ProductForm");
const { findingTexts } = await import("@/server/products/page-data");

const render = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
const strip = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
const E1 = "11111111-1111-4111-8111-111111111111";
const P1 = "44444444-4444-4444-8444-444444444444";

const row = (over: Partial<ProductRow> = {}): ProductRow =>
  ({
    id: P1,
    entity_id: E1,
    name: "Sneaker <b>x</b>",
    sku: "SKU-1",
    category: "toys",
    countries_sold: ["ES", "FR"],
    own_brand: true,
    manufacturer_in_eu: false,
    has_eu_responsible_person: true,
    responsible_person_registration_id: null,
    manufacturer_identified: true,
    safety_information: false,
    traceability: null,
    technical_documentation: null,
    listing_information: null,
    notes: "linea 1\nlinea 2",
    ...over,
  }) as ProductRow;
const entry = (lang: "en" | "es", over: Partial<ProductRow> = {}): ProductChecklistEntry => {
  const product = row(over);
  return { product, checklist: gpsrChecklist({ product: product as ProductInput, lang }) };
};

/** Misma forma en los dos idiomas y ninguna cadena vacía (salvo las pistas opcionales; las funciones se evalúan con datos de prueba). */
function shape(v: unknown, path = ""): string[] {
  if (typeof v === "string") return [`${path}:string`];
  if (typeof v === "function") return shape((v as (...a: unknown[]) => unknown)(2, 3, "x"), `${path}()`);
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => shape(x, path ? `${path}.${k}` : k));
  return [`${path}:tipo`];
}
const flat = (lang: "en" | "es") => JSON.stringify(productsCopy(lang), (_k, v) => (typeof v === "function" ? v(2, 3, "x") : v));
const EMPTY_OK = new Set(["form.questions.manufacturer_identified.hint", "form.questions.safety_information.hint", "form.questions.traceability.hint", "form.questions.technical_documentation.hint", "form.questions.listing_information.hint"]);
const emptyStrings = (v: unknown, path = ""): string[] => {
  if (typeof v === "string") return v.trim() === "" && !EMPTY_OK.has(path) ? [path] : [];
  if (typeof v === "function") return emptyStrings((v as (...a: unknown[]) => unknown)(2, 3, "x"), `${path}()`);
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => emptyStrings(x, path ? `${path}.${k}` : k));
  return [];
};

describe("catálogo de /app/productos/ (D-066)", () => {
  it("inglés y español tienen la misma forma, sin cadenas vacías, y los textos difieren", () => {
    expect(shape(productsCopy("en"))).toEqual(shape(productsCopy("es")));
    for (const l of PLATFORM_LANGS) expect(emptyStrings(productsCopy(l)), l).toEqual([]);
    expect(flat("en")).not.toBe(flat("es"));
  });

  it("no afirma conformidad, seguridad ni revisión, no promete, ni lleva importes ni «Próximamente»", () => {
    const forbidden =
      /\b(compliant|complies|comply|in order|conforms?|certified|approved|guarantee[sd]?|safe|reviewed by|coming soon|cumple|cumples|cumplen|en regla|conforme|conformes|certificad[oa]s?|aprobad[oa]s?|garantiza|seguro|segura|revisado por|pr[oó]ximamente)\b|[€$£]|\d+\s?(eur|euros)\b/i;
    for (const lang of ["en", "es"] as const) expect(flat(lang), lang).not.toMatch(forbidden);
    // Control positivo: la lista caza lo que debe cazar.
    expect("This product is compliant").toMatch(forbidden);
    expect("El producto es seguro").toMatch(forbidden);
    expect("Reviewed by ECC").toMatch(forbidden);
  });

  it("la ayuda cubre los seis puntos de la lista, uno por uno, en los dos idiomas", () => {
    for (const l of PLATFORM_LANGS) expect(Object.keys(productsCopy(l).help.items).sort()).toEqual([...GPSR_ITEMS].sort());
  });

  it("dice qué hace ECC y qué no: asesora, no declara conformidad y solo estudia ser persona responsable producto a producto, con mandato", () => {
    const en = productsCopy("en").help;
    expect(en.advice.text).toMatch(/do not issue declarations of conformity/);
    expect(en.person.text).toMatch(/only after assessing each product individually/);
    expect(en.person.text).toMatch(/written mandate/);
    expect(en.person.text).toMatch(/Nothing on this page names us/);
    expect(en.page.text).toMatch(/does not certify anything/);
    const es = productsCopy("es").help;
    expect(es.advice.text).toMatch(/No emitimos declaraciones de conformidad/);
    expect(es.person.text).toMatch(/mandato por escrito/);
    expect(es.page.text).toMatch(/no certifica nada/);
  });
});

describe("ProductCard", () => {
  it.each(["en", "es"] as const)("pinta la ficha, los seis puntos con su estado, ayuda y artículos, y escapa el nombre (%s)", (lang) => {
    const e = entry(lang);
    const html = render(createElement(ProductCard, { lang, entityId: E1, entry: e, findings: findingTexts(lang), canManage: true }));
    expect(html).toContain('data-testid="product-card"');
    // El nombre es texto, nunca HTML.
    expect(html).not.toContain("<b>x</b>");
    expect(html).toContain("Sneaker &lt;b&gt;x&lt;/b&gt;");
    expect(html.match(/data-testid="gpsr-item"/g)).toHaveLength(GPSR_ITEMS.length);
    const c = productsCopy(lang);
    const text = strip(html);
    for (const item of e.checklist.items) {
      expect(text).toContain(item.label.slice(0, 40));
      expect(text).toContain(item.stateLabel);
      expect(text).toContain(c.help.items[item.id].slice(0, 40));
      expect(text).toContain(`${item.source.regulation}, art. ${item.source.articles}`);
    }
    // Los pasos que da el módulo salen tal cual, y «pendiente» dice cuántos hay.
    for (const item of e.checklist.items) if (item.step) expect(text).toContain(item.step.slice(0, 40));
    expect(html).toMatch(/data-status="pending"/);
    expect(text).toContain(c.card.status.pending(e.checklist.counts.missing + e.checklist.counts.unanswered));
    // Países por nombre, tipo por nombre y notas con su texto.
    expect(text).toContain(lang === "en" ? "Spain" : "España");
    expect(text).toContain(c.form.categories.toys);
    expect(text).toContain("linea 1");
    // Hallazgos relacionados del motor (juguetes, marca propia, fabricante fuera de la UE).
    expect(html).toContain('data-testid="product-related"');
    expect(text).not.toMatch(/[€$£]/);
  });

  it("solo owner y admin ven editar y quitar; los demás no", () => {
    const e = entry("en");
    const owner = render(createElement(ProductCard, { lang: "en", entityId: E1, entry: e, findings: {}, canManage: true }));
    const reader = render(createElement(ProductCard, { lang: "en", entityId: E1, entry: e, findings: {}, canManage: false }));
    expect(owner).toContain('data-testid="product-edit"');
    expect(owner).toContain('data-testid="product-remove"');
    expect(owner).toMatch(new RegExp(`href="/app/productos/${P1}/?"`));
    expect(reader).not.toContain('data-testid="product-edit"');
    expect(reader).not.toContain('data-testid="product-remove"');
  });

  it("sin países de la UE (o sin países) no pinta la lista: pinta la nota de alcance del módulo", () => {
    for (const countries of [["US", "GB"], []]) {
      const e = entry("en", { countries_sold: countries });
      const html = render(createElement(ProductCard, { lang: "en", entityId: E1, entry: e, findings: {}, canManage: true }));
      expect(html).not.toContain('data-testid="gpsr-item"');
      expect(html).toContain('data-testid="product-scope-note"');
      expect(strip(html)).toContain(e.checklist.scopeNote!);
    }
  });

  it("sin países solo pide indicarlos: ni cuenta de puntos ni hallazgos relacionados, que dependen de los países", () => {
    for (const lang of ["en", "es"] as const) {
      const e = entry(lang, { countries_sold: [] });
      expect(e.checklist.relatedFindings.length).toBeGreaterThan(0); // el motor sí los daría: la tarjeta no debe pintarlos
      const html = render(createElement(ProductCard, { lang, entityId: E1, entry: e, findings: findingTexts(lang), canManage: true }));
      expect(html).toContain('data-testid="product-scope-note"');
      expect(html).not.toContain('data-testid="product-related"');
      expect(strip(html)).not.toContain(e.checklist.headline);
      expect(strip(html)).toContain(e.checklist.scopeNote!);
    }
    // Con países de fuera de la UE sí queda la frase de alcance de la lista.
    const us = entry("en", { countries_sold: ["US"] });
    expect(strip(render(createElement(ProductCard, { lang: "en", entityId: E1, entry: us, findings: {}, canManage: true })))).toContain(us.checklist.headline);
  });

  it("con los seis puntos marcados dice «todos los puntos marcados» sin decir que el producto esté bien", () => {
    const e = entry("en", { manufacturer_in_eu: true, own_brand: false, manufacturer_identified: true, safety_information: true, traceability: true, technical_documentation: true, listing_information: true, category: "general" });
    const html = render(createElement(ProductCard, { lang: "en", entityId: E1, entry: e, findings: {}, canManage: false }));
    expect(html).toMatch(/data-status="complete"/);
    const text = strip(html);
    expect(text).toContain("All points marked");
    expect(text).toContain("This is not an assessment of the product");
    expect(text).not.toMatch(/\b(compliant|complies|conforms|certified|safe)\b/i);
  });
});

describe("ProductsStats, ProductsUpsell y ProductsHelp", () => {
  it("las tres cifras salen con su etiqueta", () => {
    const html = render(createElement(ProductsStats, { summary: { total: 5, complete: 2, pending: 2, outOfScope: 1 }, lang: "en" }));
    const text = strip(html);
    expect(text).toContain("Products");
    expect(text).toContain("All points marked");
    expect(text).toContain("With points to review");
    expect(text).toContain("1 sold only outside the EU");
    expect(html.match(/<dt/g)).toHaveLength(3);
  });

  it.each(["en", "es"] as const)("la oferta del plan usa el texto de plan de la base de datos y enlaza a los planes (%s)", (lang) => {
    const html = render(createElement(ProductsUpsell, { lang }));
    expect(strip(html)).toContain(planLimitText("productos", lang));
    expect(html).toContain(lang === "en" ? 'href="/en/plans/"' : 'href="/planes/"');
    expect(html).toMatch(/href="\/app\/paises\/?"/);
    // No lee ni enseña datos de productos.
    expect(html).not.toContain("product-card");
  });

  it("la ayuda no lleva importes ni nombres de colaboradores y enlaza al asesoramiento y a la solicitud de estudio", () => {
    for (const lang of ["en", "es"] as const) {
      const html = render(createElement(ProductsHelp, { lang }));
      expect(strip(html)).not.toMatch(/[€$£]|\d+\s?(eur|euros)\b/i);
      expect(html).toContain(`href="${PRODUCTS_SERVICE_LINKS[lang].advice}"`);
      // `next/link` quita la barra final antes de la consulta.
      expect(html).toContain(`href="${RESPONSIBLE_PERSON_REQUEST.replace("/?", "?")}"`);
    }
  });

  it("los destinos existen: la página pública de GPSR y el servicio de persona responsable", () => {
    expect(getIntlPage("en", "gpsr-compliance-spain")).toBeDefined();
    expect(PRODUCTS_SERVICE_LINKS.es.advice).toBe("/servicios/gpsr-seguridad-productos/");
    expect(services.some((s) => s.slug === "gpsr-seguridad-productos")).toBe(true);
    expect(RESPONSIBLE_PERSON_REQUEST).toMatch(/servicio=gpsr-responsible-person$/);
  });
});

describe("ProductForm", () => {
  it.each(["en", "es"] as const)("pinta los campos, los puntos y los selectores como combobox, sin <select> nativo (%s)", (lang) => {
    const html = render(createElement(ProductForm, { lang, entityId: E1, initial: emptyProductForm(), rpOptions: [{ value: "22222222-2222-4222-8222-222222222222", label: "Spain · Granted" }] }));
    const c = productsCopy(lang).form;
    expect(html).toContain('data-testid="product-form"');
    expect(html).not.toMatch(/<select[\s>]/);
    expect(html.match(/role="combobox"/g)?.length).toBeGreaterThanOrEqual(3);
    const text = strip(html);
    for (const k of ["own_brand", "manufacturer_in_eu", "has_eu_responsible_person", "manufacturer_identified", "safety_information", "traceability", "technical_documentation", "listing_information"] as const) {
      expect(text).toContain(c.questions[k].label);
      expect(html).toContain(`data-testid="tri-${k}"`);
    }
    // Tres botones de radio por pregunta; todos «sin responder» al empezar.
    expect(html.match(/type="radio"/g)).toHaveLength(8 * 3);
    expect(html.match(/type="radio"[^>]*checked/g)).toHaveLength(8);
    expect(text).toContain(c.tri.unknown);
    // Sin registros de persona responsable: ofrece añadir uno en lugar del selector.
    const none = render(createElement(ProductForm, { lang, entityId: E1, initial: emptyProductForm(), rpOptions: [] }));
    expect(none).toContain('data-testid="product-rp-none"');
    expect(none).toContain("kind=gpsr_rp");
  });

  it.each(["en", "es"] as const)("cada pregunta Sí/No/Sin responder es un grupo con nombre accesible (la pregunta) y descripción (la ayuda) (%s)", (lang) => {
    const html = render(createElement(ProductForm, { lang, entityId: E1, initial: emptyProductForm(), rpOptions: [] }));
    const c = productsCopy(lang).form;
    const groups = [...html.matchAll(/<div role="radiogroup" aria-labelledby="([^"]+)"(?: aria-describedby="([^"]+)")?[^>]*data-testid="tri-([a-z_]+)"/g)];
    expect(groups).toHaveLength(8);
    expect(html).not.toMatch(/<fieldset/);
    for (const [, labelId, describedId, field] of groups) {
      const q = c.questions[field as keyof typeof c.questions];
      const label = html.match(new RegExp(`id="${labelId}"[^>]*>([^<]*)<`));
      expect(label?.[1].replace(/&#x27;/g, "'").replace(/&amp;/g, "&"), field).toBe(q.label);
      if (q.hint) expect(describedId, field).toBe(`tri-${field}-hint`);
      else expect(describedId, field).toBeUndefined();
      if (describedId) expect(html).toContain(`id="${describedId}"`);
    }
  });

  it("al editar rellena lo guardado y el registro enlazado solo se habilita con «sí»", () => {
    const initial = formFromProduct(row({ name: "Lamp", has_eu_responsible_person: true, responsible_person_registration_id: "22222222-2222-4222-8222-222222222222" }));
    const html = render(createElement(ProductForm, { lang: "en", entityId: E1, productId: P1, initial, rpOptions: [{ value: "22222222-2222-4222-8222-222222222222", label: "Spain · Granted" }] }));
    expect(html).toContain('value="Lamp"');
    expect(html).toContain("Save product");
    expect(html).toContain("Spain · Granted");
    const off = render(createElement(ProductForm, { lang: "en", entityId: E1, productId: P1, initial: { ...initial, has_eu_responsible_person: "no" }, rpOptions: [{ value: "x", label: "Spain · Granted" }] }));
    expect(strip(off)).toContain("Choose Yes above to link a registration.");
  });
});

describe("textos del módulo de la lista que usa la pantalla", () => {
  it("el aviso del módulo dice que no es un dictamen y sale en los dos idiomas", () => {
    expect(gpsrChecklistTexts().noticeText.en).toMatch(/not an opinion, a certification or an assessment/);
    expect(gpsrChecklistTexts().noticeText.es).toMatch(/No es un dictamen, una certificación ni una evaluación/);
  });

  it("los textos de los hallazgos relacionados salen del motor en cada idioma, sin importes", () => {
    const en = findingTexts("en");
    const es = findingTexts("es");
    expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort());
    expect(Object.keys(en)).toEqual(expect.arrayContaining(["gpsr-operator", "gpsr-manufacturer", "ce-elec", "toys", "cosm", "food"]));
    expect(en.toys!.title).not.toBe(es.toys!.title);
    for (const f of [...Object.values(en), ...Object.values(es)]) expect(f.title + f.detail).not.toMatch(/[€$£]/);
  });
});

describe("menú", () => {
  it("la entrada de Productos está en el grupo de cumplimiento y apunta a una ruta con página", () => {
    const item = APP_NAV.find((n) => n.id === "productos");
    expect(item).toMatchObject({ href: "/app/productos/", group: "cumplimiento", icon: "tag" });
    expect(item?.label).toEqual({ en: "Products (GPSR)", es: "Productos (GPSR)" });
  });
});
