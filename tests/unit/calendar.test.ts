import { describe, expect, it } from "vitest";
import { buildCalendar, nextBusinessDay, toIcs } from "@/rules/calendar";

const base = { entity: "sociedad", oss: false, ioss: false, intraEu: false, intrastat: false, employees: false } as const;

describe("calendario fiscal", () => {
  it("traslada al lunes el plazo que acaba en fin de semana", () => {
    expect(nextBusinessDay("2026-07-25")).toBe("2026-07-27"); // sábado
    expect(nextBusinessDay("2026-12-20")).toBe("2026-12-21"); // domingo
    expect(nextBusinessDay("2026-04-20")).toBe("2026-04-20"); // lunes
  });

  it("una sociedad sin opciones tiene 303 trimestral, 390, 202 y 200", () => {
    const c = buildCalendar(2027, base);
    const models = new Set(c.map((d) => d.model));
    expect(models).toEqual(new Set(["303", "390", "202", "200"]));
    expect(c.filter((d) => d.model === "303")).toHaveLength(4);
    expect(c.find((d) => d.model === "303" && d.period === "4T 2026")?.date).toBe("2027-02-01"); // 30/01/2027 es sábado
    expect(c.find((d) => d.model === "200")?.date).toBe("2027-07-26"); // 25/07/2027 es domingo
  });

  it("un autónomo lleva 130 en lugar de 202 y 200, y la renta", () => {
    const models = new Set(buildCalendar(2027, { ...base, entity: "autonomo" }).map((d) => d.model));
    expect(models.has("130")).toBe(true);
    expect(models.has("100")).toBe(true);
    expect(models.has("202")).toBe(false);
    expect(models.has("200")).toBe(false);
  });

  it("OSS trimestral al final del mes siguiente e IOSS mensual", () => {
    const c = buildCalendar(2027, { ...base, oss: true, ioss: true });
    const oss = c.filter((d) => d.model === "369" && d.key.startsWith("oss"));
    expect(oss.map((d) => d.date)).toEqual(["2027-02-01", "2027-04-30", "2027-08-02", "2027-11-02"]);
    expect(c.filter((d) => d.key.startsWith("ioss"))).toHaveLength(12);
  });

  it("Intrastat del 1 al 12 de cada mes y 349 trimestral", () => {
    const c = buildCalendar(2027, { ...base, intrastat: true, intraEu: true });
    expect(c.filter((d) => d.model === "Intrastat")).toHaveLength(12);
    expect(c.filter((d) => d.model === "349")).toHaveLength(4);
  });

  it("sale ordenado por fecha y solo con fechas del año pedido", () => {
    const c = buildCalendar(2027, { ...base, entity: "autonomo", oss: true, ioss: true, intraEu: true, intrastat: true, employees: true });
    const dates = c.map((d) => d.date);
    expect([...dates].sort()).toEqual(dates);
    for (const d of dates) expect(d.startsWith("2027-")).toBe(true);
  });

  it("genera un .ics válido con un evento por plazo", () => {
    const c = buildCalendar(2027, base);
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
