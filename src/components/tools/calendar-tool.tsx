"use client";

import { useEffect, useMemo, useState } from "react";
import { Chips } from "@/components/forms/fields";
import { Button, ButtonLink } from "@/components/ui/button";
import { track } from "@/lib/analytics";
import { useEmbedded } from "./embed-context";
import { buildCalendar, CALENDAR_VERSION, toIcs, type CalendarInput } from "@/rules/calendar";
import { SisterReferral } from "@/components/content/sister-referral";
import { sister } from "@/content/site";

const monthFmt = new Intl.DateTimeFormat("es-ES", { month: "long", timeZone: "UTC" });
const dayFmt = new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

const flags = [
  { code: "oss", label: "Vendo a consumidores de otros países de la UE (OSS)" },
  { code: "ioss", label: "Importo envíos de hasta 150 € (IOSS)" },
  { code: "intraEu", label: "Compro, vendo o muevo stock entre países de la UE" },
  { code: "intrastat", label: "Estoy obligado a Intrastat" },
  { code: "esVatNonResident", label: "Mi empresa está fuera de España y tiene NIF de IVA español (303 y 390)" },
] as const;

/**
 * Calendario fiscal de la venta internacional (issue #24, D-044). Todo se calcula en el navegador; no se envía nada.
 * Los plazos nacionales de quien vende desde España se consultan en el calendario de Asesoría Fiscal Digital.
 */
export function CalendarTool() {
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
  const list = useMemo(() => (year ? buildCalendar(year, input) : []), [year, JSON.stringify(input)]); // eslint-disable-line react-hooks/exhaustive-deps
  const next = today ? list.find((d) => d.date >= today) : undefined;

  const byMonth = list.reduce<Record<string, typeof list>>((acc, d) => {
    const m = d.date.slice(0, 7);
    (acc[m] ??= []).push(d);
    return acc;
  }, {});

  if (!today || !year) return <div className="border-sand-300 bg-cream-50 h-96 animate-pulse rounded-[1.75rem] border" aria-busy="true" />;

  function download() {
    track("calendar_download", { year: year ?? undefined, count: list.length });
    const blob = new Blob([toIcs(list, new Date().toISOString())], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `calendario-fiscal-${year}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="tool-result">
      <div className="border-sand-300 bg-cream-50 grid gap-6 rounded-[1.75rem] border p-6 sm:p-8 print:hidden">
        <Chips legend="¿Qué te aplica?" options={flags} value={on} onChange={setOn} multiple />
        <Chips
          legend="Año"
          options={[thisYear, thisYear + 1].map((y) => ({ code: String(y), label: String(y) }))}
          value={[String(year)]}
          onChange={(v) => setYear(Number(v[0]))}
        />
      </div>

      <div className="bg-ink-900 text-cream-50 mt-6 rounded-[1.75rem] p-7 sm:p-9">
        <p className="text-coral-500 text-xs font-semibold tracking-[0.14em] uppercase">Calendario orientativo {year}</p>
        <h2 className="font-display mt-2 text-3xl font-semibold">{list.length === 1 ? "1 plazo este año" : `${list.length} plazos este año`}</h2>
        {list.length === 0 ? <p className="text-cream-200 mt-3">Marca arriba qué obligaciones internacionales te aplican.</p> : null}
        {next ? (
          <p className="text-cream-200 mt-3">
            El próximo: <strong className="text-cream-50">{next.model === "Intrastat" ? "Intrastat" : `modelo ${next.model}`}</strong> ({next.period}), hasta el {dayFmt.format(new Date(`${next.date}T00:00:00Z`))}.
          </p>
        ) : null}
        <div className="mt-7 flex flex-col gap-3 sm:flex-row print:hidden">
          <Button onClick={download} icon="calendar" disabled={list.length === 0}>
            Añadir a mi calendario (.ics)
          </Button>
          {embedded ? null : (
            <Button variant="inverse" onClick={() => window.print()} icon="download">
              Guardar o imprimir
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
                <li key={d.key} className={`flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3 ${d.date < today! ? "opacity-55" : ""}`}>
                  <time dateTime={d.date} className="text-ink-900 w-28 shrink-0 font-semibold tabular-nums">
                    {dayFmt.format(new Date(`${d.date}T00:00:00Z`))}
                  </time>
                  <span className="text-ink-900 font-medium">{d.model === "Intrastat" ? "Intrastat" : `Modelo ${d.model}`}</span>
                  <span className="text-ink-700">
                    {d.title} · {d.period}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>

      <p className="text-ink-500 mt-8 text-sm leading-relaxed">
        Último día de cada plazo en régimen general y ejercicio natural, trasladado si cae en fin de semana o festivo nacional, salvo el modelo 369 de la OSS y el IOSS, que vence ese día aunque sea inhábil. No incluye festivos autonómicos ni locales, ni el
        IVA mensual de grandes empresas o del SII. Si domicilias el pago, el plazo acaba unos días antes. Reglas {CALENDAR_VERSION}.
      </p>
      {embedded ? null : (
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
          <ButtonLink href="/presupuesto/?desde=calendario" variant="secondary" icon="arrowRight">
            Que nos encarguemos nosotros de estos plazos
          </ButtonLink>
        </div>
      )}
    </div>
  );
}
