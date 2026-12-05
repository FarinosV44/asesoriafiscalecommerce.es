import { homeCopy, type LightKey } from "@/content/platform/home-copy";
import { formatDay } from "@/lib/app/format";
import type { PlatformLang } from "@/lib/platform-lang";
import { countryLabel } from "@/rules/countries";
import type { CountryStatus } from "@/rules/status";
import { statusCatalog } from "@/rules/status-text";
import { countryHref, lightLabel, REASONS_ON_CARD } from "@/server/app/status-core";
import { buttonClasses } from "@/components/ui/button";
import { AppLink } from "./ui/app-link";
import { Pill, type PillTone } from "./ui/pill";

const TONE: Record<LightKey, PillTone> = { green: "ok", amber: "warn", red: "stop", no_data: "info", nothing_to_track: "neutral", not_tracked: "neutral" };

/** Texto de un motivo del semáforo, con el número cuando la fila agrupa varios (vencidos sin confirmar). */
export function reasonText(lang: PlatformLang, r: CountryStatus["reasons"][number]): string {
  const base = statusCatalog(lang).reason[r.code];
  return r.count && r.count > 1 ? `${base} (${r.count})` : base;
}

/**
 * Tarjeta de estado de un país: nombre, píldora con texto e icono (nunca solo color), los primeros motivos, el próximo plazo y
 * el enlace al detalle. Pensada para una rejilla: ocupa toda la altura de su celda y el pie queda pegado abajo. Es una estimación
 * según los datos introducidos; la nota con las versiones va en la sección que la contiene.
 */
export function CountryStatusCard({ status, lang }: { status: CountryStatus; lang: PlatformLang }) {
  const c = homeCopy(lang).countries;
  const key = lightLabel(status);
  const name = countryLabel(status.country, lang);
  const shown = status.reasons.slice(0, REASONS_ON_CARD);
  const hidden = status.reasons.length - shown.length;
  const empty = key === "green" || key === "nothing_to_track" || key === "not_tracked" ? c.noReasons[key] : null;
  return (
    <li data-testid="country-card" data-country={status.country} data-light={status.light} className="border-sand-300 bg-cream-50 shadow-soft rounded-card flex h-full min-w-0 flex-col border p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <h3 className="wrap-anywhere min-w-0 text-lg leading-snug font-semibold">{name}</h3>
        <Pill tone={TONE[key]} className="whitespace-normal">
          {c.light[key]}
        </Pill>
      </div>
      <div className="mt-3 flex-1">
        {shown.length > 0 ? (
          <ul className="text-ink-700 list-disc space-y-1.5 pl-5 text-[0.95rem]">
            {shown.map((r) => (
              <li key={`${r.code}|${r.ref ?? ""}`} className="wrap-anywhere">
                {reasonText(lang, r)}
              </li>
            ))}
            {hidden > 0 && <li className="list-none text-sm font-medium">{c.moreReasons(hidden)}</li>}
          </ul>
        ) : (
          empty && <p className="text-ink-700 text-[0.95rem]">{empty}</p>
        )}
      </div>
      <div className="mt-4 space-y-1 text-sm">
        {status.nextDeadline && (
          <p className="text-ink-700 wrap-anywhere">{c.nextDeadline(formatDay(status.nextDeadline.date, lang), `${status.nextDeadline.model} ${status.nextDeadline.title}`)}</p>
        )}
        {status.tracked && <p className="text-ink-500">{c.registrations(status.registrations.length)}</p>}
      </div>
      <div className="mt-4 pt-1">
        <AppLink href={countryHref(status.country)} className={buttonClasses({ variant: "ghost", size: "md", className: "w-full" })}>
          <span className="wrap-anywhere">{c.viewLabel(name)}</span>
        </AppLink>
      </div>
    </li>
  );
}
