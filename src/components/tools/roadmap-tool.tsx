"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { SisterReferral } from "@/components/content/sister-referral";
import { saveDiagnosis } from "@/components/forms/diagnosis";
import { Chips } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { roadmapEs } from "@/content/roadmap-es";
import { needsOfFindings, quoteHrefEn } from "@/content/intl/tool-links";
import { track } from "@/lib/analytics";
import { toIcs } from "@/rules/calendar";
import type { Finding } from "@/rules/engine";
import { localiseDeadline } from "@/rules/i18n/core";
import {
  deadlineNoteKind,
  emptyRoadmapInput,
  evaluateRoadmap,
  phaseOrder,
  ROADMAP_CHECKED_AT,
  ROADMAP_RULES_VERSION,
  ROADMAP_SERVICES,
  ROADMAP_SOURCES,
  type Phase,
  type RoadmapChannel,
  type RoadmapCountry,
  type RoadmapDistance,
  type RoadmapEstablishment,
  type RoadmapDeadline,
  type RoadmapInput,
  type RoadmapProduct,
  type RoadmapStock,
  type RoadmapText,
  type RoadmapSupply,
  type StepFlag,
} from "@/rules/roadmap";
import { useEmbedded } from "./embed-context";
import { useToolI18n } from "./tool-i18n";
import { toneCls } from "./tone";

const box = "border-sand-300 bg-cream-50 grid gap-6 rounded-[1.75rem] border p-6 sm:p-8";
/** Día con el que se calculan los pasos antes de montar: no afecta a los pasos, solo a los plazos, que no se enseñan hasta conocer el día real. */
const FALLBACK_DAY = "2026-12-08";
/** Solo se enseñan al visitante las banderas que son un hecho sobre la norma; la revisión jurídica pendiente no (D-039). */
const visibleFlags: StepFlag[] = ["not-available", "pending-publication", "draft"];

const longDate = (iso: string, locale: string) => new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

/**
 * Hoja de ruta de lanzamiento (D-090). Todo se calcula en el navegador con `evaluateRoadmap`; no se envía nada. El idioma lo da
 * el contexto de las herramientas: sin proveedor es español, `ToolSwitchEn` aporta los textos ingleses.
 */
export function RoadmapTool() {
  const { locale, roadmap, catalog } = useToolI18n();
  const T = roadmap ?? roadmapEs;
  const en = locale === "en";
  const embedded = useEmbedded();
  const router = useRouter();
  // En español el establecimiento viene marcado (España). En inglés no: quien vende desde fuera tiene que elegirlo.
  const [est, setEst] = useState<RoadmapEstablishment | null>(en ? null : "ES");
  const [rest, setRest] = useState<Omit<RoadmapInput, "establishment">>(() => {
    const { establishment: _e, ...r } = emptyRoadmapInput;
    void _e;
    return r;
  });
  // La fecha se lee al montar: la página se genera al compilar y el día puede ser otro. Hasta entonces no se enseña ningún plazo con fecha.
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(new Date().toISOString().slice(0, 10)), []);
  const datesReady = today !== null;

  const set = <K extends keyof typeof rest>(k: K, v: (typeof rest)[K]) => setRest((s) => ({ ...s, [k]: v }));
  const input: RoadmapInput | null = est ? { establishment: est, ...rest } : null;
  const result = useMemo(() => (input ? evaluateRoadmap(input, today ?? FALLBACK_DAY) : null), [input, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const deadlines = useMemo<RoadmapDeadline[]>(
    () =>
      !datesReady
        ? []
        : (result?.deadlines ?? []).map((d) => {
            // Los plazos fiscales llevan la nota de festivos de la AEAT (la de `toIcs` por defecto); los demás, la suya.
            if (d.tax) {
              const { fallback: _f, ...x } = localiseDeadline(d, locale, catalog);
              void _f;
              return { ...d, ...x };
            }
            const x = T.deadline(d.key);
            const kind = deadlineNoteKind(d);
            const note = kind === "unconfirmed" ? T.ui.icsNoteUnconfirmed : kind === "start" ? T.ui.icsNoteStart : T.ui.icsNote;
            return { ...d, title: x.title, period: d.confirmed ? x.period : `${x.period} · ${T.ui.toConfirm}`, note };
          }),
    [result, locale, catalog, T, datesReady],
  );

  const hint = en ? T.ui.multipleHint : undefined;
  const multi = (k: "channels" | "targets" | "stock", v: string[]) => set(k, v as never);

  function download() {
    if (!deadlines.length) return;
    track("roadmap_ics", { count: deadlines.length });
    const blob = new Blob([toIcs(deadlines, new Date().toISOString(), locale)], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = T.ui.icsFile;
    a.click();
    URL.revokeObjectURL(url);
  }

  function toQuote() {
    if (!result || !input) return;
    track("tool_to_quote", { tool: "roadmap" });
    const shown = result.steps.filter((s) => s.level !== "not_applicable");
    const findings: Finding[] = shown.map((s) => {
      const tx = T.steps[s.id](result.ctx);
      return { id: s.id, area: s.area, level: s.level, title: tx.title, detail: tx.why, service: s.quote };
    });
    const services = Array.from(new Set(shown.map((s) => s.quote).filter((q): q is NonNullable<typeof q> => !!q)));
    saveDiagnosis({
      slug: "hoja-ruta-vender-europa",
      name: T.ui.resultTitle(shown.length),
      rulesVersion: ROADMAP_RULES_VERSION,
      findings,
      selection: { establishment: [input.establishment], markets: input.targets, services },
    });
    if (en) {
      const spain = input.targets.includes("ES") || input.stock.includes("ES");
      router.push(quoteHrefEn(needsOfFindings(findings, "vat", { spain })));
      return;
    }
    router.push("/presupuesto/?desde=herramienta");
  }

  const checked = longDate(ROADMAP_CHECKED_AT, T.htmlLocale);

  return (
    <div className="tool-result min-w-0">
      <div className={`${box} print:hidden`}>
        <Chips legend={T.ui.legends.establishment} options={T.options.establishment} value={est ? [est] : []} onChange={(v) => setEst(v[0] as RoadmapEstablishment)} />
        {est === "EU" ? <Chips legend={T.ui.legends.homeCountry} options={T.options.homeCountry} value={[rest.homeCountry]} onChange={(v) => set("homeCountry", v[0] as RoadmapCountry)} /> : null}
        <Chips legend={T.ui.legends.product} options={T.options.product} value={[rest.product]} onChange={(v) => set("product", v[0] as RoadmapProduct)} />
        <Chips legend={T.ui.legends.supply} options={T.options.supply} value={[rest.supply]} onChange={(v) => set("supply", v[0] as RoadmapSupply)} />
        <Chips legend={T.ui.legends.channels} multiple multipleHint={hint} options={T.options.channels} value={rest.channels} onChange={(v) => multi("channels", v as RoadmapChannel[])} />
        <Chips legend={T.ui.legends.targets} multiple multipleHint={hint} options={T.options.targets} value={rest.targets} onChange={(v) => multi("targets", v as RoadmapCountry[])} />
        <Chips legend={T.ui.legends.stock} multiple multipleHint={hint} options={T.options.stock} value={rest.stock} onChange={(v) => multi("stock", v as RoadmapStock[])} />
        <Chips legend={T.ui.legends.distance} options={T.options.distance} value={[rest.distance]} onChange={(v) => set("distance", v[0] as RoadmapDistance)} />
        <Chips legend={T.ui.legends.eudr} options={T.options.eudr} value={[rest.eudr ? "yes" : "no"]} onChange={(v) => set("eudr", v[0] === "yes")} />
      </div>

      {!result ? (
        <p className="text-ink-500 mt-6 text-sm leading-relaxed" aria-live="polite">
          {T.ui.choose}
        </p>
      ) : (
        <Result T={T} result={result} deadlines={deadlines} datesReady={datesReady} embedded={embedded} en={en} checked={checked} onIcs={download} onQuote={toQuote} />
      )}
    </div>
  );
}

function Result({
  T,
  result,
  deadlines,
  datesReady,
  embedded,
  en,
  checked,
  onIcs,
  onQuote,
}: {
  T: RoadmapText;
  result: NonNullable<ReturnType<typeof evaluateRoadmap>>;
  deadlines: RoadmapDeadline[];
  datesReady: boolean;
  embedded: boolean;
  en: boolean;
  checked: string;
  onIcs: () => void;
  onQuote: () => void;
}) {
  const { steps, later, ctx } = result;
  const counted = steps.filter((s) => s.level !== "not_applicable").length;
  let n = 0;
  const sourceIds = Array.from(new Set(steps.flatMap((s) => s.sources)));
  const dayFmt = new Intl.DateTimeFormat(T.htmlLocale, { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

  return (
    <div className="mt-6 min-w-0">
      <div className="bg-ink-900 text-cream-50 rounded-[1.75rem] p-7 sm:p-9">
        <h2 className="font-display text-3xl font-semibold" aria-live="polite">
          {T.ui.resultTitle(counted)}
        </h2>
        <p className="text-cream-200 mt-3">{T.ui.resultIntro}</p>
        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap print:hidden">
          <Button onClick={onIcs} icon="calendar" disabled={deadlines.length === 0}>
            {T.ui.ics}
          </Button>
          {embedded ? null : (
            <Button variant="inverse" onClick={() => window.print()} icon="download">
              {T.ui.print}
            </Button>
          )}
        </div>
        {datesReady && deadlines.length === 0 ? <p className="text-cream-200 mt-4 text-sm print:hidden">{T.ui.icsEmpty}</p> : null}
      </div>

      {steps.length === 0 ? <p className="text-ink-700 mt-6">{T.ui.noSteps}</p> : null}

      <div className="mt-8 grid gap-10">
        {phaseOrder.map((phase: Phase) => {
          const list = steps.filter((s) => s.phase === phase);
          if (!list.length) return null;
          return (
            <section key={phase} aria-labelledby={`rm-${phase}`}>
              <h3 id={`rm-${phase}`} className="font-display text-xl font-semibold">
                {T.phases[phase]}
              </h3>
              <ol className="mt-4 grid gap-4">
                {list.map((s) => {
                  const tx = T.steps[s.id](ctx);
                  const num = s.level === "not_applicable" ? null : ++n;
                  const flags = s.flags.filter((f) => visibleFlags.includes(f));
                  const rows: [string, string | undefined][] = [
                    [T.ui.why, tx.why],
                    [T.ui.form, tx.form],
                    [T.ui.deadline, tx.deadline],
                    [T.ui.cost, tx.cost],
                  ];
                  return (
                    <li key={s.id} className="border-sand-300 min-w-0 rounded-[1.25rem] border bg-white/60 p-5 sm:p-6" data-testid="roadmap-step" data-step={s.id}>
                      <div className="flex flex-wrap items-center gap-2">
                        {num ? <span className="bg-ink-900 text-cream-50 inline-flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums">{num}</span> : null}
                        <span className={`rounded-pill inline-block px-3 py-1 text-xs font-semibold ${toneCls[s.level]}`}>{T.levels[s.level]}</span>
                        {flags.map((f) => (
                          <span key={f} className="rounded-pill border-ink-900 text-ink-900 inline-block border px-3 py-1 text-xs font-semibold">
                            {T.flags[f]}
                          </span>
                        ))}
                      </div>
                      <h4 className="font-display mt-3 text-lg font-semibold break-words">{tx.title}</h4>
                      <dl className="mt-3 grid gap-3">
                        {rows.map(([k, v]) =>
                          v ? (
                            <div key={k} className="min-w-0">
                              <dt className="text-ink-500 text-xs font-semibold tracking-[0.1em] uppercase">{k}</dt>
                              <dd className="text-ink-700 mt-0.5 leading-relaxed break-words">{v}</dd>
                            </div>
                          ) : null,
                        )}
                      </dl>
                      {tx.note ? <p className="text-ink-500 mt-3 text-sm leading-relaxed break-words">{tx.note}</p> : null}
                      {s.services.length ? (
                        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 print:hidden">
                          <span className="text-ink-500 text-xs font-semibold tracking-[0.1em] uppercase">{T.ui.service}</span>
                          {s.services.map((k) => {
                            const svc: { es: string; en?: string } = ROADMAP_SERVICES[k];
                            const href = en ? svc.en : svc.es;
                            return href ? (
                              <Link key={k} href={href} className="text-coral-700 text-sm font-semibold underline-offset-4 hover:underline">
                                {T.services[k]}
                              </Link>
                            ) : null;
                          })}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>

      {deadlines.length ? (
        <section className="mt-10" aria-labelledby="rm-deadlines">
          <h3 id="rm-deadlines" className="font-display text-xl font-semibold">
            {T.ui.nextDeadlines}
          </h3>
          <ul className="divide-sand-300 border-sand-300 mt-3 divide-y border-y" data-testid="roadmap-deadlines">
            {deadlines.map((d) => (
              <li key={d.key} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3">
                <time dateTime={d.date} className="text-ink-900 w-40 shrink-0 font-semibold tabular-nums">
                  {dayFmt.format(new Date(`${d.date}T00:00:00Z`))}
                </time>
                <span className="text-ink-900 font-medium">{d.model}</span>
                <span className="text-ink-700 min-w-0 break-words">
                  {d.title}
                  {d.period ? ` · ${d.period}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {later.length ? (
        <section className="mt-10" aria-labelledby="rm-later">
          <h3 id="rm-later" className="font-display text-xl font-semibold">
            {T.ui.laterTitle}
          </h3>
          <p className="text-ink-700 mt-2">{T.ui.laterIntro}</p>
          <ul className="mt-4 grid items-stretch gap-4 sm:grid-cols-2" data-testid="roadmap-later">
            {later.map((id) => {
              const x = T.later[id](ctx);
              return (
                <li key={id} className="border-sand-300 bg-cream-50 h-full min-w-0 rounded-[1.25rem] border p-5">
                  <p className="font-display font-semibold break-words">{x.title}</p>
                  <p className="text-ink-700 mt-1.5 leading-relaxed break-words">{x.text}</p>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section className="mt-10" aria-labelledby="rm-sources">
        <h3 id="rm-sources" className="font-display text-xl font-semibold">
          {T.ui.sourcesTitle}
        </h3>
        <p className="text-ink-500 mt-1 text-sm">{T.ui.sourcesIntro(checked)}</p>
        <ul className="mt-3 grid gap-2 text-[0.93rem]" data-testid="roadmap-sources">
          {sourceIds.map((id) => (
            <li key={id} className="min-w-0">
              <a href={ROADMAP_SOURCES[id]} rel="noopener noreferrer" target="_blank" className="text-ink-700 hover:text-coral-700 break-words underline underline-offset-4">
                {T.sources[id]}
              </a>
            </li>
          ))}
        </ul>
      </section>

      <p className="text-ink-500 mt-8 text-sm leading-relaxed">{T.ui.scope}</p>
      {result.domesticReferral ? <p className="text-ink-500 mt-2 text-sm leading-relaxed">{T.ui.scopeDomestic}</p> : null}
      <p className="text-ink-500 mt-3 text-sm leading-relaxed">{T.ui.disclaimer(ROADMAP_RULES_VERSION)}</p>

      {embedded ? null : (
        <div className="mt-6 print:hidden">
          <Button variant="secondary" onClick={onQuote} icon="arrowRight">
            {T.ui.quoteCta}
          </Button>
        </div>
      )}
      {embedded || !result.domesticReferral ? null : (
        <SisterReferral place="hoja-de-ruta" title={T.ui.referral.title} text={T.ui.referral.text} linkLabel={T.ui.referral.linkLabel} newTabLabel={T.ui.referral.newTab} className="mt-6 print:hidden" />
      )}
    </div>
  );
}
