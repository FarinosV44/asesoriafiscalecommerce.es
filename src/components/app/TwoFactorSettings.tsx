"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { notifyMfaEnabled } from "@/app/(plataforma)/(acceso)/acceso/mfa/activar/actions";
import { disableTwoFactor } from "@/app/(plataforma)/app/(shell)/seguridad/actions";
import { buttonClasses } from "@/components/ui/button";
import { FormAlert, SubmitButton, TextField } from "@/components/ui/form";
import { appCopy } from "@/content/platform/app-copy";
import { authCopy } from "@/content/platform/auth-copy";
import { translateMfaError } from "@/lib/auth/errors";
import { validateTotp } from "@/lib/auth/validate";
import { cancelEnrollment, formatSecret, loadMfaStatus, startEnrollment, verifyCode, type Enrollment, type MfaStatus } from "@/lib/mfa";
import type { PlatformLang } from "@/lib/platform-lang";
import { createBrowserSupabase } from "@/lib/supabase/browser";

type View = { kind: "loading" } | { kind: "unavailable" } | { kind: "status"; status: MfaStatus; notice?: string } | { kind: "enrolling"; enrollment: Enrollment };

/** Fecha de alta del factor para la lista (zona del navegador; solo se pinta tras cargar en el cliente). Null si falta. */
function addedOn(iso: string | null | undefined, lang: PlatformLang): string | null {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? new Intl.DateTimeFormat(lang === "es" ? "es-ES" : "en-GB", { dateStyle: "medium" }).format(d) : null;
}

/** Error ya traducido que devuelve la acción del servidor. */
class DisableError extends Error {}

/**
 * Activar o desactivar la verificación en dos pasos (TOTP) desde la pestaña Seguridad. El QR lo genera Supabase como SVG en un
 * data URL (img-src de la CSP admite data:); junto al QR se da la clave para teclearla a mano. Activar se hace en el navegador
 * (el desafío sube la sesión a aal2 en su propio cliente) y el servidor solo avisa por correo si Auth lo refleja; desactivar
 * pasa por una acción de servidor que prueba el código contra cada factor, retira todos y avisa por correo. Sin scripts en línea.
 */
export function TwoFactorSettings({ lang }: { lang: PlatformLang }) {
  const copy = authCopy(lang);
  const app = appCopy(lang).security;
  const router = useRouter();
  const [view, setView] = useState<View>({ kind: "loading" });
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const codeEl = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const headingEl = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabase();
    if (!supabase) return setView({ kind: "unavailable" });
    loadMfaStatus(supabase.auth.mfa)
      .then((status) => setView({ kind: "status", status }))
      .catch(() => setView({ kind: "unavailable" }));
  }, []);

  /** Tras un error al desactivar puede haberse retirado ya algún factor: se vuelve a leer la lista de Auth. */
  async function refreshStatus() {
    const supabase = createBrowserSupabase();
    if (!supabase) return;
    const status = await loadMfaStatus(supabase.auth.mfa).catch(() => null);
    if (status) setView({ kind: "status", status });
  }

  // Al pasar a la inscripción, el foco va al campo del código: es lo siguiente tras escanear.
  const enrolling = view.kind === "enrolling";
  useEffect(() => {
    if (enrolling) codeEl.current?.focus();
  }, [enrolling]);

  const reset = () => {
    setCode("");
    setCodeError(null);
    setFailed(null);
  };

  async function enable() {
    const supabase = createBrowserSupabase();
    if (!supabase) return;
    reset();
    setBusy(true);
    try {
      setView({ kind: "enrolling", enrollment: await startEnrollment(supabase.auth.mfa) });
    } catch {
      setFailed(copy.mfa.enrolFailed);
    }
    setBusy(false);
  }

  async function submit(e: React.FormEvent, mode: "confirm" | "disable", factorId: string) {
    e.preventDefault();
    const err = validateTotp(code, copy.validation);
    setCodeError(err);
    setFailed(null);
    if (err) return codeEl.current?.focus();
    const supabase = createBrowserSupabase();
    if (!supabase) return;
    setBusy(true);
    try {
      if (mode === "confirm") await verifyCode(supabase.auth.mfa, factorId, code);
      else {
        const r = await disableTwoFactor(code);
        if (!r.ok) throw new DisableError(r.message);
      }
    } catch (x) {
      setBusy(false);
      const own = x instanceof DisableError;
      setFailed(own ? x.message : translateMfaError(x instanceof Error ? x.message : "", copy.errors));
      setCode("");
      if (mode === "disable" && own) void refreshStatus();
      return codeEl.current?.focus();
    }
    // Aviso por correo de la activación: el servidor la comprueba con Auth; si falla, no afecta a la pantalla.
    if (mode === "confirm") void notifyMfaEnabled().catch(() => {});
    setBusy(false);
    reset();
    setView({ kind: "status", status: mode === "confirm" ? { kind: "on", factorId, factors: [{ id: factorId, factor_type: "totp", status: "verified", created_at: new Date().toISOString() }] } : { kind: "off" }, notice: mode === "confirm" ? app.mfaEnabledNotice : app.mfaDisabledNotice });
    router.refresh();
    setTimeout(() => headingEl.current?.focus(), 0);
  }

  if (view.kind === "loading") return <p role="status" className="text-ink-700">{app.mfaLoading}</p>;
  if (view.kind === "unavailable") return <FormAlert>{app.mfaUnavailable}</FormAlert>;

  if (view.kind === "enrolling") {
    const { enrollment } = view;
    return (
      <form className="max-w-xl space-y-6" noValidate onSubmit={(e) => submit(e, "confirm", enrollment.factorId)} data-testid="mfa-enrol">
        <ol className="space-y-6">
          <li>
            <p className="font-semibold">{app.mfaStep1}</p>
            <p className="text-ink-700 mt-1">{app.mfaStep1Text}</p>
            {enrollment.qr && (
              // eslint-disable-next-line @next/next/no-img-element -- data URL SVG generado por Supabase
              <img src={enrollment.qr} alt={copy.mfa.qrAlt} width={176} height={176} className="border-sand-300 mt-3 size-44 rounded-lg border bg-white p-2" />
            )}
          </li>
          <li>
            <p className="font-semibold">{app.mfaManual}</p>
            <p className="mt-1">
              <code className="border-sand-300 bg-cream-200 inline-block rounded-md border px-3 py-2 font-mono text-base tracking-wider break-all">{formatSecret(enrollment.secret)}</code>
            </p>
            <p className="text-ink-700 mt-1 text-sm">{app.mfaManualHint}</p>
          </li>
          <li>
            <p className="font-semibold">{app.mfaStep2}</p>
            <div className="mt-3">
              <TextField label={copy.mfa.enrolCode} value={code} onChange={setCode} error={codeError} inputMode="numeric" autoComplete="one-time-code" maxLength={7} hint={copy.mfa.codeHint} inputRef={(x) => void (codeEl.current = x)} />
            </div>
          </li>
        </ol>
        {failed && <FormAlert>{failed}</FormAlert>}
        <div className="flex flex-wrap gap-3">
          <div className="min-w-48 flex-1">
            <SubmitButton loading={busy} loadingLabel={copy.mfa.checking}>
              {app.mfaConfirm}
            </SubmitButton>
          </div>
          <button
            type="button"
            className={buttonClasses({ variant: "ghost", size: "lg" })}
            disabled={busy}
            onClick={async () => {
              const supabase = createBrowserSupabase();
              if (supabase) await cancelEnrollment(supabase.auth.mfa, enrollment.factorId).catch(() => {});
              reset();
              setView({ kind: "status", status: { kind: "off" } });
            }}
          >
            {copy.mfa.cancel}
          </button>
        </div>
      </form>
    );
  }

  const { status, notice } = view;
  return (
    <div className="max-w-2xl" data-testid="mfa-settings">
      {/* Fuera del `space-y`: un hermano `sr-only` (posición absoluta) dejaría un hueco de margen antes del primer elemento visible. */}
      <h3 ref={headingEl} tabIndex={-1} className="sr-only outline-none">
        {app.mfaTitle}
      </h3>
      <div className="space-y-5">
        {notice && (
          <p role="status" className="border-success-700/30 bg-success-50 text-success-700 rounded-card border p-3.5 font-medium" data-testid="mfa-notice">
            {notice}
          </p>
        )}
        {status.kind === "off" ? (
          <>
            <p className="text-ink-700">{app.mfaOffLead}</p>
            <p>
              {app.mfaStatus} <strong data-testid="mfa-state">{app.mfaOff}</strong>
            </p>
            {failed && <FormAlert>{failed}</FormAlert>}
            <button type="button" className={buttonClasses({ size: "lg" })} disabled={busy} aria-busy={busy} onClick={enable} data-testid="mfa-enable">
              {busy ? copy.mfa.starting : app.mfaEnable}
            </button>
          </>
        ) : (
          <form className="space-y-5" noValidate onSubmit={(e) => submit(e, "disable", status.factorId)}>
            <p>
              {app.mfaStatus} <strong data-testid="mfa-state">{app.mfaOn}</strong>. {app.mfaOnLead}
            </p>
            <div>
              <p className="text-ink-700 text-sm font-semibold" id="mfa-factors-title">
                {app.mfaFactorsTitle}
              </p>
              <ul aria-labelledby="mfa-factors-title" className="mt-2 space-y-1" data-testid="mfa-factors">
                {status.factors.map((f) => (
                  <li key={f.id} className="wrap-anywhere">
                    {app.mfaFactorName}
                    {addedOn(f.created_at, lang) && <span className="text-ink-700"> ({app.mfaFactorAdded(addedOn(f.created_at, lang)!)})</span>}
                  </li>
                ))}
              </ul>
            </div>
            <div className="max-w-xl">
              <TextField label={app.mfaDisableLabel} value={code} onChange={setCode} error={codeError} inputMode="numeric" autoComplete="one-time-code" maxLength={7} hint={app.mfaDisableHint} inputRef={(x) => void (codeEl.current = x)} />
            </div>
            {failed && <FormAlert>{failed}</FormAlert>}
            <button type="submit" className={buttonClasses({ variant: "ghost", size: "lg" })} disabled={busy} aria-busy={busy}>
              {busy ? copy.mfa.checking : app.mfaDisable}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
