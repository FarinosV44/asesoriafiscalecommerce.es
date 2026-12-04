import { describe, expect, it } from "vitest";
import {
  countryStatuses,
  ossThreshold,
  personalCalendar,
  planForEntity,
  statusesFromPlan,
  type CountryStatus,
  type Requirement,
  type StatusInput,
} from "@/rules/status";
import { todayInMadrid } from "@/rules/today";
import { entity, profileOf, reg, sale } from "./status-fixtures";

/** Casos de la revisión independiente de D2 (F2, F3, F5, F7, F11 y apuntes). */

const TODAY = "2027-06-15";
const byCountry = (list: CountryStatus[], c: string) => {
  const r = list.find((x) => x.country === c);
  if (!r) throw new Error(`sin fila ${c}: ${list.map((x) => x.country).join(",")}`);
  return r;
};
const shape = (r: readonly Requirement[]) => r.map((x) => [x.country, x.kind, x.stream ?? "", x.needsRepresentative ? "rep" : "", x.level].join("|"));

describe("F2: perfil a medias", () => {
  it("una empresa alemana o coreana con solo los mercados no recibe IVA español: perfil incompleto", () => {
    for (const c of ["DE", "KR"]) {
      const rows = countryStatuses({ entity: entity(c, { markets: ["FR"] }), registrations: [], today: TODAY });
      expect(rows.flatMap((r) => r.requirements)).toEqual([]);
      expect(rows.some((r) => r.country === "ES")).toBe(false);
      for (const r of rows) expect(r.light).toBe("grey");
    }
  });
});

describe("F3: empresas de fuera de la UE", () => {
  it("empresa coreana: su país no se sigue y va al final; los mercados de la UE, sí", () => {
    const rows = countryStatuses({ entity: entity("KR", profileOf({ markets: ["ES", "DE"], stockMarkets: [] })), registrations: [], today: TODAY });
    expect(rows.at(-1)).toMatchObject({ country: "KR", tracked: false, light: "grey", reasons: [] });
    expect(rows.filter((r) => r.tracked).map((r) => r.country)).toEqual(["DE", "ES"]);
  });
});

describe("F5: vencidos sin confirmar agregados y ventana desde el alta", () => {
  const de = entity("DE", profileOf({ markets: ["ES"], stockMarkets: ["ES"] }), { intra_eu_operations: true, intrastat_obliged: true });
  const regs = [reg("ES", "vat"), reg("ES", "epr", "granted", { stream: "packaging", representative: "third_party" })];
  const es = (over: Partial<StatusInput> = {}) => byCountry(countryStatuses({ entity: de, registrations: regs, today: "2026-12-04", ...over }), "ES");
  const overdue = (row: CountryStatus) => row.reasons.filter((r) => r.code === "deadline_unconfirmed");

  it("sin fecha de alta: un solo motivo con el número y el vencido más reciente", () => {
    const list = overdue(es());
    expect(list).toHaveLength(1);
    expect(list[0].count).toBeGreaterThan(10);
    expect(list[0].ref).toBe("intrastat-2026-10"); // vence el 12/11/2026
  });

  it("con fecha de alta, solo los vencidos posteriores", () => {
    expect(overdue(es({ entity: { ...de, created_at: "2026-11-01T09:00:00.000Z" } }))).toEqual([
      { code: "deadline_unconfirmed", ref: "intrastat-2026-10", severity: "amber", count: 1 },
    ]);
  });

  it("alta hoy: ningún vencido", () => {
    expect(overdue(es({ entity: { ...de, created_at: "2026-12-04 08:00:00+00" } }))).toEqual([]);
  });

  it("los recordatorios propios vencidos se agregan en su fila", () => {
    const rows = statusesFromPlan(
      {
        entity: entity("ES"),
        registrations: [],
        today: TODAY,
        customDeadlines: [
          { id: "a", due_on: "2027-05-01", country: "FR", done_at: null },
          { id: "b", due_on: "2027-06-01", country: "FR", done_at: null },
        ],
      },
      { requirements: [], markets: [], stockMarkets: [] },
    );
    expect(byCountry(rows, "FR").reasons).toEqual([{ code: "deadline_unconfirmed", ref: "b", severity: "amber", count: 2 }]);
  });
});

describe("inicio de la OSS (art. 57 quinquies Reglamento 282/2011)", () => {
  it.each([
    ["concedida a mitad de trimestre", "2026-05-15", ["oss-2026-3"]],
    ["concedida el 1 de enero: aplica desde el 1 de abril", "2026-01-01", ["oss-2026-2", "oss-2026-3"]],
  ])("%s", (_, granted_on, keys) => {
    const list = personalCalendar(2026, entity("ES"), [reg("ES", "oss_union", "granted", { granted_on })], [], "2026-06-01");
    expect(list.map((d) => d.key)).toEqual(keys);
  });
});

describe("apuntes", () => {
  it("ventas con destino EL cuentan como Grecia; excluidas por año", () => {
    const r = ossThreshold({
      entity: entity("DE", profileOf({ markets: ["FR"], stockMarkets: ["DE"] })),
      registrations: [],
      sales: [sale(2027, 1, "EL", 9_000), sale(2026, null, "FR", 1), sale(2026, 3, "DE", 500), sale(2026, 3, "US", 200)],
      today: TODAY,
    });
    expect(r.byDestination).toEqual([{ country: "GR", cents: 900_000 }]);
    expect(r.state).toBe("near");
    expect(r.excludedCents).toEqual({ currentYear: { ownCountry: 0, outsideEu: 0 }, previousYear: { ownCountry: 50_000, outsideEu: 20_000 } });
  });
});

describe("F11", () => {
  it("planForEntity devuelve requisitos y mercados, o null con el perfil incompleto", () => {
    const plan = planForEntity(entity("ES", profileOf()))!;
    expect(shape(plan.requirements)).toEqual(["ES|vat|||identified", "ES|epr|packaging||identified"]);
    expect(plan.markets).toEqual(["ES"]);
    expect(planForEntity(entity("ES", {}))).toBeNull();
  });

  it.each([
    ["invierno, aún 31/12 en UTC", "2026-12-31T23:30:00Z", "2027-01-01"],
    ["invierno, mediodía", "2027-01-15T12:00:00Z", "2027-01-15"],
    ["verano (UTC+2)", "2027-06-30T22:30:00Z", "2027-07-01"],
    ["verano, antes de medianoche", "2027-06-30T21:59:59Z", "2027-06-30"],
    ["día del cambio de hora de marzo", "2027-03-28T00:30:00Z", "2027-03-28"],
  ])("todayInMadrid (%s)", (_, instant, day) => {
    expect(todayInMadrid(new Date(instant))).toBe(day);
  });

  it("todayInMadrid rechaza un instante inválido", () => {
    expect(() => todayInMadrid(new Date("x"))).toThrow(RangeError);
  });
});
