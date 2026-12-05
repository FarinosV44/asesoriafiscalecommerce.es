"use client";

import { useRef, useState } from "react";
import { setNewPassword } from "@/app/(plataforma)/(acceso)/recuperar/nueva/actions";
import { FormAlert, SubmitButton, TextField } from "@/components/ui/form";
import { appCopy } from "@/content/platform/app-copy";
import { authCopy } from "@/content/platform/auth-copy";
import { PASSWORD_MIN, validateNewPassword } from "@/lib/auth/validate";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Cambio de contraseña desde la pestaña Seguridad. Reutiliza la acción de servidor de la recuperación (`setNewPassword`): exige
 * sesión verificada y el segundo factor superado, aplica el límite por titular y la política de contraseñas, y avisa por correo
 * solo si Supabase Auth confirma el cambio. La sesión sigue abierta.
 */
export function ChangePasswordForm({ lang }: { lang: PlatformLang }) {
  const copy = authCopy(lang);
  const app = appCopy(lang).security;
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const el = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  return (
    <form
      className="max-w-md space-y-5"
      noValidate
      data-testid="change-password"
      onSubmit={async (e) => {
        e.preventDefault();
        const err = validateNewPassword(pw, copy.validation);
        setError(err);
        setFailed(null);
        setDone(false);
        if (err) return el.current?.focus();
        setLoading(true);
        const r = await setNewPassword(pw).catch(() => ({ ok: false as const, message: copy.server.passwordChangeFailed }));
        setLoading(false);
        if (!r.ok) return setFailed(r.message);
        setPw("");
        setDone(true);
      }}
    >
      <TextField
        label={app.passwordLabel}
        type="password"
        autoComplete="new-password"
        value={pw}
        onChange={(x) => {
          setPw(x);
          setDone(false);
        }}
        onBlur={() => pw && setError(validateNewPassword(pw, copy.validation))}
        error={error}
        hint={copy.fields.newPasswordHint(PASSWORD_MIN)}
        inputRef={(x) => void (el.current = x)}
      />
      {failed && <FormAlert>{failed}</FormAlert>}
      {done && (
        <p role="status" className="border-success-700/30 bg-success-50 text-success-700 rounded-card border p-3.5 font-medium" data-testid="password-changed">
          {app.passwordDone}
        </p>
      )}
      <div className="sm:max-w-xs">
        <SubmitButton loading={loading}>{app.passwordSubmit}</SubmitButton>
      </div>
    </form>
  );
}
