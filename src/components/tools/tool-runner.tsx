"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { channels, establishments, markets, type EstablishmentCode, type MarketCode } from "@/content/catalog";
import type { Tool } from "@/content/tools";
import { cn } from "@/lib/cn";
import {
  areaLabel,
  auditQuestions,
  emptyAnswers,
  amazonPrograms,
  evaluateAll,
  evaluateAmazon,
  evaluateAudit,
  expansionPlan,
  evaluateEPR,
  evaluateFiscal,
  evaluateProduct,
  levelLabel,
  productTypes,
  RULES_VERSION,
  type Answers,
  type AuditAnswer,
  type Finding,
  type Level,
} from "@/rules/engine";
import { Chips } from "@/components/forms/fields";
import { DIAGNOSIS_STORE } from "@/components/forms/quick-quote";
import { useEmbedded, useLeaveTarget } from "./embed-context";
import { ExpansionResult } from "./expansion-result";
import { track } from "@/lib/analytics";

const stepTitle: Record<Tool["steps"][number], string> = {
  establishment: "¿Dónde está establecida tu empresa?",
  markets: "¿A qué países vendes o quieres vender?",
  stock: "¿Dónde tienes o tendrás stock almacenado?",
  channels: "¿Por qué canales vendes?",
  volume: "¿Cuánto vendes a consumidores de otros países de la UE?",
  products: "¿Qué tipo de productos vendes?",
  brand: "¿Quién fabrica tus productos?",
  amazon: "¿Cómo trabajas con la logística de Amazon?",
};

const levelOrder: Level[] = ["identified", "possible", "review", "not_applicable"];
const levelStyle: Record<Level, string> = {
  identified: "bg-coral-500 text-ink-900",
  possible: "bg-ink-900 text-cream-50",
  review: "bg-cream-200 text-ink-900 ring-1 ring-inset ring-sand-500",
  not_applicable: "bg-transparent text-ink-500 ring-1 ring-inset ring-sand-300",
};

function run(tool: Tool, a: Answers): Finding[] {
  switch (tool.kind) {
    case "oss":
      return evaluateFiscal(a).filter((f) => ["oss", "ioss", "non-eu-seller", "rep-es", "stock-transfers"].includes(f.id) || f.id.startsWith("vat-"));
    case "epr":
      return evaluateEPR(a);
    case "gpsr":
      return evaluateProduct(a);
    case "fiscal":
      return evaluateFiscal(a);
    case "amazon":
      return evaluateAmazon(a);
    case "expansion":
      return evaluateFiscal(a).filter((f) => f.level !== "not_applicable");
    default:
      return evaluateAll(a);
  }
}

export function ToolRunner({ tool }: { tool: Tool }) {
  const router = useRouter();
  const embedded = useEmbedded();
  const leave = useLeaveTarget();
  const [i, setI] = useState(0);
  const [a, setA] = useState<Answers>(emptyAnswers);
  const [audit, setAudit] = useState<Record<string, AuditAnswer>>({});
  const [done, setDone] = useState(false);
  const isAudit = tool.kind === "audit";
  const total = isAudit ? 1 : tool.steps.length;

  const findings = useMemo(() => (done ? (isAudit ? evaluateAudit(audit) : run(tool, a)) : []), [done, isAudit, audit, tool, a]);

  const upd = <K extends keyof Answers>(k: K, v: Answers[K]) => setA((s) => ({ ...s, [k]: v }));

  function toQuote() {
    track("tool_to_quote", { tool: tool.slug });
    const services = Array.from(new Set(findings.filter((f) => f.level !== "not_applicable" && f.service).map((f) => f.service!)));
    try {
      sessionStorage.setItem(
        DIAGNOSIS_STORE,
        JSON.stringify({
          slug: tool.slug,
          name: tool.name,
          rulesVersion: RULES_VERSION,
          findings: findings.filter((f) => f.level !== "not_applicable"),
          selection: isAudit ? { services } : { establishment: [a.establishment], markets: a.markets, channels: a.channels, services },
        }),
      );
    } catch {}
    // En un widget, el formulario se abre en nuestra web (no se deja enmarcar).
    if (embedded) window.open(`/presupuesto/?desde=widget&utm_source=widget&utm_content=${tool.slug}`, "_blank");
    else router.push("/presupuesto/?desde=herramienta");
  }

  if (done && tool.kind === "expansion") {
    return <ExpansionResult plan={expansionPlan(a)} onQuote={toQuote} onRestart={() => (setDone(false), setI(0))} />;
  }

  if (done) {
    const counts = levelOrder.map((l) => [l, findings.filter((f) => f.level === l).length] as const);
    return (
      <div className="tool-result">
        <div className="bg-ink-900 text-cream-50 rounded-[1.75rem] p-7 sm:p-9">
          <p className="text-coral-500 text-xs font-semibold tracking-[0.14em] uppercase">Resultado orientativo</p>
          <h2 className="font-display mt-2 text-3xl font-semibold">Tu mapa de obligaciones</h2>
          <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {counts.map(([l, n]) => (
              <div key={l} className="border-cream-50/15 border-l pl-4">
                <dt className="text-cream-200 text-sm">{levelLabel[l]}</dt>
                <dd className="font-display text-4xl font-semibold tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row print:hidden">
            <Button onClick={toQuote} icon="arrowRight">
              Pedir presupuesto con este diagnóstico
            </Button>
            <Button variant="inverse" onClick={() => window.print()} icon="download">
              Guardar o imprimir
            </Button>
          </div>
        </div>

        <div className="mt-8 grid gap-8">
          {levelOrder.map((l) => {
            const list = findings.filter((f) => f.level === l);
            if (!list.length) return null;
            return (
              <section key={l} aria-labelledby={`lvl-${l}`}>
                <h3 id={`lvl-${l}`} className="font-display text-xl font-semibold">
                  {levelLabel[l]} <span className="text-ink-500 font-normal">({list.length})</span>
                </h3>
                <ul className="mt-4 grid gap-3">
                  {list.map((f) => (
                    <li key={f.id} className="border-sand-300 bg-cream-50 rounded-2xl border p-5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={cn("rounded-pill px-2.5 py-0.5 text-xs font-semibold", levelStyle[f.level])}>{levelLabel[f.level]}</span>
                        <span className="text-ink-500 text-xs font-semibold tracking-wide uppercase">{areaLabel[f.area]}</span>
                      </div>
                      <p className="font-display mt-2 text-lg font-semibold">{f.title}</p>
                      <p className="text-ink-700 mt-1 leading-relaxed">{f.detail}</p>
                      {f.link ? (
                        <Link href={f.link} {...leave} className="text-coral-700 mt-2 inline-flex items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline print:hidden">
                          Ver el servicio <Icon name="arrowRight" className="size-4" />
                        </Link>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        <p className="text-ink-500 mt-8 text-sm leading-relaxed">
          Resultado generado automáticamente con reglas generales (versión {RULES_VERSION}). Es una orientación, no un dictamen: la conclusión sobre tu caso requiere revisión profesional de tus datos.
        </p>
        <button type="button" onClick={() => (setDone(false), setI(0))} className="text-ink-900 mt-4 text-sm font-semibold underline print:hidden">
          Empezar de nuevo
        </button>
      </div>
    );
  }

  const step = tool.steps[i];
  const last = i === total - 1;

  return (
    <div className="bg-cream-50 border-sand-300 rounded-[1.75rem] border p-6 shadow-[var(--shadow-card)] sm:p-9">
      <div className="flex items-center justify-between gap-4">
        <p className="text-coral-700 text-xs font-semibold tracking-[0.14em] uppercase">Sin registro · {tool.minutes} min</p>
        {!isAudit ? <p className="text-ink-500 text-sm tabular-nums">Pregunta {i + 1} de {total}</p> : null}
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
            <h2 className="font-display text-2xl font-semibold">{stepTitle[step]}</h2>
            {step === "establishment" ? (
              <Chips legend="Establecimiento" options={establishments} value={[a.establishment]} onChange={(v) => upd("establishment", v[0] as EstablishmentCode)} />
            ) : null}
            {step === "markets" ? <Chips legend="Países de venta" options={markets} value={a.markets} onChange={(v) => upd("markets", v as MarketCode[])} multiple /> : null}
            {step === "stock" ? (
              <Chips legend="Países con stock (tuyo, de Amazon u otro operador)" options={markets} value={a.stockMarkets} onChange={(v) => upd("stockMarkets", v as MarketCode[])} multiple />
            ) : null}
            {step === "channels" ? <Chips legend="Canales" options={channels} value={a.channels} onChange={(v) => upd("channels", v)} multiple /> : null}
            {step === "volume" ? (
              <>
                <Chips
                  legend="Ventas a distancia a consumidores de otros países de la UE (año actual o anterior)"
                  options={[
                    { code: "none", label: "No vendo a otros países" },
                    { code: "lt10k", label: "Hasta 10.000 €" },
                    { code: "gt10k", label: "Más de 10.000 €" },
                    { code: "unknown", label: "No lo sé" },
                  ]}
                  value={[a.crossBorderB2C]}
                  onChange={(v) => upd("crossBorderB2C", v[0] as Answers["crossBorderB2C"])}
                />
                <Chips
                  legend="¿Envías a clientes de la UE productos importados de fuera, de hasta 150 € por envío?"
                  options={[
                    { code: "yes", label: "Sí" },
                    { code: "no", label: "No" },
                  ]}
                  value={[a.importsLowValue ? "yes" : "no"]}
                  onChange={(v) => upd("importsLowValue", v[0] === "yes")}
                />
              </>
            ) : null}
            {step === "products" ? (
              <Chips legend="Tipos de producto" options={productTypes} value={a.products} onChange={(v) => upd("products", v as Answers["products"])} multiple />
            ) : null}
            {step === "amazon" ? (
              <Chips
                legend="Programa logístico"
                options={amazonPrograms}
                value={[a.amazonProgram ?? "local"]}
                onChange={(v) => upd("amazonProgram", v[0] as Answers["amazonProgram"])}
              />
            ) : null}
            {step === "brand" ? (
              <>
                <Chips
                  legend="¿Vendes con tu propia marca?"
                  options={[
                    { code: "yes", label: "Sí, con mi marca" },
                    { code: "no", label: "No, revendo marcas de otros" },
                  ]}
                  value={[a.ownBrand ? "yes" : "no"]}
                  onChange={(v) => upd("ownBrand", v[0] === "yes")}
                />
                <Chips
                  legend="¿El fabricante está fuera de la UE?"
                  options={[
                    { code: "yes", label: "Sí (China, EE. UU., Turquía…)" },
                    { code: "no", label: "No, está en la UE" },
                  ]}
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
            Atrás
          </Button>
        ) : (
          <span />
        )}
        <Button
          onClick={() => {
            if (i === 0) track("tool_start", { tool: tool.slug });
            if (last) {
              track("tool_result", { tool: tool.slug });
              setDone(true);
            } else setI(i + 1);
          }}
          icon="arrowRight"
        >
          {last ? "Ver resultado" : "Siguiente"}
        </Button>
      </div>
    </div>
  );
}
