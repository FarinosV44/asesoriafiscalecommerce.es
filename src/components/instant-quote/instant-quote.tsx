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
import { buildInstantQuote, defaultInput, instantQuoteSearch, normalizeInput, parseInstantQuoteParams, quoteFormHref, quoteNote, type QuoteRow, type ThirdPartyRow } from "@/lib/instant-quote/engine";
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
    // Se mezcla con los parámetros que ya hay (utm, etc.) y se conserva el ancla; `null` como estado: no pisa el del enrutador.
    const params = new URLSearchParams(window.location.search);
    for (const [k, v] of new URLSearchParams(instantQuoteSearch(input, lang))) params.set(k, v);
    window.history.replaceState(null, "", `${window.location.pathname}?${params.toString().replace(/%2C/gi, ",")}${window.location.hash}`);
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
              <SummaryCard label={c.quote.summary.setup} total={setup.total} none={setup.rows.length ? c.quote.summary.none : c.quote.summary.noSetup} customCount={c.quote.customCount} />
              <SummaryCard label={c.quote.summary.firstYear} total={quote.firstYear} none={c.quote.summary.none} customCount={c.quote.customCount} strong />
              <SummaryCard label={c.quote.summary.secondYear} total={quote.secondYear} none={c.quote.summary.none} customCount={c.quote.customCount} />
            </ul>
            <p className="text-ink-500 -mt-4 text-sm">{c.quote.summary.fromNote}</p>

            <Section title={c.quote.sections.setup.title} intro={c.quote.sections.setup.intro}>
              {setup.rows.length ? <QuoteTable rows={setup.rows} lang={lang} href={href} total={setup.total} /> : <p className="text-ink-500">{c.quote.noSetup}</p>}
            </Section>

            <Section title={c.quote.sections.year1.title} intro={c.quote.sections.year1.intro}>
              {year1.rows.length ? <QuoteTable rows={year1.rows} lang={lang} href={href} total={year1.total} /> : <p className="text-ink-500">{c.quote.noRecurring}</p>}
            </Section>

            {year2.rows.length ? (
              <Section title={c.quote.sections.year2.title} intro={c.quote.sections.year2.intro}>
                <QuoteTable rows={year2.rows} lang={lang} href={href} total={year2.total} compact />
              </Section>
            ) : null}

            <Section title={c.quote.thirdParty.title} intro={c.quote.thirdParty.intro}>
              {quote.thirdParty.length ? <CostList rows={quote.thirdParty} quoteText={c.quote.thirdParty.quote} /> : <p className="text-ink-500">{c.quote.thirdParty.none}</p>}
            </Section>

            {quote.direct.length ? (
              <Section title={c.quote.thirdParty.directTitle} intro={c.quote.thirdParty.directIntro}>
                <CostList rows={quote.direct} quoteText={c.quote.thirdParty.quote} />
              </Section>
            ) : null}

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

function CostList({ rows, quoteText }: { rows: ThirdPartyRow[]; quoteText: string }) {
  return (
    <ul className="border-sand-300 divide-sand-300 bg-cream-50 divide-y rounded-[var(--radius-card)] border">
      {rows.map((t) => (
        <li key={t.id} className="grid gap-1 p-4 sm:grid-cols-[1fr_auto] sm:gap-6 sm:px-6">
          <div className="min-w-0">
            <p className="font-semibold text-balance">{t.label}</p>
            {t.note ? <p className="text-ink-500 mt-0.5 text-sm">{t.note}</p> : null}
          </div>
          <p className="text-ink-900 font-semibold sm:text-right">{t.amount ?? quoteText}</p>
        </li>
      ))}
    </ul>
  );
}

/** Celda con su etiqueta visible solo cuando la fila es una tarjeta (menos de lg). La etiqueta es decorativa: el lector de pantalla ya tiene la cabecera de columna. */
function Cell({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <td role="cell" className={cn("block px-4 py-2 lg:table-cell lg:align-top print:table-cell", className)}>
      <span aria-hidden="true" className="text-ink-500 mb-0.5 block text-xs font-semibold lg:hidden print:hidden">
        {label}
      </span>
      {children}
    </td>
  );
}

/**
 * Tabla desglosada. Desde lg es una tabla de verdad; por debajo, cada fila pasa a tarjeta con la etiqueta de cada celda, y los roles ARIA
 * mantienen la semántica de tabla aunque el CSS cambie el `display`. Al imprimir vuelve a ser tabla. Si aun así no cupiera, se desplaza en horizontal.
 */
function QuoteTable({ rows, lang, href, total, compact }: { rows: QuoteRow[]; lang: QuoteLang; href: string; total: { text: string | null; custom: number }; compact?: boolean }) {
  const c = INSTANT_QUOTE_COPY[lang].quote;
  const head = "px-4 py-3 text-xs font-semibold tracking-wide uppercase";
  return (
    <div className="border-sand-300 bg-cream-50 overflow-x-auto rounded-[var(--radius-card)] border">
      <table role="table" className="block w-full text-left lg:table print:table">
        <thead role="rowgroup" className="bg-cream-200 text-ink-700 max-lg:sr-only print:not-sr-only print:table-header-group lg:table-header-group">
          <tr role="row" className="lg:table-row">
            <th role="columnheader" scope="col" className={head}>
              {c.columns.item}
            </th>
            {compact ? null : (
              <th role="columnheader" scope="col" className={cn(head, "lg:w-40")}>
                {c.columns.quantity}
              </th>
            )}
            {compact ? null : (
              <th role="columnheader" scope="col" className={cn(head, "lg:w-56")}>
                {c.columns.price}
              </th>
            )}
            <th role="columnheader" scope="col" className={cn(head, "lg:w-44")}>
              {c.columns.amount}
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="divide-sand-300 block divide-y lg:table-row-group print:table-row-group">
          {rows.map((r) => (
            <tr key={r.id} role="row" className="block break-inside-avoid py-2 lg:table-row print:table-row">
              <Cell label={c.columns.item} className="min-w-0">
                <p className="font-semibold text-balance">{r.label}</p>
                <p className="mt-1.5 flex flex-wrap gap-1.5">
                  <span className={cn(badge, requirementCls[r.requirement])}>{c.requirement[r.requirement]}</span>
                  {r.prior ? <span className={cn(badge, "bg-sand-300 text-ink-900")}>{c.prior}</span> : null}
                </p>
                {r.note ? <p className="text-ink-700 mt-1.5 text-sm">{r.note}</p> : null}
                {compact ? null : <p className="text-ink-500 mt-1.5 text-sm">{r.why}</p>}
              </Cell>
              {compact ? null : <Cell label={c.columns.quantity}>{r.quantity}</Cell>}
              {compact ? null : (
                <Cell label={c.columns.price}>
                  {r.price ?? <CustomCell href={href} lang={lang} />}
                  {r.alt ? <span className="text-ink-500 mt-1 block text-sm">{r.alt}</span> : null}
                </Cell>
              )}
              <Cell label={c.columns.amount} className="font-semibold">
                {r.amount ?? (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">{c.custom}</span>
                  </>
                )}
              </Cell>
            </tr>
          ))}
        </tbody>
        {total.text ? (
          <tfoot role="rowgroup" className="bg-cream-200 block lg:table-footer-group print:table-footer-group">
            <tr role="row" className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-3 lg:table-row print:table-row">
              <th role="rowheader" scope="row" colSpan={compact ? 1 : 3} className="p-0 text-left font-semibold lg:px-4 lg:py-3 lg:text-right">
                {c.total}
              </th>
              <td role="cell" className="p-0 lg:px-4 lg:py-3">
                <span className="font-display block text-lg font-bold">{total.text}</span>
                {total.custom ? <span className="text-ink-700 block text-sm">{c.customCount(total.custom)}</span> : null}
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
