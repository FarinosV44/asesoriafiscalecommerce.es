import { homeCopy } from "@/content/platform/home-copy";
import { formatEuros } from "@/lib/app/format";
import { UNCOUNTED_GROUPS, type Uncounted } from "@/lib/app/sales-uncounted";
import type { PlatformLang } from "@/lib/platform-lang";
import type { ThresholdStatus, ThresholdState } from "@/rules/status";
import { statusCatalog } from "@/rules/status-text";
import { SALES_ROUTE_READY } from "@/server/app/status-core";
import { buttonClasses } from "@/components/ui/button";
import { EstimateNote } from "./EstimateNote";
import { AppLink } from "./ui/app-link";
import { Alert } from "./ui/alert";
import { Card } from "./ui/card";
import { Pill, type PillTone } from "./ui/pill";

const TONE: Record<ThresholdState, PillTone> = { below: "ok", near: "warn", exceeded_current_year: "stop", exceeded_previous_year: "stop", not_applicable: "info" };
const BAR: Record<ThresholdState, string> = { below: "bg-success-700", near: "bg-warning-700", exceeded_current_year: "bg-danger-700", exceeded_previous_year: "bg-danger-700", not_applicable: "bg-sand-500" };

/**
 * Contador del umbral de 10.000 € de ventas a distancia en la UE (D2, `ossThreshold`). Barra con texto y cifras (nunca solo color),
 * el mensaje del estado, los avisos y la nota de estimación. Solo muestra lo que calcula `status.ts` con las ventas introducidas;
 * ningún importe sale de otra parte.
 */
export function ThresholdCard({
  threshold: th,
  lang,
  showSalesLink = true,
  uncounted = null,
}: {
  threshold: ThresholdStatus;
  lang: PlatformLang;
  /** Falso en la propia pantalla de ventas (D7): enlazarse a sí misma no sirve. */
  showSalesLink?: boolean;
  /** Filas de archivos importados que no entraron en la cifra (otra moneda, importe ilegible…): aviso permanente (D7, M2). */
  uncounted?: Uncounted | null;
}) {
  const c = homeCopy(lang).threshold;
  const uncountedNote = uncounted ? (
    <Alert live={false} tone="warn" title={c.uncountedTitle} testId="threshold-uncounted">
      {c.uncounted(
        uncounted.total,
        UNCOUNTED_GROUPS.filter((g) => uncounted.groups[g])
          .map((g) => c.uncountedReasons[g])
          .join("; "),
      )}
    </Alert>
  ) : null;
  const salesLink = SALES_ROUTE_READY && showSalesLink;
  const catalog = statusCatalog(lang);
  const applies = th.state !== "not_applicable";
  const pct = Math.max(0, Math.min(100, th.percent));
  const noSales = applies && th.currentYearCents === 0 && th.previousYearCents === 0;
  // Sin ventas registradas (este año ni el anterior) no hay contador que enseñar: «por debajo del umbral» sería afirmar algo que no sabemos.
  // Estado neutro, sin píldora de estado ni el mensaje del cálculo; la nota de estimación se mantiene.
  if (noSales) {
    return (
      <Card id="umbral" title={c.title} description={c.lead} fill testId="threshold-card">
        <div className="flex flex-1 flex-col gap-4">
          {/* M2 (TEAM-UI): el aviso «sin datos» se centra en vertical en el espacio libre (igual que el estado vacío de «Próximos plazos»).
              Orden: aviso (con el de filas sin contar de D7) y, pegado a él, el enlace a Ventas (D7); la nota de estimación queda sola al pie,
              alineada con la de la tarjeta vecina (el enlace, debajo de la nota, la subía y rompía esa alineación). */}
          <div className="flex flex-1 flex-col justify-center gap-4" data-testid="threshold-no-data-slot">
            <Alert live={false} tone="info" title={c.noSalesTitle} testId="threshold-no-data">
              {c.noSales}
            </Alert>
            {uncountedNote}
            {salesLink && (
              <div>
                <AppLink href="/app/ventas/" className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
                  {c.salesCta}
                </AppLink>
              </div>
            )}
          </div>
          <EstimateNote lang={lang} versions={th.versions} kinds={["oss"]} />
        </div>
      </Card>
    );
  }
  return (
    <Card id="umbral" title={c.title} description={c.lead} fill testId="threshold-card">
      <div className="flex flex-1 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Pill tone={TONE[th.state]} className="whitespace-normal" testId="threshold-state">
            {catalog.thresholdState[th.state]}
          </Pill>
        </div>
        {applies && (
          <div className="space-y-2">
            <p className="font-display text-[1.5rem] leading-tight font-semibold tabular-nums wrap-anywhere" data-testid="threshold-amount">
              {c.ofThreshold(formatEuros(th.currentYearCents, lang), formatEuros(th.thresholdCents, lang))}
            </p>
            <div role="meter" aria-label={c.meterLabel} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={c.percent(th.percent)} className="bg-sand-300 ring-sand-500/60 h-3 w-full overflow-hidden rounded-full ring-1 ring-inset">
              <div className={`${BAR[th.state]} h-full rounded-full`} style={{ width: `${pct}%` }} />
            </div>
            <p className="text-ink-700 text-sm">
              <span className="font-semibold">{c.thisYear}:</span> {c.percent(th.percent)}
              {th.previousYearCents > 0 && <> · {c.lastYearLine(formatEuros(th.previousYearCents, lang), th.year - 1)}</>}
            </p>
          </div>
        )}
        <p className="text-ink-900 wrap-anywhere" data-testid="threshold-message">
          {th.message}
        </p>
        {th.warnings.length > 0 && (
          <ul className="text-ink-700 list-disc space-y-1 pl-5 text-sm">
            {th.warnings.map((w) => (
              <li key={w} className="wrap-anywhere">
                {catalog.thresholdWarning(w, { year: th.year })}
              </li>
            ))}
          </ul>
        )}
        {uncountedNote}
        {th.hasOssRegistration && applies && <p className="text-ink-700 text-sm">{c.hasOss}</p>}
        {salesLink && applies && (
          <div>
            <AppLink href="/app/ventas/" className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
              {c.salesCta}
            </AppLink>
          </div>
        )}
        <EstimateNote lang={lang} versions={th.versions} kinds={["oss"]} className="mt-auto" />
      </div>
    </Card>
  );
}
