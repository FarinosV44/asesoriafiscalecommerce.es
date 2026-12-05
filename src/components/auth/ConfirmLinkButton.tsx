"use client";

import { useState } from "react";
import { FormAlert, SubmitButton } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import { confirmInBrowser, type ConfirmType } from "@/lib/auth/confirm";
import type { PlatformLang } from "@/lib/platform-lang";
import { createBrowserSupabase } from "@/lib/supabase/browser";

/**
 * Botón de /auth/confirm/: el enlace solo se verifica al pulsarlo, desde el navegador (src/lib/auth/confirm.ts). Al cargar la
 * página no se llama a Supabase. Tras verificar, navegación completa al destino para que el servidor lea la sesión nueva.
 */
export function ConfirmLinkButton({ lang, type, tokenHash, next }: { lang: PlatformLang; type: ConfirmType; tokenHash: string; next: string }) {
  const copy = authCopy(lang);
  const c = copy.confirm;
  const again = type === "signup" ? { href: "/acceso/", label: c.againSignup } : { href: "/recuperar/", label: c.againRecovery };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="space-y-5"
      noValidate
      data-testid="confirm-link"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setError(null);
        const supabase = createBrowserSupabase();
        const r = await confirmInBrowser(supabase ? supabase.auth : null, { ok: true, type, tokenHash, next });
        if (r.ok) return window.location.replace(r.to);
        setBusy(false);
        setError(r.reason === "unavailable" ? copy.server.unavailable : c.expired);
      }}
    >
      {error && (
        <FormAlert>
          {error}{" "}
          <a className="inline-block py-1 font-semibold underline underline-offset-2" href={again.href}>
            {again.label}
          </a>
        </FormAlert>
      )}
      <SubmitButton loading={busy}>{type === "signup" ? c.signupButton : c.recoveryButton}</SubmitButton>
    </form>
  );
}
