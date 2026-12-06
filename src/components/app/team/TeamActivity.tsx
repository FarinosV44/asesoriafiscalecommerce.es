import { Card } from "@/components/app/ui";
import { teamCopy } from "@/content/platform/team-copy";
import { actorKey, formatTeamDate } from "@/lib/app/team-ui";
import type { PlatformLang } from "@/lib/platform-lang";
import type { TeamEvent, TeamInvitation, TeamMember } from "@/server/team/schema";

const VISIBLE = 10;

/**
 * Traza de la empresa (solo owner y admin): quién hizo qué, con los 50 últimos eventos de `team_list`. Los eventos llevan identificadores
 * seudónimos: se traducen a nombres con los miembros actuales; quien ya no está se muestra como «antiguo miembro». Un evento SIN autor es
 * del sistema (la baja de una cuenta revocó la invitación que enviaba): se rotula «Sistema (cuenta eliminada)», no «alguien». Texto de
 * usuario (nombres) solo dentro de React, que lo escapa. Componente de servidor: no tiene interacción salvo el `<details>` nativo.
 */
export function TeamActivity({ lang, events, members, invitations }: { lang: PlatformLang; events: TeamEvent[]; members: TeamMember[]; invitations: TeamInvitation[] }) {
  const c = teamCopy(lang);
  const names = new Map(members.map((m) => [m.userId, m.fullName?.trim() || m.email || c.members.noName]));
  const hints = new Map(invitations.map((i) => [i.id, i.emailHint]));
  const line = (e: TeamEvent) => {
    const a = actorKey(e.actorId, names);
    const actor = a === "system" ? c.activity.system : a === "former" ? c.activity.former : a.name;
    // El destino de invitar, reenviar y revocar es la invitación (su pista); el de cambiar el rol y quitar, un miembro.
    const target = e.invitationId ? (hints.get(e.invitationId) ?? c.activity.unknownInvitation) : e.targetUserId ? (names.get(e.targetUserId) ?? c.activity.unknownTarget) : c.activity.unknownTarget;
    return c.activity.action[e.action](actor, target, e.role ? c.role[e.role] : "");
  };
  const item = (e: TeamEvent) => (
    <li key={e.id} className="flex flex-col gap-0.5 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4" data-testid="team-event" data-action={e.action}>
      <span className="wrap-anywhere min-w-0">{line(e)}</span>
      <time dateTime={e.createdAt} className="text-ink-700 shrink-0 text-sm">
        {formatTeamDate(e.createdAt, lang, true)}
      </time>
    </li>
  );
  const first = events.slice(0, VISIBLE);
  const rest = events.slice(VISIBLE);
  return (
    <Card id="actividad" title={c.activity.title} description={c.activity.lead} testId="team-activity">
      {events.length === 0 ? (
        <p className="text-ink-700">{c.activity.empty}</p>
      ) : (
        <>
          <ol className="divide-sand-300 -my-3 divide-y">{first.map(item)}</ol>
          {rest.length > 0 && (
            <details className="mt-4">
              <summary className="text-coral-600 hover:text-coral-700 inline-flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-2">{c.activity.showAll(events.length)}</summary>
              <ol className="divide-sand-300 mt-2 divide-y">{rest.map(item)}</ol>
            </details>
          )}
        </>
      )}
    </Card>
  );
}
