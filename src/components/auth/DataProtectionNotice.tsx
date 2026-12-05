import { site } from "@/content/site";
import { authCopy } from "@/content/platform/auth-copy";
import { privacyHref } from "@/content/intl/types";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Información básica de protección de datos (primera capa del art. 11 LOPDGDD) en una sola línea de letra pequeña,
 * debajo de la casilla de aceptación. Responsable: PRAETORIA SL (datos del prestador confirmados en `src/content/site.ts`).
 * La revisión jurídica del texto sigue pendiente (docs/LEGAL-REVIEW.md).
 */
export function DataProtectionNotice({ lang }: { lang: PlatformLang }) {
  const c = authCopy(lang);
  const p = c.protection;
  return (
    <p className="text-ink-700 text-xs leading-relaxed" data-testid="data-protection-notice">
      <strong className="font-semibold">{p.controller}</strong> {site.provider.legalName} ({site.provider.brand}). <strong className="font-semibold">{p.purpose}</strong> {p.purposeText}{" "}
      <strong className="font-semibold">{p.basis}</strong> {p.basisText} <strong className="font-semibold">{p.rights}</strong> {p.rightsText}{" "}
      <a className="[overflow-wrap:anywhere] underline underline-offset-2" href={`mailto:${site.email}`}>
        {site.email}
      </a>
      . {p.more}{" "}
      <a className="underline underline-offset-2" href={privacyHref(lang)} hrefLang={lang} target="_blank" rel="noopener noreferrer">
        {p.policy}
        <span className="sr-only"> {c.common.newTab}</span>
      </a>
      .
    </p>
  );
}
