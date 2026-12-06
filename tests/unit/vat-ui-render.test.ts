import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { vatCopy } from "@/content/platform/vat-copy";
import { buildVatYearView } from "@/lib/app/vat-view";
import { PLATFORM_LANGS } from "@/lib/platform-lang";
import { VAT_ESTIMATE_TEXT_EN, VAT_ESTIMATE_VERSION } from "@/rules/vat-estimate";
import { computeVat } from "@/server/vat/core";

vi.mock("next/navigation", () => ({ usePathname: () => "/app/iva/", useRouter: () => ({ replace: () => {}, refresh: () => {}, push: () => {} }), useSearchParams: () => new URLSearchParams() }));

const { VatFilters } = await import("@/components/app/vat/VatFilters");
const { VatCaveats, VatDataNotes, VatExcluded, VatHelp } = await import("@/components/app/vat/VatNotices");
const { VatCountries, VatQuarters, VatStats } = await import("@/components/app/vat/VatTables");
const { VatThreshold } = await import("@/components/app/vat/VatThreshold");
const { VatUpsell } = await import("@/components/app/vat/VatUpsell");

const render = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
const strip = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const sale = (year: number, month: number | null, country: string, cents: number) => ({ year, month, destination_country: country, net_amount_cents: cents, source: "manual" });
const SALES = [sale(2026, 1, "FR", 500_000), sale(2026, 2, "FR", 700_000), sale(2026, 2, "IT", 100_000), sale(2026, 5, "NL", 200_000), sale(2026, null, "ES", 90_000)];
const core = computeVat({ today: "2026-12-06", establishmentCountry: "DE", ossSales: SALES, registrations: [], stockMarkets: ["PL", "DE"], oss: "auto" });

/** Misma forma en los dos idiomas y ninguna cadena vacía (las funciones se evalúan con datos de prueba). */
function shape(v: unknown, path = ""): string[] {
  if (typeof v === "string") return v.trim() === "" ? [`${path}:vacío`] : [`${path}:string`];
  if (typeof v === "function") return shape((v as (...a: unknown[]) => unknown)("x", "y", "z"), `${path}()`);
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => shape(x, path ? `${path}.${k}` : k));
  return [`${path}:tipo`];
}
const flat = (lang: "en" | "es") => JSON.stringify(vatCopy(lang), (_k, v) => (typeof v === "function" ? v("x", "y", "z") : v));

describe("catálogo de /app/iva/ (D-066)", () => {
  it("inglés y español tienen la misma forma, sin cadenas vacías, y los textos difieren", () => {
    const en = shape(vatCopy("en"));
    expect(en).toEqual(shape(vatCopy("es")));
    expect(en.filter((s) => s.endsWith(":vacío") || s.endsWith(":tipo"))).toEqual([]);
    expect(flat("en")).not.toBe(flat("es"));
    for (const l of PLATFORM_LANGS) expect(vatCopy(l)).toBeDefined();
  });

  it("todos los avisos del módulo tienen texto en español, distinto del inglés y sin copiar el inglés", () => {
    const keys = Object.keys(VAT_ESTIMATE_TEXT_EN);
    expect(Object.keys(vatCopy("es").notes).sort()).toEqual(keys.sort());
    expect(Object.keys(vatCopy("en").notes).sort()).toEqual(keys.sort());
    for (const k of keys) {
      const es = vatCopy("es").notes[k as keyof typeof VAT_ESTIMATE_TEXT_EN];
      expect(es.trim(), k).not.toBe("");
      expect(es, k).not.toBe(VAT_ESTIMATE_TEXT_EN[k as keyof typeof VAT_ESTIMATE_TEXT_EN]);
    }
    // El inglés es la fuente única del módulo, no una copia.
    expect(vatCopy("en").notes).toBe(VAT_ESTIMATE_TEXT_EN);
  });

  it("no afirma que la empresa cumpla ni que ECC lo haya revisado, ni promete, ni «Próximamente», ni importes escritos a mano", () => {
    const forbidden = /\b(compliant|complies|comply|in order|conforms?|certified|approved|guarantee[sd]?|coming soon|cumple|cumples|en regla|conforme|certificad[oa]s?|aprobad[oa]s?|garantiza|pr[oó]ximamente)\b/i;
    // Los únicos importes en un texto son el umbral legal de 10.000 € y el tope de 150 € del IOSS, que ya cita el módulo.
    for (const lang of ["en", "es"] as const) {
      const text = flat(lang);
      expect(text, lang).not.toMatch(forbidden);
      const amounts = (text.match(/\d[\d.,]*\s?(€|EUR)|(€|EUR)\s?\d[\d.,]*/g) ?? []).map((m) => m.replace(/\s+/g, " ").replace(/[.,]$/, ""));
      expect(amounts.length, lang).toBeGreaterThan(0);
      for (const m of amounts) expect(m, lang).toMatch(/^(EUR 10,000|EUR 150|10\.000 €|150 €)$/);
    }
    // Control positivo: la lista caza lo que debe cazar.
    expect("Your company complies with VAT rules").toMatch(forbidden);
    expect("La empresa cumple con el IVA").toMatch(forbidden);
  });

  it("dice siempre que es una estimación orientativa y no una declaración", () => {
    expect(vatCopy("en").page.lead).toMatch(/indicative estimate, not a tax return/i);
    expect(vatCopy("es").page.lead).toMatch(/estimación orientativa, no es una declaración/i);
    expect(vatCopy("en").help.notFiling.text).toMatch(/does not file a return/);
    expect(vatCopy("es").help.notFiling.text).toMatch(/no presenta ninguna declaración/i);
    expect(vatCopy("en").notes.estimate_not_a_filing).toMatch(/not a VAT return/);
    expect(vatCopy("es").notes.estimate_not_a_filing).toMatch(/No es una declaración/);
  });
});

describe.each(["en", "es"] as const)("componentes de /app/iva/ (%s)", (lang) => {
  const view = buildVatYearView(core.estimate, 2026, lang);

  it("cifras: base e IVA del año y países de destino", () => {
    const text = strip(render(createElement(VatStats, { view, lang })));
    expect(text).toContain(lang === "en" ? "€15,000.00" : "15.000,00 €");
    expect(text).toContain(lang === "en" ? "€2,990.00" : "2.990,00 €");
    expect(text).toMatch(/\b4\b/);
    expect(text).toContain(vatCopy(lang).stats.base);
  });

  it("por país: una fila por país con su régimen, y el total del año al pie", () => {
    const html = render(createElement(VatCountries, { view, lang }));
    const t = strip(html);
    for (const name of lang === "en" ? ["France", "Germany", "Italy", "Netherlands"] : ["Francia", "Alemania", "Italia", "Países Bajos"]) expect(t).toContain(name);
    expect(html).toContain('data-testid="vat-countries"');
    expect(html).toContain("<tfoot>");
    expect(t).toContain(vatCopy(lang).byCountry.total);
    // La leyenda solo explica los regímenes que aparecen.
    expect(t).toContain(vatCopy(lang).regime.origin.help);
    expect(t).toContain(vatCopy(lang).regime.destination.help);
    expect(t).not.toContain(vatCopy(lang).regime.local_stock.help);
  });

  it("por trimestre: una fila por trimestre, país y régimen, con el tipo, y los totales de cada trimestre", () => {
    const html = render(createElement(VatQuarters, { view, lang }));
    const t = strip(html);
    expect(t).toContain(lang === "en" ? "Q1 2026" : "1T 2026");
    expect(t).toContain(lang === "en" ? "Q2 2026" : "2T 2026");
    expect(html).toContain('data-testid="vat-quarter-totals"');
    expect(t).toContain(lang === "en" ? "20%" : "20 %");
    expect(t).toContain(lang === "en" ? "€1,400.00" : "1.400,00 €");
  });

  it("umbral del año en curso: estado, barra con texto y mensaje del estado", () => {
    const html = render(createElement(VatThreshold, { estimate: core.estimate, view, lang }));
    expect(html).toContain('role="meter"');
    expect(html).toContain('data-testid="vat-threshold-amount"');
    expect(strip(html)).toContain(lang === "en" ? "Threshold exceeded this year" : "Umbral superado este año");
    expect(html).toContain('data-testid="vat-hints"');
    expect(html).toContain("boe.es");
    expect(html).toContain("eur-lex.europa.eu");
  });

  it("umbral de un año anterior: datos del año, sin barra ni estado del año en curso", () => {
    const prev = buildVatYearView(computeVat({ today: "2026-12-06", establishmentCountry: "DE", ossSales: [...SALES, sale(2025, 12, "ES", 100_000)], registrations: [], stockMarkets: [], oss: "auto" }).estimate, 2025, lang);
    const html = render(createElement(VatThreshold, { estimate: core.estimate, view: prev, lang }));
    expect(html).not.toContain('role="meter"');
    expect(html).toContain('data-testid="vat-threshold-facts"');
  });

  it("vendedor de fuera de la UE: dice que no hay umbral y no pinta barra", () => {
    const us = computeVat({ today: "2026-12-06", establishmentCountry: "US", ossSales: [sale(2026, 3, "DE", 100_000)], registrations: [], stockMarkets: [], oss: "auto" });
    const html = render(createElement(VatThreshold, { estimate: us.estimate, view: buildVatYearView(us.estimate, 2026, lang), lang }));
    expect(html).not.toContain('role="meter"');
    expect(strip(html)).toContain(vatCopy(lang).threshold.nonEu);
  });

  it("salida desde otro Estado: no reutiliza el mensaje de «no aplica» de empresas de fuera de la UE ni enseña porcentaje", () => {
    const stock = computeVat({ today: "2026-12-06", establishmentCountry: "DE", ossSales: [sale(2026, 3, "FR", 100_000)], registrations: [], stockMarkets: ["PL"], oss: "auto" });
    // Con stock en PL, la venta a PL es local; el límite no rige solo si alguna venta a distancia sale de otro Estado (no es este caso).
    expect(stock.estimate.threshold.current.reason).toBeNull();
    const dispatch = { ...core.estimate, threshold: { ...core.estimate.threshold, current: { ...core.estimate.threshold.current, state: "not_applicable" as const, reason: "foreign_dispatch" as const } } };
    const html = render(createElement(VatThreshold, { estimate: dispatch, view, lang }));
    expect(html).not.toContain('role="meter"');
    expect(strip(html)).toContain(vatCopy(lang).threshold.foreignDispatch);
    expect(strip(html)).not.toMatch(/established outside the EU|establecidas fuera de la UE|establecidas en un Estado de la UE/);
  });

  it("avisos de datos: total anual fuera, stock tenido en cuenta; no hay aviso de perfil con el perfil completo", () => {
    const t = strip(render(createElement(VatDataNotes, { data: core, lang, canManage: true })));
    expect(t).toContain(vatCopy(lang).data.annual(1));
    expect(t).toContain(lang === "en" ? "Poland" : "Polonia");
    expect(t).not.toContain(vatCopy(lang).data.profile);
  });

  it("perfil incompleto: avisa y enseña el enlace solo a quien puede gestionar", () => {
    const incomplete = computeVat({ today: "2026-12-06", establishmentCountry: "DE", ossSales: SALES, registrations: [], stockMarkets: null, oss: "auto" });
    const admin = render(createElement(VatDataNotes, { data: incomplete, lang, canManage: true }));
    const member = render(createElement(VatDataNotes, { data: incomplete, lang, canManage: false }));
    expect(strip(admin)).toContain(vatCopy(lang).data.profile);
    expect(admin).toContain("/app/ajustes/empresa#perfil");
    expect(strip(member)).toContain(vatCopy(lang).data.profile);
    expect(member).not.toContain("/app/ajustes/empresa");
  });

  it("avisos del módulo en la lengua de la persona, sin repetir el de «no es una declaración»", () => {
    const html = render(createElement(VatCaveats, { estimate: core.estimate, lang }));
    expect(html).toContain('data-caveat="rates_pending_review"');
    expect(html).not.toContain('data-caveat="estimate_not_a_filing"');
    expect(strip(html)).toContain(vatCopy(lang).notes.crossing_month_not_split);
  });

  it("lo que se deja fuera solo aparece si se dejó algo", () => {
    expect(render(createElement(VatExcluded, { estimate: core.estimate, lang }))).toBe("");
    const withB2b = computeVat({ today: "2026-12-06", establishmentCountry: "DE", ossSales: [], registrations: [], stockMarkets: [], oss: "auto" });
    expect(render(createElement(VatExcluded, { estimate: withB2b.estimate, lang }))).toBe("");
    const fake = { ...core.estimate, excluded: { ...core.estimate.excluded, b2b: { rows: 2, cents: 123_456 } } };
    const t = strip(render(createElement(VatExcluded, { estimate: fake, lang })));
    expect(t).toContain(vatCopy(lang).excluded.buckets.b2b);
    expect(t).toContain(lang === "en" ? "€1,234.56" : "1.234,56 €");
  });

  it("filtros: GET a /app/iva/ con año y supuesto de OSS en PremiumSelect, y botón para actualizar", () => {
    const html = render(createElement(VatFilters, { lang, years: [2026, 2025], year: 2025, oss: "yes", ossFromRegistrations: false }));
    expect(html).toContain('method="get"');
    expect(html).toContain('action="/app/iva/"');
    expect(html).toMatch(/<input type="hidden" name="year" value="2025"\/?>/);
    expect(html).toMatch(/<input type="hidden" name="oss" value="yes"\/?>/);
    expect(html.match(/role="combobox"/g)).toHaveLength(2);
    expect(html).not.toContain("<select");
    expect(html).toContain('type="submit"');
    expect(strip(html)).toContain(vatCopy(lang).filters.ossForced.yes);
    expect(strip(html)).toContain(vatCopy(lang).filters.hint);
  });

  it("filtros con el supuesto «según tus registros»: dice qué registro hay", () => {
    expect(strip(render(createElement(VatFilters, { lang, years: [2026], year: 2026, oss: "auto", ossFromRegistrations: true })))).toContain(vatCopy(lang).filters.ossAuto(true));
    expect(strip(render(createElement(VatFilters, { lang, years: [2026], year: 2026, oss: "auto", ossFromRegistrations: false })))).toContain(vatCopy(lang).filters.ossAuto(false));
  });

  it("oferta del plan: enlace a planes, sin cifras de ventas ni tablas", () => {
    const html = render(createElement(VatUpsell, { lang }));
    expect(html).toContain('data-testid="vat-upsell"');
    expect(strip(html)).toContain(vatCopy(lang).upsell.limit);
    expect(html).toContain(lang === "en" ? 'href="/en/plans/"' : 'href="/planes/"');
    expect(html).not.toContain("<table");
  });

  it("ayuda: dice que es una estimación y que no presenta nada", () => {
    const t = strip(render(createElement(VatHelp, { lang })));
    expect(t).toContain(vatCopy(lang).help.estimate.text);
    expect(t).toContain(vatCopy(lang).help.notFiling.text);
  });
});

describe("versión", () => {
  it("la versión del módulo es la que se enseña (la página la toma de `estimate.versions`)", () => {
    expect(core.estimate.versions.estimate).toBe(VAT_ESTIMATE_VERSION);
    expect(vatCopy("en").note.version(VAT_ESTIMATE_VERSION, "28 Nov 2026")).toContain(VAT_ESTIMATE_VERSION);
    expect(vatCopy("es").note.version(VAT_ESTIMATE_VERSION, "28 nov 2026")).toContain(VAT_ESTIMATE_VERSION);
  });
});

describe.each(["en", "es"] as const)("país del IVA, stock sin nombrar y diferencia con el contador de Ventas (%s)", (lang) => {
  /** Vendedor español por debajo del umbral que vende a FR y DE: todo en régimen de origen, con el IVA de España. */
  const es = computeVat({ today: "2026-12-06", establishmentCountry: "ES", ossSales: [sale(2026, 1, "FR", 300_000), sale(2026, 2, "DE", 200_000)], registrations: [], stockMarkets: [], oss: "auto" });
  const esView = buildVatYearView(es.estimate, 2026, lang);

  it("un vendedor español por debajo del umbral aparece con su propio país y régimen de origen, y la pantalla no lo llama «destino»", () => {
    expect(esView.countries.map((c) => [c.country, c.regimes])).toEqual([["ES", ["origin"]]]);
    const c = vatCopy(lang);
    // Los títulos y la cifra agrupan por «país cuyo IVA se aplica», que en origen es el propio: ninguno puede decir «destino».
    for (const label of [c.stats.countries, c.byCountry.title, c.byQuarter.title]) expect(label).not.toMatch(/destination|destino/i);
    const text = strip(render(createElement(VatStats, { view: esView, lang })));
    expect(text).toContain(c.stats.countries);
    expect(text).not.toMatch(/destination|destino/i);
    const table = strip(render(createElement(VatCountries, { view: esView, lang })));
    expect(table).toContain(c.byCountry.title);
    expect(table).toContain(c.regime.origin.label);
  });

  it("stock en «otros países de la UE» sin nombrar: se avisa, con el matiz del art. 73 que da el módulo; sin él no hay aviso", () => {
    const other = computeVat({ today: "2026-12-06", establishmentCountry: "DE", ossSales: [sale(2026, 1, "FR", 100_000)], registrations: [], stockMarkets: ["OTHER_EU"], oss: "auto" });
    expect(other.stockOtherEu).toBe(true);
    expect(other.stockCountries).toEqual([]);
    const html = render(createElement(VatDataNotes, { data: other, lang, canManage: true }));
    expect(html).toContain('data-testid="vat-note-stock-other-eu"');
    expect(strip(html)).toContain(vatCopy(lang).data.stockOtherEu);
    expect(strip(html)).toContain(vatCopy(lang).notes.stock_in_other_state_threshold_nuance);
    const none = computeVat({ today: "2026-12-06", establishmentCountry: "DE", ossSales: [sale(2026, 1, "FR", 100_000)], registrations: [], stockMarkets: ["PL"], oss: "auto" });
    expect(none.stockOtherEu).toBe(false);
    expect(render(createElement(VatDataNotes, { data: none, lang, canManage: true }))).not.toContain("vat-note-stock-other-eu");
  });

  it("umbral con stock en otro país: una línea explica por qué la cifra puede ser menor que la del contador de Ventas; sin stock no sale", () => {
    const withStock = render(createElement(VatThreshold, { estimate: core.estimate, view: buildVatYearView(core.estimate, 2026, lang), lang, stockCountries: core.stockCountries }));
    expect(withStock).toContain('data-testid="vat-threshold-stock"');
    expect(strip(withStock)).toContain(vatCopy(lang).threshold.stockDifference(lang === "en" ? "Poland" : "Polonia"));
    const without = render(createElement(VatThreshold, { estimate: es.estimate, view: esView, lang, stockCountries: es.stockCountries }));
    expect(without).not.toContain("vat-threshold-stock");
  });

  it("el texto de la revisión pendiente sigue al estado del módulo", () => {
    expect(vatCopy("en").help.adviser.text).toMatch(/pending review by a tax adviser/);
    expect(vatCopy("es").help.adviser.text).toMatch(/pendientes de revisión por un asesor fiscal/);
  });
});
