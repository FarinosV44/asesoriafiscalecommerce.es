import { describe, expect, it } from "vitest";
import { buildItems, parseBundle, topicOfKey, ALERT_TOPICS, itemsInWindow, isOpen, TITLE_FORBIDDEN, type CalendarBundle } from "@/server/calendar/items";

const E = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const R = "bbbbbbbb-bbbb-4bbb-8bbb-000000000001";

const bundle = (over: Partial<CalendarBundle> = {}): CalendarBundle => ({
  entity: { id: E, legal_name: "Acme GmbH", country_of_establishment: "DE", intra_eu_operations: true, intrastat_obliged: false, created_at: "2026-12-01T10:00:00Z" },
  registrations: [
    { id: R, country: "ES", kind: "oss_union", stream: null, status: "granted", granted_on: "2026-01-01", valid_until: null, representative: "none" },
    { id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000002", country: "ES", kind: "vat", stream: null, status: "granted", granted_on: "2026-01-01", valid_until: null, representative: "none" },
  ],
  marks: [],
  custom: [],
  rejected: { custom: [], customOther: 0, registrations: 0 },
  ...over,
});

describe("parseBundle (la base de datos no es una frontera de confianza)", () => {
  it("acepta un paquete válido", () => {
    expect(parseBundle(bundle())).toEqual(bundle());
  });
  it("anula el paquete solo si no es un objeto, no hay entidad válida o las listas no son listas", () => {
    for (const bad of [null, undefined, "x", 3, [], {}, { ...bundle(), entity: null }, { ...bundle(), entity: { ...bundle().entity, country_of_establishment: "Alemania" } }, { ...bundle(), marks: "no" }, { ...bundle(), custom: "no" }, { ...bundle(), registrations: {} }]) {
      expect(parseBundle(bad), JSON.stringify(bad)?.slice(0, 80)).toBeNull();
    }
  });
  it("descarta una marca con clave o estado desconocidos en lugar de fallar (no cuenta como marcada)", () => {
    const p = parseBundle({ ...bundle(), marks: [{ deadline_key: "oss-2026-1", state: "filed" }, { deadline_key: "otra-cosa", state: "filed" }, { deadline_key: "oss-2026-2", state: "raro" }] });
    expect(p?.marks).toEqual([{ deadline_key: "oss-2026-1", state: "filed" }]);
  });
  const own = (title: string, due = "2027-01-01", id = E) => ({ id, title, due_on: due, country: null, done_at: null });
  const withCustom = (...rows: unknown[]) => ({ ...bundle(), custom: rows });
  it("un plazo propio válido pasa; uno de más de 120 caracteres o vacío se omite sin tirar la empresa", () => {
    expect(parseBundle(withCustom(own("Renovar poder")))!.custom).toHaveLength(1);
    for (const t of ["x".repeat(121), ""]) {
      const p = parseBundle(withCustom(own(t), own("Bueno", "2027-01-02", R)))!;
      expect(p.custom.map((c) => c.title)).toEqual(["Bueno"]);
      expect(p.rejected.custom).toHaveLength(1);
    }
  });
  // Los mismos casos que el CHECK de la base de datos (tests/unit/calendar-migration.test.ts) y que la acción: nada que la base acepte hace fallar al calendario.
  const BAD_TITLES: Array<[string, string]> = [
    ["NBSP al principio", "\u00a0Pagar la tasa"],
    ["tabulador al final", "Pagar la tasa\t"],
    ["salto de línea al final", "Pagar la tasa\n"],
    ["U+3000 al final", "Pagar la tasa\u3000"],
    ["U+FEFF al principio", "\ufeffPagar"],
    ["control en medio", "Pagar\u0007 la tasa"],
    ["separador de línea U+2028", "Pagar\u2028la tasa"],
    ["marca de dirección RLO U+202E", "Pagar \u202etasa"],
    ["aislante bidi U+2067", "Pagar \u2067tasa"],
    ["ancho cero U+200B", "Pagar\u200bla tasa"],
    ["selector de variación U+FE0F", "Pagar\ufe0f"],
    ["etiqueta U+E0041", "Pagar \u{E0041}"],
  ];
  for (const [name, title] of BAD_TITLES) {
    it(`título rechazado y con una fila vecina buena la empresa sigue entera: ${name}`, () => {
      const p = parseBundle(withCustom(own(title), own("Bueno", "2027-01-02", R)))!;
      expect(p).not.toBeNull();
      expect(p.custom.map((c) => c.title)).toEqual(["Bueno"]);
      expect(p.rejected.custom).toHaveLength(1);
      expect(p.rejected.custom[0]!.id).toBe(E);
      expect(p.rejected.custom[0]!.label).not.toMatch(TITLE_FORBIDDEN); // la etiqueta que se enseña no lleva el carácter
    });
  }
  it("ZWNJ y ZWJ (necesarios en persa y escrituras índicas) y los espacios internos sí se admiten", () => {
    expect(parseBundle(withCustom(own("می\u200cخواهم")))!.custom).toHaveLength(1);
    expect(parseBundle(withCustom(own("Pagar  la \u00a0 tasa")))!.custom).toHaveLength(1);
  });
  it("fechas fuera de 2000-01-01..2100-12-31, imposibles o no ISO se omiten; los extremos entran", () => {
    for (const due of ["10000-01-01", "1999-12-31", "2101-01-01", "2027-02-30", "0044-03-15", "27-01-01", "2027-1-1", ""]) {
      const p = parseBundle(withCustom(own("x", due)))!;
      expect(p.custom, due).toHaveLength(0);
      expect(p.rejected.custom, due).toHaveLength(1);
    }
    for (const due of ["2000-01-01", "2100-12-31"]) expect(parseBundle(withCustom(own("x", due)))!.custom, due).toHaveLength(1);
  });
  it("una fila sin id usable cuenta aparte (no se puede borrar desde la pantalla)", () => {
    const p = parseBundle(withCustom({ id: "no-uuid", title: "x", due_on: "2027-01-01", country: null, done_at: null }, null, 5))!;
    expect(p.rejected).toEqual({ custom: [], customOther: 3, registrations: 0 });
  });
  it("registros: una fila con fecha fuera de rango o forma rara se omite y se cuenta; las demás siguen", () => {
    const good = bundle().registrations;
    const bad = { ...good[0]!, id: "bbbbbbbb-bbbb-4bbb-8bbb-0000000000ff", valid_until: "10000-01-01" };
    const p = parseBundle({ ...bundle(), registrations: [...good, bad, { nope: 1 }] })!;
    expect(p.registrations).toHaveLength(2);
    expect(p.rejected.registrations).toBe(2);
    expect(buildItems(p, "2027-01-20", "en").length).toBeGreaterThan(0); // el calendario se calcula con lo válido
  });
  it("el autor y quién lo añadió viajan con el plazo propio", () => {
    const U = "dddddddd-dddd-4ddd-8ddd-000000000001";
    const p = parseBundle(withCustom({ ...own("Con autor"), created_by: U, author: "Ana" }, own("Sin autor", "2027-01-03", R)))!;
    const items = buildItems(p, "2027-01-20", "en").filter((i) => i.kind === "custom");
    expect(items.find((i) => i.title === "Con autor")!.addedBy).toEqual({ userId: U, name: "Ana" });
    expect(items.find((i) => i.title === "Sin autor")!.addedBy).toEqual({ userId: null, name: null });
  });
});

describe("topicOfKey", () => {
  it("el tema de aviso es el prefijo de la clave del plazo, y custom para los propios", () => {
    expect(topicOfKey("oss-2027-1")).toBe("oss");
    expect(topicOfKey("303-2027-2")).toBe("303");
    expect(topicOfKey("intrastat-2027-11")).toBe("intrastat");
    expect(topicOfKey("390-2026")).toBe("390");
    expect(ALERT_TOPICS).toEqual(["303", "349", "oss", "ioss", "intrastat", "390", "custom"]);
  });
});

describe("buildItems", () => {
  const today = "2027-01-10";
  const items = buildItems(bundle(), today, "en");

  it("une los plazos del calendario personal y los propios, ordenados por fecha", () => {
    const withCustom = buildItems(bundle({ custom: [{ id: R, title: "Renovar poder", due_on: "2027-01-12", country: "DE", done_at: null }] }), today, "en");
    const dates = withCustom.map((i) => i.date);
    expect([...dates].sort()).toEqual(dates);
    const c = withCustom.find((i) => i.kind === "custom")!;
    expect(c).toMatchObject({ key: R, title: "Renovar poder", date: "2027-01-12", country: "DE", topic: "custom", state: "due_soon", daysLeft: 2, model: null, period: null });
    expect(withCustom.filter((i) => i.kind === "model").length).toBe(items.length);
  });

  it("los plazos de modelo llevan el país ES, el tema, el estado y los días que faltan", () => {
    const oss = items.find((i) => i.key === "oss-2026-4")!;
    expect(oss).toMatchObject({ kind: "model", date: "2027-01-31", country: "ES", topic: "oss", state: "open" });
    expect(oss.daysLeft).toBe(21);
    expect(oss.model).toBe("369");
  });

  it("una marca «filed» o «not_applicable» cambia el estado; sin marca y vencido es «overdue»", () => {
    const marked = buildItems(bundle({ marks: [{ deadline_key: "oss-2026-4", state: "filed" }, { deadline_key: "oss-2026-3", state: "not_applicable" }] }), today, "en");
    expect(marked.find((i) => i.key === "oss-2026-4")!.state).toBe("filed");
    expect(marked.find((i) => i.key === "oss-2026-3")!.state).toBe("not_applicable");
    const q3 = items.find((i) => i.key === "oss-2026-3")!;
    expect(q3.state).toBe("overdue");
    expect(q3.daysLeft).toBeLessThan(0);
  });

  it("un plazo propio hecho (done_at) es «done»; uno vencido sin hacer es «overdue»", () => {
    const b = bundle({
      custom: [
        { id: R, title: "Hecho", due_on: "2027-01-20", country: null, done_at: "2027-01-05T10:00:00Z" },
        { id: E, title: "Vencido", due_on: "2027-01-02", country: null, done_at: null },
      ],
    });
    const out = buildItems(b, today, "en");
    expect(out.find((i) => i.key === R)!.state).toBe("done");
    expect(out.find((i) => i.key === E)!.state).toBe("overdue");
  });

  it("no enseña vencidos sin confirmar de hace más de un año", () => {
    const old = buildItems(bundle({ registrations: [{ ...bundle().registrations[0], granted_on: "2024-01-01" }] }), "2027-06-01", "en");
    expect(old.some((i) => i.date < "2026-06-01" && i.state === "overdue")).toBe(false);
    expect(old.some((i) => i.date >= "2026-06-01")).toBe(true);
  });

  it("los títulos salen en el idioma pedido (inglés y español)", () => {
    const es = buildItems(bundle(), today, "es");
    const en = buildItems(bundle(), today, "en");
    const k = "oss-2026-4";
    expect(en.find((i) => i.key === k)!.title).not.toBe(es.find((i) => i.key === k)!.title);
    expect(es.find((i) => i.key === k)!.title).toBe("Ventanilla única OSS");
  });

  it("sin registros ni operaciones intracomunitarias, solo quedan los plazos propios (el calendario es de modelos españoles)", () => {
    const empty = buildItems(bundle({ entity: { ...bundle().entity, intra_eu_operations: null }, registrations: [], custom: [{ id: R, title: "Solo mío", due_on: "2027-03-01", country: null, done_at: null }] }), today, "en");
    expect(empty.map((i) => i.title)).toEqual(["Solo mío"]);
  });

  it("claves únicas aunque el rango abarque dos años", () => {
    const keys = items.map((i) => i.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("isOpen e itemsInWindow", () => {
  const today = "2027-01-10";
  it("abierto = ni marcado, ni hecho ni no aplicable", () => {
    expect(isOpen({ state: "open" })).toBe(true);
    expect(isOpen({ state: "due_soon" })).toBe(true);
    expect(isOpen({ state: "overdue" })).toBe(true);
    for (const s of ["filed", "not_applicable", "done"] as const) expect(isOpen({ state: s })).toBe(false);
  });
  it("la ventana es [hoy - atrás, hoy + adelante] y solo con abiertos", () => {
    const b = bundle({ marks: [{ deadline_key: "oss-2026-4", state: "filed" }] });
    const items = buildItems(b, today, "en");
    const w = itemsInWindow(items, { back: 0, ahead: 40 });
    expect(w.every((i) => i.date >= today && i.date <= "2027-02-19" && isOpen(i))).toBe(true);
    expect(w.some((i) => i.key === "oss-2026-4")).toBe(false);
  });
});
