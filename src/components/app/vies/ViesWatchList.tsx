import { Pill, type PillTone } from "@/components/app/ui";
import { viesCopy } from "@/content/platform/vies-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import { displayVat } from "@/lib/vies/format";
import type { WatchCheckRow, WatchRow, WatchStatus } from "@/server/vies/watch-service";
import { ViesRemoveButton } from "./ViesRemoveButton";

const TONE: Record<WatchStatus, PillTone> = { active: "ok", not_active: "warn", rejected: "neutral" };

/** Fecha y hora en Madrid, como el resto de la plataforma. */
function when(iso: string | null, lang: PlatformLang): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat(lang === "es" ? "es-ES" : "en-GB", { timeZone: "Europe/Madrid", dateStyle: "medium", timeStyle: "short" }).format(d);
}

/**
 * Los números vigilados de la empresa, en una lista de tarjetas que se adapta de 320 px en adelante (sin tabla ancha). Cada número lleva su
 * estado como texto más icono (nunca solo color), la última respuesta clara del VIES, el cambio más reciente y su historial de estados.
 * Quitar solo lo ofrece quien puede gestionar la empresa.
 */
export function ViesWatchList({ lang, entityId, rows, history, canManage }: { lang: PlatformLang; entityId: string; rows: WatchRow[]; history: Map<string, WatchCheckRow[]>; canManage: boolean }) {
  const c = viesCopy(lang).list;
  return (
    <ul className="grid gap-3" data-testid="vies-list">
      {rows.map((r) => {
        const vat = displayVat(r.country, r.number);
        const checked = when(r.checkedAt, lang);
        const changed = r.previousStatus && r.status !== "rejected" ? when(r.changedAt, lang) : null;
        const past = history.get(r.id) ?? [];
        return (
          <li key={r.id} className="border-sand-300 bg-cream-50 min-w-0 rounded-card border p-4 sm:p-5" data-testid="vies-item">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
              <div className="min-w-0 space-y-2">
                <p className="font-mono text-base font-semibold wrap-anywhere">{vat}</p>
                {r.status ? <Pill tone={TONE[r.status]}>{c.status[r.status]}</Pill> : <Pill tone="neutral">{c.notYet}</Pill>}
                {r.status === "rejected" && <p className="text-ink-700 max-w-prose text-sm">{c.rejectedNote}</p>}
                <dl className="text-ink-700 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-ink-500 text-xs">{c.columns.checked}</dt>
                    <dd>{checked ?? c.never}</dd>
                  </div>
                  {changed && r.previousStatus && (
                    <div>
                      <dt className="text-ink-500 text-xs">{c.columns.changed}</dt>
                      <dd>
                        {changed}. {c.previous(c.status[r.previousStatus])}
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
              {canManage && <ViesRemoveButton lang={lang} entityId={entityId} id={r.id} label={vat} />}
            </div>
            {past.length > 0 && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer font-medium">{c.historyTitle}</summary>
                <ol className="text-ink-700 mt-2 grid gap-1">
                  {past.map((h) => (
                    <li key={`${h.watchId}-${h.checkedAt}`} className="flex flex-wrap gap-x-3">
                      <span className="tabular-nums">{when(h.checkedAt, lang)}</span>
                      <span>{c.status[h.status]}</span>
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}
