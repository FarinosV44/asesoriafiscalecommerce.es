import type { PlatformLang } from "@/lib/platform-lang";
import { compareCountries } from "@/rules/countries";
import type { EstimateLine, HintCode, RegistrationHint, Regime, ThresholdYear, VatEstimate } from "@/rules/vat-estimate";

/**
 * Vista de un año de la estimación de IVA (unidad VATEST-UI). El módulo calcula todos los años de una vez; la pantalla enseña uno. Aquí
 * solo se filtra y se suma lo que el módulo ya devuelve (líneas redondeadas a céntimo, como dice APP-DESIGN §4.8): no se recalcula ningún
 * tipo ni ningún IVA. Puro y sin imports de servidor.
 */

export type VatCountryRow = { country: string; regimes: Regime[]; baseCents: number; vatCents: number; vatComplete: boolean };
export type VatQuarterRow = {
  key: string;
  /** `AAAA-Qn`. */
  quarter: string;
  country: string;
  regime: Regime;
  /** Tipos distintos de las líneas del trimestre (casi siempre uno; `null` = sin tipo en el repositorio). */
  ratePcts: Array<number | null>;
  baseCents: number;
  vatCents: number;
  vatComplete: boolean;
};
export type VatQuarterTotal = { quarter: string; baseCents: number; vatCents: number; vatComplete: boolean };

export type VatYearView = {
  year: number;
  /** Hay alguna venta estimada ese año. */
  hasSales: boolean;
  countries: VatCountryRow[];
  quarters: VatQuarterRow[];
  quarterTotals: VatQuarterTotal[];
  totals: { baseCents: number; vatCents: number; vatComplete: boolean };
  threshold: ThresholdYear | null;
  hints: RegistrationHint[];
};

const REGIME_ORDER: readonly Regime[] = ["domestic", "local_stock", "origin", "destination"];
const regimeRank = (r: Regime) => REGIME_ORDER.indexOf(r);

/** Años que se pueden elegir: los que tienen estimación o umbral en el módulo (siempre incluye el año en curso), del más reciente al más antiguo. */
export function availableYears(estimate: Pick<VatEstimate, "threshold">): number[] {
  return [...new Set(estimate.threshold.years.map((y) => y.year))].sort((a, b) => b - a);
}

export function buildVatYearView(estimate: VatEstimate, year: number, lang: PlatformLang): VatYearView {
  const prefix = `${year}-Q`;
  const periods = estimate.periods.filter((p) => p.period.startsWith(prefix));

  const byCountry = new Map<string, VatCountryRow>();
  for (const p of periods) {
    const row = byCountry.get(p.country) ?? { country: p.country, regimes: [], baseCents: 0, vatCents: 0, vatComplete: true };
    if (!row.regimes.includes(p.regime)) row.regimes.push(p.regime);
    row.baseCents += p.baseCents;
    row.vatCents += p.vatCents;
    row.vatComplete = row.vatComplete && p.vatComplete;
    byCountry.set(p.country, row);
  }
  const countries = [...byCountry.values()].map((r) => ({ ...r, regimes: [...r.regimes].sort((a, b) => regimeRank(a) - regimeRank(b)) })).sort((a, b) => compareCountries(a.country, b.country, lang));

  const linesOf = (country: string, quarter: string, regime: Regime): EstimateLine[] => estimate.lines.filter((l) => l.country === country && l.quarter === quarter && l.regime === regime);
  const quarters: VatQuarterRow[] = periods
    .map((p) => {
      const rates: Array<number | null> = [];
      for (const l of linesOf(p.country, p.period, p.regime)) if (!rates.includes(l.ratePct)) rates.push(l.ratePct);
      return { key: `${p.period}|${p.country}|${p.regime}`, quarter: p.period, country: p.country, regime: p.regime, ratePcts: rates, baseCents: p.baseCents, vatCents: p.vatCents, vatComplete: p.vatComplete };
    })
    .sort((a, b) => (a.quarter < b.quarter ? -1 : a.quarter > b.quarter ? 1 : compareCountries(a.country, b.country, lang) || regimeRank(a.regime) - regimeRank(b.regime)));

  const quarterTotals = new Map<string, VatQuarterTotal>();
  for (const q of quarters) {
    const t = quarterTotals.get(q.quarter) ?? { quarter: q.quarter, baseCents: 0, vatCents: 0, vatComplete: true };
    t.baseCents += q.baseCents;
    t.vatCents += q.vatCents;
    t.vatComplete = t.vatComplete && q.vatComplete;
    quarterTotals.set(q.quarter, t);
  }

  return {
    year,
    hasSales: countries.length > 0,
    countries,
    quarters,
    quarterTotals: [...quarterTotals.values()],
    totals: countries.reduce<VatYearView["totals"]>((t, c) => ({ baseCents: t.baseCents + c.baseCents, vatCents: t.vatCents + c.vatCents, vatComplete: t.vatComplete && c.vatComplete }), { baseCents: 0, vatCents: 0, vatComplete: true }),
    threshold: estimate.threshold.years.find((y) => y.year === year) ?? null,
    hints: estimate.hints.filter((h) => h.year === year),
  };
}

/** Orden en que se enseñan las indicaciones de registro del año elegido: primero las de registro y al final el aviso de IVA de origen. */
export const HINT_ORDER: readonly HintCode[] = ["non_eu_union_oss_or_local_registration", "oss_union_or_local_registration", "oss_union_registered", "local_registration_stock", "below_threshold_origin_vat"];

/** `AAAA-Qn` → `Qn AAAA` en inglés y `nT AAAA` en español (como en el calendario, `src/rules/calendar.ts`). */
export const quarterLabel = (q: string, lang: PlatformLang): string => {
  const m = /^(\d{4})-Q([1-4])$/.exec(q);
  if (!m) return q;
  return lang === "en" ? `Q${m[2]} ${m[1]}` : `${m[2]}T ${m[1]}`;
};

/** Tipo en porcentaje con la coma o el punto de cada idioma (`21 %`, `5,5 %`); `—` si no hay tipo. */
export function formatRate(pct: number | null, lang: PlatformLang): string {
  if (pct === null) return "—";
  const s = new Intl.NumberFormat(lang === "en" ? "en-IE" : "es-ES", { maximumFractionDigits: 2 }).format(pct);
  return lang === "en" ? `${s}%` : `${s} %`;
}
