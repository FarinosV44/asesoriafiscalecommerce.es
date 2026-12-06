import { reportsCopy } from "@/content/platform/reports-copy";
import { toCsv } from "@/lib/reports/csv";
import type { PlatformLang } from "@/lib/platform-lang";
import type { Report } from "./types";

/**
 * Informe → archivo CSV (unidad REPORTS). Puro: la tabla es la misma que enseñan la pantalla y la ficha; aquí solo se le añade el pie
 * (título, empresa y fecha, y los avisos de estimación del informe) y se pasa por `toCsv`, que protege cada celda de texto frente a
 * fórmulas, entrecomilla bien y antepone el BOM de UTF-8.
 */
export function reportCsv(report: Report, opts: { lang: PlatformLang; company: string; today: string }): string {
  const c = reportsCopy(opts.lang);
  const title = report.subtitle ? `${report.title} (${report.subtitle})` : report.title;
  return toCsv({ columns: report.columns, rows: report.rows, footer: [c.footer.generated(title, opts.company, opts.today), ...report.notes, c.footer.pending] }, opts.lang);
}

/** Nombre del archivo: solo ASCII (va en una cabecera) y sin nada de la empresa. La estimación de IVA lleva el año. */
export function reportFileName(report: Pick<Report, "id">, opts: { lang: PlatformLang; year: number; today: string }): string {
  const prefix = opts.lang === "es" ? "ecc-informe" : "ecc-report";
  return `${prefix}-${report.id}${report.id === "vat" ? `-${opts.year}` : ""}-${opts.today}.csv`;
}
