"use client";

import { useRef, useState } from "react";
import { inviteUser } from "@/app/(plataforma)/app/(shell)/ajustes/usuarios/actions";
import { Alert, AppLink, Card, Pill } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { SubmitButton, TextField } from "@/components/ui/form";
import { teamCopy } from "@/content/platform/team-copy";
import { grantableRoles, seatState } from "@/lib/app/team-ui";
import type { PlatformLang } from "@/lib/platform-lang";
import { normaliseInviteEmail, type MemberRole, type TeamRole } from "@/server/team/schema";
import { RadioGroup } from "../ProfileFields";
import { deliveryNotice, failureNotice, NoticeBox, type Notice } from "./notice";

/**
 * Invitar a una persona (solo owner y admin). El correo y el rol son lo único que se envía: quien invita y la empresa salen del servidor
 * (sesión y `entityId` comprobado). Con las plazas del plan completas no hay formulario: se explica y se ofrece ver los planes
 * (D-069). Se valida aquí y la base vuelve a validar. El enlace de la invitación nunca llega a la pantalla.
 */
export function TeamInviteForm({ lang, entityId, myRole, seats, plansHref }: { lang: PlatformLang; entityId: string; myRole: MemberRole; seats: { used: number; limit: number | null } | null; plansHref: string }) {
  const c = teamCopy(lang);
  const roles = grantableRoles(myRole);
  const state = seatState(seats);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeamRole>("member");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    const normal = normaliseInviteEmail(email);
    if (!normal) {
      setError(c.invite.emailInvalid);
      return field.current?.focus();
    }
    setError(null);
    setBusy(true);
    const r = await inviteUser({ entityId, email: normal, role }).catch(() => null);
    setBusy(false);
    if (!r) return setNotice(failureNotice(c, "unavailable"));
    if (!r.ok) return setNotice(failureNotice(c, r.code));
    setNotice(deliveryNotice(c, r.delivery, normal, r.resend));
    setEmail("");
  }

  const seatLine = seats ? (seats.limit === null ? c.seats.unlimited(seats.used) : `${c.seats.used(seats.used, seats.limit)}${state === "available" ? `. ${c.seats.freeLeft(seats.limit - seats.used)}` : ""}`) : null;

  return (
    <Card id="invitar" title={c.invite.title} description={c.invite.lead} testId="team-invite">
      {/* Las plazas van SIEMPRE en el mismo sitio, bajo la explicación y encima del formulario, a cualquier ancho (N2): antes saltaban de la
          cabecera a una línea propia entre 1024 y 1280 px. */}
      {seatLine && (
        <p className="mb-5" data-testid="team-seat-line">
          <Pill tone={state === "full" ? "warn" : "neutral"}>{seatLine}</Pill>
        </p>
      )}
      {state === "full" ? (
        <Alert tone="warn" title={c.seats.fullTitle} testId="team-seats-full">
          <p>{c.seats.fullText}</p>
          <p className="mt-3">
            <AppLink href={plansHref} className={buttonClasses({ variant: "secondary", className: "w-full sm:w-auto" })}>
              {c.seats.seePlans}
            </AppLink>
          </p>
        </Alert>
      ) : (
        // Desde lg, dos columnas que ocupan todo el ancho útil de la tarjeta (N2): campo y botón a la izquierda (el botón abajo, a la altura de la
        // última opción) y las opciones de rol a la derecha. Apilado por debajo de lg, en el orden campo, rol, botón. El aviso va debajo, a todo
        // el ancho de la tarjeta, igual que el de la lista de miembros (N5).
        <form className="grid gap-x-8 gap-y-5 lg:grid-cols-2 lg:grid-rows-[auto_1fr]" noValidate onSubmit={submit} data-testid="team-invite-form">
          <div className="min-w-0 lg:col-start-1">
            <TextField label={c.invite.email} type="email" autoComplete="off" name="email" value={email} onChange={(v) => (setEmail(v), error && setError(null))} error={error} hint={c.invite.emailHint} maxLength={254} inputRef={(el) => void (field.current = el)} />
          </div>
          <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <RadioGroup cards legend={c.invite.role} options={roles.map((r) => ({ value: r, label: c.roleHelp[r] }))} value={role} onChange={(v) => setRole(v as TeamRole)} />
          </div>
          <div className="min-w-0 lg:col-start-1 lg:self-end">
            <SubmitButton loading={busy} loadingLabel={c.invite.sending}>
              {c.invite.submit}
            </SubmitButton>
          </div>
          {notice && (
            <div className="min-w-0 lg:col-span-2">
              <NoticeBox notice={notice} copy={c} plansHref={plansHref} />
            </div>
          )}
        </form>
      )}
      {state === "full" && notice && (
        <div className="mt-4">
          <NoticeBox notice={notice} copy={c} plansHref={plansHref} />
        </div>
      )}
    </Card>
  );
}
