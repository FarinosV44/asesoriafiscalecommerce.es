"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Field, Honeypot, inputClass } from "@/components/forms/fields";
import { captureEntry, submitLead } from "@/components/forms/lead-source";
import { Button } from "@/components/ui/button";
import { ui } from "@/content/intl/ui";
import { privacySlug, type IntlLocale } from "@/content/intl/types";
import { track } from "@/lib/analytics";
import { localErrors } from "./local-errors";

/** Devolución de llamada localizada: nombre, teléfono o correo y una línea sobre el asunto. */
export function IntlExpress({ locale }: { locale: IntlLocale }) {
  const t = ui[locale];
  const f0 = t.form;
  const [f, setF] = useState({ name: "", email: "", phone: "", message: "" });
  const [urgent, setUrgent] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [hp, setHp] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<{ status: "idle" | "sending" | "done" | "error"; reference?: string }>({ status: "idle" });
  const startedAt = useRef(Date.now());
  useEffect(() => captureEntry(), []);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (f.name.trim().length < 2) er.name = f0.errors.name;
    const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email);
    if (f.email && !okEmail) er.email = f0.errors.email;
    else if (!okEmail && f.phone.replace(/\D/g, "").length < 9) er.email = f0.errors.contact;
    if (!privacy) er.privacy = f0.errors.privacy;
    setErrors(er);
    if (Object.keys(er).length) return;
    setState({ status: "sending" });
    const r = await submitLead({ funnel: "express", locale, ...f, urgent, privacy, marketing: false, website: hp, startedAt: startedAt.current });
    if (r.ok) {
      track("lead_submit", { funnel: "express", locale, urgent });
      setState({ status: "done", reference: r.reference });
    } else {
      // Los mensajes del servidor están en español: se sustituyen por los del idioma de la página.
      if (r.fields) setErrors(localErrors(r.fields, f0.errors));
      setState({ status: "error" });
    }
  }

  const card = "bg-cream-50 text-ink-900 border-sand-300 rounded-[1.75rem] border";
  if (state.status === "done") {
    return (
      <div className={`${card} p-7`} role="status">
        <p className="text-ink-700">{t.express.done(state.reference ?? "")}</p>
      </div>
    );
  }
  const [pre, link, post] = f0.privacyLabel(t.privacy);
  return (
    <form onSubmit={send} noValidate lang={locale} className={`${card} relative grid gap-4 p-6 shadow-[var(--shadow-card)] sm:p-7`}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={f0.name} id="ix-name" error={errors.name}>
          <input id="ix-name" className={inputClass} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label={f0.phone} id="ix-phone">
          <input id="ix-phone" type="tel" className={inputClass} autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </Field>
      </div>
      <Field label={f0.email} id="ix-email" error={errors.email} hint={f0.contactHint}>
        <input id="ix-email" type="email" className={inputClass} autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      </Field>
      <Field label={t.express.problem} id="ix-message" optional optionalText={f0.optional}>
        <textarea id="ix-message" rows={3} className={inputClass} maxLength={2000} value={f.message} placeholder={t.express.problemPlaceholder} onChange={(e) => setF({ ...f, message: e.target.value })} />
      </Field>
      <Check id="ix-urgent" checked={urgent} onChange={setUrgent}>
        {t.express.urgent}
      </Check>
      <Check id="ix-privacy" checked={privacy} onChange={setPrivacy} error={errors.privacy}>
        {pre}
        <a href={`/${locale}/${privacySlug[locale]}/`} className="text-coral-700 underline" target="_blank" rel="noopener">
          {link}
        </a>
        {post}
      </Check>
      <Honeypot value={hp} onChange={setHp} />
      {state.status === "error" ? (
        <p role="alert" className="text-danger-700 text-sm font-medium">
          {f0.errors.generic}
        </p>
      ) : null}
      <Button type="submit" icon="arrowRight" disabled={state.status === "sending"}>
        {state.status === "sending" ? f0.sending : t.express.send}
      </Button>
    </form>
  );
}
