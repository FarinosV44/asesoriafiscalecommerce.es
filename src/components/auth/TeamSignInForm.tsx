"use client";

import { useRef, useState } from "react";
import { teamSignIn } from "@/app/(plataforma)/(acceso)/acceso/equipo/actions";
import { FormAlert, SubmitButton, TextField } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import { teamSignInCopy } from "@/content/platform/team-signin-copy";
import { validateCurrentPassword, validateEmail, validateTotp } from "@/lib/auth/validate";
import type { PlatformLang } from "@/lib/platform-lang";

type Field = "email" | "password" | "code";
type Errors = Partial<Record<Field, string | null>>;
type FieldEl = HTMLInputElement | HTMLTextAreaElement | null;

/**
 * Acceso del equipo en un solo paso (D-084): correo, contraseña y código de 6 dígitos. El navegador solo comprueba el formato
 * (campos vacíos, forma del correo, 6 dígitos): el servidor lo vuelve a validar y es quien decide. Sea cual sea el motivo del
 * fallo (credenciales, código, permisos, límite), se muestra UN solo mensaje. Los atributos de autocompletado (`username`,
 * `current-password`, `one-time-code`) permiten que el gestor de contraseñas del navegador guarde y rellene el acceso.
 * Con éxito la acción redirige a /admin/ desde el servidor.
 */
export function TeamSignInForm({ lang }: { lang: PlatformLang }) {
  const v = authCopy(lang).validation;
  const copy = teamSignInCopy(lang);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const refs = useRef<Record<Field, FieldEl>>({ email: null, password: null, code: null });

  const check: Record<Field, (val?: string) => string | null> = {
    email: (x = email) => validateEmail(x, v),
    password: (x = password) => validateCurrentPassword(x, v),
    code: (x = code) => validateTotp(x, v),
  };
  const blur = (k: Field) => () => setErrors((prev) => ({ ...prev, [k]: check[k]() }));
  const change = (k: Field, set: (s: string) => void) => (val: string) => {
    set(val);
    if (errors[k]) setErrors((prev) => ({ ...prev, [k]: check[k](val) }));
  };
  const ref = (k: Field) => (el: FieldEl) => void (refs.current[k] = el);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    const order: Field[] = ["email", "password", "code"];
    const next: Errors = {};
    for (const k of order) next[k] = check[k]();
    setErrors(next);
    setFailed(false);
    const first = order.find((k) => next[k]);
    if (first) return refs.current[first]?.focus();
    setLoading(true);
    // Éxito: la acción redirige a /admin/ y esta llamada no vuelve. Solo se llega a la línea siguiente con un fallo.
    const r = await teamSignIn({ email: email.trim(), password, code }).catch(() => ({ ok: false as const }));
    if (r && r.ok === false) {
      setLoading(false);
      setFailed(true);
      // El código ya no vale (se usa una vez por ventana): se borra y se vuelve a pedir.
      setCode("");
      refs.current.code?.focus();
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <TextField label={authCopy(lang).fields.email} name="email" type="email" autoComplete="username" inputMode="email" value={email} onChange={change("email", setEmail)} onBlur={blur("email")} error={errors.email} inputRef={ref("email")} />
      <TextField label={authCopy(lang).fields.password} name="password" type="password" autoComplete="current-password" value={password} onChange={change("password", setPassword)} onBlur={blur("password")} error={errors.password} inputRef={ref("password")} />
      <TextField
        label={copy.code}
        name="code"
        value={code}
        onChange={change("code", setCode)}
        onBlur={() => code && setErrors((prev) => ({ ...prev, code: check.code() }))}
        error={errors.code}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        hint={copy.codeHint}
        inputRef={ref("code")}
      />
      {failed && <FormAlert>{copy.error}</FormAlert>}
      <SubmitButton loading={loading} loadingLabel={copy.checking}>
        {copy.submit}
      </SubmitButton>
    </form>
  );
}
