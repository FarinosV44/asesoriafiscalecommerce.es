"use client";

import { useState } from "react";
import { changeUserRole, removeUser } from "@/app/(plataforma)/app/(shell)/ajustes/usuarios/actions";
import { Card, EmptyState, Pill, PremiumSelect } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { teamCopy, type TeamCopy } from "@/content/platform/team-copy";
import { canChangeMember, displayName, formatTeamDate, grantableRoles, memberLabel } from "@/lib/app/team-ui";
import type { PlatformLang } from "@/lib/platform-lang";
import type { MemberRole, TeamMember, TeamRole } from "@/server/team/schema";
import { failureNotice, NoticeBox, type Notice } from "./notice";

// En fila (2xl) los botones no se parten en dos líneas; apilados ocupan todo el ancho y sí pueden partirse.
const ROW_BUTTON = "w-full sm:w-auto sm:whitespace-nowrap";

/**
 * Miembros de la empresa. Todos ven nombre y rol; owner y admin ven además el correo y los controles (cambiar el rol, quitar). Los
 * controles solo aparecen donde la regla lo permite (`canChangeMember`); la base de datos decide de verdad. Cambiar el rol es explícito
 * (selector y «Guardar rol»): un selector que actuara al cambiar de opción se dispararía con las flechas del teclado. Quitar pide
 * confirmación en la propia fila.
 */
export function TeamMembers({ lang, entityId, myRole, members, plansHref }: { lang: PlatformLang; entityId: string; myRole: MemberRole; members: TeamMember[]; plansHref: string }) {
  const c = teamCopy(lang);
  const [notice, setNotice] = useState<Notice | null>(null);
  return (
    <Card id="miembros" title={c.members.title} testId="team-members">
      <div className="space-y-4">
        <NoticeBox notice={notice} copy={c} plansHref={plansHref} testId="team-members-notice" />
        {members.length === 0 ? (
          <EmptyState icon="users" title={c.members.title}>
            {c.members.empty}
          </EmptyState>
        ) : (
          <ul className="divide-sand-300 -my-4 divide-y">
            {members.map((m) => (
              <MemberRow key={m.userId} lang={lang} c={c} entityId={entityId} myRole={myRole} member={m} onNotice={setNotice} />
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function MemberRow({ lang, c, entityId, myRole, member, onNotice }: { lang: PlatformLang; c: TeamCopy; entityId: string; myRole: MemberRole; member: TeamMember; onNotice: (n: Notice | null) => void }) {
  const name = memberLabel(member, c.members.noName);
  const manageable = canChangeMember(myRole, member);
  const roles = grantableRoles(myRole);
  const [role, setRole] = useState<TeamRole | "">(member.role === "owner" ? "" : member.role);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"role" | "remove" | null>(null);

  async function saveRole() {
    if (!role) return;
    onNotice(null);
    setBusy("role");
    const r = await changeUserRole({ entityId, userId: member.userId, role }).catch(() => null);
    setBusy(null);
    if (!r) return onNotice(failureNotice(c, "unavailable"));
    if (!r.ok) return onNotice(failureNotice(c, r.code));
    onNotice({ tone: "success", text: r.changed ? c.notices.roleChanged : c.notices.roleUnchanged });
  }

  async function remove() {
    onNotice(null);
    setBusy("remove");
    const r = await removeUser({ entityId, userId: member.userId }).catch(() => null);
    setBusy(null);
    setConfirming(false);
    if (!r) return onNotice(failureNotice(c, "unavailable"));
    if (!r.ok) return onNotice(failureNotice(c, r.code));
    onNotice({ tone: "success", text: r.changed ? c.notices.removed : c.notices.removedAlready });
  }

  return (
    <li className="flex flex-col gap-4 py-4 2xl:flex-row 2xl:items-center 2xl:justify-between 2xl:gap-8" data-testid="team-member" data-user={member.userId}>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="wrap-anywhere font-semibold" data-testid="team-member-name">
            {name}
          </span>
          {member.isMe && <Pill tone="info">{c.you}</Pill>}
          <Pill tone={member.role === "owner" ? "ok" : "neutral"}>{c.role[member.role]}</Pill>
        </p>
        {member.email && displayName(member.fullName) && <p className="text-ink-700 wrap-anywhere text-sm">{displayName(member.email)}</p>}
        <p className="text-ink-700 text-sm">{c.members.joined(formatTeamDate(member.joinedAt, lang))}</p>
      </div>
      {manageable && (
        <div className="flex shrink-0 flex-col gap-3 2xl:items-end">
          {confirming ? (
            <div role="group" aria-label={c.members.remove} className="flex flex-col gap-3">
              <p className="text-ink-900 max-w-md text-left text-sm">{c.members.removeConfirm(name)}</p>
              <p className="text-ink-700 max-w-md text-left text-sm" data-testid="team-remove-cases-notice">
                {c.members.removeCasesNotice}
              </p>
              <div className="flex flex-col gap-3 sm:flex-row">
                <button type="button" className={buttonClasses({ variant: "secondary", className: ROW_BUTTON })} disabled={busy !== null} onClick={remove} data-testid="team-remove-yes">
                  {c.members.removeYes}
                </button>
                <button type="button" className={buttonClasses({ variant: "ghost", className: ROW_BUTTON })} disabled={busy !== null} onClick={() => setConfirming(false)}>
                  {c.members.cancel}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <PremiumSelect
                label={c.members.roleFor(name)}
                hideLabel
                className="sm:w-56"
                value={role}
                onChange={(v) => setRole(v as TeamRole)}
                disabled={busy !== null}
                testId="team-role-select"
                options={[...roles.map((r) => ({ value: r, label: c.role[r] })), ...(roles.includes(member.role as TeamRole) ? [] : [{ value: member.role, label: c.role[member.role] }])]}
              />
              <button type="button" className={buttonClasses({ variant: "ghost", className: ROW_BUTTON })} disabled={busy !== null || role === member.role || !role} onClick={saveRole} data-testid="team-role-save">
                {busy === "role" ? c.members.saving : c.members.saveRole}
                <span className="sr-only"> {name}</span>
              </button>
              <button type="button" className={buttonClasses({ variant: "ghost", className: ROW_BUTTON })} disabled={busy !== null} onClick={() => setConfirming(true)} data-testid="team-remove">
                {c.members.remove}
                <span className="sr-only"> {name}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
