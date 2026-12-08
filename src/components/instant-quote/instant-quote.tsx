"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Chips } from "@/components/forms/fields";
import { Button, ButtonLink } from "@/components/ui/button";
import {
  DEFAULT_NEEDS,
  INSTANT_QUOTE_COPY,
  needAvailable,
  QUOTE_CHANNELS,
  QUOTE_COMPANIES,
  QUOTE_NEEDS,
  type QuoteChannel,
  type QuoteCompany,
  type QuoteInput,
  type QuoteLang,
  type QuoteNeed,
  type Requirement,
} from "@/content/instant-quote";
import { track } from "@/lib/analytics";
import { buildInstantQuote, defaultInput, instantQuoteSearch, normalizeInput, parseInstantQuoteParams, quoteFormHref, quoteNote, type QuoteRow } from "@/lib/instant-quote/engine";
import { saveInstantQuoteNote } from "@/lib/instant-quote/note";
import { cn } from "@/lib/cn";

const box = "border-sand-300 bg-cream-50 grid gap-6 rounded-[1.75rem] border p-6 sm:p-8 print:hidden";
const badge = "inline-flex items-center rounded-pill px-2.5 py-0.5 text-xs font-semibold";
const requirementCls: Record<Requirement, string> = {
  mandatory: "bg-coral-600 text-cream-50",
  conditional: "bg-ink-900 text-cream-50",
  optional: "bg-cream-200 text-ink-700 ring-1 ring-inset ring-sand-500",
};

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * Presupuesto al instante (D-096). Todo se calcula en el navegador con `buildInstantQuote`; no se envía nada hasta que la persona pide el
 * presupuesto por correo, que abre el formulario de siempre con la selección rellenada. El primer pintado (servidor) ya trae la tabla del
 * caso habitual; la selección de la URL, si hay, se aplica al montar.
 */
export function InstantQuote({ lang }: { lang: QuoteLang }) {
  const c = INSTANT_QUOTE_COPY[lang];
  const [input, setInput] = useState<QuoteInput>(() => defaultInput());
  const [ready, setReady] = useState(false);
  const [today, setToday] = useState("");

  useEffect(() => {
    const fromUrl = parseInstantQuoteParams(new URLSearchParams(window.location.search), lang);
    if (fromUrl) setInput(fromUrl);
    setToday(new Intl.DateTimeFormat(lang === "es" ? "es-ES" : "en-GB", { dateStyle: "long" }).format(new Date()));
    setReady(true);
  }, [lang]);

  // La selección vive también en la URL (para compartirla o volver a la misma tabla); la ruta no cambia.
  useEffect(() => {
    if (!ready) return;
    window.history.replaceState(window.history.state, "", `${window.location.pathname}?${instantQuoteSearch(input, lang)}`);
  }, [input, lang, ready]);

  const quote = useMemo(() => buildInstantQuote(input, lang), [input, lang]);
  const href = useMemo(() => quoteFormHref(input, lang), [input, lang]);

  // Resumen de una línea que el formulario de presupuesto pone como mensaje inicial.
  useEffect(() => {
    if (ready) saveInstantQuoteNote(quoteNote(quote));
  }, [quote, ready]);

  const companyOptions = QUOTE_COMPANIES.map((code) => ({ code, label: c.form.company.options[code] }));
  const channelOptions = QUOTE_CHANNELS.map((code) => ({ code, label: c.form.channel.options[code] }));
  const needOptions = QUOTE_NEEDS.filter((n) => needAvailable(n, input.company)).map((code) => ({ code, label: c.form.needs.options[code] }));

  function setCompany(company: QuoteCompany) {
    setInput((cur) => {
      // Si la persona no había tocado las necesidades, se pasa a lo habitual del nuevo tipo; si las había cambiado, se respetan.
      const untouched = sameSet(cur.needs, DEFAULT_NEEDS[cur.company]);
      return normalizeInput({ ...cur, company, needs: untouched ? DEFAULT_NEEDS[company] : cur.needs });
    });
  }

  const [setup, year1, year2] = quote.sections;
  const configLine = c.quote.forConfig(c.form.company.options[quote.input.company], c.form.channel.options[quote.input.channel]);

  return (
    <div className="grid gap-8" data-print-quote>
      <div className={box}>
        <div className="grid gap-6 md:grid-cols-2">
          <Chips legend={c.form.company.legend} options={companyOptions} value={[input.company]} onChange={(v) => setCompany(v[0] as QuoteCompany)} />
          <Chips legend={c.form.channel.legend} options={channelOptions} value={[input.channel]} onChange={(v) => setInput((cur) => ({ ...cur, channel: v[0] as QuoteChannel }))} />
        </div>
        <Chips
          legend={c.form.needs.legend}
          options={needOptions}
          value={[...input.needs]}
          multiple
          multipleHint={c.form.needs.hint}
          onChange={(v) => setInput((cur) => normalizeInput({ ...cur, needs: v as QuoteNeed[] }))}
        />
      </div>

      <section className="grid gap-8" aria-labelledby="iq-heading">
        {/* Solo al imprimir: título, configuración y fecha. */}
        <div className="hidden print:block">
          <p className="font-display text-sm font-semibold tracking-wide uppercase">{c.print.title}</p>
          <p className="mt-1 text-sm">
            {configLine}
            {today ? ` · ${c.print.date} ${today}` : ""}
          </p>
          <p className="mt-1 text-xs">{c.print.source}</p>
        </div>

        <h2 id="iq-heading" className="text-display-md font-bold text-balance">
          {c.quote.heading}
        </h2>
        <p className="sr-only" role="status">
          {c.quote.summary.firstYear}: {quote.firstYear.text ?? c.quote.summary.none}
        </p>

        {quote.empty ? (
          <p className="border-sand-300 bg-cream-50 text-ink-700 rounded-[var(--radius-card)] border p-6">{c.quote.empty}</p>
        ) : (
          <>
            <ul className="grid items-stretch gap-4 sm:grid-cols-3" aria-label={c.quote.heading}>
              <SummaryCard label={c.quote.summary.setup} total={setup.total} none={c.quote.summary.none} customCount={c.quote.customCount} />
              <SummaryCard label={c.quote.summary.firstYear} total={quote.firstYear} none={c.quote.summary.none} customCount={c.quote.customCount} strong />
              <SummaryCard label={c.quote.summary.secondYear} total={quote.secondYear} none={c.quote.summary.none} customCount={c.quote.customCount} />
            </ul>
            <p className="text-ink-500 -mt-4 text-sm">{c.quote.summary.fromNote}</p>

            <Section title={c.quote.sections.setup.title} intro={c.quote.sections.setup.intro}>
              {setup.rows.length ? <QuoteTable rows={setup.rows} lang={lang} href={href} total={setup.total.text} /> : <p className="text-ink-500">{c.quote.noSetup}</p>}
            </Section>

            <Section title={c.quote.sections.year1.title} intro={c.quote.sections.year1.intro}>
              {year1.rows.length ? <QuoteTable rows={year1.rows} lang={lang} href={href} total={year1.total.text} /> : <p className="text-ink-500">{c.quote.noRecurring}</p>}
            </Section>

            {year2.rows.length ? (
              <Section title={c.quote.sections.year2.title} intro={c.quote.sections.year2.intro}>
                <QuoteTable rows={year2.rows} lang={lang} href={href} total={year2.total.text} compact />
              </Section>
            ) : null}

            <Section title={c.quote.thirdParty.title} intro={c.quote.thirdParty.intro}>
              {quote.thirdParty.length ? (
                <ul className="border-sand-300 divide-sand-300 bg-cream-50 divide-y rounded-[var(--radius-card)] border">
                  {quote.thirdParty.map((t) => (
                    <li key={t.id} className="grid gap-1 p-4 sm:grid-cols-[1fr_auto] sm:gap-6 sm:px-6">
                      <div className="min-w-0">
                        <p className="font-semibold text-balance">{t.label}</p>
                        {t.note ? <p className="text-ink-500 mt-0.5 text-sm">{t.note}</p> : null}
                      </div>
                      <p className="text-ink-900 font-semibold sm:text-right">{t.amount ?? c.quote.thirdParty.quote}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink-500">{c.quote.thirdParty.none}</p>
              )}
            </Section>

            <div className="border-sand-300 bg-cream-50 text-ink-700 grid gap-3 rounded-[var(--radius-card)] border p-6 text-sm leading-relaxed">
              <p>{c.quote.vatNote}</p>
              <p>{c.quote.disclaimer}</p>
              {quote.hasPrior ? <p>{c.quote.priorNote}</p> : null}
              <div>
                <p className="text-ink-900 font-semibold">{c.quote.legend.title}</p>
                <ul className="mt-1 grid gap-1">
                  <li>
                    <span className={cn(badge, requirementCls.mandatory)}>{c.quote.requirement.mandatory}</span> {c.quote.legend.mandatory}
                  </li>
                  <li>
                    <span className={cn(badge, requirementCls.conditional)}>{c.quote.requirement.conditional}</span> {c.quote.legend.conditional}
                  </li>
                  <li>
                    <span className={cn(badge, requirementCls.optional)}>{c.quote.requirement.optional}</span> {c.quote.legend.optional}
                  </li>
                </ul>
              </div>
            </div>
          </>
        )}

        <div className="grid gap-4 sm:grid-cols-2 sm:items-start print:hidden">
          <div className="grid gap-2">
            <ButtonLink href={href} size="lg" icon="arrowRight" onClick={() => track("instant_quote_email", { lang, company: input.company, channel: input.channel, needs: input.needs.join(",") })}>
              {c.actions.email}
            </ButtonLink>
            <p className="text-ink-500 text-sm">{c.actions.emailHint}</p>
          </div>
          <div className="grid gap-2">
            <Button variant="ghost" size="lg" icon="print" onClick={() => window.print()}>
              {c.actions.print}
            </Button>
            <p className="text-ink-500 text-sm">{c.actions.printHint}</p>
          </div>
        </div>
      </section>
    </div>
  );
}

function SummaryCard({ label, total, none, customCount, strong }: { label: string; total: { text: string | null; custom: number }; none: string; customCount: (n: number) => string; strong?: boolean }) {
  return (
    <li className={cn("flex min-w-0 flex-col justify-between gap-3 rounded-[var(--radius-card)] border p-5", strong ? "border-ink-900 bg-ink-900 text-cream-50" : "border-sand-300 bg-cream-50 text-ink-900")}>
      <p className={cn("text-sm font-semibold", strong ? "text-cream-200" : "text-ink-500")}>{label}</p>
      <p className="font-display text-2xl leading-tight font-bold [overflow-wrap:anywhere]">{total.text ?? <span className="text-base font-semibold">{none}</span>}</p>
      {total.custom ? <p className={cn("text-sm", strong ? "text-cream-200" : "text-ink-500")}>{customCount(total.custom)}</p> : null}
    </li>
  );
}

function Section({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 break-inside-avoid-page">
      <div>
        <h3 className="font-display text-xl font-semibold">{title}</h3>
        <p className="text-ink-700 mt-1">{intro}</p>
      </div>
      {children}
    </section>
  );
}

/**
 * Tabla desglosada. En pantallas estrechas cada fila pasa a tarjeta con la etiqueta de cada celda; los roles ARIA mantienen la
 * semántica de tabla aunque el CSS cambie el `display`. Al imprimir vuelve a ser tabla.
 */
function QuoteTable({ rows, lang, href, total, compact }: { rows: QuoteRow[]; lang: QuoteLang; href: string; total: string | null; compact?: boolean }) {
  const c = INSTANT_QUOTE_COPY[lang].quote;
  const cell = "block px-4 py-2 md:table-cell md:align-top print:table-cell before:text-ink-500 before:mb-0.5 before:block before:text-xs before:font-semibold before:content-[attr(data-label)] md:before:hidden print:before:hidden";
  const head = "px-4 py-3 text-xs font-semibold tracking-wide uppercase";
  return (
    <div className="border-sand-300 bg-cream-50 overflow-hidden rounded-[var(--radius-card)] border">
      <table role="table" className="block w-full text-left md:table print:table">
        <thead role="rowgroup" className="bg-cream-200 text-ink-700 max-md:sr-only print:not-sr-only print:table-header-group md:table-header-group">
          <tr role="row" className="md:table-row">
            <th role="columnheader" scope="col" className={head}>
              {c.columns.item}
            </th>
            {compact ? null : (
              <th role="columnheader" scope="col" className={cn(head, "md:w-40")}>
                {c.columns.quantity}
              </th>
            )}
            {compact ? null : (
              <th role="columnheader" scope="col" className={cn(head, "md:w-56")}>
                {c.columns.price}
              </th>
            )}
            <th role="columnheader" scope="col" className={cn(head, "md:w-44")}>
              {c.columns.amount}
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="divide-sand-300 block divide-y md:table-row-group print:table-row-group">
          {rows.map((r) => (
            <tr key={r.id} role="row" className="block break-inside-avoid py-2 md:table-row print:table-row">
              <td role="cell" className={cn(cell, "min-w-0")} data-label={c.columns.item}>
                <p className="font-semibold text-balance">{r.label}</p>
                <p className="mt-1.5 flex flex-wrap gap-1.5">
                  <span className={cn(badge, requirementCls[r.requirement])}>{c.requirement[r.requirement]}</span>
                  {r.prior ? <span className={cn(badge, "bg-sand-300 text-ink-900")}>{c.prior}</span> : null}
                </p>
                {r.note ? <p className="text-ink-700 mt-1.5 text-sm">{r.note}</p> : null}
                {compact ? null : <p className="text-ink-500 mt-1.5 text-sm">{r.why}</p>}
              </td>
              {compact ? null : (
                <td role="cell" className={cell} data-label={c.columns.quantity}>
                  {r.quantity}
                </td>
              )}
              {compact ? null : (
                <td role="cell" className={cell} data-label={c.columns.price}>
                  {r.price ?? <CustomCell href={href} lang={lang} />}
                  {r.alt ? <span className="text-ink-500 mt-1 block text-sm">{r.alt}</span> : null}
                </td>
              )}
              <td role="cell" className={cn(cell, "font-semibold")} data-label={c.columns.amount}>
                {r.amount ?? (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">{c.custom}</span>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
        {total ? (
          <tfoot role="rowgroup" className="bg-cream-200 block md:table-footer-group print:table-footer-group">
            <tr role="row" className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-3 md:table-row print:table-row">
              <th role="rowheader" scope="row" colSpan={compact ? 1 : 3} className="p-0 text-left font-semibold md:px-4 md:py-3 md:text-right">
                {c.total}
              </th>
              <td role="cell" className="font-display p-0 text-lg font-bold md:px-4 md:py-3">
                {total}
              </td>
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}

function CustomCell({ href, lang }: { href: string; lang: QuoteLang }) {
  const c = INSTANT_QUOTE_COPY[lang].quote;
  return (
    <>
      <span className="font-semibold">{c.custom}</span>
      <Link href={href} rel="nofollow" className="text-coral-700 mt-1 block text-sm underline underline-offset-2 print:no-underline">
        {c.customHint}
      </Link>
    </>
  );
}
