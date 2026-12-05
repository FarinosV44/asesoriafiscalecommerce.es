"use client";

import { useState } from "react";
import { emailPasswordLink } from "@/app/(plataforma)/app/(shell)/seguridad/actions";
import { FormAlert, SubmitButton } from "@/components/ui/form";
import { appCopy } from "@/content/platform/app-copy";
import { authCopy } from "@/content/platform/auth-copy";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * «Enviarme un enlace para poner una contraseña nueva» (pestaña Seguridad). La contraseña no se cambia desde la sesión abierta:
 * se manda el enlace de recuperación al correo de la cuenta (la acción lo toma de la sesión, no del formulario) y es la página
 * de destino la que cambia la contraseña, cierra las demás sesiones y avisa por correo. También sirve para añadir una
 * contraseña a una cuenta que entra solo con Google.
 */
export function PasswordLinkForm({ lang, email }: { lang: PlatformLang; email: string }) {
  const copy = authCopy(lang);
  const app = appCopy(lang).security;
  const [state, setState] = useState<"idle" | "loading" | "sent">("idle");
  const [failed, setFailed] = useState<string | null>(null);

  return (
    <form
      className="max-w-xl space-y-4"
      noValidate
      data-testid="password-link"
      onSubmit={async (e) => {
        e.preventDefault();
        setFailed(null);
        setState("loading");
        const r = await emailPasswordLink().catch(() => ({ ok: false as const, message: copy.server.failed }));
        if (!r.ok) {
          setFailed(r.message);
          return setState("idle");
        }
        setState("sent");
      }}
    >
      {failed && <FormAlert>{failed}</FormAlert>}
      {state === "sent" && (
        <p role="status" className="border-success-700/30 bg-success-50 text-success-700 rounded-card wrap-anywhere border p-3.5 font-medium" data-testid="password-link-sent">
          {app.passwordLinkSent(email)}
        </p>
      )}
      <div className="sm:max-w-sm">
        <SubmitButton loading={state === "loading"} loadingLabel={app.passwordLinkSending}>
          {state === "sent" ? app.passwordLinkAgain : app.passwordSubmit}
        </SubmitButton>
      </div>
    </form>
  );
}
