import { reportsCopy } from "@/content/platform/reports-copy";
import { reportCsvHref } from "@/lib/reports/links";
import type { PlatformLang } from "@/lib/platform-lang";
import { dataRowCount, type Report } from "@/server/reports/types";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "../ui/card";
import { AppIcon } from "../ui/icons";
import { Pill } from "../ui/pill";

/**
 * Los informes disponibles, en una rejilla de tarjetas de la misma altura (la descarga queda pegada abajo en todas). La descarga es un
 * enlace normal `<a>` y NO `next/link`: un `Link` precarga la ruta y dispararía la descarga (y el limitador) sin que nadie haya pulsado.
 * Es secundaria: la acción principal de la pantalla es abrir la ficha imprimible.
 */
export function ReportsList({
  reports,
  lang,
  entityId,
  year,
}: {
  reports: readonly Report[];
  lang: PlatformLang;
  entityId: string;
  year: number;
}) {
  const c = reportsCopy(lang).list;
  return (
    <>
      {/* Las tarjetas llevan h3: sin un h2 delante, la jerarquía saltaría de h1 a h3 (axe `heading-order`). */}
      <h2 className="sr-only">{reportsCopy(lang).page.listLabel}</h2>
      <ul
        className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3"
        data-testid="reports-list"
      >
        {reports.map((r) => {
          const rows = dataRowCount(r);
          return (
            <li key={r.id} className="min-w-0" data-testid={`report-${r.id}`}>
              <Card
                title={r.title}
                description={r.description}
                fill
                headingLevel={3}
              >
                <div className="mt-auto flex flex-col gap-4 pt-2">
                  <p className="text-ink-700 flex flex-wrap items-center gap-2 text-sm">
                    <Pill
                      tone={rows > 0 ? "info" : "neutral"}
                      testId={`report-${r.id}-rows`}
                    >
                      {rows > 0 ? c.rows(rows) : c.empty}
                    </Pill>
                    {r.subtitle && <span>{r.subtitle}</span>}
                  </p>
                  <a
                    href={reportCsvHref(
                      entityId,
                      r.id,
                      r.id === "vat" ? year : undefined,
                    )}
                    aria-label={c.downloadLabel(r.title)}
                    className={buttonClasses({
                      variant: "ghost",
                      className: "w-full",
                    })}
                    data-testid={`report-${r.id}-csv`}
                  >
                    <AppIcon name="download" className="size-4" />
                    {c.download}
                  </a>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </>
  );
}
