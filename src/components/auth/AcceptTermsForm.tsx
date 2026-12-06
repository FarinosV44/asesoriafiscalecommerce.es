"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { acceptTerms } from "@/app/(plataforma)/(acceso)/aceptar-condiciones/actions";
import { signOut } from "@/app/(plataforma)/actions";
import { BusinessDeclarationCheck, TermsOfUseCheck } from "@/components/auth/ContractAcceptance";
import { DataProtectionNotice } from "@/components/auth/DataProtectionNotice";
import { TermsAcceptance } from "@/components/auth/TermsAcceptance";
import { buttonClasses } from "@/components/ui/button";
import { FormAlert, SubmitButton } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import type { AcceptState } from "@/server/auth/accept-terms";

type Field = "terms" | "business" | "privacy";

/**
 * Aceptación obligatoria de las condiciones de uso y del encargo de tratamiento (LEGAL-2) para quien tiene sesión y aún no tiene
 * aceptada la versión vigente: alta con Google, inicio de sesión y subida de TERMS_VERSION. Casillas sin marcar por defecto; la de
 * política de privacidad solo si aún no consta. Salir = cerrar sesión. La comprobación definitiva está en el servidor.
 */
export function AcceptTermsForm({ lang, email, contactEmail, needsPrivacy, next }: { lang: PlatformLang; email: string | null; contactEmail: string; needsPrivacy: boolean; next: string }) {
  const copy = authCopy(lang);
  const v = copy.validation;
  const [state, action, pending] = useActionState<AcceptState, FormData>(acceptTerms, { error: null });
  useEffect(() => {
    if (state.hardNavigateTo) window.location.assign(state.hardNavigateTo);
  }, [state.hardNavigateTo]);
  const [checked, setChecked] = useState<Record<Field, boolean>>({ terms: false, business: false, privacy: false });
  const [local, setLocal] = useState<Partial<Record<Field, string | null>>>({});
  const refs = useRef<Record<Field, HTMLInputElement | null>>({ terms: null, business: null, privacy: null });
  const message: Record<Field, string> = { terms: v.termsContinue, business: v.businessContinue, privacy: v.consentContinue };
  const fields: Field[] = needsPrivacy ? ["terms", "business", "privacy"] : ["terms", "business"];
  const errorFor = (f: Field) => local[f] ?? (state.error === f ? message[f] : null);
  const set = (f: Field) => (on: boolean) => {
    setChecked((prev) => ({ ...prev, [f]: on }));
    if (on) setLocal((prev) => ({ ...prev, [f]: null }));
  };
  const ref = (f: Field) => (el: HTMLInputElement | null) => void (refs.current[f] = el);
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
          const missing = fields.filter((f) => !checked[f]);
          if (missing.length === 0) return;
          e.preventDefault();
          setLocal(Object.fromEntries(missing.map((f) => [f, message[f]])));
          refs.current[missing[0]]?.focus();
        }}
      >
        <input type="hidden" name="next" value={next} />
        {/* Cada casilla lleva su nombre: sin JavaScript el formulario nativo también envía name=1 si está marcada. */}
        <TermsOfUseCheck lang={lang} name="terms" checked={checked.terms} onChange={set("terms")} error={errorFor("terms")} inputRef={ref("terms")} />
        <BusinessDeclarationCheck lang={lang} name="business" checked={checked.business} onChange={set("business")} error={errorFor("business")} inputRef={ref("business")} />
        {needsPrivacy && <TermsAcceptance lang={lang} name="privacy" value="1" checked={checked.privacy} onChange={set("privacy")} error={errorFor("privacy")} inputRef={ref("privacy")} />}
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
