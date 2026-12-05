"use client";

import { CheckField } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import { privacyHref } from "@/content/intl/types";
import type { PlatformLang } from "@/lib/platform-lang";

const LINK = "text-coral-600 underline underline-offset-2";

/**
 * Casilla única de aceptación al crear una cuenta (por correo o con Google): aviso legal y política de privacidad
 * vigente (PRIVACY_POLICY_VERSION). Los enlaces abren en pestaña nueva para no perder lo escrito. El aviso legal solo
 * existe en español; la política, en el idioma de la persona. Las condiciones de uso propias de la plataforma siguen
 * pendientes de revisión jurídica (docs/LEGAL-REVIEW.md).
 */
export function TermsAcceptance({ lang, checked, onChange, error, inputRef, name, value }: { lang: PlatformLang; checked: boolean; onChange: (v: boolean) => void; error?: string | null; inputRef?: (el: HTMLInputElement | null) => void; name?: string; value?: string }) {
  const copy = authCopy(lang);
  const ext = (href: string, text: string, hrefLang?: string) => (
    <a className={LINK} href={href} hrefLang={hrefLang} target="_blank" rel="noopener noreferrer">
      {text}
      <span className="sr-only"> {copy.common.newTab}</span>
    </a>
  );
  const [a, legal, b, privacy, c] = copy.consent.label(copy.consent.legal, copy.consent.privacy);
  return (
    <CheckField
      checked={checked}
      onChange={onChange}
      error={error}
      inputRef={inputRef}
      name={name}
      value={value}
      label={
        <>
          {a}
          {ext("/aviso-legal/", legal, "es")}
          {b}
          {ext(privacyHref(lang), privacy, lang)}
          {c}
        </>
      }
    />
  );
}
