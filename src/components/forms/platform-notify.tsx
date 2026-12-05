"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { privacyHref } from "@/content/intl/types";
import { track } from "@/lib/analytics";
import { PLATFORM_NOTIFY_SUBJECT } from "@/lib/platform";
import { Check, Field, Honeypot, inputClass } from "./fields";
import { captureEntry, submitLead } from "./lead-source";

const copy = {
  es: {
    title: "Avísame cuando abra",
    name: "Nombre",
    email: "Correo electrónico",
    privacy: ["He leído la ", "política de privacidad", ". Solo usaremos el correo para avisarte de la apertura."],
    send: "Avísame",
    sending: "Enviando…",
    errName: "Indica tu nombre",
    errEmail: "Revisa el correo electrónico",
    errPrivacy: "Necesitamos que aceptes la política de privacidad",
    errSend: "No hemos podido enviarlo. Inténtalo de nuevo o llámanos.",
    doneTitle: "Apuntado",
    done: (email: string, ref: string) => `Te escribiremos a ${email} cuando abra la plataforma. Referencia ${ref}.`,
  },
  en: {
    title: "Notify me when it opens",
    name: "Name",
    email: "Email",
    privacy: ["I have read the ", "privacy policy", ". We will only use your email to tell you when the platform opens."],
    send: "Notify me",
    sending: "Sending…",
    errName: "Please enter your name",
    errEmail: "Please check your email address",
    errPrivacy: "Please accept the privacy policy",
    errSend: "We could not send it. Please try again or give us a call.",
    doneTitle: "You're on the list",
    done: (email: string, ref: string) => `We'll write to ${email} when the platform opens. Reference ${ref}.`,
  },
} as const;

/**
 * «Avísame cuando abra»: nombre, correo y privacidad. Usa la misma tubería de solicitudes (`/api/leads`) con su propio tipo
 * (`funnel: "notify"`), sin urgencia ni promesa de llamada. Conservación: hasta enviar el aviso y nunca más de doce meses
 * (política de privacidad); el correo se usa solo para el aviso de apertura.
 */
export function PlatformNotify({ locale = "es" }: { locale?: "es" | "en" }) {
  const t = copy[locale];
  const [f, setF] = useState({ name: "", email: "" });
  const [privacy, setPrivacy] = useState(false);
  const [hp, setHp] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<{ status: "idle" | "sending" | "done" | "error"; reference?: string; message?: string }>({ status: "idle" });
  const startedAt = useRef(Date.now());
  useEffect(() => captureEntry(), []);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (f.name.trim().length < 2) er.name = t.errName;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) er.email = t.errEmail;
    if (!privacy) er.privacy = t.errPrivacy;
    setErrors(er);
    if (Object.keys(er).length) return;
    setState({ status: "sending" });
    const r = await submitLead({ funnel: "notify", locale, ...f, message: PLATFORM_NOTIFY_SUBJECT, urgent: false, privacy, marketing: false, website: hp, startedAt: startedAt.current });
    if (r.ok) {
      track("lead_submit", { funnel: "notify", locale });
      setState({ status: "done", reference: r.reference });
    } else {
      // Los mensajes del servidor están en español: en inglés se usa el texto propio.
      if (r.fields) setErrors(locale === "es" ? r.fields : Object.fromEntries(Object.keys(r.fields).map((k) => [k, k === "email" ? t.errEmail : k === "name" ? t.errName : t.errSend])));
      setState({ status: "error", message: locale === "es" ? r.error : t.errSend });
    }
  }

  const card = "border-sand-300 bg-cream-50 rounded-[var(--radius-card)] border";
  if (state.status === "done") {
    return (
      <div className={`${card} p-6`} role="status" lang={locale}>
        <p className="font-display text-xl font-semibold">{t.doneTitle}</p>
        <p className="text-ink-700 mt-2">{t.done(f.email, state.reference ?? "")}</p>
      </div>
    );
  }

  const [pre, link, post] = t.privacy;
  return (
    <form onSubmit={send} noValidate lang={locale} aria-labelledby={`avisame-titulo-${locale}`} className={`${card} relative grid gap-4 p-5 sm:p-6`}>
      <p id={`avisame-titulo-${locale}`} className="font-display text-xl font-semibold">
        {t.title}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.name} id={`pn-name-${locale}`} error={errors.name}>
          <input id={`pn-name-${locale}`} className={inputClass} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label={t.email} id={`pn-email-${locale}`} error={errors.email}>
          <input id={`pn-email-${locale}`} type="email" className={inputClass} autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </Field>
      </div>
      <Check id={`pn-privacy-${locale}`} checked={privacy} onChange={setPrivacy} error={errors.privacy}>
        {pre}
        <a href={privacyHref(locale)} className="text-coral-700 underline" target="_blank" rel="noopener">
          {link}
        </a>
        {post}
      </Check>
      <Honeypot value={hp} onChange={setHp} />
      {state.status === "error" && state.message ? (
        <p role="alert" className="text-danger-700 text-sm font-medium">
          {state.message}
        </p>
      ) : null}
      <Button type="submit" variant="secondary" className="justify-self-start" disabled={state.status === "sending"}>
        {state.status === "sending" ? t.sending : t.send}
      </Button>
    </form>
  );
}
