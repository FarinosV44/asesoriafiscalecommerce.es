import { reasonText } from "@/components/app/CountryStatusCard";
import { eprCopy } from "@/content/platform/epr-copy";
import { homeCopy } from "@/content/platform/home-copy";
import {
  vatDataNotes,
  vatExcludedItems,
  vatProfileNote,
} from "@/lib/app/vat-notes";
import {
  REPORT_IDS,
  reportsCopy,
  type ReportId,
} from "@/content/platform/reports-copy";
import { registrationsCopy } from "@/content/platform/registrations-copy";
import { vatCopy } from "@/content/platform/vat-copy";
import { formatEuros } from "@/lib/app/format";
import { formatRate, quarterLabel, buildVatYearView } from "@/lib/app/vat-view";
import type { Cell } from "@/lib/reports/csv";
import type { PlatformLang } from "@/lib/platform-lang";
import { countryLabel } from "@/rules/countries";
import {
  registrationLabel,
  registrationStatusLabel,
} from "@/rules/registrations";
import { statusCatalog } from "@/rules/status-text";
import { itemsInWindow, type CalendarItem } from "@/server/calendar/items";
import {
  lightLabel,
  type RegistrationDisplay,
  type StatusView,
} from "@/server/app/status-core";
import type { EprView } from "@/server/epr/page-data";
import type { ProductsView } from "@/server/products/page-data";
import type { VatView } from "@/server/vat/page-data";
import type { Report, ReportsInput } from "./types";

/**
 * Armado de los informes (unidad REPORTS), de los datos ya leídos a tablas listas para pintar o para el CSV. PURO: sin Next, sin Supabase
 * y sin reloj (`today` entra por parámetro). NO calcula ningún criterio ni ningún IVA: cada tabla es una proyección de lo que ya devuelven
 * los módulos de las pantallas hermanas (estado por país, calendario, umbral, `estimateVat`, resumen de EPR y lista GPSR).
 *
 * Qué entra: SOLO lo que la empresa introdujo y lo que los módulos derivan de ello (países, registros con su número, plazos, importes
 * por país de destino, cantidades, nombre y SKU de producto). Nada de datos de las personas (correos, nombres de usuario), ni de la
 * cuenta de facturación, ni notas libres de los registros o de los productos.
 */

const money = (cents: number): Cell => ({ num: cents / 100, decimals: 2 });
const date = (d: string | null): Cell => (d ? { date: d } : null);

function base(
  id: ReportId,
  lang: PlatformLang,
): Pick<Report, "id" | "title" | "description" | "columns" | "numeric"> {
  const c = reportsCopy(lang).reports[id];
  const numeric: Record<ReportId, readonly number[]> = {
    countries: [2, 3],
    registrations: [],
    deadlines: [6],
    threshold: [1],
    vat: [4, 5],
    epr: [4, 5],
    gpsr: [3, 4, 5, 6],
  };
  return {
    id,
    title: c.title,
    description: c.description,
    columns: c.columns,
    numeric: numeric[id],
  };
}

export function countriesReport(
  status: StatusView,
  lang: PlatformLang,
): Report {
  const light = homeCopy(lang).countries.light;
  const rows: Cell[][] = status.statuses
    .filter((s) => s.tracked || s.reasons.length > 0)
    .map((s) => {
      const covered = s.requirements.filter(
        (r) => r.satisfied === true || r.satisfied === "user_says_not_required",
      ).length;
      return [
        countryLabel(s.country, lang),
        light[lightLabel(s)],
        { num: covered, decimals: 0 },
        { num: s.requirements.length - covered, decimals: 0 },
        s.reasons.map((r) => reasonText(lang, r)).join(" | ") || null,
      ];
    });
  const notes = statusCatalog(lang).notes;
  return {
    ...base("countries", lang),
    rows,
    notes: [notes.status, notes.sheet],
  };
}

export function registrationsReport(
  registrations: readonly RegistrationDisplay[],
  lang: PlatformLang,
): Report {
  const t = registrationsCopy(lang).table;
  const rows: Cell[][] = registrations.map((r) => {
    const status = registrationStatusLabel[lang][r.status];
    const managedBy =
      r.managedBy === "client"
        ? t.managedBy.client
        : r.managedBy === "ecc"
          ? t.managedBy.ecc
          : r.managedBy === "ecc_collaborator"
            ? t.managedBy.ecc_collaborator(r.managedByName ?? "")
            : t.managedBy.third_party(r.managedByName ?? "");
    const representative =
      r.representative === "none"
        ? t.representative.none
        : r.representative === "ecc"
          ? t.representative.ecc
          : r.representative === "ecc_collaborator"
            ? t.representative.ecc_collaborator(r.representativeName ?? "")
            : t.representative.third_party(r.representativeName ?? "");
    return [
      countryLabel(r.country, lang),
      registrationLabel(r.country, r.kind, r.stream, lang),
      r.identifier,
      r.expired ? `${status} · ${t.expired}` : status,
      date(r.requestedOn),
      date(r.grantedOn),
      date(r.validUntil),
      managedBy,
      representative,
    ];
  });
  return {
    ...base("registrations", lang),
    rows,
    notes: [statusCatalog(lang).notes.sheet],
  };
}

export function deadlinesReport(
  items: readonly CalendarItem[],
  lang: PlatformLang,
): Report {
  const l = reportsCopy(lang).labels;
  const rows: Cell[][] = itemsInWindow(items, { back: 365, ahead: 365 }).map(
    (i) => [
      date(i.date),
      i.country ? countryLabel(i.country, lang) : null,
      i.model,
      i.period,
      i.title,
      i.state === "overdue"
        ? l.overdue
        : i.state === "due_soon"
          ? l.due_soon
          : l.open,
      { num: i.daysLeft, decimals: 0 },
    ],
  );
  const notes = statusCatalog(lang).notes;
  return {
    ...base("deadlines", lang),
    rows,
    notes: [notes.calendar, notes.calendarScope, notes.noFiling],
  };
}

export function thresholdReport(
  status: StatusView,
  lang: PlatformLang,
): Report {
  const c = reportsCopy(lang).reports.threshold;
  const catalog = statusCatalog(lang);
  const th = status.threshold;
  const rows: Cell[][] = th.byDestination.map((d) => [
    countryLabel(d.country, lang),
    money(d.cents),
  ]);
  const notes = [`${c.state}: ${catalog.thresholdState[th.state]}`, th.message];
  if (th.state !== "not_applicable") {
    notes.push(
      c.percent(th.percent),
      c.previous(th.year - 1, formatEuros(th.previousYearCents, lang)),
    );
    for (const w of th.warnings)
      notes.push(catalog.thresholdWarning(w, { year: th.year }));
  }
  notes.push(catalog.notes.oss);
  return {
    ...base("threshold", lang),
    subtitle: c.year(th.year),
    rows:
      rows.length > 0 ? [...rows, [c.total, money(th.currentYearCents)]] : rows,
    totalRow: rows.length > 0,
    notes,
  };
}

export function vatReport(
  vat: VatView,
  year: number,
  lang: PlatformLang,
): Report {
  const c = reportsCopy(lang).reports.vat;
  const copy = vatCopy(lang);
  const view = buildVatYearView(vat.estimate, year, lang);
  const completeness = (cents: number, complete: boolean): string =>
    complete
      ? reportsCopy(lang).labels.yes
      : cents === 0
        ? reportsCopy(lang).labels.no
        : c.partial;
  const vatCell = (cents: number, complete: boolean): Cell =>
    !complete && cents === 0 ? null : money(cents);
  const rows: Cell[][] = view.quarters.map((q) => [
    quarterLabel(q.quarter, lang),
    countryLabel(q.country, lang),
    c.regime[q.regime],
    q.ratePcts.map((p) => formatRate(p, lang)).join(" / "),
    money(q.baseCents),
    vatCell(q.vatCents, q.vatComplete),
    completeness(q.vatCents, q.vatComplete),
  ]);
  if (rows.length > 0)
    rows.push([
      c.total,
      null,
      null,
      null,
      money(view.totals.baseCents),
      vatCell(view.totals.vatCents, view.totals.vatComplete),
      completeness(view.totals.vatCents, view.totals.vatComplete),
    ]);
  const notes = [...new Set(vat.estimate.caveats)].map((k) => copy.notes[k]);
  // El aviso de «no es una declaración» va siempre primero y una sola vez.
  notes.sort(
    (a, b) =>
      Number(b === copy.notes.estimate_not_a_filing) -
      Number(a === copy.notes.estimate_not_a_filing),
  );
  // Lo mismo que avisa la pantalla `/app/iva/`, de la misma fuente: datos que no entran o se suman, stock tratado como local, perfil
  // incompleto, lo que el módulo deja fuera y que solo las filas de Destino van en la declaración del OSS.
  notes.push(...vatDataNotes(vat, lang).map((n) => n.text));
  if (!vat.profileComplete) notes.push(vatProfileNote(lang));
  for (const i of vatExcludedItems(vat.estimate, lang))
    notes.push(`${vatCopy(lang).excluded.title}: ${i.label} (${i.detail})`);
  if (rows.length > 0) notes.push(vatCopy(lang).byQuarter.ossRows);
  notes.push(
    c.oss(vat.ossApplied),
    c.version(
      vat.estimate.versions.estimate,
      vat.estimate.versions.ratesChecked,
    ),
  );
  return {
    ...base("vat", lang),
    subtitle: c.year(year),
    rows,
    totalRow: rows.length > 0,
    notes,
  };
}

const quantityDecimals = (n: number): number => (Number.isInteger(n) ? 0 : 3);

export function eprReport(epr: EprView, lang: PlatformLang): Report {
  const c = reportsCopy(lang).reports.epr;
  const rows: Cell[][] = [];
  for (const r of epr.summary.rows) {
    const common = [
      r.countryName,
      r.streamName,
      r.registration.label,
      c.periodicity[r.periodicity],
    ];
    const missing = r.missingPeriods.join(", ") || null;
    if (r.totals.length === 0)
      rows.push([...common, null, null, null, missing]);
    else
      r.totals.forEach((t, i) =>
        rows.push([
          ...common,
          String(t.year),
          { num: t.total, decimals: quantityDecimals(t.total) },
          c.units[t.unit],
          i === 0 ? missing : null,
        ]),
      );
  }
  // Lo mismo que avisa la pantalla `/app/epr/`, de la misma fuente: avisos de cada fila (periodos solapados, unidades mezcladas,
  // cantidades sin registro), perfil incompleto, frecuencia supuesta, lo que ECC no ofrece en RAEE y pilas y qué no hace la página.
  const e = eprCopy(lang);
  const notes: string[] = [epr.summary.notice];
  if (!epr.profileComplete) notes.push(e.obligations.noProfile);
  for (const r of epr.summary.rows)
    for (const w of r.warnings)
      notes.push(`${r.countryName} · ${r.streamName}: ${w.text}`);
  if (
    epr.summary.rows.some((r) => r.periods.length > 0 && r.periodicityAssumed)
  )
    notes.push(e.obligations.periodicity.hint);
  if (epr.summary.rows.some((r) => r.stream !== "packaging"))
    notes.push(e.help.other.text);
  notes.push(
    e.help.page.text,
    reportsCopy(lang).labels.version(epr.summary.version),
  );
  return { ...base("epr", lang), rows, notes };
}

export function gpsrReport(products: ProductsView, lang: PlatformLang): Report {
  const c = reportsCopy(lang).reports.gpsr;
  const rows: Cell[][] = products.entries.map(({ product, checklist }) => [
    product.name,
    product.sku ?? null,
    c.categories[product.category] ?? product.category,
    { num: checklist.counts.present, decimals: 0 },
    { num: checklist.counts.missing, decimals: 0 },
    { num: checklist.counts.unanswered, decimals: 0 },
    { num: checklist.counts.notApplicable, decimals: 0 },
  ]);
  const first = products.entries[0]?.checklist;
  const notes = first
    ? [first.notice, reportsCopy(lang).labels.version(first.version)]
    : [];
  return { ...base("gpsr", lang), rows, notes };
}

/**
 * Los informes pedidos, en el orden fijo de `REPORT_IDS`, de lo que haya en la entrada. Un informe cuya fuente no se leyó (porque el
 * plan no lo incluye o no se pidió) no sale: nunca se inventa una tabla vacía que parezca «sin datos».
 */
export function buildReports(
  input: ReportsInput,
  only: readonly ReportId[] = REPORT_IDS,
): Report[] {
  const { lang, status, registrations, deadlines, vat, epr, products, year } =
    input;
  const out: Report[] = [];
  for (const id of REPORT_IDS) {
    if (!only.includes(id)) continue;
    if (id === "countries" && status) out.push(countriesReport(status, lang));
    else if (id === "registrations" && registrations)
      out.push(registrationsReport(registrations, lang));
    else if (id === "deadlines" && deadlines)
      out.push(deadlinesReport(deadlines, lang));
    else if (id === "threshold" && status)
      out.push(thresholdReport(status, lang));
    else if (id === "vat" && vat) out.push(vatReport(vat, year, lang));
    else if (id === "epr" && epr) out.push(eprReport(epr, lang));
    else if (id === "gpsr" && products) out.push(gpsrReport(products, lang));
  }
  return out;
}
