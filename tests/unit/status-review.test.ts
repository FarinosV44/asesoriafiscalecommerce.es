import { describe, expect, it } from "vitest";
import {
  countryStatuses,
  isSpanishVatNumber,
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

describe("segunda revisión (R1-R3, F8)", () => {
  it("R1: empresa coreana con el perfil vacío: su fila (no seguida) muestra «completa tu perfil»", () => {
    for (const profile of [{}, { markets: ["ES"] }]) {
      const rows = countryStatuses({ entity: entity("KR", profile), registrations: [], today: TODAY });
      expect(rows).toEqual([expect.objectContaining({ country: "KR", tracked: false, light: "grey", reasons: [{ code: "profile_incomplete", severity: "grey" }] })]);
    }
  });

  it("R2: un mandato caducado en una fila no seguida sigue saliendo en rojo; un registro vencido allí no", () => {
    const rows = countryStatuses({
      entity: entity("KR", profileOf({ markets: ["ES"], stockMarkets: [] })),
      registrations: [reg("CH", "vat", "granted", { valid_until: "2027-01-01" })],
      documents: [
        { id: "m1", category: "mandate", country: "KR", registration_id: null, expires_on: "2027-05-01" },
        { id: "p1", category: "power_of_attorney", country: null, registration_id: "reg-CH-vat", expires_on: "2027-06-01" },
      ],
      today: TODAY,
    });
    expect(byCountry(rows, "KR")).toMatchObject({ tracked: false, light: "red", reasons: [{ code: "document_expired", ref: "m1", severity: "red" }] });
    expect(byCountry(rows, "CH")).toMatchObject({ tracked: false, light: "red", reasons: [{ code: "document_expired", ref: "p1", severity: "red" }] });
    // Las filas no seguidas siguen al final.
    expect(rows.filter((r) => r.tracked).every((r) => rows.indexOf(r) < rows.indexOf(byCountry(rows, "KR")))).toBe(true);
  });

  describe("R3: la OSS posible solo se rebaja con datos de ventas fiables", () => {
    const ossOf = (stockMarkets: string[], sales: ReturnType<typeof sale>[]) => {
      const e = entity("DE", profileOf({ markets: ["FR"], stockMarkets }));
      const threshold = ossThreshold({ entity: e, registrations: [], sales, today: TODAY });
      const plan = { requirements: [{ findingId: "oss", level: "possible" as const, country: "DE", kind: "oss_union" as const }], markets: ["FR"], stockMarkets };
      return byCountry(statusesFromPlan({ entity: e, registrations: [], threshold, today: TODAY }, plan), "DE");
    };
    const withPrev = [sale(2027, 1, "FR", 1_000), sale(2026, null, "FR", 500)];

    it("con ventas de este año y del anterior y sin stock fuera: informativa", () => {
      const de = ossOf(["DE"], withPrev);
      expect(de.requirements[0].info).toBe("below_threshold");
      expect(de.light).toBe("grey");
    });

    it("stock en DE y PL: sigue en ámbar (el umbral no aplicaría)", () => {
      const de = ossOf(["DE", "PL"], withPrev);
      expect(de.requirements[0].info).toBeUndefined();
      expect(de.light).toBe("amber");
    });

    it("sin ventas, o sin el año anterior: sigue en ámbar", () => {
      for (const sales of [[], [sale(2027, 1, "FR", 1_000)], [sale(2026, null, "FR", 500)]]) {
        const de = ossOf(["DE"], sales);
        expect(de.requirements[0].info, JSON.stringify(sales)).toBeUndefined();
        expect(de.light).toBe("amber");
      }
    });
  });

  it.each([
    ["ESB12345678", true],
    ["B12345678", true],
    ["es 12345678-z", true],
    ["ESX1234567L", true],
    ["ES123", false],
    ["DE123456789", false],
    ["ESI2345678A", false],
    ["", false],
  ])("F8: NIF-IVA español por su forma (%s → %s)", (vat_number, ok) => {
    expect(isSpanishVatNumber(vat_number)).toBe(ok);
    const rows = statusesFromPlan(
      { entity: entity("ES", profileOf(), { vat_number }), registrations: [], today: TODAY },
      { requirements: [{ findingId: "vat-es", level: "identified", country: "ES", kind: "vat" }], markets: ["ES"], stockMarkets: ["ES"] },
    );
    expect(byCountry(rows, "ES").light).toBe(ok ? "green" : "red");
  });

  it("F8: una fila (ES, vat) planificada o suspendida manda sobre el NIF-IVA de la ficha", () => {
    for (const status of ["planned", "suspended"] as const) {
      const rows = statusesFromPlan(
        { entity: entity("ES", profileOf(), { vat_number: "ESB12345678" }), registrations: [reg("ES", "vat", status)], today: TODAY },
        { requirements: [{ findingId: "vat-es", level: "identified", country: "ES", kind: "vat" }], markets: ["ES"], stockMarkets: ["ES"] },
      );
      expect(byCountry(rows, "ES").requirements[0]).toMatchObject({ satisfied: false });
      expect(byCountry(rows, "ES").requirements[0].via).toBeUndefined();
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
    // Lado seguro: si granted_on no es el primer día de un trimestre, entra también el trimestre que lo contiene (pendiente de
    // confirmación jurídica, docs/LEGAL-REVIEW.md); un plazo de más se marca «no aplica», uno oculto no se ve.
    ["concedida a mitad de trimestre: desde el trimestre que la contiene", "2026-05-15", ["oss-2026-2", "oss-2026-3"]],
    // R4: granted_on es la fecha de efecto; el primer día de un trimestre abre ese mismo trimestre.
    ["con efecto el 1 de enero: desde el primer trimestre", "2026-01-01", ["oss-2026-1", "oss-2026-2", "oss-2026-3"]],
    ["con efecto el 1 de julio: desde el tercer trimestre", "2026-07-01", ["oss-2026-3"]],
    ["concedida el 31 de marzo: desde el primer trimestre", "2026-03-31", ["oss-2026-1", "oss-2026-2", "oss-2026-3"]],
  ])("%s", (_, granted_on, keys) => {
    const list = personalCalendar(2026, entity("ES"), [reg("ES", "oss_union", "granted", { granted_on })], [], "2026-06-01");
    expect(list.map((d) => d.key)).toEqual(keys);
  });

  it("concedida en diciembre: el cuarto trimestre que la contiene sigue saliendo en el calendario del año siguiente", () => {
    const list = personalCalendar(2027, entity("ES"), [reg("ES", "oss_union", "granted", { granted_on: "2026-12-15" })], [], "2027-01-01");
    expect(list.map((d) => d.key)).toContain("oss-2026-4");
    expect(list.map((d) => d.key)).not.toContain("oss-2026-3");
  });
});

describe("revisión final de D2", () => {
  const codes = (r: CountryStatus) => r.reasons.map((x) => `${x.code}:${x.ref}`);
  it("F1: el alta se cuenta en día de Madrid, no en UTC (23:30 UTC del 12 es el 13 en Madrid)", () => {
    const at = (created_at: string) =>
      byCountry(countryStatuses({ entity: entity("ES", profileOf(), { intrastat_obliged: true, created_at }), registrations: [reg("ES", "vat")], today: "2027-01-13" }), "ES");
    expect(codes(at("2027-01-12T23:30:00+00:00"))).not.toContain("deadline_unconfirmed:intrastat-2026-12");
    // Control: un alta a mediodía UTC del 12 deja ese vencimiento (12/01) dentro de la ventana.
    expect(codes(at("2027-01-12T10:00:00+00:00"))).toContain("deadline_unconfirmed:intrastat-2026-12");
  });

  describe("created_at: solo instantes ISO estrictos", () => {
    const at = (created_at: string) =>
      byCountry(countryStatuses({ entity: entity("ES", profileOf(), { intrastat_obliged: true, created_at }), registrations: [reg("ES", "vat")], today: "2027-01-13" }), "ES");
    // Un alta ilegible se trata como ausente: el vencimiento del 12/01 sigue dentro de la ventana. Un alta posterior al 12/01 lo dejaría fuera.
    it.each(["2027-02-30T10:00:00Z", "1", "Jan 13 2027", "12/13/2027", "2027-01-13 garbage", "2027-13-01T00:00:00Z", ""])("%j se ignora", (created_at) => {
      expect(codes(at(created_at))).toContain("deadline_unconfirmed:intrastat-2026-12");
    });
    it.each(["2027-01-13", "2027-01-13T09:00:00Z", "2027-01-13 09:00:00+00", "2027-01-13T09:00", "2027-01-13T09:00:00.123+01:00", "2027-01-13T09:00:00+0100", " 2027-01-13T09:00:00Z "])(
      "%j se acepta (alta el 13/01, después del vencimiento)",
      (created_at) => {
        expect(codes(at(created_at))).not.toContain("deadline_unconfirmed:intrastat-2026-12");
      },
    );
  });

  describe("F2: NIF-IVA de la ficha en el país de establecimiento de la UE", () => {
    const run = (country: string, vat_number: string, extra: Partial<Requirement> = {}) => {
      const prof = profileOf({ markets: ["FR"], stockMarkets: [country] });
      return byCountry(
        statusesFromPlan(
          { entity: entity(country, prof, { vat_number }), registrations: [], today: TODAY },
          { requirements: [{ findingId: `vat-${country}`, level: "identified", country, kind: "vat", ...extra }], markets: ["FR"], stockMarkets: [country] },
        ),
        country,
      );
    };
    it("alemana con prefijo DE: cubierto por la ficha", () => {
      const row = run("DE", "DE123456789");
      expect(codes(row)).not.toContain("missing_identified:vat-DE");
      expect(row.light).not.toBe("red");
      expect(row.requirements[0]).toMatchObject({ satisfied: true, via: "entity_vat_number" });
    });
    it("prefijo que no coincide, sin prefijo, vacío o representación: sigue en rojo", () => {
      expect(codes(run("DE", "FR12345678901"))).toContain("missing_identified:vat-DE");
      expect(run("DE", "123456789").light).toBe("red");
      expect(run("DE", "DE").light).toBe("red");
      expect(run("DE", "DE123456789", { needsRepresentative: true }).light).toBe("red");
    });
    it("Grecia usa EL como prefijo", () => {
      expect(run("GR", "EL123456789").requirements[0].satisfied).toBe(true);
      expect(run("GR", "GR123456789").light).toBe("red");
    });
    it("fuera de la UE no hay atajo", () => {
      expect(run("CH", "CH123456789").requirements[0]).toMatchObject({ satisfied: false });
    });
  });

  it("F3: Irlanda del Norte (XI) cuenta como destino de la UE y Mónaco (MC) como Francia en los 10.000 EUR", () => {
    const r = ossThreshold({
      entity: entity("DE", profileOf({ markets: ["FR"], stockMarkets: ["DE"] })),
      registrations: [],
      sales: [sale(2027, 1, "XI", 9_000), sale(2027, 2, "MC", 2_000)],
      today: TODAY,
    });
    expect(r.state).toBe("exceeded_current_year");
    expect(r.currentYearCents).toBe(1_100_000);
    expect(r.byDestination).toEqual([
      { country: "XI", cents: 900_000 },
      { country: "FR", cents: 200_000 },
    ]);
    expect(r.excludedCents.currentYear.outsideEu).toBe(0);
  });
  it("F3: Mónaco desde una empresa francesa es venta interior", () => {
    const r = ossThreshold({ entity: entity("FR", profileOf({ markets: ["DE"], stockMarkets: ["FR"] })), registrations: [], sales: [sale(2027, 1, "MC", 2_000)], today: TODAY });
    expect(r.currentYearCents).toBe(0);
    expect(r.excludedCents.currentYear.ownCountry).toBe(200_000);
  });
});

describe("D2 re-revisión: Mónaco no se funde con Francia al agrupar", () => {
  const run = (sales: ReturnType<typeof sale>[]) =>
    ossThreshold({ entity: entity("DE", profileOf({ markets: ["FR"], stockMarkets: ["DE"] })), registrations: [], sales, today: TODAY });
  it("total anual de Francia más filas mensuales de Mónaco: ambos cuentan", () => {
    const r = run([sale(2027, null, "FR", 9_500), sale(2027, 2, "MC", 1_000)]);
    expect(r.state).toBe("exceeded_current_year");
    expect(r.currentYearCents).toBe(1_050_000);
    expect(r.warnings).not.toContain("annual_and_monthly_mixed");
  });
  it("total anual de Mónaco más filas mensuales de Francia: ambos cuentan", () => {
    const r = run([sale(2027, null, "MC", 100), sale(2027, 2, "FR", 9_500)]);
    // 960.000 céntimos son 9.600 EUR: el 96 % del umbral, aún sin superarlo. Con la fusión MC→FR el anual de Mónaco pisaba los 9.500 EUR de Francia (10.000 céntimos).
    expect(r.state).toBe("near");
    expect(r.currentYearCents).toBe(960_000);
    expect(r.warnings).not.toContain("annual_and_monthly_mixed");
  });
  it("por destino siguen sumados como Francia", () => {
    const r = run([sale(2027, null, "FR", 9_500), sale(2027, 2, "MC", 1_000)]);
    expect(r.byDestination).toEqual([{ country: "FR", cents: 1_050_000 }]);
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
