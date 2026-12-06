import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { APP_NAV } from "@/components/app/nav-config";
import { planLimitText } from "@/content/plan-limits";
import { eprCopy } from "@/content/platform/epr-copy";
import { getIntlPage } from "@/content/intl";
import { services } from "@/content/pages/services";
import { EPR_SERVICE_LINKS } from "@/lib/app/epr-input";
import { PLATFORM_LANGS } from "@/lib/platform-lang";
import { summariseEpr, type EprQuantityInput, type EprRegistrationInput } from "@/rules/epr-summary";

vi.mock("next/navigation", () => ({ usePathname: () => "/app/epr/", useRouter: () => ({ replace: () => {}, refresh: () => {}, push: () => {} }), useSearchParams: () => new URLSearchParams() }));

const { EprObligations, EprStats } = await import("@/components/app/epr/EprObligations");
const { EprSpain } = await import("@/components/app/epr/EprSpain");
const { EprUpsell } = await import("@/components/app/epr/EprUpsell");
const { EprHelp } = await import("@/components/app/epr/EprHelp");

const render = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
const E1 = "11111111-1111-4111-8111-111111111111";
const strip = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const reg = (country: string, stream: EprRegistrationInput["stream"], status: EprRegistrationInput["status"] = "granted", extra: Partial<EprRegistrationInput> = {}): EprRegistrationInput => ({ id: `r-${country}-${stream}`, country, kind: "epr", stream, status, ...extra });
const qty = (category: string, year: number, period: EprQuantityInput["period"], quantity: number): EprQuantityInput => ({ country: "ES", stream: "packaging", category, year, period, unit: "kg", quantity });
const summaryOf = (lang: "en" | "es") =>
  summariseEpr({
    registrations: [reg("ES", "packaging"), reg("DE", "weee", "in_progress")],
    quantities: [qty("paper", 2026, "Y", 1234.5), qty("glass", 2026, "Y", 10)],
    expectations: [
      { country: "ES", stream: "packaging", level: "identified" },
      { country: "FR", stream: "batteries", level: "possible" },
    ],
    today: "2026-12-06",
    lang,
  });

/** Misma forma en los dos idiomas y ninguna cadena vacía (las funciones se evalúan con datos de prueba). */
function shape(v: unknown, path = ""): string[] {
  if (typeof v === "string") return v.trim() === "" ? [`${path}:vacío`] : [`${path}:string`];
  if (typeof v === "function") return shape((v as (...a: unknown[]) => unknown)("x", "y", "z"), `${path}()`);
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => shape(x, path ? `${path}.${k}` : k));
  return [`${path}:tipo`];
}
const flat = (lang: "en" | "es") => JSON.stringify(eprCopy(lang), (_k, v) => (typeof v === "function" ? v("x", "y", "z") : v));

describe("catálogo de /app/epr/ (D-066)", () => {
  it("inglés y español tienen la misma forma, sin cadenas vacías, y los textos difieren", () => {
    const en = shape(eprCopy("en"));
    expect(en).toEqual(shape(eprCopy("es")));
    expect(en.filter((s) => s.endsWith(":vacío") || s.endsWith(":tipo"))).toEqual([]);
    expect(flat("en")).not.toBe(flat("es"));
    for (const l of PLATFORM_LANGS) expect(eprCopy(l)).toBeDefined();
  });

  it("no afirma que la empresa cumpla ni que ECC lo haya revisado, ni promete, ni lleva importes ni «Próximamente»", () => {
    const forbidden = /\b(compliant|complies|comply|in order|conforms?|certified|approved|guarantee[sd]?|coming soon|cumple|cumples|en regla|conforme|certificad[oa]s?|aprobad[oa]s?|garantiza|pr[oó]ximamente)\b|[€$£]|\d+\s?(eur|euros)\b/i;
    for (const lang of ["en", "es"] as const) {
      const text = JSON.stringify(eprCopy(lang), (_k, v) => (typeof v === "function" ? v("x", "y", "z") : v));
      expect(text, lang).not.toMatch(forbidden);
    }
    // Control positivo: la lista caza lo que debe cazar.
    expect("Your company complies with EPR").toMatch(forbidden);
    expect("La empresa cumple con la EPR").toMatch(forbidden);
  });

  it("dice lo que ECC no presta directamente (RAEE y pilas) y que esta página no presenta nada", () => {
    expect(eprCopy("en").help.other.text).toMatch(/do not offer authorised representation .* directly/);
    expect(eprCopy("es").help.other.text).toMatch(/No ofrecemos directamente/);
    expect(eprCopy("en").help.page.text).toMatch(/does not file anything/);
    expect(eprCopy("es").help.page.text).toMatch(/No presenta nada/);
    expect(eprCopy("en").help.packaging.text).toMatch(/after checking .* written mandate/);
  });
});

describe("EprObligations y EprStats", () => {
  it.each(["en", "es"] as const)("una tarjeta por fila del resumen, con registro, cantidades y periodos que faltan (%s)", (lang) => {
    const summary = summaryOf(lang);
    const html = render(createElement(EprObligations, { summary, profileComplete: true, lang, canManage: true, chosen: {} }));
    expect(html.match(/data-testid="epr-row"/g)).toHaveLength(summary.rows.length);
    const text = strip(html);
    const es = summary.rows.find((r) => r.country === "ES")!;
    expect(text).toContain(es.registration.label);
    expect(text).toContain(lang === "en" ? "1,244.5 kg" : "1.244,5 kg");
    // La frecuencia supuesta se dice como supuesta y hay formulario para elegir otra; el resto de filas sin registro ni cantidades no lo lleva.
    expect(html).toContain('data-testid="epr-periodicity-form"');
    expect(html).toContain('name="per"');
    // El selector es un combobox: sus opciones solo existen con el menú abierto (lo cubre el E2E); aquí, el valor que viaja.
    expect(html).toContain('role="combobox"');
    expect(html).toMatch(/<input type="hidden" name="per" value=""\/?>/);
    expect(html).not.toContain('value="FR-batteries');
    expect(text).toContain(lang === "en" ? "assumed" : "supuesta");
    // Los pasos genéricos del resumen salen tal cual, sin importes.
    for (const s of summary.rows.flatMap((r) => r.steps)) expect(text).toContain(s.text.slice(0, 40));
    expect(text).not.toMatch(/[€$£]/);
  });

  it("sin perfil completo avisa y, solo a owner y admin, ofrece completarlo", () => {
    const summary = summariseEpr({ registrations: [], quantities: [], today: "2026-12-06", lang: "en" });
    const manage = render(createElement(EprObligations, { summary, profileComplete: false, lang: "en", canManage: true, chosen: {} }));
    const read = render(createElement(EprObligations, { summary, profileComplete: false, lang: "en", canManage: false, chosen: {} }));
    expect(manage).toContain('data-testid="epr-no-profile"');
    expect(manage).toMatch(/href="\/app\/ajustes\/empresa\/?#perfil"/);
    expect(read).toContain('data-testid="epr-no-profile"');
    expect(read).not.toContain("/app/ajustes/empresa/");
    expect(strip(manage)).toContain(eprCopy("en").obligations.none);
  });

  it("la frecuencia elegida en la dirección queda seleccionada y los periodos se calculan con ella", () => {
    const summary = summariseEpr({ registrations: [reg("ES", "packaging")], quantities: [], periodicity: { "ES|packaging": "quarterly" }, today: "2026-12-06", lang: "en" });
    const html = render(createElement(EprObligations, { summary, profileComplete: true, lang: "en", canManage: true, chosen: { "ES|packaging": "quarterly" } }));
    expect(html).toMatch(/<input type="hidden" name="per" value="ES-packaging-quarterly"\/?>/);
    expect(html).toContain('role="combobox"');
    expect(html).not.toContain("<select");
    expect(html).toContain("2025 Q1");
  });

  it("las cifras de arriba cuentan países y flujos, registros concedidos y periodos sin cifras", () => {
    const summary = summaryOf("en");
    const html = render(createElement(EprStats, { summary, lang: "en" }));
    const text = strip(html);
    expect(text).toContain("Countries and streams");
    expect(text).toContain(`As you entered them: 1 of ${summary.rows.length}`);
    expect(html).toContain("<dl");
  });
});

describe("EprSpain", () => {
  const quantities = [
    { id: "a1", entity_id: E1, country: "ES", stream: "packaging", category: "paper", year: 2026, period: "Y", unit: "kg", quantity: 1234.5 },
    { id: "a2", entity_id: E1, country: "ES", stream: "packaging", category: "glass", year: 2025, period: "Q1", unit: "kg", quantity: 10 },
  ] as const;
  const props = { lang: "en" as const, entityId: E1, today: "2026-12-06", quantities };

  it("owner y admin: formulario con año, periodo y los seis materiales en kilos, y «Quitar» por fila", () => {
    const html = render(createElement(EprSpain, { ...props, canManage: true }));
    expect(html).toContain('data-testid="epr-materials-form"');
    for (const m of Object.values(eprCopy("en").spain.materials)) expect(html).toContain(`${m} (kg)`);
    expect(html.match(/inputMode="decimal"/g)).toHaveLength(6);
    expect(html).toContain("2026 Full year");
    expect(html).toContain("2025 Q1");
    expect(html.match(/>Remove</g)?.length).toBeGreaterThanOrEqual(2);
    expect(html).toContain("1,234.5");
  });

  it("los demás roles leen la lista pero no ven formulario ni «Quitar»", () => {
    const html = render(createElement(EprSpain, { ...props, canManage: false }));
    expect(html).not.toContain('data-testid="epr-materials-form"');
    expect(html).toContain('data-testid="epr-viewer-note"');
    expect(html).not.toContain(">Remove<");
    expect(html).toContain("1,234.5");
  });

  it("sin cantidades, estado vacío con la pista del formulario solo para quien escribe", () => {
    const manage = render(createElement(EprSpain, { ...props, quantities: [], canManage: true }));
    const read = render(createElement(EprSpain, { ...props, quantities: [], canManage: false }));
    expect(strip(manage)).toContain(eprCopy("en").quantities.empty);
    expect(strip(manage)).toContain(eprCopy("en").quantities.emptyText);
    expect(strip(read)).not.toContain(eprCopy("en").quantities.emptyText);
  });

  it("solo pinta como material los códigos conocidos: una categoría libre de otra fuente no entra en la lista de España", () => {
    const html = render(createElement(EprSpain, { ...props, quantities: [{ ...quantities[0], id: "z", category: "unknown-thing" }], canManage: true }));
    expect(html).not.toContain("unknown-thing");
  });
});

describe("EprUpsell", () => {
  it.each(PLATFORM_LANGS)("enseña el texto del plan que devuelve la base de datos y enlaza a los planes de su idioma (%s)", (lang) => {
    const html = render(createElement(EprUpsell, { lang }));
    expect(html).toContain('data-testid="epr-upsell"');
    expect(strip(html)).toContain(planLimitText("epr", lang));
    expect(html).toContain(lang === "en" ? 'href="/en/plans/"' : 'href="/planes/"');
    expect(html).toMatch(/href="\/app\/paises\/?"/);
    // La oferta no lleva datos de EPR ni formularios.
    expect(html).not.toContain("<form");
    expect(html).not.toContain('data-testid="epr-row"');
  });
});

describe("EprHelp y navegación", () => {
  it("los enlaces a los servicios existen en el catálogo del sitio, en cada idioma", () => {
    const es = EPR_SERVICE_LINKS.es;
    expect(services.some((s) => es.packaging === `/servicios/${s.slug}/`)).toBe(true);
    expect(services.some((s) => es.representative === `/servicios/${s.slug}/`)).toBe(true);
    for (const href of Object.values(EPR_SERVICE_LINKS.en)) {
      const slug = href.replace(/^\/en\//, "").replace(/\/$/, "");
      expect(getIntlPage("en", slug), href).toBeDefined();
    }
    const html = render(createElement(EprHelp, { lang: "en" }));
    for (const href of Object.values(EPR_SERVICE_LINKS.en)) expect(html).toContain(`href="${href}"`);
  });

  it("la pestaña EPR está en el menú, en «Cumplimiento», con texto en los dos idiomas", () => {
    const n = APP_NAV.find((x) => x.id === "epr");
    expect(n).toMatchObject({ href: "/app/epr/", group: "cumplimiento" });
    expect(n!.label.en.trim()).not.toBe("");
    expect(n!.label.es.trim()).not.toBe("");
  });
});

describe("textos revisados tras la auditoría (B2, B3, I7, I8) y rejillas (M1, M2, L4)", () => {
  const flat = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(flat) : []);

  it("B2: RAEE y pilas no prometen un colaborador que no hay registrado", () => {
    for (const lang of PLATFORM_LANGS) {
      const t = eprCopy(lang).help.other.text;
      expect(t, lang).not.toMatch(/collaborator|colaborador/i);
      expect(t, lang).toMatch(lang === "en" ? /Tell us your case and we will say whether we can help you and how/ : /Cuéntanos tu caso y te diremos si podemos ayudarte y cómo/);
    }
  });

  it("B3: el texto de la frecuencia no dice que no se conozca la de RAEE en España (trimestral, art. 8 RD 110/2015)", () => {
    for (const lang of PLATFORM_LANGS) {
      const t = eprCopy(lang).obligations.periodicity.hint;
      expect(t, lang).not.toMatch(/does not know|no conoce/i);
      expect(t, lang).toMatch(lang === "en" ? /Spain.*WEEE.*quarterly.*110\/2015/ : /España.*RAEE.*trimestre.*110\/2015/);
    }
  });

  it("I8: la oferta no repite el texto del plan ni dice que Control añade los números de registro; la etiqueta del nivel no repite su valor", () => {
    for (const lang of PLATFORM_LANGS) {
      const up = eprCopy(lang).upsell;
      const html = strip(render(createElement(EprUpsell, { lang })));
      const limit = planLimitText("epr", lang);
      expect(html.split(limit).length - 1, lang).toBe(1);
      expect(up.title.toLowerCase(), lang).not.toContain("control plan");
      expect(up.title.toLowerCase(), lang).not.toContain("plan control");
      expect(up.text, lang).not.toMatch(/adds[^.]*registration numbers|añade[^.]*números de registro/i);
      expect(eprCopy(lang).obligations.basedOn.toLowerCase(), lang).not.toMatch(/according to your data|según tus datos/);
    }
  });

  it("I7: no quedan textos sin uso (cada hoja del catálogo se lee en algún componente o acción)", () => {
    for (const lang of PLATFORM_LANGS) {
      const c = eprCopy(lang);
      expect(c.page).not.toHaveProperty("saved");
      expect(c.page).not.toHaveProperty("removed");
      expect(c.errors).not.toHaveProperty("unit");
      expect(flat(c).length).toBeGreaterThan(40);
    }
  });

  it("M1: las tres cifras caben en una fila desde `sm` (sin la tercera sola a 768 px)", () => {
    const html = render(createElement(EprStats, { summary: summaryOf("en"), lang: "en" }));
    expect(html).toMatch(/class="[^"]*\bsm:grid-cols-3\b/);
    expect(html).not.toMatch(/sm:grid-cols-2/);
  });

  it("M2: las tarjetas por país y flujo van una por fila a todos los anchos (sin vacío al pie de la más corta)", () => {
    const html = render(createElement(EprObligations, { summary: summaryOf("en"), profileComplete: true, lang: "en", canManage: true, chosen: {} }));
    expect(html).toMatch(/<ul class="grid gap-4"/);
    expect(html).not.toMatch(/col-span-2/);
  });

  it("L4: la ayuda se reparte en tres columnas solo desde `xl` (a 1024 px saldrían columnas de 195 px)", () => {
    const html = render(createElement(EprHelp, { lang: "en" }));
    expect(html).toMatch(/<ul class="[^"]*\bxl:grid-cols-3\b/);
    expect(html).not.toMatch(/\b(?:md|lg):grid-cols-3\b/);
  });

  it("L2: una columna con su propia alineación vertical no recibe además `align-top`", async () => {
    const { DataTable } = await import("@/components/app/ui/data-table");
    const html = render(createElement(DataTable as never, { caption: "t", rows: [{ id: "1" }], rowKey: (r: { id: string }) => r.id, columns: [{ key: "a", header: "A", className: "align-middle", cell: () => "x" }, { key: "b", header: "B", cell: () => "y" }] } as never));
    expect(html).toMatch(/<td class="[^"]*\balign-middle\b/);
    expect(html).not.toMatch(/<td class="(?=[^"]*\balign-middle\b)(?=[^"]*\balign-top\b)/);
    expect(html).toMatch(/<td class="[^"]*\balign-top\b/);
  });
});
