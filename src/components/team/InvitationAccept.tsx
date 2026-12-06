"use client";

import { useActionState } from "react";
import { acceptInvitationAction, signOutForInvitation } from "@/app/(plataforma)/(acceso)/invitacion/actions";
import { Alert } from "@/components/app/ui/alert";
import { buttonClasses } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/form";
import { teamCopy } from "@/content/platform/team-copy";
import { acceptTermsUrl, INVITATION_RETURN_PATH } from "@/lib/auth/terms";
import type { PlatformLang } from "@/lib/platform-lang";
import type { AcceptState } from "@/server/team/actions-core";

const LINK = "w-full sm:w-auto";

/**
 * Botón «Aceptar» de la invitación (persona con sesión) y «¿No es la cuenta correcta?». Es un formulario con Server Action: el POST es lo
 * único que acepta (la carga de la página no cambia nada). No lleva campos: el token sale de la cookie en el servidor. Cada código cerrado
 * tiene su pantalla clara (correo distinto o sin verificar, condiciones sin aceptar, sin plazas, caducada, revocada, usada, no
 * encontrada). Una sola acción primaria a la vez: si la invitación ya no sirve o es de otra cuenta, no hay nada que reintentar y el botón
 * de aceptar desaparece (con correo distinto la acción principal pasa a ser cambiar de cuenta); con las condiciones sin aceptar, la acción
 * principal es ir a aceptarlas y volver aquí; con la cuenta sin confirmar «Aceptar» es secundario y la principal es cambiar de cuenta.
 */
export function InvitationAccept({ lang }: { lang: PlatformLang }) {
  const c = teamCopy(lang).invitationPage;
  const e = teamCopy(lang).errors;
  const [state, action, pending] = useActionState<AcceptState, FormData>(acceptInvitationAction, { code: null });

  let alert: { title: string; text: string; tone: "warn" | "error" } | null = null;
  let extra: React.ReactNode = null;
  let retry = true;
  let signOutPrimary = false;
  // Con la cuenta sin confirmar, reintentar solo sirve DESPUÉS de abrir el correo de confirmación: «Aceptar» pasa a secundario y la acción
  // principal es cambiar de cuenta (N1), igual que con otra cuenta o con las condiciones sin aceptar.
  let retryVariant: "primary" | "ghost" = "primary";
  switch (state.code) {
    case null:
      break;
    case "email_mismatch":
      if (state.hint === "unverified") {
        alert = { title: c.unverifiedTitle, text: c.unverifiedText, tone: "warn" };
        retryVariant = "ghost";
        signOutPrimary = true;
      } else {
        // Otra cuenta: aceptar de nuevo no sirve de nada; lo útil es entrar con la cuenta invitada.
        alert = { title: c.mismatchTitle, text: c.mismatchText, tone: "error" };
        retry = false;
        signOutPrimary = true;
      }
      break;
    case "privacy_not_accepted":
      alert = { title: c.privacyTitle, text: c.privacyText, tone: "warn" };
      retry = false;
      extra = (
        <a href={acceptTermsUrl(INVITATION_RETURN_PATH)} className={buttonClasses({ className: LINK })} data-testid="invitation-terms-link">
          {c.privacyCta}
        </a>
      );
      break;
    case "seat_limit":
      alert = { title: c.seatTitle, text: c.seatText, tone: "warn" };
      break;
    case "invitation_unavailable":
      alert = { title: c.unavailableTitle, text: c.unavailable[state.hint === "expired" || state.hint === "revoked" || state.hint === "accepted" ? state.hint : "other"], tone: "error" };
      retry = false;
      break;
    case "invitation_not_found":
      alert = { title: c.notFoundTitle, text: c.notFoundText, tone: "error" };
      retry = false;
      break;
    case "rate_limited":
      alert = { title: c.busyTitle, text: c.busyText, tone: "warn" };
      break;
    default:
      alert = { title: "", text: e[state.code] ?? e.unavailable, tone: "error" };
  }

  return (
    <div className="space-y-5">
      {alert && (
        <Alert tone={alert.tone} title={alert.title || undefined} testId="invitation-result" live>
          {alert.text}
        </Alert>
      )}
      {extra}
      {retry && (
        <form action={action} data-testid="invitation-accept-form">
          <SubmitButton loading={pending} loadingLabel={c.accepting} variant={retryVariant}>
            {c.accept}
          </SubmitButton>
        </form>
      )}
      <form action={signOutForInvitation} className="border-sand-300 text-ink-700 border-t pt-5 text-sm" data-testid="invitation-signout-form">
        <p>{c.otherAccount}</p>
        <button type="submit" className={buttonClasses({ variant: signOutPrimary ? "primary" : "ghost", className: "mt-2 w-full sm:w-auto" })} data-testid="invitation-signout">
          {c.signOut}
        </button>
      </form>
    </div>
  );
}
