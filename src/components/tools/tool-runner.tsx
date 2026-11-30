"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { channels, establishments, markets, type EstablishmentCode, type MarketCode } from "@/content/catalog";
import type { Tool } from "@/content/tools";
import { cn } from "@/lib/cn";
import { evalKindForTool, runEvaluation } from "@/rules/dispatch";
import { disclaimer, localiseFinding, localiseOption, type OptionList } from "@/rules/i18n/core";
import { crossBorderOptions } from "@/rules/quick-tools";
import {
  auditQuestions,
  emptyAnswers,
  amazonPrograms,
  evaluateAudit,
  expansionPlan,
  productTypes,
  RULES_VERSION,
  type Answers,
  type AuditAnswer,
  type Level,
} from "@/rules/engine";
import { Chips } from "@/components/forms/fields";
import { saveDiagnosis } from "@/components/forms/diagnosis";
import { useEmbedded, useLeaveTarget } from "./embed-context";
import { ExpansionResult, ExpansionTable } from "./expansion-result";
import { useToolI18n } from "./tool-i18n";
import { findingPathEn, needsOfFindings, quoteHrefEn, type IntentNeed } from "@/content/intl/tool-links";
import { track } from "@/lib/analytics";

const levelOrder: Level[] = ["identified", "possible", "review", "not_applicable"];
const levelStyle: Record<Level, string> = {
  identified: "bg-coral-500 text-ink-900",
  possible: "bg-ink-900 text-cream-50",
  review: "bg-cream-200 text-ink-900 ring-1 ring-inset ring-sand-500",
  not_applicable: "bg-transparent text-ink-500 ring-1 ring-inset ring-sand-300",
};

type Opt = { code: string; label: string };

/**
 * El idioma lo da el contexto (`useToolI18n`): español por defecto (herramientas españolas y widgets). En inglés, `tool` sigue
 * siendo la herramienta española (tipo de evaluación y pasos), `need` es la necesidad del formulario inglés a la que lleva el
 * resultado y `withPlan` añade la tabla de trámites por país al resultado.
 */
export function ToolRunner({ tool, need = "vat", withPlan = false }: { tool: Tool; need?: IntentNeed; withPlan?: boolean }) {
  const { locale, L, catalog } = useToolI18n();
  const R = L.runner;
  const en = locale === "en";
  const mh = en ? "· you can tick several" : undefined;
  const opts = (list: OptionList, base: readonly Opt[]): Opt[] => base.map((o) => ({ code: o.code, label: localiseOption(list, o.code, locale, o.label, catalog) }));
  const router = useRouter();
  const embedded = useEmbedded();
  const leave = useLeaveTarget();
  const [i, setI] = useState(0);
  const [a, setA] = useState<Answers>(emptyAnswers);
  const [audit, setAudit] = useState<Record<string, AuditAnswer>>({});
  const [done, setDone] = useState(false);
  // En español el establecimiento viene marcado (España, como siempre). En inglés no: quien vende desde fuera tiene que elegirlo.
  const [pickedEst, setPickedEst] = useState(!en);
  const [estError, setEstError] = useState(false);
  // Las páginas inglesas de servicio son de España: sin España entre los destinos ni el stock, los hallazgos no enlazan a ellas.
  const linkCtx = { spain: a.markets.includes("ES") || a.stockMarkets.includes("ES") };
  const isAudit = tool.kind === "audit";
  const total = isAudit ? 1 : tool.steps.length;

  // Los hallazgos se calculan en español (las reglas); el texto inglés se aplica solo al mostrarlos. Al presupuesto viajan los originales.
  const findings = useMemo(() => (done ? (isAudit ? evaluateAudit(audit) : runEvaluation(evalKindForTool(tool.kind), a)) : []), [done, isAudit, audit, tool, a]);
  const shown = useMemo(() => findings.map((f) => localiseFinding(f, locale, catalog)), [findings, locale, catalog]);

  const upd = <K extends keyof Answers>(k: K, v: Answers[K]) => setA((s) => ({ ...s, [k]: v }));

  function toQuote() {
    track("tool_to_quote", { tool: tool.slug });
    const services = Array.from(new Set(findings.filter((f) => f.level !== "not_applicable" && f.service).map((f) => f.service!)));
    saveDiagnosis({
      slug: tool.slug,
      name: tool.name,
      rulesVersion: RULES_VERSION,
      findings: findings.filter((f) => f.level !== "not_applicable"),
      selection: isAudit ? { services } : { establishment: [a.establishment], markets: a.markets, channels: a.channels, services },
    });
    if (en) {
      router.push(quoteHrefEn(needsOfFindings(findings.filter((f) => f.level !== "not_applicable"), need, linkCtx)));
      return;
    }
    // En un widget, el formulario se abre en nuestra web (no se deja enmarcar).
    if (embedded) window.open(`/presupuesto/?desde=widget&utm_source=widget&utm_content=${tool.slug}`, "_blank");
    else router.push("/presupuesto/?desde=herramienta");
  }

  if (done && tool.kind === "expansion") {
    return <ExpansionResult plan={expansionPlan(a)} onQuote={toQuote} onRestart={() => (setDone(false), setI(0))} />;
  }

  if (done) {
    const counts = levelOrder.map((l) => [l, shown.filter((f) => f.level === l).length] as const);
    return (
      <div className="tool-result">
        <div className="bg-ink-900 text-cream-50 rounded-[1.75rem] p-7 sm:p-9">
          <p className="text-coral-500 text-xs font-semibold tracking-[0.14em] uppercase">{R.resultEyebrow}</p>
          <h2 className="font-display mt-2 text-3xl font-semibold">{R.resultTitle}</h2>
          <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {counts.map(([l, n]) => (
              <div key={l} className="border-cream-50/15 border-l pl-4">
                <dt className="text-cream-200 text-sm">{L.level[l]}</dt>
                <dd className="font-display text-4xl font-semibold tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row print:hidden">
            <Button onClick={toQuote} icon="arrowRight">
              {R.quoteCta}
            </Button>
            <Button variant="inverse" onClick={() => window.print()} icon="download">
              {R.save}
            </Button>
          </div>
        </div>

        <div className="mt-8 grid gap-8">
          {levelOrder.map((l) => {
            const list = shown.filter((f) => f.level === l);
            if (!list.length) return null;
            return (
              <section key={l} aria-labelledby={`lvl-${l}`}>
                <h3 id={`lvl-${l}`} className="font-display text-xl font-semibold">
                  {L.level[l]} <span className="text-ink-500 font-normal">({list.length})</span>
                </h3>
                <ul className="mt-4 grid gap-3">
                  {list.map((f) => (
                    <li key={f.id} className="border-sand-300 bg-cream-50 rounded-2xl border p-5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={cn("rounded-pill px-2.5 py-0.5 text-xs font-semibold", levelStyle[f.level])}>{L.level[f.level]}</span>
                        <span className="text-ink-500 text-xs font-semibold tracking-wide uppercase">{L.area[f.area]}</span>
                      </div>
                      <p className="font-display mt-2 text-lg font-semibold">{f.title}</p>
                      <p className="text-ink-700 mt-1 leading-relaxed">{f.detail}</p>
                      {(en ? findingPathEn(f, linkCtx) : f.link) ? (
                        <Link href={(en ? findingPathEn(f, linkCtx) : f.link)!} {...leave} className="text-coral-700 mt-2 inline-flex items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline print:hidden">
                          {R.seeService} <Icon name="arrowRight" className="size-4" />
                        </Link>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        {withPlan ? (
          <section aria-labelledby="plan-title" className="mt-10">
            <h3 id="plan-title" className="font-display text-xl font-semibold">
              {R.planTitle}
            </h3>
            <ExpansionTable plan={expansionPlan(a)} />
          </section>
        ) : null}
        <p className="text-ink-500 mt-8 text-sm leading-relaxed">{disclaimer(locale, RULES_VERSION, catalog).text}</p>
        <button type="button" onClick={() => (setDone(false), setI(0))} className="text-ink-900 mt-4 text-sm font-semibold underline print:hidden">
          {R.restart}
        </button>
      </div>
    );
  }

  const step = tool.steps[i];
  const last = i === total - 1;

  return (
    <div className="bg-cream-50 border-sand-300 rounded-[1.75rem] border p-6 shadow-[var(--shadow-card)] sm:p-9">
      <div className="flex items-center justify-between gap-4">
        <p className="text-coral-700 text-xs font-semibold tracking-[0.14em] uppercase">{R.noSignup(tool.minutes)}</p>
        {!isAudit ? <p className="text-ink-500 text-sm tabular-nums">{R.question(i + 1, total)}</p> : null}
      </div>
      {!isAudit ? (
        <ol className="mt-4 flex gap-1" aria-hidden="true">
          {tool.steps.map((s, k) => (
            <li key={s} className={cn("h-1.5 flex-1 rounded-full", k <= i ? "bg-coral-500" : "bg-sand-300")} />
          ))}
        </ol>
      ) : null}

      <div className="mt-7 grid gap-6">
        {isAudit ? (
          <ol className="grid gap-5">
            {auditQuestions.map((q, k) => (
              <li key={q.id} className="border-sand-300 border-b pb-5 last:border-0">
                <Chips
                  legend={`${k + 1}. ${q.q}`}
                  options={[
                    { code: "yes", label: "Sí" },
                    { code: "no", label: "No" },
                    { code: "unknown", label: "No lo sé" },
                  ]}
                  value={audit[q.id] ? [audit[q.id]] : []}
                  onChange={(v) => setAudit((s) => ({ ...s, [q.id]: v[0] as AuditAnswer }))}
                />
              </li>
            ))}
          </ol>
        ) : (
          <>
            <h2 className="font-display text-2xl font-semibold">{R.stepTitle[step]}</h2>
            {step === "establishment" ? (
              <>
                <Chips
                  legend={R.legend.establishment}
                  options={opts("establishments", establishments)}
                  value={pickedEst ? [a.establishment] : []}
                  onChange={(v) => (upd("establishment", v[0] as EstablishmentCode), setPickedEst(true), setEstError(false))}
                />
                {estError ? (
                  <p role="alert" className="text-danger-700 text-sm font-medium">
                    {R.chooseEstablishment}
                  </p>
                ) : null}
              </>
            ) : null}
            {step === "markets" ? <Chips legend={R.legend.markets} options={opts("markets", markets)} value={a.markets} onChange={(v) => upd("markets", v as MarketCode[])} multiple multipleHint={mh} /> : null}
            {step === "stock" ? (
              <Chips legend={R.legend.stock} options={opts("markets", markets)} value={a.stockMarkets} onChange={(v) => upd("stockMarkets", v as MarketCode[])} multiple multipleHint={mh} />
            ) : null}
            {step === "channels" ? <Chips legend={R.legend.channels} options={opts("channels", channels)} value={a.channels} onChange={(v) => upd("channels", v)} multiple multipleHint={mh} /> : null}
            {step === "volume" ? (
              <>
                <Chips
                  legend={R.legend.volume}
                  options={opts("crossBorder", crossBorderOptions)}
                  value={[a.crossBorderB2C]}
                  onChange={(v) => upd("crossBorderB2C", v[0] as Answers["crossBorderB2C"])}
                />
                <Chips
                  legend={R.legend.imports}
                  options={R.yesNo}
                  value={[a.importsLowValue ? "yes" : "no"]}
                  onChange={(v) => upd("importsLowValue", v[0] === "yes")}
                />
              </>
            ) : null}
            {step === "products" ? (
              <Chips legend={R.legend.products} options={opts("products", productTypes)} value={a.products} onChange={(v) => upd("products", v as Answers["products"])} multiple multipleHint={mh} />
            ) : null}
            {step === "amazon" ? (
              <Chips
                legend={R.legend.program}
                options={opts("amazonPrograms", amazonPrograms)}
                value={[a.amazonProgram ?? "local"]}
                onChange={(v) => upd("amazonProgram", v[0] as Answers["amazonProgram"])}
              />
            ) : null}
            {step === "brand" ? (
              <>
                <Chips
                  legend={R.legend.ownBrand}
                  options={R.brandOptions}
                  value={[a.ownBrand ? "yes" : "no"]}
                  onChange={(v) => upd("ownBrand", v[0] === "yes")}
                />
                <Chips
                  legend={R.legend.outside}
                  options={R.outsideOptions}
                  value={[a.manufacturerOutsideEU ? "yes" : "no"]}
                  onChange={(v) => upd("manufacturerOutsideEU", v[0] === "yes")}
                />
              </>
            ) : null}
          </>
        )}
      </div>

      <div className="mt-8 flex items-center justify-between gap-3">
        {i > 0 ? (
          <Button variant="ghost" onClick={() => setI(i - 1)}>
            {R.back}
          </Button>
        ) : (
          <span />
        )}
        <Button
          onClick={() => {
            if (step === "establishment" && !pickedEst) return setEstError(true);
            if (i === 0) track("tool_start", { tool: tool.slug });
            if (last) {
              track("tool_result", { tool: tool.slug });
              setDone(true);
            } else setI(i + 1);
          }}
          icon="arrowRight"
        >
          {last ? R.seeResult : R.next}
        </Button>
      </div>
    </div>
  );
}
