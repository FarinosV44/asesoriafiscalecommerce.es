import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { homeCopy } from "@/content/platform/home-copy";
import { registrationsCopy } from "@/content/platform/registrations-copy";
import { REGISTRATION_FIELDS } from "@/lib/app/registration-input";
import { EU27 } from "@/rules/countries";
import { RULES_VERSION } from "@/rules/engine";
import { CALENDAR_VERSION } from "@/rules/calendar";
import { STATUS_VERSION, versions } from "@/rules/status";

vi.mock("next/navigation", () => ({ usePathname: () => "/app/", useRouter: () => ({ replace: () => {}, refresh: () => {}, push: () => {} }), useSearchParams: () => new URLSearchParams() }));

const { EstimateNote } = await import("@/components/app/EstimateNote");
const { CountryStatusCard } = await import("@/components/app/CountryStatusCard");
const { ThresholdCard } = await import("@/components/app/ThresholdCard");
const { UpcomingCard } = await import("@/components/app/UpcomingCard");
const { ObligationsCard } = await import("@/components/app/ObligationsCard");
const { RegistrationsTable } = await import("@/components/app/RegistrationsTable");
const { buildStatusView } = await import("@/server/app/status-core");
const { profileOf } = await import("./status-fixtures");

const render = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

function shape(v: unknown): unknown {
  if (typeof v === "function") return "fn";
  if (typeof v === "string") return "str";
  return Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, shape(x)]));
}
function strings(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (typeof v === "function") return [(v as (...a: unknown[]) => string)("Acme", 2), (v as (...a: unknown[]) => string)("Acme", 1), (v as (...a: unknown[]) => string)("Acme", 0)].filter((x) => typeof x === "string");
  return Object.values(v as object).flatMap(strings);
}

describe("textos de D5 (Inicio y Países y registros)", () => {
  for (const [name, get] of [
    ["home-copy", homeCopy],
    ["registrations-copy", registrationsCopy],
  ] as const) {
    it(`${name}: inglés y español tienen las mismas claves y ningún texto vacío`, () => {
      expect(shape(get("es"))).toEqual(shape(get("en")));
      for (const t of [...strings(get("en")), ...strings(get("es"))]) expect(t.trim().length).toBeGreaterThan(0);
    });
    it(`${name}: sin «próximamente», sin guiones largos ni muletillas, y sin la marca de revisión jurídica (D-005)`, () => {
      for (const t of [...strings(get("en")), ...strings(get("es"))]) {
        expect(t).not.toMatch(/pr[oó]ximamente|coming soon|muy pronto|soon available/i);
        expect(t).not.toMatch(/—/);
        expect(t).not.toMatch(/\b(delve|seamless|leverage|robust)\b/i);
        expect(t).not.toMatch(/pending (legal )?review|pendiente de revisi[oó]n|approved|aprobad/i);
      }
    });
    it(`${name}: nunca afirma que todo está «en orden» (la aplicación no sabe lo que no ha comprobado: dice qué no hay pendiente según los datos)`, () => {
      for (const t of [...strings(get("en")), ...strings(get("es"))]) expect(t).not.toMatch(/in order|en orden|all good|todo correcto|everything we can check/i);
    });
    it(`${name}: los dos idiomas no repiten el mismo texto (salvo cognados cortos)`, () => {
      const en = strings(get("en"));
      const es = strings(get("es"));
      expect(en.filter((t, i) => t === es[i] && t.length > 4 && !/^\d+: Acme$/.test(t))).toEqual([]);
    });
  }

  it("cada código de error del formulario tiene mensaje en los dos idiomas y el formulario cubre todos los campos", () => {
    for (const lang of ["en", "es"] as const) {
      const errors = registrationsCopy(lang).errors;
      for (const code of Object.keys(errors)) expect((errors as Record<string, string>)[code]!.length).toBeGreaterThan(5);
    }
    expect(REGISTRATION_FIELDS).toHaveLength(15);
  });
});

describe("EstimateNote", () => {
  const v = versions();
  it("dice que es una estimación, no una declaración ni asesoramiento, y lleva las versiones del criterio (inglés)", () => {
    const html = render(createElement(EstimateNote, { lang: "en", versions: v }));
    expect(html).toContain('data-testid="estimate-note"');
    expect(html).toMatch(/Estimate, not a tax return/);
    expect(html).toMatch(/not a tax return/);
    expect(html).toMatch(/not tax or legal advice/);
    expect(html).toContain(`Rules ${RULES_VERSION}`);
    expect(html).toContain(`Status ${STATUS_VERSION}`);
    expect(html).toContain(`Calendar ${CALENDAR_VERSION}`);
  });
  it("lo mismo en español, con el texto del criterio que se pida y sin marca de revisión", () => {
    const html = render(createElement(EstimateNote, { lang: "es", versions: v, kinds: ["calendar", "calendarScope"] }));
    expect(html).toMatch(/Estimación, no una declaración/);
    expect(html).toMatch(/Último día orientativo/);
    expect(html).toMatch(/Solo calculamos los plazos de los modelos españoles/);
    expect(html).toMatch(/No es asesoramiento fiscal ni jurídico/);
    expect(html).toContain(`Reglas ${RULES_VERSION}`);
    expect(html).not.toMatch(/pendiente de revisi|approved|aprobad/i);
  });
  it("las versiones opcionales del criterio (tipos de IVA) se muestran cuando existen", () => {
    const html = render(createElement(EstimateNote, { lang: "en", versions: { ...v, vatRates: "2026.11-t1" } }));
    expect(html).toContain("VAT rates 2026.11-t1");
  });
  it("las pantallas que muestran una estimación la llevan: Inicio, Países y registros, detalle y las tarjetas de estado, plazos, umbral y obligaciones", () => {
    const src = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
    for (const p of ["src/components/app/ThresholdCard.tsx", "src/components/app/UpcomingCard.tsx", "src/components/app/ObligationsCard.tsx"]) expect(src(p), p).toContain("<EstimateNote");
    const home = src("src/app/(plataforma)/app/(shell)/page.tsx");
    expect(home).toContain("<EstimateNote");
    expect(home).toContain("<UpcomingCard");
    expect(home).toContain("<ThresholdCard");
    expect(src("src/app/(plataforma)/app/(shell)/paises/page.tsx")).toContain("<ObligationsCard");
    const detail = src("src/app/(plataforma)/app/(shell)/paises/[pais]/page.tsx");
    expect(detail).toContain("<EstimateNote");
    // Ninguno de los componentes de estimación se pinta sin la nota: no existe una variante «sin nota».
    expect(src("src/components/app/EstimateNote.tsx")).not.toMatch(/hide|silent|compact/i);
  });
});

describe("tarjetas de la pantalla", () => {
  const view = buildStatusView({
    entity: { country: "DE", vatNumber: null, createdAt: "2026-01-01T00:00:00Z" },
    detail: { complianceProfile: profileOf({ markets: ["DE", "FR"], stockMarkets: ["DE"], crossBorderB2C: "gt10k" }), intraEuOperations: null, intrastatObliged: null },
    registrations: [],
    sales: [{ year: 2026, month: 4, destination_country: "FR", net_amount_cents: 912_345, source: "manual" }],
    today: "2026-12-05",
    lang: "en",
  });

  it("la tarjeta de país lleva el nombre, la píldora con texto, el enlace al detalle y se estira a la altura de la rejilla", () => {
    const s = view.statuses.find((x) => x.country === "FR")!;
    const html = render(createElement(CountryStatusCard, { status: s, lang: "en" }));
    expect(html).toContain("France");
    expect(html).toMatch(/Action needed|Review|Nothing pending|Nothing to track/);
    expect(html).toMatch(/href="\/app\/paises\/FR\/?"/);
    expect(html).toContain("View France");
    expect(html).toContain("h-full");
    expect(html).toContain("mt-4 pt-1");
  });

  it("el umbral enseña la cifra exacta (sin redondear), el porcentaje con texto, un medidor accesible y la nota con versiones", () => {
    const html = render(createElement(ThresholdCard, { threshold: view.threshold, lang: "en" }));
    expect(html).toContain("€9,123.45");
    expect(html).toContain("€10,000.00");
    expect(html).toContain('role="meter"');
    expect(html).toContain('data-testid="threshold-state"');
    expect(html).toContain('aria-valuenow="91"');
    expect(html).toMatch(/91% of the threshold/);
    expect(html).toContain("Close to the threshold");
    expect(html).toContain('data-testid="estimate-note"');
    // La pantalla de ventas (D7) existe: Inicio enlaza a ella, y la propia pantalla de ventas lo omite (showSalesLink={false}).
    expect(html).toMatch(/href="\/app\/ventas\/?"/);
    expect(render(createElement(ThresholdCard, { threshold: view.threshold, lang: "en", showSalesLink: false }))).not.toContain("/app/ventas");
    const es = render(createElement(ThresholdCard, { threshold: { ...view.threshold, lang: "es" }, lang: "es" }));
    expect(es).toContain("9.123,45");
    expect(es).toContain("91 % del umbral");
  });

  it("sin ventas registradas (ni este año ni el anterior) el umbral es un estado neutro: sin píldora, sin cifra, sin medidor ni mensaje de «por debajo»; la nota se mantiene", () => {
    const none = buildStatusView({ entity: { country: "DE", vatNumber: null, createdAt: "" }, detail: { complianceProfile: {}, intraEuOperations: null, intrastatObliged: null }, registrations: [], sales: [], today: "2026-12-05", lang: "en" });
    for (const lang of ["en", "es"] as const) {
      // El caso real de Inicio (con el enlace a Ventas, que lleva un botón): la píldora de estado se identifica por su testid.
      const html = render(createElement(ThresholdCard, { threshold: { ...none.threshold, lang }, lang }));
      expect(html).toMatch(/href="\/app\/ventas\/?"/);
      expect(html).not.toContain('data-testid="threshold-state"');
      expect(html).toContain('data-testid="threshold-no-data"');
      expect(html).toContain(lang === "en" ? "No sales data yet" : "Aún no hay datos de ventas");
      expect(html).not.toContain("threshold-message");
      expect(html).not.toContain("threshold-amount");
      expect(html).not.toContain('role="meter"');
      expect(html).not.toMatch(/Below the|Por debajo del umbral|0% of|0 % del/);
      expect(html).toContain('data-testid="estimate-note"');
    }
  });

  it("una empresa de fuera de la UE ve que el umbral no aplica y no hay medidor", () => {
    const kr = buildStatusView({ entity: { country: "KR", vatNumber: null, createdAt: "" }, detail: { complianceProfile: {}, intraEuOperations: null, intrastatObliged: null }, registrations: [], today: "2026-12-05", lang: "en" });
    const html = render(createElement(ThresholdCard, { threshold: kr.threshold, lang: "en" }));
    expect(html).toContain("Not applicable");
    expect(html).not.toContain('role="meter"');
  });

  it("plazos: vacío honesto con su nota; con datos, fecha, días y país", () => {
    const empty = render(createElement(UpcomingCard, { upcoming: [], lang: "en", versions: view.versions, hasRegistrations: false }));
    expect(empty).toContain("Nothing falls due in the next 45 days");
    expect(empty).toMatch(/href="\/app\/paises\/?"/);
    expect(empty).toContain('data-testid="estimate-note"');
    const full = render(
      createElement(UpcomingCard, {
        upcoming: [{ id: "oss-2026-4", source: "calendar", date: "2027-01-31", title: "One-Stop Shop", model: "369", period: "Q4 2026", country: "ES", daysLeft: 12, soon: true }],
        lang: "en",
        versions: view.versions,
        hasRegistrations: true,
      }),
    );
    expect(full).toContain("369 · One-Stop Shop");
    expect(full).toContain("31 Jan 2027");
    expect(full).toContain("In 12 days");
    expect(full).toContain("Due soon");
    expect(full).toContain("Spain");
  });

  it("obligaciones: el botón «Añadir» solo para quien escribe y solo si falta el registro; con prerrelleno en la dirección", () => {
    const withEdit = render(createElement(ObligationsCard, { statuses: view.statuses, today: view.today, versions: view.versions, lang: "en", profileComplete: true, canEdit: true, canManage: true }));
    expect(withEdit).toMatch(/href="\/app\/paises\/?\?add=1&amp;kind=vat&amp;country=(DE|FR)#registro"/);
    const viewer = render(createElement(ObligationsCard, { statuses: view.statuses, today: view.today, versions: view.versions, lang: "en", profileComplete: true, canEdit: false, canManage: false }));
    expect(viewer).not.toContain("add=1");
    const noProfile = render(createElement(ObligationsCard, { statuses: [], today: view.today, versions: view.versions, lang: "es", profileComplete: false, canEdit: true, canManage: true }));
    expect(noProfile).toContain("Completa el perfil de la empresa");
    expect(noProfile).toMatch(/href="\/app\/ajustes\/empresa\/?#perfil"/);
  });
});

describe("tarjeta de país en verde", () => {
  it("el cuerpo sin motivos no repite el texto de la píldora (la píldora dice «sin pendientes»; el cuerpo, que no hay nada que revisar)", () => {
    for (const lang of ["en", "es"] as const) {
      const c = homeCopy(lang).countries;
      expect(c.noReasons.green).not.toBe(c.light.green);
      expect(c.noReasons.green.replace(/[.\s]/g, "").toLowerCase()).not.toContain(c.light.green.replace(/[.\s]/g, "").toLowerCase());
    }
    expect(homeCopy("en").countries.noReasons.green).toBe("Nothing to review for this country right now.");
    expect(homeCopy("es").countries.noReasons.green).toBe("Nada que revisar en este país por ahora.");
  });
});

describe("tabla de registros", () => {
  const row = (over: Record<string, unknown>) => ({ id: "11111111-1111-4111-8111-111111111111", country: "FR", kind: "vat", stream: null, identifier: "FR1", status: "granted", notRequiredReason: null, requestedOn: null, grantedOn: null, validUntil: null, deregisteredOn: null, managedBy: "client", managedByName: null, representative: "none", representativeName: null, notes: null, editable: true, expired: false, ...over }) as unknown as Parameters<typeof RegistrationsTable>[0]["rows"][number];
  const html = (rows: Array<ReturnType<typeof row>>, canEdit = true) => render(createElement(RegistrationsTable, { rows, lang: "en", entityId: "e", canEdit, empty: createElement("p", null, "vacío") }));
  it("sin región con desplazamiento vertical y con tarjetas por debajo de 1536 px", () => {
    const out = html([row({})]);
    expect(out).toContain("max-h-none");
    expect(out).not.toContain("max-h-[min(72vh");
    expect(out).toContain("hidden 2xl:block");
    expect(out).toContain("2xl:hidden");
  });
  it("las filas de ECC llevan una etiqueta corta en acciones y la explicación bajo quien las gestiona; sin acciones de edición", () => {
    const out = html([row({ id: "22222222-2222-4222-8222-222222222222", managedBy: "ecc", representative: "ecc", editable: false })]);
    expect(out).toContain('data-testid="locked-row"');
    expect(out).toContain("Handled by ECC");
    expect(out).toContain("You can see this registration but not change it");
    expect(out).not.toContain("?edit=");
    expect(out).not.toContain("Delete");
  });
  it("un viewer no ve la columna de acciones, pero la fila de ECC sigue explicada", () => {
    const out = html([row({ managedBy: "ecc", representative: "ecc", editable: false })], false);
    expect(out).not.toContain("Actions");
    expect(out).not.toContain('data-testid="locked-row"');
    expect(out).toContain("You can see this registration but not change it");
  });
});

describe("catálogo de países del formulario", () => {
  it("todos los países de la UE están entre los que se pueden elegir", async () => {
    const { REGISTRATION_COUNTRIES } = await import("@/lib/app/registration-input");
    for (const c of EU27) expect(REGISTRATION_COUNTRIES).toContain(c.code);
  });
});
