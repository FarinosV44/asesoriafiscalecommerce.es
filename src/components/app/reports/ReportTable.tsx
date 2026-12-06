import { cn } from "@/lib/cn";
import { displayCell } from "@/lib/reports/display";
import type { PlatformLang } from "@/lib/platform-lang";
import type { Report } from "@/server/reports/types";

/**
 * Tabla de un informe para la ficha (pantalla e impresión): HTML semántico, con `caption`, `th scope` y las cifras alineadas a la derecha.
 * En pantalla se desplaza dentro de su propio contenedor si no cabe (la página nunca desborda); al imprimir se ve entera y una fila no se
 * parte entre dos páginas. La última fila de un informe con totales va en negrita.
 */
export function ReportTable({ report, lang }: { report: Report; lang: PlatformLang }) {
  const last = report.rows.length - 1;
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <table className="w-full border-collapse text-left text-sm" data-testid={`report-table-${report.id}`}>
        <caption className="sr-only">{report.subtitle ? `${report.title} (${report.subtitle})` : report.title}</caption>
        <thead>
          <tr className="border-sand-500 border-b-2">
            {report.columns.map((h, i) => (
              <th key={h} scope="col" className={cn("text-ink-900 px-3 py-2 align-bottom font-semibold", report.numeric.includes(i) && "text-right")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {report.rows.map((row, r) => {
            const total = report.totalRow === true && r === last;
            return (
              <tr key={r} className={cn("border-sand-300 border-b align-top print:break-inside-avoid", total && "bg-cream-100 font-semibold")}>
                {report.columns.map((h, i) => {
                  const text = displayCell(row[i] ?? null, lang);
                  const cls = cn("wrap-anywhere px-3 py-2", report.numeric.includes(i) && "text-right tabular-nums");
                  return i === 0 ? (
                    <th key={h} scope="row" className={cn(cls, "text-ink-900 font-semibold")}>
                      {text}
                    </th>
                  ) : (
                    <td key={h} className={cls}>
                      {text}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
