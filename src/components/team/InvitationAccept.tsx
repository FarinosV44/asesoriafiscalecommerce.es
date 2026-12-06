"use client";

import { useActionState } from "react";
import { acceptInvitationAction } from "@/app/(plataforma)/(acceso)/invitacion/actions";
import { Alert } from "@/components/app/ui/alert";
import { buttonClasses } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/form";
import { teamCopy } from "@/content/platform/team-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import type { AcceptState } from "@/server/team/actions-core";

const LINK = "w-full sm:w-auto";

/**
 * Botón «Aceptar» de la invitación (persona con sesión). Es un formulario con Server Action: el POST es lo único que acepta (la
 * carga de la página no cambia nada). No lleva campos: el token sale de la cookie en el servidor. Cada código cerrado tiene su pantalla
 * clara (correo distinto o sin verificar, condiciones sin aceptar, sin plazas, caducada, revocada, usada, no encontrada). Si la
 * invitación ya no sirve se oculta el botón: no hay nada que reintentar.
 */
export function InvitationAccept({ lang }: { lang: PlatformLang }) {
  const c = teamCopy(lang).invitationPage;
  const e = teamCopy(lang).errors;
  const [state, action, pending] = useActionState<AcceptState, FormData>(acceptInvitationAction, { code: null });

  let alert: { title: string; text: string; tone: "warn" | "error" } | null = null;
  let extra: React.ReactNode = null;
  let retry = true;
  switch (state.code) {
    case null:
      break;
    case "email_mismatch":
      alert = state.hint === "unverified" ? { title: c.unverifiedTitle, text: c.unverifiedText, tone: "warn" } : { title: c.mismatchTitle, text: c.mismatchText, tone: "error" };
      break;
    case "privacy_not_accepted":
      alert = { title: c.privacyTitle, text: c.privacyText, tone: "warn" };
      extra = (
        <a href="/aceptar-condiciones/" className={buttonClasses({ variant: "secondary", className: LINK })}>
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
    <div className="space-y-4">
      {alert && (
        <Alert tone={alert.tone} title={alert.title || undefined} testId="invitation-result" live>
          {alert.text}
        </Alert>
      )}
      {extra}
      {retry && (
        <form action={action} data-testid="invitation-accept-form">
          <SubmitButton loading={pending} loadingLabel={c.accepting}>
            {c.accept}
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
