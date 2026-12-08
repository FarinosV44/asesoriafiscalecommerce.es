"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { addViesWatch } from "@/app/(plataforma)/app/(shell)/vies/actions";
import { PremiumSelect, type PremiumOption } from "@/components/app/ui/premium-select";
import { FormAlert, SubmitButton, TextField } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import { viesCopy, VIES_WATCH_MAX } from "@/content/platform/vies-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import { normaliseVat } from "@/lib/vies/format";

/**
 * Añadir un número a la Vigilancia VIES. La forma se comprueba aquí con la misma función que el servidor (aviso inmediato), pero quien
 * decide es el servidor: la acción vuelve a validar, comprueba rol, plan y tope, y la base de datos lo repite. El número no se guarda
 * en ningún sitio del navegador.
 */
export function ViesWatchForm({ lang, entityId, countries, full }: { lang: PlatformLang; entityId: string; countries: PremiumOption[]; full: boolean }) {
  const c = viesCopy(lang);
  const router = useRouter();
  const [country, setCountry] = useState("ES");
  const [raw, setRaw] = useState("");
  const [loading, setLoading] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const numberEl = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const errorSeq = useRef(0);
  const [focusTick, setFocusTick] = useState(0);

  // Tras un error de campo el foco va al campo (el error ya está enlazado con aria-describedby y aria-invalid, y el lector lo lee).
  useEffect(() => {
    if (focusTick > 0) numberEl.current?.focus();
  }, [focusTick]);
  const failField = (message: string) => {
    setFieldError(message);
    errorSeq.current += 1;
    setFocusTick(errorSeq.current);
  };

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (loading || full) return;
    setDone(false);
    setFormError(null);
    const n = normaliseVat(country, raw);
    if (!n.ok) {
      failField(n.issue === "empty" ? c.errors.empty : n.issue === "wrong_country_prefix" ? c.errors.wrongPrefix : c.errors.invalid);
      return;
    }
    setFieldError(null);
    setLoading(true);
    const r = await addViesWatch({ entityId, country: n.country, number: n.number }).catch(() => null);
    setLoading(false);
    if (!r) return setFormError(authCopy(lang).server.failed);
    if (!r.ok) {
      if (r.field === "number") failField(r.message);
      else setFormError(r.message);
      return;
    }
    setRaw("");
    setDone(true);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4" data-testid="vies-add-form" aria-label={c.add.title}>
      <p className="text-ink-700 max-w-prose text-sm">{c.add.lead}</p>
      <p className="text-ink-700 max-w-prose text-sm" data-testid="vies-legit">
        {c.add.legit}
      </p>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
        <PremiumSelect name="country" label={c.add.country} options={countries} value={country} onChange={setCountry} disabled={full || loading} hint={country === "XI" ? c.add.xi : undefined} />
        <TextField label={c.add.number} value={raw} onChange={setRaw} error={fieldError} hint={c.add.numberHint} autoComplete="off" maxLength={40} name="number" inputRef={(el) => { numberEl.current = el; }} />
      </div>
      {full && <p className="text-ink-700 text-sm font-medium">{c.add.full(VIES_WATCH_MAX)}</p>}
      {formError && <FormAlert>{formError}</FormAlert>}
      {/* El contenedor del aviso existe siempre y el texto entra después: los lectores de pantalla anuncian el cambio de contenido. */}
      <p role="status" className={done ? "text-success-700 text-sm font-medium" : "sr-only"} data-testid="vies-add-done">
        {done ? c.add.done : ""}
      </p>
      <div>
        <SubmitButton loading={loading} loadingLabel={c.add.submitting} className="w-full sm:w-auto">
          {c.add.submit}
        </SubmitButton>
      </div>
    </form>
  );
}
