"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { requestPasswordReset } from "@/app/(plataforma)/(acceso)/recuperar/actions";
import { setNewPassword } from "@/app/(plataforma)/(acceso)/recuperar/nueva/actions";
import { FormAlert, FormSuccess, SubmitButton, TextField } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import { PASSWORD_MIN, validateEmail, validateNewPassword } from "@/lib/auth/validate";
import type { PlatformLang } from "@/lib/platform-lang";
import { createBrowserSupabase } from "@/lib/supabase/browser";

/** emailDelivery: "app" = acción del servidor y nuestro correo por Resend; "supabase" (por defecto) = desde el navegador. */
export function RequestResetForm({ lang, emailDelivery = "supabase" }: { lang: PlatformLang; emailDelivery?: "app" | "supabase" }) {
  const copy = authCopy(lang);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "sent" | "error">("idle");
  const [failure, setFailure] = useState<string | null>(null);
  const emailEl = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  if (state === "sent") {
    return (
      <FormSuccess title={copy.reset.sentTitle}>
        <p>{copy.reset.sentText}</p>
      </FormSuccess>
    );
  }

  return (
    <form
      className="space-y-5"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const err = validateEmail(email, copy.validation);
        setError(err);
        if (err) return emailEl.current?.focus();
        if (emailDelivery === "app") {
          setState("loading");
          // En el servidor (src/server/auth/email-access.ts): respuesta idéntica exista o no la cuenta; nuestro correo por Resend.
          const r = await requestPasswordReset({ email: email.trim() }).catch(() => ({ ok: false as const, message: copy.server.failed }));
          if (!r.ok) {
            setFailure(r.message);
            return setState("error");
          }
          return setState("sent");
        }
        // Modo Supabase (sin RESEND_API_KEY): desde el navegador, como siempre (límite de Supabase por IP de cada persona).
        const supabase = createBrowserSupabase();
        if (!supabase) {
          setFailure(copy.server.unavailable);
          return setState("error");
        }
        setState("loading");
        // Respuesta idéntica exista o no la cuenta (no revelar qué correos están registrados).
        await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/auth/callback/?next=/recuperar/nueva/` });
        setState("sent");
      }}
    >
      <TextField label={copy.fields.email} type="email" autoComplete="email" inputMode="email" value={email} onChange={setEmail} onBlur={() => setError(validateEmail(email, copy.validation))} error={error} hint={copy.fields.resetEmailHint} inputRef={(el) => void (emailEl.current = el)} />
      {state === "error" && failure && <FormAlert>{failure}</FormAlert>}
      <SubmitButton loading={state === "loading"}>{copy.reset.submit}</SubmitButton>
    </form>
  );
}

export function NewPasswordForm({ lang }: { lang: PlatformLang }) {
  const copy = authCopy(lang);
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const el = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  return (
    <form
      className="max-w-md space-y-5"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const err = validateNewPassword(pw, copy.validation);
        setError(err);
        setFailed(null);
        if (err) return el.current?.focus();
        setLoading(true);
        // Se cambia en el servidor con la sesión; el aviso por correo sale solo si Supabase confirma el cambio.
        const r = await setNewPassword(pw).catch(() => ({ ok: false as const, message: copy.newPassword.failed }));
        if (!r.ok) {
          setLoading(false);
          return setFailed(r.message);
        }
        router.replace("/app/");
      }}
    >
      <TextField
        label={copy.fields.newPassword}
        type="password"
        autoComplete="new-password"
        value={pw}
        onChange={setPw}
        onBlur={() => setError(validateNewPassword(pw, copy.validation))}
        error={error}
        hint={copy.fields.newPasswordHint(PASSWORD_MIN)}
        inputRef={(x) => void (el.current = x)}
      />
      {failed && <FormAlert>{failed}</FormAlert>}
      <SubmitButton loading={loading}>{copy.newPassword.submit}</SubmitButton>
    </form>
  );
}
