"use client";

import { CheckField } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import { legalPaths } from "@/content/legal/paths";
import type { PlatformLang } from "@/lib/platform-lang";

const LINK = "text-coral-600 underline underline-offset-2";

interface CheckProps {
  lang: PlatformLang;
  checked: boolean;
  onChange: (v: boolean) => void;
  error?: string | null;
  inputRef?: (el: HTMLInputElement | null) => void;
  /** Con nombre, la casilla se envía también en un formulario nativo (sin JavaScript): `name=1` si está marcada. */
  name?: string;
}

/**
 * Casilla de aceptación de las condiciones de uso y del encargo de tratamiento (LEGAL-2): una sola versión (TERMS_VERSION) para
 * los dos documentos, en el idioma de la persona (español o inglés). Los enlaces abren en pestaña nueva para no perder lo escrito.
 * Sin marcar por defecto. Los textos siguen pendientes de revisión jurídica (docs/LEGAL-REVIEW.md).
 */
export function TermsOfUseCheck({ lang, checked, onChange, error, inputRef, name }: CheckProps) {
  const copy = authCopy(lang);
  const ext = (href: string, text: string) => (
    <a className={LINK} href={href} target="_blank" rel="noopener noreferrer">
      {text}
      <span className="sr-only"> {copy.common.newTab}</span>
    </a>
  );
  const [a, terms, b, dpa, c] = copy.consent.contract.label(copy.consent.contract.terms, copy.consent.contract.dpa);
  return (
    <CheckField
      checked={checked}
      onChange={onChange}
      error={error}
      inputRef={inputRef}
      name={name}
      value={name ? "1" : undefined}
      label={
        <>
          {a}
          {ext(legalPaths.terms[lang], terms)}
          {b}
          {ext(legalPaths.dpa[lang], dpa)}
          {c}
        </>
      }
    />
  );
}

/** Declaración de que se usa la plataforma en el ámbito de una actividad empresarial o profesional (B2B). Sin marcar por defecto. */
export function BusinessDeclarationCheck({ lang, checked, onChange, error, inputRef, name }: CheckProps) {
  const copy = authCopy(lang);
  return <CheckField checked={checked} onChange={onChange} error={error} inputRef={inputRef} name={name} value={name ? "1" : undefined} label={copy.consent.business} />;
}
