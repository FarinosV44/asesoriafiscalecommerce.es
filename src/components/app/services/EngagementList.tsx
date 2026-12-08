import { AppLink, Pill, formatMoney, type PillTone } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { servicesCopy, type EngagementStatus } from "@/content/platform/services-copy";
import { countryName } from "@/lib/auth/company";
import type { PlatformLang } from "@/lib/platform-lang";
import { isRegistrationEngagement } from "@/lib/registration/phases";
import { engagementModeView, formatDay, type EngagementView } from "@/server/services/views";

const TONE: Record<EngagementStatus, PillTone> = { sent: "info", accepted: "ok", active: "ok", suspended: "warn", ended: "neutral", declined: "neutral", cancelled: "neutral" };

const scopeLabel = (lang: PlatformLang, scope: string) => servicesCopy(lang).scopes[scope] ?? servicesCopy(lang).scopes.other!;

/**
 * Encargos con ECC, solo lectura. `full`: cada encargo con su alcance, países, cómo se presta, vigencia, cuota y hoja de encargo (pantalla de
 * Servicios). `compact`: referencia, estado y alcance (bloque de Inicio). Un encargo «propuesto» no se presenta como vigente; el enlace
 * de pago solo sale si el encargo puede cobrarse (`parseEngagement`) y se abre como enlace secundario, nunca como acción principal.
 */
export function EngagementList({ lang, engagements, variant = "full", limit }: { lang: PlatformLang; engagements: readonly EngagementView[]; variant?: "full" | "compact"; limit?: number }) {
  const c = servicesCopy(lang).overview.engagements;
  const shown = limit ? engagements.slice(0, limit) : engagements;
  return (
    <ul className="space-y-4" data-testid="engagement-list">
      {shown.map((e) => {
        const { mode, names } = engagementModeView(e);
        const scopes = e.scopes.map((s) => scopeLabel(lang, s)).join(", ");
        const header = (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 className="text-base font-semibold whitespace-nowrap" data-testid="engagement-ref">
              {e.reference}
            </h3>
            <Pill tone={TONE[e.status]}>{c.status[e.status]}</Pill>
          </div>
        );
        if (variant === "compact") {
          return (
            <li key={e.id} className="border-sand-300 rounded-card border p-4" data-testid="engagement-item">
              {header}
              <p className="text-ink-700 wrap-anywhere mt-1 text-sm">{scopes || c.noCountries}</p>
            </li>
          );
        }
        return (
          <li key={e.id} className="border-sand-300 rounded-card border p-4 sm:p-5" data-testid="engagement-item" data-status={e.status}>
            {header}
            <p className="text-ink-700 mt-1 text-sm">{c.statusHint[e.status]}</p>
            <dl className="mt-4 grid items-baseline gap-x-6 gap-y-3 sm:grid-cols-[10rem_1fr]">
              <dt className="text-ink-700 text-sm font-semibold">{c.scope}</dt>
              <dd className="wrap-anywhere">{scopes || "-"}</dd>
              <dt className="text-ink-700 text-sm font-semibold">{c.countries}</dt>
              <dd className="wrap-anywhere">{e.countries.length ? e.countries.map((x) => countryName(x, lang)).join(", ") : c.noCountries}</dd>
              <dt className="text-ink-700 text-sm font-semibold">{c.how}</dt>
              <dd className="wrap-anywhere">{c.mode(mode, names)}</dd>
              <dt className="text-ink-700 text-sm font-semibold">{c.period}</dt>
              <dd>{e.startsOn ? `${c.from(formatDay(e.startsOn, lang))}${e.endsOn ? `, ${c.until(formatDay(e.endsOn, lang))}` : `. ${c.periodOpen}`}` : c.periodOpen}</dd>
              {e.feeCents !== null && e.feeUnit && (
                <>
                  <dt className="text-ink-700 text-sm font-semibold">{c.fee}</dt>
                  <dd>{c.feeValue(formatMoney(e.feeCents / 100, { locale: lang === "en" ? "en-IE" : "es-ES" }), e.feeUnit)}</dd>
                </>
              )}
            </dl>
            <p className="text-ink-700 mt-4 text-sm">{e.letterSignedAt ? c.letterSigned(formatDay(e.letterSignedAt, lang)) : c.letterPending}</p>
            {e.includesApp && ["accepted", "active"].includes(e.status) && <p className="text-ink-700 mt-1 text-sm">{c.appIncluded}</p>}
            {isRegistrationEngagement(e.scopes) && (
            <p className="mt-4">
              <AppLink href={`/app/servicios/encargos/${e.id}/`} className={buttonClasses({ variant: "secondary", className: "w-full sm:w-auto" })} data-testid="tracker-link">
                {c.trackerLink}
                <span className="sr-only"> {e.reference}</span>
              </AppLink>
            </p>
            )}
            {e.paymentLink && (
              <p className="mt-4">
                <AppLink href={e.paymentLink} rel="noopener noreferrer" className={buttonClasses({ variant: "secondary", className: "w-full sm:w-auto" })}>
                  {c.payLink}
                  <span className="sr-only"> {e.reference}</span>
                </AppLink>
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
