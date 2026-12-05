import { cn } from "@/lib/cn";
import type { PlanCopy } from "@/content/platform/plan-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import { integer, megabytes } from "./format";

/**
 * Piezas de «Plan y facturas» (/app/plan/): medidores de uso. Solo servidor, sin JavaScript de cliente. Con `limit: null` (cobro
 * cerrado: la plataforma no aplica topes) se enseña lo usado sin barra ni «límite alcanzado»: no se promete un tope que no se aplica.
 */
export interface Meter {
  id: "entities" | "seats" | "storage" | "imports";
  label: string;
  used: number;
  /** null = sin tope aplicado. */
  limit: number | null;
  unit: "count" | "mb";
}

const show = (m: Meter, n: number, lang: PlatformLang) =>
  m.unit === "mb" ? megabytes(n, lang) : integer(n, lang);

/**
 * `closed`: el cobro está cerrado y la plataforma no aplica topes: cada fila enseña solo la cifra y UNA nota bajo la lista dice que no
 * se aplica ningún límite (repetirlo en cada fila era ruido). `planName`: plan efectivo, para «No incluido en Gratis» (tope 0).
 * Color de la barra: neutro en el uso normal, aviso a partir del 80 % y peligro SOLO si se supera el tope (llegar justo al tope no es un error).
 */
export function UsageMeters({
  meters,
  copy,
  lang,
  closed,
  planName,
}: {
  meters: Meter[];
  copy: PlanCopy["usage"];
  lang: PlatformLang;
  closed: boolean;
  planName: string;
}) {
  if (meters.length === 0) return <p className="text-ink-700">{copy.empty}</p>;
  return (
    <>
      <ul className="space-y-5" data-testid="usage-meters">
        {meters.map((m) => {
          const pct =
            m.limit === null || m.limit === 0
              ? 0
              : Math.min(100, Math.round((m.used / m.limit) * 100));
          const over = m.limit !== null && m.limit > 0 && m.used > m.limit;
          const detail =
            m.limit === null
              ? closed
                ? show(m, m.used, lang)
                : `${show(m, m.used, lang)} · ${copy.unlimited}`
              : m.limit === 0
                ? copy.notIncluded(planName)
                : copy.of(show(m, m.used, lang), show(m, m.limit, lang));
          return (
            <li key={m.id} data-meter={m.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <p className="font-medium" id={`meter-${m.id}`}>
                  {m.label}
                </p>
                <p className="text-ink-700 text-sm tabular-nums">{detail}</p>
              </div>
              {m.limit !== null && m.limit > 0 && (
                <div
                  role="progressbar"
                  aria-labelledby={`meter-${m.id}`}
                  aria-valuemin={0}
                  aria-valuemax={m.limit}
                  aria-valuenow={Math.min(m.used, m.limit)}
                  aria-valuetext={detail}
                  className="bg-cream-200 mt-1.5 h-2 overflow-hidden rounded-full"
                >
                  <div
                    className={cn(
                      "h-full rounded-full",
                      over
                        ? "bg-danger-700"
                        : pct >= 80
                          ? "bg-warning-700"
                          : "bg-ink-700",
                    )}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {closed && (
        <p
          className="text-ink-700 mt-5 text-sm"
          data-testid="usage-no-limit-note"
        >
          {copy.noLimitNote}
        </p>
      )}
    </>
  );
}
