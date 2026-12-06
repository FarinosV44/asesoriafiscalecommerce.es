import { describe, expect, it } from "vitest";
import { csvCell, csvNumber, csvText, separatorOf, toCsv } from "@/lib/reports/csv";
import { displayCell } from "@/lib/reports/display";
import { reportCsv, reportFileName } from "@/server/reports/export";
import type { Report } from "@/server/reports/types";

/** REPORTS: CSV con protección de fórmulas, entrecomillado correcto, BOM de UTF-8 y formato por idioma. */
describe("csvText: inyección de fórmulas", () => {
  it.each(["=1+1", "+34600111222", "-2+3", "@SUM(A1:A2)", "\t=cmd", "\r=cmd", "  =HYPERLINK(\"http://x\")", "=cmd|' /C calc'!A0"])("antepone una comilla simple a %j", (v) => {
    const out = csvText(v);
    expect(out.replace(/^"/, "").startsWith("'")).toBe(true);
  });

  it("también cuando la fórmula va tras un separador o un salto de línea dentro de la celda", () => {
    expect(csvText("hola;=1+1")).toBe('"\'hola;=1+1"');
    expect(csvText("hola,@x")).toBe('"\'hola,@x"');
    expect(csvText("línea\n=1+1")).toBe('"\'línea\n=1+1"');
    expect(csvText("a\t-1")).toBe('"\'a\t-1"');
  });

  it("no toca el texto normal, aunque lleve guiones, signos o arrobas en medio", () => {
    for (const v of ["Acme GmbH", "SKU-001", "a-b", "mail@x.example", "1+1", "50% off", "Q1 2026", "Pre-registration"]) expect(csvText(v)).toBe(v);
  });

  it("entrecomilla lo que lleva coma, punto y coma, comillas o saltos de línea y duplica las comillas", () => {
    expect(csvText("a,b")).toBe('"a,b"');
    expect(csvText("a;b")).toBe('"a;b"');
    expect(csvText('di "hola"')).toBe('"di ""hola"""');
    expect(csvText("uno\ndos")).toBe('"uno\ndos"');
    expect(csvText("uno\r\ndos")).toBe('"uno\r\ndos"');
  });

  it("el valor ya entrecomillado conserva la comilla de protección DENTRO de las comillas (la hoja no la ve como fórmula)", () => {
    expect(csvText('=HYPERLINK("http://x","clic")')).toBe('"\'=HYPERLINK(""http://x"",""clic"")"');
  });

  it("vacío y nulo dan una celda vacía", () => {
    expect(csvText(null)).toBe("");
    expect(csvText(undefined)).toBe("");
    expect(csvText("")).toBe("");
  });
});

describe("celdas numéricas y fechas", () => {
  it("un importe negativo es un número, no un texto: no se le antepone comilla", () => {
    expect(csvNumber({ num: -12.5, decimals: 2 }, "en")).toBe("-12.50");
    expect(csvNumber({ num: -12.5, decimals: 2 }, "es")).toBe("-12,50");
    expect(csvCell({ num: -3, decimals: 0 }, "en")).toBe("-3");
  });

  it("coma decimal en español, punto en inglés, sin separador de miles", () => {
    expect(csvNumber({ num: 1234567.891, decimals: 2 }, "es")).toBe("1234567,89");
    expect(csvNumber({ num: 1234567.891, decimals: 2 }, "en")).toBe("1234567.89");
    expect(csvNumber({ num: 7, decimals: 0 }, "es")).toBe("7");
  });

  it("-0 no se escribe como «-0,00»; NaN e infinitos son una celda vacía", () => {
    expect(csvNumber({ num: -0, decimals: 2 }, "es")).toBe("0,00");
    expect(csvNumber({ num: -0.001, decimals: 2 }, "en")).toBe("0.00");
    expect(csvNumber({ num: Number.NaN, decimals: 2 }, "en")).toBe("");
    expect(csvNumber({ num: Number.POSITIVE_INFINITY, decimals: 2 }, "en")).toBe("");
  });

  it("una fecha AAAA-MM-DD va tal cual; una cadena disfrazada de fecha se trata como texto y se protege", () => {
    expect(csvCell({ date: "2026-12-31" }, "en")).toBe("2026-12-31");
    expect(csvCell({ date: "=1+1" }, "en")).toBe("'=1+1");
    expect(csvCell(null, "en")).toBe("");
  });

  it("la pantalla formatea con el idioma: miles y coma, y el mes abreviado", () => {
    expect(displayCell({ num: 1234.5, decimals: 2 }, "en")).toBe("1,234.50");
    expect(displayCell({ num: 1234.5, decimals: 2 }, "es")).toBe("1.234,50");
    expect(displayCell({ date: "2026-12-05" }, "en")).toBe("5 Dec 2026");
    expect(displayCell(null, "en")).toBe("");
    expect(displayCell("texto", "es")).toBe("texto");
  });
});

describe("toCsv: forma del archivo", () => {
  it("BOM de UTF-8, CRLF y separador por idioma", () => {
    const t = { columns: ["País", "Importe"], rows: [["España", { num: 10.5, decimals: 2 }]] } as const;
    const es = toCsv(t, "es");
    expect(es.startsWith("﻿")).toBe(true);
    expect(es).toBe("﻿País;Importe\r\nEspaña;10,50\r\n");
    expect(toCsv(t, "en")).toBe("﻿País,Importe\r\nEspaña,10.50\r\n");
    expect(separatorOf("es")).toBe(";");
    expect(separatorOf("en")).toBe(",");
  });

  it("rellena las filas cortas, recorta las largas y protege las celdas de texto de la empresa", () => {
    const out = toCsv({ columns: ["A", "B", "C"], rows: [["=evil()", null], ["x", "y", "z", "sobra"]] }, "en");
    expect(out).toBe("﻿A,B,C\r\n'=evil(),,\r\nx,y,z\r\n");
  });

  it("el pie va tras una fila en blanco y también pasa por la protección", () => {
    const out = toCsv({ columns: ["A"], rows: [["x"]], footer: ["Informe, de prueba", "=1+1"] }, "en");
    expect(out).toBe("﻿A\r\nx\r\n\r\n\"Informe, de prueba\"\r\n'=1+1\r\n");
  });

  it("los encabezados también se protegen", () => {
    expect(toCsv({ columns: ["=A"], rows: [] }, "en")).toBe("﻿'=A\r\n");
  });
});

const REPORT: Report = {
  id: "gpsr",
  title: "GPSR product checklist",
  description: "d",
  columns: ["Product", "SKU"],
  numeric: [],
  rows: [
    ["=HYPERLINK(\"http://evil.example\")", "-1+1"],
    ["Café, molido", "@A1"],
  ],
  notes: ["Not a filing."],
};

describe("reportCsv", () => {
  it("las celdas de producto con fórmula salen protegidas y el pie lleva título, empresa, fecha y avisos", () => {
    const out = reportCsv(REPORT, { lang: "en", company: "Acme, GmbH", today: "2026-12-06" });
    const lines = out.replace("﻿", "").split("\r\n");
    expect(lines[0]).toBe("Product,SKU");
    expect(lines[1]).toBe("\"'=HYPERLINK(\"\"http://evil.example\"\")\",'-1+1");
    expect(lines[2]).toBe('"Café, molido",\'@A1');
    expect(lines[3]).toBe("");
    expect(lines[4]).toBe('"GPSR product checklist · Acme, GmbH · generated on 2026-12-06"');
    expect(lines).toContain("Not a filing.");
    expect(out.endsWith("\r\n")).toBe(true);
    // Ninguna celda empieza por un carácter de fórmula una vez que se quitan las comillas de CSV.
    for (const l of lines.slice(0, 3)) for (const cell of l.match(/"(?:[^"]|"")*"|[^,]+/g) ?? []) expect(/^"?[=+\-@\t\r]/.test(cell)).toBe(false);
  });

  it("el nombre del archivo es ASCII, lleva el año solo en el IVA y nada de la empresa", () => {
    expect(reportFileName({ id: "vat" }, { lang: "en", year: 2026, today: "2026-12-06" })).toBe("ecc-report-vat-2026-2026-12-06.csv");
    expect(reportFileName({ id: "epr" }, { lang: "es", year: 2026, today: "2026-12-06" })).toBe("ecc-informe-epr-2026-12-06.csv");
    expect(reportFileName({ id: "countries" }, { lang: "en", year: 2025, today: "2026-12-06" })).toMatch(/^[a-z0-9.-]+$/);
  });
});
