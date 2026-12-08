"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { channels, establishments, labelOf, markets, serviceOptions, situations, volumes } from "@/content/catalog";
import { site, sister } from "@/content/site";
import { cn } from "@/lib/cn";
import { readDiagnosis, type Diagnosis, type QuoteSelection } from "./diagnosis";
import { Check, Chips, Field, Honeypot, inputClass } from "./fields";
import { captureEntry, submitLead } from "./lead-source";
import { track } from "@/lib/analytics";
import { readInstantQuoteNote } from "@/lib/instant-quote/note";
import { applyPrefill, type QuoteSelectionPrefill } from "@/lib/prefill-state";
import { needsDomesticReferral } from "@/lib/sister";
import { SisterReferral } from "@/components/content/sister-referral";

function DomesticReferral({ className, sent = false }: { className?: string; sent?: boolean }) {
  const close = sent
    ? "Tu solicitud la revisamos igualmente y te contestamos con lo que nos toca a nosotros."
    : "Si además necesitas OSS, marketplaces de otros países o cumplimiento de producto, sigue con este presupuesto.";
  return (
    <SisterReferral
      place="presupuesto"
      className={className}
      text={`Si vendes sobre todo en España, o menos de 10.000 € al año a consumidores de otros países de la UE con el stock en España, tu IVA tributa aquí. Si además eres autónomo, lo principal es tu fiscalidad nacional: IRPF, IVA, cuota de autónomos y renta. Eso lo lleva ${sister.name}, ${sister.description}. ${close}`}
      linkLabel={`Conocer ${sister.name}`}
    />
  );
}

type Selection = QuoteSelection;

const STORE = "ecc-quote";
/** Firma (location.search) del último enlace prellenado aplicado en esta pestaña: al recargar manda la sesión, no la URL. */
const PREFILL_SIG = "ecc-quote-prefill";

const empty: Selection = { establishment: [], markets: [], situation: [], services: [], channels: [], volume: "" };

export type QuotePreset = { services?: string[]; markets?: string[]; channel?: string };

/**
 * Selección inicial que llega en un enlace prellenado (src/lib/prefill-state.ts) y diagnóstico validado y evaluado en servidor
 * (src/lib/prefill.ts). Todo es editable; no lleva datos personales. `selection` sustituye lo marcado; `addServices` (el `servicio` singular de las
 * herramientas rápidas) se suma. Se aplica una sola vez por pestaña y enlace.
 */
export type QuoteLinkPrefill = { selection?: QuoteSelectionPrefill; addServices?: string[]; diagnosis?: Diagnosis };

const steps = ["Mercados y situación", "Servicios", "Contacto"] as const;

export function QuickQuote({ preset, prefill, variant = "card", fromTool = false }: { preset?: QuotePreset; prefill?: QuoteLinkPrefill; variant?: "card" | "page"; fromTool?: boolean }) {
  const [step, setStep] = useState(0);
  const [sel, setSel] = useState<Selection>(empty);
  const [contact, setContact] = useState({ name: "", email: "", phone: "", company: "", message: "" });
  const [privacy, setPrivacy] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [attach, setAttach] = useState(true);
  const [diag, setDiag] = useState<Diagnosis | null>(prefill?.diagnosis ?? null);
  const [ready, setReady] = useState(false);
  const pendingSig = useRef<string | null>(null);
  const [hp, setHp] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<{ status: "idle" | "sending" | "done" | "error"; reference?: string; message?: string }>({ status: "idle" });
  const startedAt = useRef(Date.now());
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    captureEntry();
    let base = { ...empty };
    let stored = false;
    try {
      const saved = sessionStorage.getItem(STORE);
      if (saved) {
        stored = true;
        base = { ...base, ...JSON.parse(saved) };
      }
    } catch {}
    if (preset) {
      base.services = Array.from(new Set([...(preset.services ?? []), ...base.services]));
      base.markets = Array.from(new Set([...(preset.markets ?? []), ...base.markets]));
      if (preset.channel) base.channels = Array.from(new Set([preset.channel, ...base.channels]));
    }
    // Diagnóstico guardado por una herramienta en esta sesión (el del enlace ya viene en `prefill.diagnosis`).
    if (fromTool && !prefill?.diagnosis) {
      try {
        const d = readDiagnosis();
        if (d) {
          setDiag(d);
          base = {
            ...base,
            establishment: d.selection.establishment?.length ? d.selection.establishment : base.establishment,
            markets: Array.from(new Set([...(d.selection.markets ?? []), ...base.markets])),
            channels: Array.from(new Set([...(d.selection.channels ?? []), ...base.channels])),
            services: Array.from(new Set([...(d.selection.services ?? []), ...base.services])),
          };
        }
      } catch {}
    }
    // Enlace prellenado: la URL manda sobre lo marcado antes en la sesión (y sobre el diagnóstico del enlace), pero solo la primera vez
    // en esta pestaña; al recargar o volver con el mismo enlace manda la sesión, para no deshacer lo que la persona corrigió.
    if (prefill) {
      let sig: string | null = null;
      let fresh = true;
      try {
        sig = window.location.search;
        fresh = !stored || sessionStorage.getItem(PREFILL_SIG) !== sig;
      } catch {}
      if (fresh) {
        base = applyPrefill(base, applyPrefill(prefill.diagnosis?.selection ?? {}, prefill.selection ?? {}));
        if (prefill.addServices?.length) base.services = Array.from(new Set([...prefill.addServices, ...base.services]));
        pendingSig.current = sig;
      }
    }
    setSel(base);
    // Enlace del presupuesto al instante (D-096): el resumen de la selección va como mensaje inicial, editable; no pisa lo que ya se escribió.
    const note = readInstantQuoteNote();
    if (note) setContact((c) => (c.message ? c : { ...c, message: note }));
    setReady(true);
  }, [preset, prefill, fromTool]);

  useEffect(() => {
    if (!ready) return; // hasta cargar la sesión no se escribe nada, o se pisaría con el estado vacío
    try {
      sessionStorage.setItem(STORE, JSON.stringify(sel));
      if (pendingSig.current !== null) sessionStorage.setItem(PREFILL_SIG, pendingSig.current);
      pendingSig.current = null;
    } catch {}
  }, [sel, ready]);

  const set = <K extends keyof Selection>(k: K, v: Selection[K]) => setSel((s) => ({ ...s, [k]: v }));

  function validate(n: number): boolean {
    const e: Record<string, string> = {};
    if (n === 0) {
      if (!sel.markets.length) e.markets = "Indica al menos un país";
    }
    if (n === 1) {
      if (!sel.services.length) e.services = "Elige al menos un servicio o «no lo tengo claro»";
    }
    if (n === 2) {
      if (contact.name.trim().length < 2) e.name = "Indica tu nombre";
      const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email);
      const okPhone = contact.phone.replace(/\D/g, "").length >= 9;
      if (contact.email && !okEmail) e.email = "Revisa el correo electrónico";
      else if (!okEmail && !okPhone) e.email = "Indica un correo electrónico o un teléfono";
      if (!privacy) e.privacy = "Necesitamos que aceptes la política de privacidad";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function go(n: number) {
    if (n > step && !validate(step)) {
      track("quote_error", { step: step + 1, variant });
      return;
    }
    if (n > step) track(step === 0 ? "quote_start" : "quote_step", { step: n + 1, variant, from_tool: Boolean(diag) });
    setStep(n);
    if (variant === "page") top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function send() {
    if (!validate(2)) return;
    setState({ status: "sending" });
    const r = await submitLead({
      funnel: diag && attach ? "tool" : "quick",
      ...contact,
      establishment: sel.establishment[0],
      markets: sel.markets,
      situation: sel.situation[0],
      services: sel.services,
      channels: sel.channels,
      volume: sel.volume || undefined,
      urgent: sel.situation[0] === "incident",
      tool: diag && attach ? { slug: diag.slug, rulesVersion: diag.rulesVersion, findings: diag.findings.map((f) => ({ level: f.level, area: f.area, title: f.title })) } : undefined,
      privacy,
      marketing,
      website: hp,
      startedAt: startedAt.current,
    });
    if (r.ok) {
      track("lead_submit", { funnel: diag && attach ? "tool" : "quick", services: sel.services.join(","), markets: sel.markets.join(","), urgent: sel.situation[0] === "incident" });
      setState({ status: "done", reference: r.reference });
      try {
        sessionStorage.removeItem(STORE);
        sessionStorage.removeItem(PREFILL_SIG);
      } catch {}
    } else {
      if (r.fields) setErrors(r.fields);
      setState({ status: "error", message: r.error ?? "No hemos podido enviar la solicitud." });
    }
  }

  // D-044: derivación al despacho hermano solo si el caso es sobre todo nacional (vendedor en España con < 10.000 €
  // fuera, o que solo vende en España con Etsy, eBay o tienda propia). No se envía nada al otro despacho.
  const domestic = needsDomesticReferral(sel);

  const shell = variant === "card" ? "bg-cream-50 border-sand-300 rounded-[1.75rem] border p-6 shadow-[var(--shadow-card)] sm:p-8" : "bg-cream-50 border-sand-300 rounded-[2rem] border p-6 shadow-[var(--shadow-card)] sm:p-10";

  if (state.status === "done") {
    return (
      <div className={shell} role="status" aria-live="polite">
        <span className="bg-coral-500 inline-flex size-12 items-center justify-center rounded-full">
          <Icon name="check" className="size-6" />
        </span>
        <h3 className="font-display mt-5 text-2xl font-semibold">Solicitud recibida</h3>
        <p className="text-ink-700 mt-3 leading-relaxed">
          Tu referencia es <strong className="text-ink-900">{state.reference}</strong>. Un profesional revisará tu caso y te contestará en horario laboral.
        </p>
        <p className="text-ink-700 mt-3">
          Si es urgente, llama al{" "}
          <a href={site.phoneHref} className="text-coral-700 font-semibold underline">
            {site.phone}
          </a>{" "}
          e indica la referencia.
        </p>
        {domestic ? <DomesticReferral className="mt-5" sent /> : null}
      </div>
    );
  }

  return (
    <div ref={top} className={cn(shell, "relative scroll-mt-28")}>
      <div className="flex flex-col-reverse gap-1 min-[360px]:flex-row min-[360px]:items-start min-[360px]:justify-between min-[360px]:gap-4">
        <div className="min-w-0">
          <p className="text-coral-700 text-xs font-semibold tracking-[0.14em] uppercase">Presupuesto en 3 pasos · sin registro</p>
          <h2 className={cn("font-display mt-2 font-semibold", variant === "card" ? "text-2xl" : "text-3xl")}>{steps[step]}</h2>
        </div>
        <p className="text-ink-500 shrink-0 text-sm tabular-nums" aria-live="polite">
          Paso {step + 1} de 3
        </p>
      </div>
      <ol className="mt-5 grid grid-cols-3 gap-1.5" aria-hidden="true">
        {steps.map((s, i) => (
          <li key={s} className={cn("h-1.5 rounded-full transition-colors", i <= step ? "bg-coral-500" : "bg-sand-300")} />
        ))}
      </ol>

      {diag ? (
        <div className="bg-cream-200 mt-6 rounded-xl p-4 text-sm">
          <p className="font-semibold">Diagnóstico de «{diag.name}» listo para adjuntar</p>
          <p className="text-ink-700 mt-1">
            {diag.findings.filter((f) => f.level === "identified").length} obligaciones identificadas, {diag.findings.filter((f) => f.level === "possible" || f.level === "review").length} a revisar. Hemos rellenado los datos que ya nos diste.
          </p>
        </div>
      ) : null}

      <div className="mt-6 grid gap-6">
        {step === 0 ? (
          <>
            <Chips legend="¿Dónde está establecida tu empresa?" options={establishments} value={sel.establishment} onChange={(v) => set("establishment", v)} />
            <div>
              <Chips legend="¿Dónde vendes o quieres vender?" options={markets} value={sel.markets} onChange={(v) => set("markets", v)} multiple />
              {errors.markets ? <p className="text-danger-700 mt-2 text-sm font-medium">{errors.markets}</p> : null}
            </div>
            <Chips legend="¿Cuál es tu situación?" options={situations} value={sel.situation} onChange={(v) => set("situation", v)} />
          </>
        ) : null}

        {step === 1 ? (
          <>
            <div>
              <Chips legend="¿Qué necesitas?" options={serviceOptions} value={sel.services} onChange={(v) => set("services", v)} multiple />
              {errors.services ? <p className="text-danger-700 mt-2 text-sm font-medium">{errors.services}</p> : null}
            </div>
            <Chips legend="¿Por qué canales vendes?" options={channels} value={sel.channels} onChange={(v) => set("channels", v)} multiple />
            <Field label="Ventas anuales fuera de tu país" id="qq-volume" optional>
              <select id="qq-volume" className={inputClass} value={sel.volume} onChange={(e) => set("volume", e.target.value)}>
                <option value="">Prefiero no indicarlo</option>
                {volumes.map((v) => (
                  <option key={v.code} value={v.code}>
                    {v.label}
                  </option>
                ))}
              </select>
            </Field>
            {domestic ? <DomesticReferral /> : null}
          </>
        ) : null}

        {step === 2 ? (
          <>
            <div className="border-sand-300 rounded-xl border p-4 text-sm">
              <p className="font-semibold">Resumen</p>
              <dl className="text-ink-700 mt-2 grid gap-1">
                {sel.establishment[0] ? (
                  <div>
                    <dt className="inline font-medium">Empresa en: </dt>
                    <dd className="inline">{labelOf(establishments, sel.establishment[0])}</dd>
                  </div>
                ) : null}
                <div>
                  <dt className="inline font-medium">Países: </dt>
                  <dd className="inline">{sel.markets.map((m) => labelOf(markets, m)).join(", ")}</dd>
                </div>
                <div>
                  <dt className="inline font-medium">Servicios: </dt>
                  <dd className="inline">{sel.services.map((s) => labelOf(serviceOptions, s)).join(", ")}</dd>
                </div>
                {sel.channels.length ? (
                  <div>
                    <dt className="inline font-medium">Canales: </dt>
                    <dd className="inline">{sel.channels.map((c) => labelOf(channels, c)).join(", ")}</dd>
                  </div>
                ) : null}
              </dl>
              <button type="button" onClick={() => setStep(0)} className="text-coral-700 mt-2 font-semibold underline">
                Cambiar
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre" id="qq-name" error={errors.name}>
                <input id="qq-name" className={inputClass} autoComplete="name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} aria-invalid={!!errors.name} />
              </Field>
              <Field label="Correo electrónico" id="qq-email" error={errors.email} hint="Correo o teléfono: con uno basta.">
                <input id="qq-email" type="email" className={inputClass} autoComplete="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} aria-invalid={!!errors.email} />
              </Field>
              <Field label="Teléfono" id="qq-phone" error={errors.phone}>
                <input id="qq-phone" type="tel" className={inputClass} autoComplete="tel" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
              </Field>
              <Field label="Empresa o tienda" id="qq-company" optional>
                <input id="qq-company" className={inputClass} autoComplete="organization" value={contact.company} onChange={(e) => setContact({ ...contact, company: e.target.value })} />
              </Field>
            </div>
            <Field label="Cuéntanos algo más" id="qq-message" optional>
              <textarea id="qq-message" rows={3} className={inputClass} value={contact.message} onChange={(e) => setContact({ ...contact, message: e.target.value })} />
            </Field>
            {diag ? (
              <Check id="qq-attach" checked={attach} onChange={setAttach}>
                Adjuntar a la solicitud el resultado del diagnóstico ({diag.findings.length} puntos).
              </Check>
            ) : null}
            <Check id="qq-privacy" checked={privacy} onChange={setPrivacy} error={errors.privacy}>
              He leído la{" "}
              <Link href="/privacidad/" className="text-coral-700 underline" target="_blank">
                política de privacidad
              </Link>
              . Usaremos tus datos solo para responder a esta solicitud. El envío no crea una relación profesional ni interrumpe plazos.
            </Check>
            <Check id="qq-marketing" checked={marketing} onChange={setMarketing}>
              Quiero recibir novedades normativas y comerciales por correo (opcional).
            </Check>
            <Honeypot value={hp} onChange={setHp} />
            {state.status === "error" ? (
              <p role="alert" className="text-danger-700 bg-danger-700/5 rounded-lg p-3 text-sm font-medium">
                {state.message}
              </p>
            ) : null}
          </>
        ) : null}
      </div>

      <div className="mt-8 flex items-center justify-between gap-3">
        {step > 0 ? (
          <Button variant="ghost" onClick={() => go(step - 1)}>
            Atrás
          </Button>
        ) : (
          <span />
        )}
        {step < 2 ? (
          <Button onClick={() => go(step + 1)} icon="arrowRight">
            Continuar
          </Button>
        ) : (
          <Button onClick={send} icon="arrowRight" disabled={state.status === "sending"}>
            {state.status === "sending" ? "Enviando…" : "Enviar solicitud"}
          </Button>
        )}
      </div>
    </div>
  );
}

