import { REGISTRATION_STATUSES, type RegistrationStatus } from "@/rules/registrations";
import { compareCountries, countryLabel } from "@/rules/countries";
import type { ThresholdStatus } from "@/rules/status";
import type { PlatformLang } from "@/lib/platform-lang";
import type { RegistrationDisplay, StatusView, UpcomingDeadline } from "@/server/app/status-core";

/**
 * Vista de grupo (`/app/grupo/`, D-081): una fila por empresa a partir de lo que YA calculan D5 (estado por país y registros), D6 (plazos
 * próximos) y D7 (umbral). Puro: sin React, Next ni E/S. No introduce ninguna regla: solo agrupa y cuenta lo que devuelven
 * `buildStatusView` y `displayRegistrations`.
 */
export const GROUP_COMPANY_CAP = 24;
export const GROUP_DEADLINES_SHOWN = 3;

export interface GroupDeadline {
  id: string;
  date: string;
  title: string;
  country: string | null;
  daysLeft: number;
}

export interface GroupRow {
  id: string;
  name: string;
  /** País de establecimiento (ISO). */
  country: string;
  profileComplete: boolean;
  /** Países que sigue la empresa o donde tiene registros, por nombre en el idioma. */
  countries: string[];
  /** Registros por estado (solo los estados con alguno, en el orden de `REGISTRATION_STATUSES`). */
  registrationCounts: { status: RegistrationStatus; count: number }[];
  registrationTotal: number;
  deadlines: GroupDeadline[];
  deadlinesHidden: number;
  threshold: Pick<ThresholdStatus, "state" | "percent" | "currentYearCents" | "thresholdCents">;
}

export type GroupEntry = { ok: true; row: GroupRow } | { ok: false; id: string; name: string };

export function buildGroupRow(input: { entity: { id: string; legalName: string; country: string }; view: StatusView; registrations: readonly RegistrationDisplay[]; lang: PlatformLang }): GroupRow {
  const { entity, view, registrations, lang } = input;
  const codes = new Set<string>();
  for (const s of view.statuses) if (s.tracked || s.registrations.length > 0) codes.add(s.country);
  for (const r of registrations) codes.add(r.country);
  const countries = [...codes].sort((a, b) => compareCountries(a, b, lang)).map((c) => countryLabel(c, lang));
  const counts = new Map<RegistrationStatus, number>();
  for (const r of registrations) counts.set(r.status, (counts.get(r.status) ?? 0) + 1);
  const upcoming: UpcomingDeadline[] = view.upcoming;
  return {
    id: entity.id,
    name: entity.legalName,
    country: entity.country,
    profileComplete: view.profileComplete,
    countries,
    registrationCounts: REGISTRATION_STATUSES.filter((s) => counts.has(s)).map((s) => ({ status: s, count: counts.get(s)! })),
    registrationTotal: registrations.length,
    deadlines: upcoming.slice(0, GROUP_DEADLINES_SHOWN).map((d) => ({ id: d.id, date: d.date, title: d.title, country: d.country, daysLeft: d.daysLeft })),
    deadlinesHidden: Math.max(0, upcoming.length - GROUP_DEADLINES_SHOWN),
    threshold: { state: view.threshold.state, percent: view.threshold.percent, currentYearCents: view.threshold.currentYearCents, thresholdCents: view.threshold.thresholdCents },
  };
}
