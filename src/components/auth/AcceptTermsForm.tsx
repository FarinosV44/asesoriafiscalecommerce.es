"use client";

import { useActionState, useRef, useState } from "react";
import { acceptTerms } from "@/app/(plataforma)/(acceso)/aceptar-condiciones/actions";
import { signOut } from "@/app/(plataforma)/actions";
import { DataProtectionNotice } from "@/components/auth/DataProtectionNotice";
import { TermsAcceptance } from "@/components/auth/TermsAcceptance";
import { buttonClasses } from "@/components/ui/button";
import { FormAlert, SubmitButton } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import type { AcceptState } from "@/server/auth/accept-terms";

/** Aceptación para cuentas que aún no la tienen (alta con Google). Rechazar = cerrar sesión. */
export function AcceptTermsForm({ lang, email, contactEmail }: { lang: PlatformLang; email: string | null; contactEmail: string }) {
  const copy = authCopy(lang);
  const [state, action, pending] = useActionState<AcceptState, FormData>(acceptTerms, { error: null });
  const [accepted, setAccepted] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const checkEl = useRef<HTMLInputElement | null>(null);
  const error = localError ?? (state.error === "consent" ? copy.validation.consentContinue : null);
  const [before, mail, after] = copy.accept.decline(contactEmail);

  return (
    <div className="space-y-5">
      {email && (
        <p className="text-ink-700 text-sm">
          {copy.accept.signedInAs} <strong className="text-ink-900 [overflow-wrap:anywhere]">{email}</strong>.
        </p>
      )}
      <form
        action={action}
        noValidate
        className="space-y-5"
        onSubmit={(e) => {
          if (!accepted) {
            e.preventDefault();
            setLocalError(copy.validation.consentContinue);
            checkEl.current?.focus();
          }
        }}
      >
        {/* La propia casilla lleva el nombre: sin JavaScript el formulario nativo también envía accepted=1 si está marcada. */}
        <TermsAcceptance
          lang={lang}
          name="accepted"
          value="1"
          checked={accepted}
          onChange={(v) => {
            setAccepted(v);
            if (v) setLocalError(null);
          }}
          error={error}
          inputRef={(el) => void (checkEl.current = el)}
        />
        <DataProtectionNotice lang={lang} />
        {state.error === "rejected" && <FormAlert>{copy.accept.rejected}</FormAlert>}
        <SubmitButton loading={pending}>{copy.accept.submit}</SubmitButton>
      </form>
      <div className="border-sand-300 text-ink-700 border-t pt-5 text-sm">
        <p>
          {before}
          <a className="text-coral-600 [overflow-wrap:anywhere] underline underline-offset-2" href={`mailto:${mail}?subject=${encodeURIComponent(copy.accept.mailSubject)}`}>
            {mail}
          </a>
          {after}
        </p>
        <form action={signOut} className="mt-3">
          <button type="submit" className={buttonClasses({ variant: "ghost" })}>
            {copy.accept.signOut}
          </button>
        </form>
      </div>
    </div>
  );
}
