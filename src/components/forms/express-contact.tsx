"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { site } from "@/content/site";
import { Check, Field, Honeypot, inputClass } from "./fields";
import { captureEntry, submitLead } from "./lead-source";
import { track } from "@/lib/analytics";
import { PLATFORM_NOTIFY_MESSAGE } from "@/lib/platform";

/** Contacto exprés: tres campos y teléfono visible, para quien quiere hablar ya. */
export function ExpressContact({ dark = false }: { dark?: boolean }) {
  const [f, setF] = useState({ name: "", email: "", phone: "", message: "" });
  const [urgent, setUrgent] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [hp, setHp] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<{ status: "idle" | "sending" | "done" | "error"; reference?: string; message?: string }>({ status: "idle" });
  const startedAt = useRef(Date.now());
  useEffect(() => {
    captureEntry();
    // «Avísame cuando abra» (portada): llega con ?asunto=plataforma y el mensaje ya escrito. Solo ese valor; nada más de la URL.
    if (new URLSearchParams(window.location.search).get("asunto") === "plataforma") {
      setF((prev) => (prev.message ? prev : { ...prev, message: PLATFORM_NOTIFY_MESSAGE }));
    }
  }, []);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (f.name.trim().length < 2) er.name = "Indica tu nombre";
    const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email);
    if (f.email && !okEmail) er.email = "Revisa el correo electrónico";
    else if (!okEmail && f.phone.replace(/\D/g, "").length < 9) er.email = "Indica un correo electrónico o un teléfono";
    if (f.message.trim().length < 5) er.message = "Cuéntanos brevemente qué ocurre";
    if (!privacy) er.privacy = "Necesitamos que aceptes la política de privacidad";
    setErrors(er);
    if (Object.keys(er).length) return;
    setState({ status: "sending" });
    const r = await submitLead({ funnel: "express", ...f, urgent, privacy, marketing: false, website: hp, startedAt: startedAt.current });
    if (r.ok) {
      track("lead_submit", { funnel: "express", urgent });
      setState({ status: "done", reference: r.reference });
    }
    else {
      if (r.fields) setErrors(r.fields);
      setState({ status: "error", message: r.error });
    }
  }

  const card = dark ? "bg-cream-50 text-ink-900" : "bg-cream-50 border border-sand-300";

  if (state.status === "done") {
    return (
      <div className={`${card} rounded-[1.75rem] p-7`} role="status">
        <p className="font-display text-2xl font-semibold">Recibido</p>
        <p className="text-ink-700 mt-2">
          Referencia <strong>{state.reference}</strong>. Te llamamos o escribimos lo antes posible{urgent ? "; lo hemos marcado como urgente" : ""}.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={send} noValidate className={`${card} relative grid gap-4 rounded-[1.75rem] p-6 shadow-[var(--shadow-card)] sm:p-7`}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre" id="ex-name" error={errors.name}>
          <input id="ex-name" className={inputClass} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="Teléfono" id="ex-phone" error={errors.phone}>
          <input id="ex-phone" type="tel" className={inputClass} autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </Field>
      </div>
      <Field label="Correo electrónico" id="ex-email" error={errors.email} hint="Correo o teléfono: con uno basta.">
        <input id="ex-email" type="email" className={inputClass} autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      </Field>
      <Field label="¿Qué ocurre?" id="ex-message" error={errors.message}>
        <textarea id="ex-message" rows={3} className={inputClass} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} placeholder="Ej.: Amazon ha desactivado mi cuenta esta mañana" />
      </Field>
      <Check id="ex-urgent" checked={urgent} onChange={setUrgent}>
        Es urgente (cuenta bloqueada, plazo que vence, requerimiento)
      </Check>
      <Check id="ex-privacy" checked={privacy} onChange={setPrivacy} error={errors.privacy}>
        He leído la <Link href="/privacidad/" className="text-coral-700 underline" target="_blank">política de privacidad</Link>. El envío no crea una relación profesional ni interrumpe plazos.
      </Check>
      <Honeypot value={hp} onChange={setHp} />
      {state.status === "error" ? <p role="alert" className="text-danger-700 text-sm font-medium">{state.message}</p> : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Button type="submit" icon="arrowRight" disabled={state.status === "sending"}>
          {state.status === "sending" ? "Enviando…" : "Quiero que me llaméis"}
        </Button>
        <a href={site.phoneHref} className="text-ink-900 inline-flex items-center gap-2 text-sm font-semibold">
          <Icon name="phone" className="text-coral-600 size-4" /> {site.phone}
        </a>
      </div>
    </form>
  );
}
