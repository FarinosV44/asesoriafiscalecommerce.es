import { describe, expect, it } from "vitest";
import { buildItems, parseBundle, topicOfKey, ALERT_TOPICS, itemsInWindow, isOpen, type CalendarBundle } from "@/server/calendar/items";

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
  ...over,
});

describe("parseBundle (la base de datos no es una frontera de confianza)", () => {
  it("acepta un paquete válido", () => {
    expect(parseBundle(bundle())).toEqual(bundle());
  });
  it("rechaza lo que no es un objeto, sin entidad, con país o fecha mal formados o filas de otra forma", () => {
    for (const bad of [null, undefined, "x", 3, [], {}, { ...bundle(), entity: null }, { ...bundle(), entity: { ...bundle().entity, country_of_establishment: "Alemania" } }, { ...bundle(), marks: "no" }, { ...bundle(), custom: [{ id: "no-uuid", title: "x", due_on: "2027-01-01", country: null, done_at: null }] }, { ...bundle(), custom: [{ id: E, title: "x", due_on: "01/01/2027", country: null, done_at: null }] }]) {
      expect(parseBundle(bad), JSON.stringify(bad)?.slice(0, 80)).toBeNull();
    }
  });
  it("descarta una marca con clave o estado desconocidos en lugar de fallar (no cuenta como marcada)", () => {
    const p = parseBundle({ ...bundle(), marks: [{ deadline_key: "oss-2026-1", state: "filed" }, { deadline_key: "otra-cosa", state: "filed" }, { deadline_key: "oss-2026-2", state: "raro" }] });
    expect(p?.marks).toEqual([{ deadline_key: "oss-2026-1", state: "filed" }]);
  });
  it("un título de plazo propio con espacios en los extremos o de más de 120 caracteres no pasa", () => {
    const row = (title: string) => ({ ...bundle(), custom: [{ id: E, title, due_on: "2027-01-01", country: null, done_at: null }] });
    expect(parseBundle(row("Renovar poder"))).not.toBeNull();
    expect(parseBundle(row(" Renovar"))).toBeNull();
    expect(parseBundle(row("x".repeat(121)))).toBeNull();
    expect(parseBundle(row(""))).toBeNull();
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
