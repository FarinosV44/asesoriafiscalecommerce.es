"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FormAlert, SubmitButton, TextField } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import { translateMfaError } from "@/lib/auth/errors";
import { validateTotp } from "@/lib/auth/validate";
import { loadMfaStatus, verifyCode } from "@/lib/mfa";
import type { PlatformLang } from "@/lib/platform-lang";
import { createBrowserSupabase } from "@/lib/supabase/browser";

/**
 * Desafío del segundo factor tras la contraseña. `next` llega ya validado por el servidor (safeNext): solo rutas
 * internas. Al verificar, la sesión pasa a aal2 (cookies del cliente) y se navega a `next`.
 */
export function MfaChallengeForm({ lang, next, enrolHref }: { lang: PlatformLang; next: string; enrolHref: string }) {
  const copy = authCopy(lang);
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const el = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabase();
    if (!supabase) return setUnavailable(true);
    loadMfaStatus(supabase.auth.mfa)
      .then((s) => (s.kind === "on" ? setFactorId(s.factorId) : router.replace(enrolHref)))
      .catch(() => setUnavailable(true));
  }, [router, enrolHref]);

  if (unavailable) return <FormAlert>{copy.mfa.loadFailed}</FormAlert>;

  return (
    <form
      className="space-y-5"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const err = validateTotp(code, copy.validation);
        setError(err);
        setFailed(null);
        if (err) return el.current?.focus();
        const supabase = createBrowserSupabase();
        if (!supabase || !factorId) return;
        setLoading(true);
        try {
          await verifyCode(supabase.auth.mfa, factorId, code);
        } catch (x) {
          setLoading(false);
          setFailed(translateMfaError(x instanceof Error ? x.message : "", copy.errors));
          setCode("");
          return el.current?.focus();
        }
        router.replace(next);
        router.refresh();
      }}
    >
      <TextField
        label={copy.mfa.code}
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
      <SubmitButton loading={loading || factorId === null} loadingLabel={factorId === null ? copy.mfa.loadingFactor : copy.mfa.checking}>
        {copy.mfa.verify}
      </SubmitButton>
    </form>
  );
}
