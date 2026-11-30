"use client";

import { useEffect, useMemo, useState } from "react";
import { Chips } from "@/components/forms/fields";
import { Button, ButtonLink } from "@/components/ui/button";
import { track } from "@/lib/analytics";
import { useEmbedded } from "./embed-context";
import { buildCalendar, CALENDAR_VERSION, toIcs, type CalendarInput } from "@/rules/calendar";
import { SisterReferral } from "@/components/content/sister-referral";
import { sister } from "@/content/site";
import { toolLabels, type ToolLocale } from "@/content/intl/tool-labels";
import { intentPathEn } from "@/content/intl/tool-links";
import { localiseDeadline } from "@/rules/i18n";

/**
 * Calendario fiscal de la venta internacional (issue #24, D-044). Todo se calcula en el navegador; no se envía nada.
 * Los plazos nacionales de quien vende desde España se consultan en el calendario de Asesoría Fiscal Digital.
 */
export function CalendarTool({ locale = "es" }: { locale?: ToolLocale }) {
  const L = toolLabels[locale];
  const C = L.calendar;
  const en = locale === "en";
  const monthFmt = useMemo(() => new Intl.DateTimeFormat(L.htmlLocale, { month: "long", timeZone: "UTC" }), [L.htmlLocale]);
  const dayFmt = useMemo(() => new Intl.DateTimeFormat(L.htmlLocale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }), [L.htmlLocale]);
  const embedded = useEmbedded();
  // La fecha se lee al montar: la página se genera al compilar y el año o el día pueden ser otros.
  const [today, setToday] = useState<string | null>(null);
  const [year, setYear] = useState<number | null>(null);
  useEffect(() => {
    const now = new Date().toISOString().slice(0, 10);
    setToday(now);
    setYear((y) => y ?? Number(now.slice(0, 4)));
  }, []);
  const thisYear = today ? Number(today.slice(0, 4)) : 0;
  const [on, setOn] = useState<string[]>(["oss"]);

  const input: CalendarInput = {
    esVatNonResident: on.includes("esVatNonResident"),
    oss: on.includes("oss"),
    ioss: on.includes("ioss"),
    intraEu: on.includes("intraEu"),
    intrastat: on.includes("intrastat"),
  };
  // Los plazos se calculan con las reglas (español); el texto inglés se aplica al mostrarlos y al exportar.
  const list = useMemo(() => (year ? buildCalendar(year, input).map((d) => localiseDeadline(d, locale)) : []), [year, locale, JSON.stringify(input)]); // eslint-disable-line react-hooks/exhaustive-deps
  const next = today ? list.find((d) => d.date >= today) : undefined;

  const byMonth = list.reduce<Record<string, typeof list>>((acc, d) => {
    const m = d.date.slice(0, 7);
    (acc[m] ??= []).push(d);
    return acc;
  }, {});

  if (!today || !year) return <div className="border-sand-300 bg-cream-50 h-96 animate-pulse rounded-[1.75rem] border" aria-busy="true" />;

  function download() {
    track("calendar_download", { year: year ?? undefined, count: list.length });
    const blob = new Blob([toIcs(list, new Date().toISOString(), locale)], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = C.file(year ?? 0);
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="tool-result">
      <div className="border-sand-300 bg-cream-50 grid gap-6 rounded-[1.75rem] border p-6 sm:p-8 print:hidden">
        <Chips legend={C.legend} options={C.flags} value={on} onChange={setOn} multiple multipleHint={en ? "· you can tick several" : undefined} />
        <Chips
          legend={C.year}
          options={[thisYear, thisYear + 1].map((y) => ({ code: String(y), label: String(y) }))}
          value={[String(year)]}
          onChange={(v) => setYear(Number(v[0]))}
        />
      </div>

      <div className="bg-ink-900 text-cream-50 mt-6 rounded-[1.75rem] p-7 sm:p-9">
        <p className="text-coral-500 text-xs font-semibold tracking-[0.14em] uppercase">{C.eyebrow(year)}</p>
        <h2 className="font-display mt-2 text-3xl font-semibold">{C.count(list.length)}</h2>
        {list.length === 0 ? <p className="text-cream-200 mt-3">{C.empty}</p> : null}
        {next ? (
          <p className="text-cream-200 mt-3">
            {C.next} <strong className="text-cream-50">{C.modelInline(next.model)}</strong> ({next.period}), {C.until} {dayFmt.format(new Date(`${next.date}T00:00:00Z`))}.
          </p>
        ) : null}
        <div className="mt-7 flex flex-col gap-3 sm:flex-row print:hidden">
          <Button onClick={download} icon="calendar" disabled={list.length === 0}>
            {C.add}
          </Button>
          {embedded ? null : (
            <Button variant="inverse" onClick={() => window.print()} icon="download">
              {C.save}
            </Button>
          )}
        </div>
      </div>

      <ol className="mt-8 grid gap-8">
        {Object.entries(byMonth).map(([m, items]) => (
          <li key={m}>
            <h3 className="font-display text-xl font-semibold capitalize">{monthFmt.format(new Date(`${m}-01T00:00:00Z`))}</h3>
            <ul className="divide-sand-300 border-sand-300 mt-3 divide-y border-y">
              {items.map((d) => (
                // Plazo ya vencido: texto secundario (ink-500, AA) en lugar de opacidad, que bajaba el contraste del texto.
                <li key={d.key} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3">
                  <time dateTime={d.date} className={`w-28 shrink-0 font-semibold tabular-nums ${d.date < today! ? "text-ink-500" : "text-ink-900"}`}>
                    {dayFmt.format(new Date(`${d.date}T00:00:00Z`))}
                  </time>
                  <span className={`font-medium ${d.date < today! ? "text-ink-500" : "text-ink-900"}`}>{C.model(d.model)}</span>
                  <span className={d.date < today! ? "text-ink-500" : "text-ink-700"}>
                    {d.title} · {d.period}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>

      <p className="text-ink-500 mt-8 text-sm leading-relaxed">{C.footnote(CALENDAR_VERSION)}</p>
      {embedded || en ? null : (
        <SisterReferral
          place="calendario"
          path={sister.calendarPath}
          title="¿Buscas los plazos nacionales: 303, 130, 111, 115, 390 o la renta?"
          text={`Este calendario recoge las obligaciones que trae vender a otros países. Si vendes desde España, tus plazos nacionales los tienes en el calendario fiscal de ${sister.name}, ${sister.description}.`}
          linkLabel="Ver el calendario fiscal nacional"
          className="mt-6 print:hidden"
        />
      )}
      {embedded ? null : (
        <div className="mt-6 print:hidden">
          <ButtonLink href={en ? `${intentPathEn.vat}?need=vat#quote` : "/presupuesto/?desde=calendario"} variant="secondary" icon="arrowRight">
            {C.quoteCta}
          </ButtonLink>
        </div>
      )}
    </div>
  );
}
