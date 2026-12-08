"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Chips, Field, Honeypot, inputClass } from "@/components/forms/fields";
import { captureEntry, submitLead } from "@/components/forms/lead-source";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { countryCodes, countryLabel, ui } from "@/content/intl/ui";
import { servicesForNeeds } from "@/content/intl/needs";
import { privacyHref, type FormLocale } from "@/content/intl/types";
import { site } from "@/content/site";
import { track } from "@/lib/analytics";
import { parseQuotePrefillLight } from "@/lib/prefill-light";
import { readInstantQuoteNote } from "@/lib/instant-quote/note";
import { applyPrefill, intlSelectionFromPrefill } from "@/lib/prefill-state";
import { localErrors } from "./local-errors";
import { cn } from "@/lib/cn";

type Sel = { country: string; role: string[]; channels: string[]; needs: string[]; product: string; sales: string[]; status: string[]; urgency: string[]; materials: string[]; tonnes: string[]; flow: string[]; scheme: string[] };
const empty: Sel = { country: "", role: [], channels: [], needs: [], product: "", sales: [], status: [], urgency: [], materials: [], tonnes: [], flow: [], scheme: [] };

/**
 * Presupuesto internacional en 3 pasos (#40). Sin documentos ni datos de terceros; el servicio y el idioma llegan precargados.
 * Envía al mismo /api/leads con funnel "intl" y el idioma, para medir por idioma, servicio y origen sin datos personales en analítica.
 */
export function IntlQuote({ locale, need, id = "quote", context = "spain" }: { locale: FormLocale; need?: string; id?: string; /** «europe»: páginas de países y canales, sin Amazon.es ni IVA español en las opciones (solo inglés). */ context?: "spain" | "europe" }) {
  const base = ui[locale].form;
  const t = context === "europe" && base.europe ? { ...base, ...base.europe } : base;
  const [step, setStep] = useState(0);
  const [sel, setSel] = useState<Sel>(empty);
  const [contact, setContact] = useState({ name: "", company: "", email: "", phone: "", message: "" });
  const [privacy, setPrivacy] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [hp, setHp] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<{ status: "idle" | "sending" | "done" | "error"; reference?: string; message?: string }>({ status: "idle" });
  const startedAt = useRef(Date.now());
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    captureEntry();
    // La página (estática) aporta su necesidad; un enlace prellenado (MCP, herramientas) trae las suyas (que sustituyen), el país y el embudo EPR.
    // Se lee de la URL en el navegador y no en el servidor: leer searchParams volvería dinámicas las páginas internacionales.
    const pre = intlSelectionFromPrefill(parseQuotePrefillLight(new URLSearchParams(window.location.search)));
    // Enlace del presupuesto al instante (D-096): el resumen de la selección va como mensaje inicial, editable; no pisa lo que ya se escribió.
    const note = readInstantQuoteNote();
    if (note) setContact((c) => (c.message ? c : { ...c, message: note }));
    setSel((s) => {
      // Si el enlace trae necesidades, son las suyas (la de la página solo es la de reserva); si no, la de la página.
      const needs = pre.needs ?? Array.from(new Set([...(need ? [need] : []), ...s.needs]));
      return applyPrefill(s, { ...pre, needs });
    });
  }, [need]);

  // Embudo EPR (#61): preguntas de envases solo si se pide representación EPR o registro de envases.
  const isEpr = sel.needs.includes("epr-rep") || sel.needs.includes("packaging");
  const set = <K extends keyof Sel>(k: K, v: Sel[K]) => setSel((s) => ({ ...s, [k]: v }));
  // Los nombres de país salen de Intl.DisplayNames, que difiere entre Node y el navegador: se generan tras montar para no romper la hidratación.
  const [countries, setCountries] = useState<{ code: string; label: string }[]>([]);
  useEffect(() => setCountries(countryCodes.map((c) => ({ code: c, label: countryLabel(c, locale) }))), [locale]);

  function validate(n: number) {
    const e: Record<string, string> = {};
    if (n === 0 && !sel.country) e.country = t.errors.country;
    if (n === 1 && !sel.needs.length) e.needs = t.errors.need;
    if (n === 2) {
      if (contact.name.trim().length < 2) e.name = t.errors.name;
      const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email);
      const okPhone = contact.phone.replace(/\D/g, "").length >= 9;
      if (contact.email && !okEmail) e.email = t.errors.email;
      else if (!okEmail && !okPhone) e.email = t.errors.contact;
      if (!privacy) e.privacy = t.errors.privacy;
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function go(n: number) {
    if (n > step && !validate(step)) return;
    if (n > step) track(step === 0 ? "quote_start" : "quote_step", { step: n + 1, variant: "intl", locale });
    setStep(n);
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function send() {
    if (!validate(2)) return;
    setState({ status: "sending" });
    const services = servicesForNeeds(sel.needs);
    const urgent = sel.urgency[0] === "deadline" || sel.status[0] === "notice";
    const r = await submitLead({
      funnel: "intl",
      locale,
      ...contact,
      services,
      channels: [],
      urgent,
      intl: {
        country: sel.country,
        role: sel.role[0],
        channels: sel.channels,
        needs: sel.needs,
        product: sel.product.trim() || undefined,
        sales: sel.sales[0],
        status: sel.status[0],
        urgency: sel.urgency[0],
        ...(isEpr ? { materials: sel.materials, tonnes: sel.tonnes[0], flow: sel.flow[0], scheme: sel.scheme[0] } : {}),
      },
      privacy,
      marketing,
      website: hp,
      startedAt: startedAt.current,
    });
    if (r.ok) {
      // Solo códigos: ni nombre, ni correo, ni empresa en analítica.
      track("lead_submit", { funnel: "intl", locale, needs: sel.needs.join(","), country: sel.country, urgent });
      setState({ status: "done", reference: r.reference });
    } else {
      // Los mensajes del servidor están en español: se sustituyen por los del idioma de la página.
      if (r.fields) setErrors(localErrors(r.fields, t.errors));
      setState({ status: "error", message: t.errors.generic });
    }
  }

  const shell = "bg-cream-50 border-sand-300 rounded-[1.75rem] border p-6 shadow-[var(--shadow-card)] sm:p-8";
  const lbl = (list: { code: string; label: string }[], codes: string[]) => codes.map((c) => list.find((o) => o.code === c)?.label ?? c).join(", ");

  if (state.status === "done") {
    return (
      <div id={id} className={cn(shell, "scroll-mt-28")} role="status" aria-live="polite">
        <span className="bg-coral-500 inline-flex size-12 items-center justify-center rounded-full">
          <Icon name="check" className="size-6" />
        </span>
        <h3 className="font-display mt-5 text-2xl font-semibold">{t.doneTitle}</h3>
        <p className="text-ink-700 mt-3 leading-relaxed">{t.doneText(state.reference ?? "")}</p>
        <p className="text-ink-700 mt-3">{t.doneUrgent}</p>
      </div>
    );
  }

  const [pre, link, post] = t.privacyLabel(ui[locale].privacy);

  return (
    <div id={id} ref={top} className={cn(shell, "relative scroll-mt-28")} lang={locale}>
      <div className="flex flex-col-reverse gap-1 min-[360px]:flex-row min-[360px]:items-start min-[360px]:justify-between min-[360px]:gap-4">
        <div className="min-w-0">
          <p className="text-coral-700 text-xs font-semibold tracking-[0.14em] uppercase">{t.eyebrow}</p>
          <h2 className="font-display mt-2 text-2xl font-semibold">{t.steps[step]}</h2>
        </div>
        <p className="text-ink-500 shrink-0 text-sm tabular-nums" aria-live="polite">
          {t.stepOf(step + 1)}
        </p>
      </div>
      <ol className="mt-5 grid grid-cols-3 gap-1.5" aria-hidden="true">
        {t.steps.map((s, i) => (
          <li key={s} className={cn("h-1.5 rounded-full transition-colors", i <= step ? "bg-coral-500" : "bg-sand-300")} />
        ))}
      </ol>

      <div className="mt-6 grid gap-6">
        {step === 0 ? (
          <>
            <Field label={t.country} id="iq-country" error={errors.country}>
              <select id="iq-country" className={inputClass} value={sel.country} onChange={(e) => set("country", e.target.value)} aria-invalid={!!errors.country}>
                <option value="">{t.countryPlaceholder}</option>
                {countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
            <Chips legend={t.role} options={t.roles} value={sel.role} onChange={(v) => set("role", v)} />
            <Chips legend={t.channels} options={t.channelOptions} value={sel.channels} onChange={(v) => set("channels", v)} multiple multipleHint="" />
          </>
        ) : null}

        {step === 1 ? (
          <>
            <div>
              <Chips legend={t.need} options={t.needs} value={sel.needs} onChange={(v) => set("needs", v)} multiple multipleHint="" />
              {errors.needs ? <p className="text-danger-700 mt-2 text-sm font-medium">{errors.needs}</p> : null}
            </div>
            <Field label={t.product} id="iq-product" optional optionalText={t.optional}>
              <input id="iq-product" className={inputClass} maxLength={200} placeholder={t.productPlaceholder} value={sel.product} onChange={(e) => set("product", e.target.value)} />
            </Field>
            <Chips legend={t.sales} options={t.salesOptions} value={sel.sales} onChange={(v) => set("sales", v)} />
            <Chips legend={t.status} options={t.statusOptions} value={sel.status} onChange={(v) => set("status", v)} />
            <Chips legend={t.urgency} options={t.urgencyOptions} value={sel.urgency} onChange={(v) => set("urgency", v)} />
            {isEpr ? (
              <fieldset className="border-sand-300 grid gap-5 rounded-xl border p-4">
                <legend className="font-display px-1 font-semibold">{t.epr.title}</legend>
                <Chips legend={t.epr.materials} options={t.epr.materialOptions} value={sel.materials} onChange={(v) => set("materials", v)} multiple multipleHint="" />
                <Chips legend={t.epr.tonnes} options={t.epr.tonnesOptions} value={sel.tonnes} onChange={(v) => set("tonnes", v)} />
                <Chips legend={t.epr.flow} options={t.epr.flowOptions} value={sel.flow} onChange={(v) => set("flow", v)} />
                <Chips legend={t.epr.scheme} options={t.epr.schemeOptions} value={sel.scheme} onChange={(v) => set("scheme", v)} />
              </fieldset>
            ) : null}
          </>
        ) : null}

        {step === 2 ? (
          <>
            <div className="border-sand-300 rounded-xl border p-4 text-sm">
              <p className="font-semibold">{t.summary}</p>
              <p className="text-ink-700 mt-2">
                {countryLabel(sel.country, locale)} · {lbl(t.needs, sel.needs)}
              </p>
              <button type="button" onClick={() => setStep(0)} className="text-coral-700 mt-2 font-semibold underline">
                {t.edit}
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t.name} id="iq-name" error={errors.name}>
                <input id="iq-name" className={inputClass} autoComplete="name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} aria-invalid={!!errors.name} />
              </Field>
              <Field label={t.company} id="iq-company" optional optionalText={t.optional}>
                <input id="iq-company" className={inputClass} autoComplete="organization" value={contact.company} onChange={(e) => setContact({ ...contact, company: e.target.value })} />
              </Field>
              <Field label={t.email} id="iq-email" error={errors.email} hint={t.contactHint}>
                <input id="iq-email" type="email" className={inputClass} autoComplete="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} aria-invalid={!!errors.email} />
              </Field>
              <Field label={t.phone} id="iq-phone" optional optionalText={t.optional}>
                <input id="iq-phone" type="tel" className={inputClass} autoComplete="tel" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
              </Field>
            </div>
            <Field label={t.message} id="iq-message" optional optionalText={t.optional}>
              <textarea id="iq-message" rows={3} className={inputClass} maxLength={2000} value={contact.message} onChange={(e) => setContact({ ...contact, message: e.target.value })} />
            </Field>
            <Check id="iq-privacy" checked={privacy} onChange={setPrivacy} error={errors.privacy}>
              {pre}
              <a href={privacyHref(locale)} className="text-coral-700 underline" target="_blank" rel="noopener">
                {link}
              </a>
              {post}
            </Check>
            <Check id="iq-marketing" checked={marketing} onChange={setMarketing}>
              {t.marketing}
            </Check>
            <Honeypot value={hp} onChange={setHp} />
          </>
        ) : null}
      </div>

      {state.status === "error" ? (
        <p role="alert" className="text-danger-700 mt-5 text-sm font-medium">
          {state.message}
        </p>
      ) : null}

      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        {step > 0 ? (
          <Button type="button" variant="ghost" onClick={() => go(step - 1)}>
            {t.back}
          </Button>
        ) : (
          <a href={site.phoneHref} className="text-ink-700 text-sm font-semibold">
            {site.phone}
          </a>
        )}
        {step < 2 ? (
          <Button type="button" icon="arrowRight" onClick={() => go(step + 1)}>
            {t.next}
          </Button>
        ) : (
          <Button type="button" icon="arrowRight" onClick={send} disabled={state.status === "sending"}>
            {state.status === "sending" ? t.sending : t.send}
          </Button>
        )}
      </div>
    </div>
  );
}
