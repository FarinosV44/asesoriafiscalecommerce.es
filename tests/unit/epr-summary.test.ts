import { describe, expect, it } from "vitest";
import {
  EPR_PERIODS,
  EPR_SUMMARY_REVIEW_STATUS,
  EPR_SUMMARY_VERSION,
  eprSummaryTexts,
  periodLabel,
  periodMonths,
  summariseEpr,
  type EprQuantityInput,
  type EprRegistrationInput,
  type EprSummaryInput,
} from "@/rules/epr-summary";
import { langs } from "@/rules/i18n/core";

const reg = (o: Partial<EprRegistrationInput> & Pick<EprRegistrationInput, "country" | "stream">): EprRegistrationInput => ({
  id: `r-${o.country}-${o.stream}`,
  kind: "epr",
  status: "granted",
  valid_until: null,
  ...o,
});
const qty = (o: Partial<EprQuantityInput> & Pick<EprQuantityInput, "country" | "stream" | "period">): EprQuantityInput => ({
  category: "paper",
  year: 2026,
  unit: "kg",
  quantity: 10,
  ...o,
});
const run = (o: Partial<EprSummaryInput> = {}) => summariseEpr({ registrations: [], quantities: [], today: "2026-12-05", lang: "en", ...o });
const row = (s: ReturnType<typeof run>, country: string, stream: string) => s.rows.find((r) => r.country === country && r.stream === stream)!;

describe("epr-summary: versión y estado de revisión", () => {
  it("lleva versión y revisión pendiente", () => {
    expect(EPR_SUMMARY_VERSION).toMatch(/^\d{4}\.\d{2}-e\d+$/);
    expect(EPR_SUMMARY_REVIEW_STATUS).toBe("pending");
    const s = run();
    expect(s.version).toBe(EPR_SUMMARY_VERSION);
    expect(s.reviewStatus).toBe("pending");
    expect(s.rows).toEqual([]);
  });
});

describe("epr-summary: registro presente o ausente", () => {
  it("cantidades sin registro: registro ausente, aviso y paso «registrar»", () => {
    const s = run({ quantities: [qty({ country: "ES", stream: "packaging", period: "Y" })] });
    const r = row(s, "ES", "packaging");
    expect(r.registration.state).toBe("missing");
    expect(r.warnings.map((w) => w.code)).toContain("quantities_without_registration");
    expect(r.steps.map((x) => x.code)).toContain("register");
  });

  it("un requisito de status.ts sin registro ni cantidades sale como «falta el registro» y sin periodos que reclamar", () => {
    const s = run({ expectations: [{ country: "DE", stream: "packaging" }] });
    const r = row(s, "DE", "packaging");
    expect(r.expected).toBe(true);
    expect(r.registration.state).toBe("missing");
    expect(r.periods).toEqual([]);
    expect(r.steps.map((x) => x.code)).toEqual(["register"]);
  });

  it("un requisito «cualquier Estado miembro» solo sale si ningún registro del flujo cubre la UE", () => {
    const sin = run({ expectations: [{ country: "EU", stream: "weee" }] });
    expect(row(sin, "EU", "weee").registration.state).toBe("missing");
    const con = run({ registrations: [reg({ country: "FR", stream: "weee" })], expectations: [{ country: "EU", stream: "weee" }] });
    expect(con.rows.map((r) => r.country)).toEqual(["FR"]);
    // Un registro dado de baja no cubre.
    const baja = run({ registrations: [reg({ country: "FR", stream: "weee", status: "deregistered" })], expectations: [{ country: "OTHER_EU", stream: "weee" }] });
    expect(baja.rows.map((r) => r.country).sort()).toEqual(["FR", "OTHER_EU"]);
  });

  it("estados del registro y pasos asociados", () => {
    const cases: [Partial<EprRegistrationInput>, string, string[]][] = [
      [{ status: "planned" }, "planned", ["registration_planned"]],
      [{ status: "requested" }, "in_progress", ["registration_in_progress", "check_deadlines"]],
      [{ status: "in_progress" }, "in_progress", ["registration_in_progress", "check_deadlines"]],
      [{ status: "granted" }, "granted", ["check_deadlines"]],
      [{ status: "granted", valid_until: "2026-12-04" }, "expired", ["registration_expired", "check_deadlines"]],
      [{ status: "granted", valid_until: "2026-12-05" }, "granted", ["check_deadlines"]],
      [{ status: "suspended" }, "suspended", ["registration_suspended", "check_deadlines"]],
      [{ status: "deregistered" }, "deregistered", ["registration_deregistered"]],
      [{ status: "not_required" }, "not_required", []],
    ];
    for (const [o, state, steps] of cases) {
      const r = row(run({ registrations: [reg({ country: "ES", stream: "packaging", ...o })], years: [2026] }), "ES", "packaging");
      expect(r.registration.state, JSON.stringify(o)).toBe(state);
      // Los pasos de periodos faltantes se miran aparte: aquí solo los del registro.
      expect(r.steps.map((x) => x.code).filter((c) => c !== "record_quantities"), JSON.stringify(o)).toEqual(steps);
    }
  });

  it("solo cuentan los registros epr con flujo; otros tipos se ignoran", () => {
    const s = run({
      registrations: [
        { id: "v", country: "ES", kind: "vat", stream: null, status: "granted" },
        { id: "g", country: "ES", kind: "gpsr_rp", stream: null, status: "granted" },
        { id: "bad", country: "ES", kind: "epr", stream: null, status: "granted" },
      ],
    });
    expect(s.rows).toEqual([]);
  });

  it("el identificador del registro y su validez salen en la fila", () => {
    const r = row(run({ registrations: [reg({ id: "abc", country: "FR", stream: "textiles", valid_until: "2027-01-31" })] }), "FR", "textiles");
    expect(r.registration).toMatchObject({ registrationId: "abc", validUntil: "2027-01-31", state: "granted" });
  });
});

describe("epr-summary: periodos con cantidades que faltan", () => {
  const registered = [reg({ country: "ES", stream: "packaging" })];

  it("sin cantidades y sin datos para deducirla, se supone anual: el año anterior falta; el actual sigue abierto", () => {
    const r = row(run({ registrations: registered }), "ES", "packaging");
    expect(r.periodicity).toBe("annual");
    expect(r.periodicityAssumed).toBe(true);
    expect(r.periods.map((p) => [p.label, p.state])).toEqual([["2025", "missing"], ["2026", "open"]]);
    expect(r.missingPeriods).toEqual(["2025"]);
    expect(r.steps.find((s) => s.code === "record_quantities")!.text).toContain("2025");
  });

  it("el día después del fin del periodo ya cuenta como cerrado; el último día, no", () => {
    const base = { registrations: registered, years: [2026] };
    expect(row(run({ ...base, today: "2026-12-31" }), "ES", "packaging").periods[0].state).toBe("open");
    expect(row(run({ ...base, today: "2027-01-01" }), "ES", "packaging").periods[0].state).toBe("missing");
  });

  it("deduce la periodicidad de las cantidades: trimestral, y faltan los trimestres cerrados sin datos", () => {
    const r = row(
      run({ registrations: registered, years: [2026], today: "2026-10-15", quantities: [qty({ country: "ES", stream: "packaging", period: "Q1" }), qty({ country: "ES", stream: "packaging", period: "Q3" })] }),
      "ES",
      "packaging",
    );
    expect(r.periodicity).toBe("quarterly");
    expect(r.periodicityAssumed).toBe(false);
    expect(r.periods.map((p) => [p.label, p.state])).toEqual([["2026 Q1", "recorded"], ["2026 Q2", "missing"], ["2026 Q3", "recorded"], ["2026 Q4", "open"]]);
    expect(r.missingPeriods).toEqual(["2026 Q2"]);
  });

  it("la periodicidad indicada manda sobre la deducida", () => {
    const r = row(
      run({ registrations: registered, years: [2026], today: "2026-12-05", periodicity: { "ES|packaging": "monthly" }, quantities: [qty({ country: "ES", stream: "packaging", period: "Y" })] }),
      "ES",
      "packaging",
    );
    expect(r.periodicity).toBe("monthly");
    expect(r.periodicityAssumed).toBe(false);
    // El año completo cubre los doce meses.
    expect(r.periods.every((p) => p.state === "recorded")).toBe(true);
  });

  it("un trimestre con solo un mes anotado, cerrado, sale como parcial y pide completar; abierto, sigue abierto", () => {
    const q = [qty({ country: "ES", stream: "packaging", period: "M01" })];
    const cerrado = row(run({ registrations: registered, years: [2026], periodicity: { "ES|packaging": "quarterly" }, quantities: q }), "ES", "packaging");
    expect(cerrado.periods[0]).toMatchObject({ label: "2026 Q1", state: "partial" });
    expect(cerrado.steps.map((s) => s.code)).toContain("complete_quantities");
    const abierto = row(run({ registrations: registered, years: [2026], today: "2026-02-10", periodicity: { "ES|packaging": "quarterly" }, quantities: q }), "ES", "packaging");
    expect(abierto.periods[0].state).toBe("open");
    expect(abierto.missingPeriods).toEqual([]);
  });

  it("un cero explícito cuenta como cantidad anotada", () => {
    const r = row(run({ registrations: registered, years: [2025], quantities: [qty({ country: "ES", stream: "packaging", period: "Y", year: 2025, quantity: 0 })] }), "ES", "packaging");
    expect(r.periods[0].state).toBe("recorded");
    expect(r.missingPeriods).toEqual([]);
  });

  it("cualquier categoría cubre el periodo del flujo", () => {
    const r = row(
      run({ registrations: registered, years: [2025], quantities: [qty({ country: "ES", stream: "packaging", period: "Y", year: 2025, category: "glass" })] }),
      "ES",
      "packaging",
    );
    expect(r.missingPeriods).toEqual([]);
  });

  it("registro dado de baja o no necesario: ningún periodo que reclamar", () => {
    for (const status of ["deregistered", "not_required"] as const) {
      const r = row(run({ registrations: [reg({ country: "ES", stream: "packaging", status })] }), "ES", "packaging");
      expect(r.periods, status).toEqual([]);
      expect(r.missingPeriods, status).toEqual([]);
    }
  });

  it("los años a revisar son configurables y se validan", () => {
    const r = row(run({ registrations: registered, years: [2024, 2023, 2024] }), "ES", "packaging");
    expect(r.periods.map((p) => p.label)).toEqual(["2023", "2024"]);
    expect(() => run({ years: [1999] })).toThrow(RangeError);
    expect(() => run({ years: [2026.5] })).toThrow(RangeError);
  });

  it("la fecha de hoy es obligatoria y válida", () => {
    for (const today of ["", "2026-13-01", "2026-02-30", "05/12/2026", undefined as unknown as string]) expect(() => run({ today })).toThrow(RangeError);
  });

  it("es determinista: la misma entrada, el mismo resultado, y no depende del reloj", () => {
    const input: EprSummaryInput = { registrations: registered, quantities: [qty({ country: "ES", stream: "packaging", period: "Q1" })], today: "2026-12-05" };
    expect(summariseEpr(input)).toEqual(summariseEpr(input));
    expect(summariseEpr({ ...input, today: "2030-01-01" }).today).toBe("2030-01-01");
  });
});

describe("epr-summary: totales, avisos y entradas no válidas", () => {
  const registered = [reg({ country: "ES", stream: "weee" })];

  it("suma por año y unidad sin errores de coma flotante", () => {
    const r = row(
      run({
        registrations: registered,
        years: [2026],
        quantities: [
          qty({ country: "ES", stream: "weee", period: "M01", category: "a", quantity: 0.1 }),
          qty({ country: "ES", stream: "weee", period: "M02", category: "a", quantity: 0.2 }),
          qty({ country: "ES", stream: "weee", period: "Y", category: "b", unit: "units", quantity: 7 }),
        ],
      }),
      "ES",
      "weee",
    );
    expect(r.totals).toEqual([{ year: 2026, unit: "kg", total: 0.3 }, { year: 2026, unit: "units", total: 7 }]);
    expect(r.warnings.map((w) => w.code)).toContain("mixed_units");
  });

  it("detecta periodos solapados aunque la base de datos ya los impide (p. ej. escritura del servidor)", () => {
    const r = row(run({ registrations: registered, quantities: [qty({ country: "ES", stream: "weee", period: "Y" }), qty({ country: "ES", stream: "weee", period: "Q1" })] }), "ES", "weee");
    expect(r.warnings.map((w) => w.code)).toContain("overlapping_periods");
    expect(r.steps.map((s) => s.code)).toContain("review_overlap");
    // Otra categoría o trimestres distintos no se solapan.
    const ok = row(run({ registrations: registered, quantities: [qty({ country: "ES", stream: "weee", period: "Q1" }), qty({ country: "ES", stream: "weee", period: "Q2" }), qty({ country: "ES", stream: "weee", period: "Y", category: "otra" })] }), "ES", "weee");
    expect(ok.warnings.map((w) => w.code)).not.toContain("overlapping_periods");
  });

  it("ignora cantidades no válidas sin lanzar", () => {
    const bad = [
      { ...qty({ country: "es", stream: "weee", period: "Y" }) },
      { ...qty({ country: "ES", stream: "weee", period: "Y", quantity: -1 }) },
      { ...qty({ country: "ES", stream: "weee", period: "Y", quantity: Number.NaN }) },
      { ...qty({ country: "ES", stream: "weee", period: "Y", category: "Mayúsculas" }) },
      { ...qty({ country: "ES", stream: "weee", period: "Q9" as never }) },
      { ...qty({ country: "ES", stream: "weee", period: "Y", year: 1900 }) },
      { ...qty({ country: "ES", stream: "nope" as never, period: "Y" }) },
    ];
    expect(run({ quantities: bad }).rows).toEqual([]);
  });

  it("ordena por país (según el idioma) y flujo", () => {
    const regs = [reg({ country: "FR", stream: "packaging" }), reg({ country: "DE", stream: "weee" }), reg({ country: "DE", stream: "packaging" }), reg({ country: "ES", stream: "batteries" })];
    // Inglés: France, Germany, Spain. Español: Alemania, España, Francia. Dentro del país, el orden de EPR_STREAMS.
    expect(run({ registrations: regs, lang: "en" }).rows.map((r) => `${r.country}|${r.stream}`)).toEqual(["FR|packaging", "DE|packaging", "DE|weee", "ES|batteries"]);
    expect(run({ registrations: regs, lang: "es" }).rows.map((r) => `${r.country}|${r.stream}`)).toEqual(["DE|packaging", "DE|weee", "ES|batteries", "FR|packaging"]);
  });
});

describe("epr-summary: periodos auxiliares", () => {
  it("meses y etiquetas", () => {
    expect(periodMonths("Y")).toEqual([1, 12]);
    expect(periodMonths("Q3")).toEqual([7, 9]);
    expect(periodMonths("M11")).toEqual([11, 11]);
    expect(EPR_PERIODS).toHaveLength(17);
    expect(periodLabel(2026, "Y")).toBe("2026");
    expect(periodLabel(2026, "Q2")).toBe("2026 Q2");
    expect(periodLabel(2026, "M03")).toBe("2026-03");
  });
});

describe("epr-summary: textos", () => {
  const texts = () => eprSummaryTexts();
  const all = () => {
    const t = texts();
    return Object.values(t).flatMap((group) => Object.values(group as Record<string, unknown>).flatMap((v) => (typeof v === "string" ? [v] : Object.values(v as Record<string, string>))));
  };

  it("hay textos en inglés y en español para cada código, y ninguno vacío", () => {
    const t = texts();
    for (const group of [t.registrationStateLabel, t.stepText, t.warningText, t.noticeText ? { notice: t.noticeText } : {}] as Record<string, Record<string, string>>[]) {
      for (const [code, v] of Object.entries(group)) for (const lang of langs) expect(v[lang]?.trim().length, `${code} ${lang}`).toBeGreaterThan(5);
    }
  });

  it("NUNCA habla de importes, tasas, cuotas ni precios (no hay ninguna tarifa verificada en el repositorio)", () => {
    const forbidden = /[€$£]|\b(eur|euro|euros|fee|fees|price|prices|cost|costs|tariff|tariffs|charge|charges|pay|payment|importe|importes|tasa|tasas|tarifa|tarifas|cuota|cuotas|precio|precios|coste|costes|pago|pagar|contribuci[oó]n|honorarios)\b/i;
    for (const text of all()) expect(text, text).not.toMatch(forbidden);
    // Tampoco en la salida real, con un caso que activa todos los pasos y avisos.
    const out = JSON.stringify([
      summariseEpr({
        lang: "en",
        today: "2026-12-05",
        registrations: [reg({ country: "ES", stream: "packaging", status: "suspended" })],
        quantities: [qty({ country: "ES", stream: "packaging", period: "Y" }), qty({ country: "ES", stream: "packaging", period: "Q1" }), qty({ country: "ES", stream: "packaging", period: "M05", category: "glass" })],
        expectations: [{ country: "DE", stream: "weee" }],
      }),
      summariseEpr({ lang: "es", today: "2026-12-05", registrations: [], quantities: [qty({ country: "FR", stream: "weee", period: "Q2" })] }),
    ]);
    expect(out).not.toMatch(forbidden);
  });

  it("no afirma que la empresa esté obligada ni al corriente: lenguaje condicional y de datos introducidos", () => {
    for (const text of all()) expect(text, text).not.toMatch(/\b(est[aá]s? obligad[oa]|eres productor|you are (obliged|required)|you are a producer|al corriente|up to date|in good standing)\b/i);
  });

  it("el inglés es el idioma por defecto", () => {
    const s = summariseEpr({ registrations: [], quantities: [qty({ country: "ES", stream: "packaging", period: "Y" })], today: "2026-12-05" });
    expect(s.lang).toBe("en");
    expect(s.rows[0].streamName).toBe("Packaging");
    expect(s.rows[0].registration.label).toBe("No registration entered");
  });
});
