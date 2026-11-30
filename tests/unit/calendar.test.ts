import { describe, expect, it } from "vitest";
import { buildCalendar, nextBusinessDay, toIcs } from "@/rules/calendar";

const base = { esVatNonResident: false, oss: false, ioss: false, intraEu: false, intrastat: false } as const;

describe("calendario fiscal", () => {
  it("traslada al lunes el plazo que acaba en fin de semana", () => {
    expect(nextBusinessDay("2026-07-25")).toBe("2026-07-27"); // sábado
    expect(nextBusinessDay("2026-12-20")).toBe("2026-12-21"); // domingo
    expect(nextBusinessDay("2026-04-20")).toBe("2026-04-20"); // lunes
  });

  it("sin obligaciones internacionales no sale ningún plazo (D-044)", () => {
    expect(buildCalendar(2027, base)).toEqual([]);
  });

  it("no calcula plazos nacionales: ni 130, 111, 115, 190, renta ni Sociedades (D-044)", () => {
    const models = new Set(buildCalendar(2027, { esVatNonResident: true, oss: true, ioss: true, intraEu: true, intrastat: true }).map((d) => d.model));
    for (const m of ["130", "111", "115", "190", "100", "200", "202"]) expect(models.has(m)).toBe(false);
  });

  it("empresa no establecida con IVA español: 303 trimestral y 390", () => {
    const c = buildCalendar(2027, { ...base, esVatNonResident: true });
    expect(new Set(c.map((d) => d.model))).toEqual(new Set(["303", "390"]));
    expect(c.filter((d) => d.model === "303")).toHaveLength(4);
    expect(c.find((d) => d.model === "303" && d.period === "4T 2026")?.date).toBe("2027-02-01"); // 30/01/2027 es sábado
  });

  it("OSS trimestral e IOSS mensual: último día del mes siguiente, sin traslado aunque sea inhábil", () => {
    // Reglamento de Ejecución (UE) 282/2011, art. 60 ter, y guía OSS de la Comisión: el plazo del 369 no se mueve.
    const c = buildCalendar(2027, { ...base, oss: true, ioss: true });
    const oss = c.filter((d) => d.model === "369" && d.key.startsWith("oss"));
    expect(oss.map((d) => d.date)).toEqual(["2027-01-31", "2027-04-30", "2027-07-31", "2027-10-31"]);
    const ioss = c.filter((d) => d.key.startsWith("ioss"));
    expect(ioss).toHaveLength(12);
    expect(ioss[0]?.date).toBe("2027-01-31"); // diciembre de 2026: vence el domingo 31/01/2027
  });

  it("Intrastat del 1 al 12 de cada mes y 349 trimestral", () => {
    const c = buildCalendar(2027, { ...base, intrastat: true, intraEu: true });
    expect(c.filter((d) => d.model === "Intrastat")).toHaveLength(12);
    expect(c.filter((d) => d.model === "349")).toHaveLength(4);
  });

  it("sale ordenado por fecha y solo con fechas del año pedido", () => {
    const c = buildCalendar(2027, { esVatNonResident: true, oss: true, ioss: true, intraEu: true, intrastat: true });
    const dates = c.map((d) => d.date);
    expect([...dates].sort()).toEqual(dates);
    for (const d of dates) expect(d.startsWith("2027-")).toBe(true);
  });

  it("genera un .ics válido con un evento por plazo", () => {
    const c = buildCalendar(2027, { ...base, esVatNonResident: true });
    const ics = toIcs(c, "2026-11-28T10:00:00Z");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(c.length);
    expect(ics).toContain("DTSTART;VALUE=DATE:20270201");
    expect(ics).toContain("SUMMARY:Modelo 303 · IVA trimestral (4T 2026)");
    const intra = toIcs(buildCalendar(2027, { ...base, intrastat: true }), "2026-11-28T10:00:00Z");
    expect(intra).toContain("SUMMARY:Intrastat · ");
    expect(intra).not.toContain("Modelo Intrastat");
  });
});
