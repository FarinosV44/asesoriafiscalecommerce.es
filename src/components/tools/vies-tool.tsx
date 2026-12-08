"use client";

import Link from "next/link";
import { useId, useRef, useState, type FormEvent } from "react";
import { Field, inputClass } from "@/components/forms/fields";
import { buttonClasses } from "@/components/ui/button";
import { viesEs } from "@/content/vies-es";
import type { ViesResult } from "@/lib/vies/client";
import { displayVat, normaliseVat, VIES_COUNTRIES, viesCode } from "@/lib/vies/format";
import type { ViesApiBody } from "@/lib/vies/handler";
import type { ViesApiError, ViesText } from "@/lib/vies/text";
import { countryLabel } from "@/rules/countries";
import { ViesGuide } from "./vies-guide";
import { useLeaveTarget } from "./embed-context";
import { useToolI18n } from "./tool-i18n";

const box = "border-sand-300 bg-cream-50 grid gap-6 rounded-[1.75rem] border p-6 sm:p-8";
/** Sin cortar palabras en medio salvo que no quepan (nombres y direcciones largos no se salen de la tarjeta a 320 px). */
const wrap = "[overflow-wrap:anywhere]";

const XI_LABEL = { es: "Irlanda del Norte", en: "Northern Ireland" } as const;
const labelOf = (code: string, lang: "es" | "en") => (code === "XI" ? XI_LABEL[lang] : countryLabel(code, lang));

/** Fecha y hora de la consulta en la hora de Madrid, como el resto del sitio. */
export function formatCheckedAt(iso: string, t: ViesText): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(t.locale, { timeZone: "Europe/Madrid", dateStyle: "long", timeStyle: "short" }).format(d);
}

type View =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "result"; result: ViesResult; country: string; number: string }
  | { kind: "error"; message: string };

const API_ERRORS: readonly string[] = ["rate_limited", "forbidden", "too_large", "bad_request"];

export function ViesTool() {
  const i18n = useToolI18n();
  const t: ViesText = i18n.vies ?? viesEs;
  const leave = useLeaveTarget();
  const uid = useId();
  const [country, setCountry] = useState("ES");
  const [raw, setRaw] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [view, setView] = useState<View>({ kind: "idle" });
  const numberRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  /** Una consulta a la vez, y la respuesta de una consulta antigua no pisa la de la última. */
  const seq = useRef(0);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (view.kind === "loading") return;
    const n = normaliseVat(country, raw);
    if (!n.ok) {
      setFieldError(t.issues[n.issue]);
      setView({ kind: "idle" });
      numberRef.current?.focus();
      return;
    }
    setFieldError(null);
    setView({ kind: "loading" });
    const mine = ++seq.current;
    let next: View;
    let fieldFromServer = false;
    try {
      const res = await fetch("/api/vies/", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ country: n.country, number: n.number }),
        cache: "no-store",
      });
      const body = (await res.json().catch(() => null)) as ViesApiBody | null;
      if (body && body.ok) next = { kind: "result", result: body.result, country: n.country, number: n.number };
      else if (body && !body.ok && body.error in t.issues) {
        setFieldError(t.issues[body.error as keyof ViesText["issues"]]);
        fieldFromServer = true;
        next = { kind: "idle" };
      } else next = { kind: "error", message: t.apiErrors[(body && !body.ok && API_ERRORS.includes(body.error) ? body.error : "network") as ViesApiError] };
    } catch {
      next = { kind: "error", message: t.apiErrors.network };
    }
    if (mine !== seq.current) return;
    setView(next);
    // Un error de campo lleva el foco al campo (su error está enlazado con aria-describedby y aria-invalid: el lector lo lee). Un error de red o
    // de límite se anuncia como alerta, fuera de la región educada. El resultado se anuncia (aria-live) y recibe el foco.
    queueMicrotask(() => {
      if (fieldFromServer) numberRef.current?.focus();
      else if (next.kind === "result") resultRef.current?.focus();
    });
  }

  const loading = view.kind === "loading";
  return (
    <div className="tool-result">
      <form className={box} onSubmit={onSubmit} noValidate aria-describedby={`${uid}-privacy`}>
        <fieldset className="grid gap-4 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
          <legend className="sr-only">{t.form.legend}</legend>
          <Field label={t.form.country} id={`${uid}-country`}>
            <select id={`${uid}-country`} name="country" className={inputClass} value={country} onChange={(e) => setCountry(e.target.value)}>
              {VIES_COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {labelOf(c, t.lang)} ({viesCode(c)})
                </option>
              ))}
            </select>
          </Field>
          <Field label={t.form.number} id={`${uid}-number`} hint={t.form.numberHint} error={fieldError ?? undefined}>
            <input
              ref={numberRef}
              id={`${uid}-number`}
              name="number"
              className={inputClass}
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              inputMode="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={40}
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={fieldError ? `${uid}-number-error` : undefined}
              required
            />
          </Field>
        </fieldset>
        <div className="grid gap-3">
          <button type="submit" className={buttonClasses({ className: "w-full sm:w-auto sm:justify-self-start" })} disabled={loading} aria-busy={loading}>
            {loading ? t.form.submitting : t.form.submit}
          </button>
          <p id={`${uid}-privacy`} className="text-ink-500 text-sm leading-relaxed">
            {t.form.privacy}
          </p>
        </div>
      </form>

      {/* La alerta va FUERA de la región educada: una role="alert" dentro de un aria-live="polite" se anuncia dos veces o se pierde. */}
      {view.kind === "error" ? (
        <p role="alert" className="border-sand-300 text-danger-700 mt-6 rounded-[1.25rem] border bg-white/60 p-5 font-medium" data-testid="vies-error">
          {view.message}
        </p>
      ) : null}
      <div ref={resultRef} tabIndex={-1} className="mt-6 outline-none" aria-live="polite" data-testid="vies-result">
        {view.kind === "result" ? <ResultCard t={t} view={view} leave={leave} /> : null}
      </div>
      <ViesGuide t={t} />
    </div>
  );
}

function ResultCard({ t, view, leave }: { t: ViesText; view: Extract<View, { kind: "result" }>; leave: ReturnType<typeof useLeaveTarget> }) {
  const r = view.result;
  const tone = r.state === "valid" ? "bg-coral-600 text-cream-50" : r.state === "invalid" ? "bg-ink-900 text-cream-50" : "bg-sand-300 text-ink-900";
  const head =
    r.state === "valid" ? t.states.valid : r.state === "invalid" ? t.states.invalid : r.state === "bad_input" ? t.states.badInput : { title: t.states.unavailable.title, text: t.states.unavailable.text };
  return (
    <>
      <div className="border-sand-300 rounded-[1.25rem] border bg-white/60 p-5" data-state={r.state}>
        <span className={`rounded-pill inline-block px-3 py-1 text-xs font-semibold ${tone}`}>{head.title}</span>
        <p className="mt-3 leading-relaxed">{head.text}</p>
        {r.state === "unavailable" ? (
          <p className="text-ink-700 mt-2 leading-relaxed">
            {t.states.unavailable.reasons[r.reason]} {t.states.unavailable.retry}
          </p>
        ) : null}
        {r.state === "valid" || r.state === "invalid" ? (
          <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
            <dt className="text-ink-500 font-semibold">{t.data.number}</dt>
            <dd className={`font-mono ${wrap}`}>{displayVat(view.country, view.number)}</dd>
            {r.state === "valid" ? (
              <>
                <dt className="text-ink-500 font-semibold">{t.data.name}</dt>
                <dd className={wrap}>{r.name ?? <span className="text-ink-500">{t.data.notProvided}</span>}</dd>
                <dt className="text-ink-500 font-semibold">{t.data.address}</dt>
                <dd className={wrap}>{r.address ?? <span className="text-ink-500">{t.data.notProvided}</span>}</dd>
              </>
            ) : null}
            <dt className="text-ink-500 font-semibold">{t.data.date}</dt>
            <dd>{formatCheckedAt(r.requestDate, t)}</dd>
            {r.reference ? (
              <>
                <dt className="text-ink-500 font-semibold">{t.data.reference}</dt>
                <dd className={`font-mono ${wrap}`}>{r.reference}</dd>
              </>
            ) : null}
          </dl>
        ) : null}
        <p className="text-ink-500 mt-4 text-sm leading-relaxed">{t.disclaimer}</p>
      </div>
      {r.state === "invalid" && view.country === "ES" ? (
        <section className="border-sand-300 mt-5 rounded-[1.25rem] border bg-white/60 p-5" aria-labelledby="vies-roi-title" data-testid="vies-roi">
          <h3 id="vies-roi-title" className="font-display text-lg font-semibold">
            {t.roi.title}
          </h3>
          <p className="text-ink-700 mt-2 leading-relaxed">{t.roi.intro}</p>
          <ul className="text-ink-700 mt-3 list-disc space-y-2 pl-5 leading-relaxed">
            {t.roi.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <p className="text-ink-700 mt-3 leading-relaxed">{t.roi.outro}</p>
          <ul className="mt-4 grid gap-2 text-sm font-semibold">
            {t.roi.links.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={`text-coral-700 underline underline-offset-4 ${wrap}`} {...leave}>
                  {l.label}
                </Link>
              </li>
            ))}
            <li>
              <a href={t.roi.sourceHref} target="_blank" rel="noopener noreferrer" className={`text-ink-700 underline underline-offset-4 ${wrap}`}>
                {t.roi.sourceLabel}
              </a>
            </li>
          </ul>
        </section>
      ) : null}
    </>
  );
}
