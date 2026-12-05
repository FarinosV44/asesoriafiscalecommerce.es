"use client";

import { useEffect, useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form";
import { Icon } from "@/components/ui/icon";
import { authCopy } from "@/content/platform/auth-copy";
import type { PlatformLang } from "@/lib/platform-lang";

/** Bandeja de entrada del proveedor más habitual (solo abre la bandeja, nunca redacta nada). */
export function webmailUrl(email: string): string | null {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  if (domain === "gmail.com" || domain === "googlemail.com") return "https://mail.google.com/mail/u/0/";
  if (["outlook.com", "outlook.es", "hotmail.com", "hotmail.es", "live.com", "msn.com"].includes(domain)) return "https://outlook.live.com/mail/0/inbox";
  if (domain === "yahoo.com" || domain === "yahoo.es") return "https://mail.yahoo.com/";
  if (domain === "icloud.com" || domain === "me.com") return "https://www.icloud.com/mail";
  return null;
}

export const RESEND_COOLDOWN_S = 60;

/** Resultado del reenvío (acción del servidor signUpWithEmail con resend: true). */
export type ResendResult = { ok: true } | { ok: false; message: string };

/**
 * «Revisa tu correo» tras el alta con correo. No da la cuenta por verificada: la verificación ocurre al abrir el
 * enlace (/auth/confirm/ con nuestro correo, o /auth/callback/ en el modo Supabase). Permite reenviar (con espera para no
 * saturar el envío; el servidor además limita por IP y por correo) y corregir la dirección.
 */
export function VerifyEmailScreen({
  lang,
  email,
  onResend,
  onChangeEmail,
  resendAsksPassword = false,
}: {
  lang: PlatformLang;
  email: string;
  onResend: () => Promise<ResendResult>;
  onChangeEmail: () => void;
  /** Modo Resend de la app: reenviar sobre una cuenta sin confirmar anula la contraseña escrita y el enlace pide una nueva (auditoría S1). */
  resendAsksPassword?: boolean;
}) {
  const t = authCopy(lang).verify;
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_S);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const mail = webmailUrl(email);
  const [before, , after] = t.sent(email);

  // El foco pasa al título: quien usa lector de pantalla oye que el formulario ha sido sustituido.
  useEffect(() => titleRef.current?.focus(), []);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function resend() {
    if (cooldown > 0 || state === "sending") return;
    setState("sending");
    setMessage(null);
    const r = await onResend().catch((): ResendResult => ({ ok: false, message: t.resendFailed }));
    if (!r.ok) {
      setState("error");
      setMessage(r.message);
      return setCooldown(RESEND_COOLDOWN_S);
    }
    setState("sent");
    setCooldown(RESEND_COOLDOWN_S);
  }

  return (
    <div className="text-center" data-testid="verify-email">
      <span aria-hidden className="bg-coral-50 text-coral-600 mx-auto grid size-14 place-items-center rounded-full">
        <Icon name="mail" className="size-7" />
      </span>
      <h2 ref={titleRef} tabIndex={-1} className="font-display mt-4 text-2xl font-semibold outline-none">
        {t.title}
      </h2>
      <p className="text-ink-700 mt-2">
        {before}
        <strong className="text-ink-900 [overflow-wrap:anywhere]">{email}</strong>
        {after}
      </p>

      <ol className="border-sand-300 bg-cream-100 text-ink-700 mx-auto mt-6 max-w-sm list-decimal space-y-1 rounded-lg border py-4 pr-4 pl-9 text-left text-sm">
        {t.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>

      <div className="mt-6 flex flex-col gap-3">
        {mail && (
          <a className={buttonClasses({ size: "lg", className: "w-full" })} href={mail} target="_blank" rel="noopener noreferrer">
            {t.openMail}
            <span className="sr-only"> {authCopy(lang).common.newTab}</span>
          </a>
        )}
        <button type="button" className={buttonClasses({ variant: "ghost", size: "lg", className: "w-full" })} onClick={resend} disabled={cooldown > 0 || state === "sending"} data-testid="resend">
          {state === "sending" ? t.resending : t.resend}
        </button>
        {cooldown > 0 && state !== "sending" && <p className="text-ink-700 text-sm">{t.wait(cooldown)}</p>}
        {resendAsksPassword && (
          <p className="text-ink-700 text-sm" data-testid="resend-note">
            {t.resendNote}
          </p>
        )}
        <div role="status" aria-live="polite">
          {state === "sent" && <p className="text-success-700 text-sm font-medium">{t.resent}</p>}
        </div>
        {state === "error" && message && <FormAlert>{message}</FormAlert>}
        <button type="button" className="text-ink-700 hover:text-ink-900 min-h-11 text-sm underline underline-offset-4" onClick={onChangeEmail}>
          {t.wrongEmail}
        </button>
      </div>

      <p className="text-ink-700 mt-6 text-sm">{t.spam}</p>
    </div>
  );
}
