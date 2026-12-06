"use client";

import { useState } from "react";
import { inviteUser, revokeUserInvitation } from "@/app/(plataforma)/app/(shell)/ajustes/usuarios/actions";
import { Card, EmptyState, Pill, type PillTone } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { TextField } from "@/components/ui/form";
import { teamCopy, type TeamCopy } from "@/content/platform/team-copy";
import { canResend, canRevoke, emailMatchesHint, formatTeamDate } from "@/lib/app/team-ui";
import type { PlatformLang } from "@/lib/platform-lang";
import { normaliseInviteEmail, type MemberRole, type TeamInvitation } from "@/server/team/schema";
import { deliveryNotice, failureNotice, NoticeBox, type Notice } from "./notice";

// En fila (2xl) los botones no se parten en dos líneas; apilados ocupan todo el ancho y sí pueden partirse.
const ROW_BUTTON = "w-full sm:w-auto sm:whitespace-nowrap";
const TONE: Record<TeamInvitation["status"], PillTone> = { pending: "warn", accepted: "ok", revoked: "neutral", expired: "stop" };

/**
 * Invitaciones de la empresa (solo owner y admin). De cada una solo hay una PISTA del correo (`l•••@acme.test`): la dirección completa
 * no se guarda. Reenviar exige escribirla de nuevo (la base reconoce la huella) y rota el enlace: el anterior deja de valer. Revocar
 * pide confirmación y es idempotente. `invitedBy` es el identificador del miembro que invitó; aquí se muestra su nombre si sigue en la lista.
 */
export function TeamInvitations({ lang, entityId, myRole, invitations, inviterNames, plansHref }: { lang: PlatformLang; entityId: string; myRole: MemberRole; invitations: TeamInvitation[]; inviterNames: Record<string, string>; plansHref: string }) {
  const c = teamCopy(lang);
  const [notice, setNotice] = useState<Notice | null>(null);
  return (
    <Card id="invitaciones" title={c.invitations.title} description={c.invitations.lead} testId="team-invitations">
      <div className="space-y-4">
        <NoticeBox notice={notice} copy={c} plansHref={plansHref} testId="team-invitations-notice" />
        {invitations.length === 0 ? (
          <EmptyState icon="mail" title={c.invitations.title}>
            {c.invitations.empty}
          </EmptyState>
        ) : (
          <ul className="divide-sand-300 -my-4 divide-y">
            {invitations.map((i) => (
              <InvitationRow key={i.id} lang={lang} c={c} entityId={entityId} myRole={myRole} invitation={i} inviterName={i.invitedBy ? (inviterNames[i.invitedBy] ?? c.invitations.former) : null} onNotice={setNotice} />
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function InvitationRow({ lang, c, entityId, myRole, invitation: i, inviterName, onNotice }: { lang: PlatformLang; c: TeamCopy; entityId: string; myRole: MemberRole; invitation: TeamInvitation; inviterName: string | null; onNotice: (n: Notice | null) => void }) {
  const open = i.status === "pending" || i.status === "expired";
  const [mode, setMode] = useState<"idle" | "resend" | "revoke">("idle");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function resend(e: React.FormEvent) {
    e.preventDefault();
    onNotice(null);
    const normal = normaliseInviteEmail(email);
    if (!normal) return setError(c.invite.emailInvalid);
    if (!emailMatchesHint(normal, i.emailHint)) return setError(c.invitations.resendHintMismatch);
    setError(null);
    setBusy(true);
    const r = await inviteUser({ entityId, email: normal, role: i.role }).catch(() => null);
    setBusy(false);
    if (!r) return onNotice(failureNotice(c, "unavailable"));
    setMode("idle");
    setEmail("");
    onNotice(r.ok ? deliveryNotice(c, r.delivery, normal, r.resend) : failureNotice(c, r.code));
  }

  async function revoke() {
    onNotice(null);
    setBusy(true);
    const r = await revokeUserInvitation({ entityId, invitationId: i.id }).catch(() => null);
    setBusy(false);
    setMode("idle");
    if (!r) return onNotice(failureNotice(c, "unavailable"));
    onNotice(r.ok ? { tone: "success", text: r.changed ? c.notices.revoked : c.notices.revokedAlready } : failureNotice(c, r.code));
  }

  return (
    <li className="py-4" data-testid="team-invitation" data-status={i.status}>
      <div className="flex flex-col gap-4 2xl:flex-row 2xl:items-center 2xl:justify-between 2xl:gap-8">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="wrap-anywhere font-semibold" data-testid="team-invitation-hint">
              {i.emailHint}
            </span>
            <Pill tone={TONE[i.status]}>{c.invitations.status[i.status]}</Pill>
            <Pill tone="neutral">{c.role[i.role]}</Pill>
          </p>
          <p className="text-ink-700 text-sm">{c.invitations.sentOn(formatTeamDate(i.lastSentAt, lang), i.sendCount)}</p>
          {i.status === "pending" && <p className="text-ink-700 text-sm">{c.invitations.expiresOn(formatTeamDate(i.expiresAt, lang))}</p>}
          {inviterName && <p className="text-ink-700 wrap-anywhere text-sm">{c.invitations.invitedBy(inviterName)}</p>}
        </div>
        {open && mode === "idle" && (
          <div className="flex shrink-0 flex-col gap-3 sm:flex-row 2xl:justify-end">
            {canResend(myRole, i.role) && (
              <button type="button" className={buttonClasses({ variant: "ghost", className: ROW_BUTTON })} onClick={() => setMode("resend")} data-testid="team-resend">
                {c.invitations.resend}
                <span className="sr-only"> {i.emailHint}</span>
              </button>
            )}
            {i.status === "pending" && canRevoke(myRole, i.role) && (
              <button type="button" className={buttonClasses({ variant: "ghost", className: ROW_BUTTON })} onClick={() => setMode("revoke")} data-testid="team-revoke">
                {c.invitations.revoke}
                <span className="sr-only"> {i.emailHint}</span>
              </button>
            )}
          </div>
        )}
      </div>
      {mode === "revoke" && (
        <div role="group" aria-label={c.invitations.revoke} className="bg-cream-100 border-sand-300 mt-4 flex flex-col gap-3 rounded-card border p-4">
          <p className="text-sm">{c.invitations.revokeConfirm}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="button" className={buttonClasses({ variant: "secondary", className: ROW_BUTTON })} disabled={busy} onClick={revoke} data-testid="team-revoke-yes">
              {c.invitations.revokeYes}
            </button>
            <button type="button" className={buttonClasses({ variant: "ghost", className: ROW_BUTTON })} disabled={busy} onClick={() => setMode("idle")}>
              {c.invitations.cancel}
            </button>
          </div>
        </div>
      )}
      {mode === "resend" && (
        <form className="bg-cream-100 border-sand-300 mt-4 max-w-xl space-y-4 rounded-card border p-4" noValidate onSubmit={resend} aria-label={c.invitations.resendFor(i.emailHint)} data-testid="team-resend-form">
          <p className="text-ink-700 text-pretty text-sm">{c.invitations.resendLead(i.emailHint)}</p>
          <TextField label={c.invitations.resendEmail} type="email" autoComplete="off" value={email} onChange={(v) => (setEmail(v), error && setError(null))} error={error} maxLength={254} />
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="submit" className={buttonClasses({ variant: "secondary", className: ROW_BUTTON })} disabled={busy} aria-busy={busy}>
              {busy ? c.invite.sending : c.invitations.resendSubmit}
            </button>
            <button type="button" className={buttonClasses({ variant: "ghost", className: ROW_BUTTON })} disabled={busy} onClick={() => (setMode("idle"), setError(null), setEmail(""))}>
              {c.invitations.cancel}
            </button>
          </div>
        </form>
      )}
    </li>
  );
}
