"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { notifyMfaEnabled } from "@/app/(plataforma)/(acceso)/acceso/mfa/activar/actions";
import { buttonClasses } from "@/components/ui/button";
import { FormAlert, SubmitButton, TextField } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import { translateMfaError } from "@/lib/auth/errors";
import { validateTotp } from "@/lib/auth/validate";
import { cancelEnrollment, formatSecret, startEnrollment, verifyCode, type Enrollment } from "@/lib/mfa";
import type { PlatformLang } from "@/lib/platform-lang";
import { createBrowserSupabase } from "@/lib/supabase/browser";

/**
 * Activación del segundo factor (TOTP) tras el alta o cuando el personal lo necesita: QR y clave manual, y un código para
 * confirmarla. `next` llega validado por el servidor (safeNext). «Ahora no» sigue al destino sin activarlo. Al confirmar,
 * la sesión pasa a aal2 y el servidor avisa por correo solo si Auth refleja el factor verificado (notifyMfaEnabled).
 */
export function MfaEnrollForm({ lang, next }: { lang: PlatformLang; next: string }) {
  const copy = authCopy(lang);
  const router = useRouter();
  const [enrolment, setEnrolment] = useState<Enrollment | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const el = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  async function start() {
    const supabase = createBrowserSupabase();
    if (!supabase) return setFailed(copy.mfa.loadFailed);
    setBusy(true);
    setFailed(null);
    try {
      setEnrolment(await startEnrollment(supabase.auth.mfa));
    } catch {
      setFailed(copy.mfa.enrolFailed);
    }
    setBusy(false);
  }

  async function cancel() {
    const supabase = createBrowserSupabase();
    if (supabase && enrolment) await cancelEnrollment(supabase.auth.mfa, enrolment.factorId).catch(() => {});
    setEnrolment(null);
    setCode("");
    setError(null);
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    const err = validateTotp(code, copy.validation);
    setError(err);
    setFailed(null);
    if (err) return el.current?.focus();
    const supabase = createBrowserSupabase();
    if (!supabase || !enrolment) return;
    setBusy(true);
    try {
      await verifyCode(supabase.auth.mfa, enrolment.factorId, code);
    } catch (x) {
      setBusy(false);
      setFailed(translateMfaError(x instanceof Error ? x.message : "", copy.errors));
      setCode("");
      return el.current?.focus();
    }
    await notifyMfaEnabled().catch(() => {});
    router.replace(next);
    router.refresh();
  }

  if (!enrolment) {
    return (
      <div className="space-y-5">
        {failed && <FormAlert>{failed}</FormAlert>}
        <div className="flex flex-col gap-3 sm:flex-row">
          <button type="button" className={buttonClasses({ size: "lg", className: "w-full sm:w-auto" })} onClick={start} disabled={busy} aria-busy={busy} data-testid="mfa-start">
            {busy ? copy.mfa.starting : copy.mfa.start}
          </button>
          <a className={buttonClasses({ variant: "ghost", size: "lg", className: "w-full sm:w-auto" })} href={next}>
            {copy.mfa.enrolSkip}
          </a>
        </div>
      </div>
    );
  }

  return (
    <form className="space-y-5" noValidate onSubmit={confirm}>
      <p className="text-ink-700">{copy.mfa.scan}</p>
      {enrolment.qr && (
        // QR de Supabase como data URL SVG (img-src de la CSP admite data:).
        // eslint-disable-next-line @next/next/no-img-element
        <img src={enrolment.qr} alt={copy.mfa.qrAlt} width={176} height={176} className="border-sand-300 size-44 rounded-lg border bg-white p-2" />
      )}
      <p className="text-ink-700 text-sm">
        {copy.mfa.manualKey} <code className="bg-cream-200 rounded px-1.5 py-0.5 font-mono break-all">{formatSecret(enrolment.secret)}</code>
      </p>
      <TextField
        label={copy.mfa.enrolCode}
        value={code}
        onChange={setCode}
        onBlur={() => code && setError(validateTotp(code, copy.validation))}
        error={error}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        hint={copy.mfa.codeHint}
        inputRef={(x) => void (el.current = x)}
      />
      {failed && <FormAlert>{failed}</FormAlert>}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="sm:flex-1">
          <SubmitButton loading={busy} loadingLabel={copy.mfa.checking}>
            {copy.mfa.enrolSubmit}
          </SubmitButton>
        </div>
        <button type="button" className={buttonClasses({ variant: "ghost", size: "lg" })} onClick={cancel} disabled={busy}>
          {copy.mfa.cancel}
        </button>
      </div>
    </form>
  );
}
