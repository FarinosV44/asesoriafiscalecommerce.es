import type { Metadata } from "next";
import { Alert, PageHeader } from "@/components/app/ui";
import { TeamActivity } from "@/components/app/team/TeamActivity";
import { TeamInvitations } from "@/components/app/team/TeamInvitations";
import { TeamInviteForm } from "@/components/app/team/TeamInviteForm";
import { TeamLeave } from "@/components/app/team/TeamLeave";
import { TeamMembers } from "@/components/app/team/TeamMembers";
import { teamCopy } from "@/content/platform/team-copy";
import { canManageTeam } from "@/lib/app/team-ui";
import { platformLang } from "@/lib/platform-i18n";
import { plansHref } from "@/lib/platform";
import { requireEntity } from "@/server/app/entity";
import { teamSessionDeps } from "@/server/team/deps";
import { TeamError } from "@/server/team/errors";
import { listTeam } from "@/server/team/service";

export async function generateMetadata(): Promise<Metadata> {
  return { title: teamCopy(await platformLang()).pageTitle };
}

export const dynamic = "force-dynamic";

/**
 * Usuarios de la empresa activa (docs/TEAM.md). `/app/equipo/` ya es la lista de empresas (D4), así que esta pantalla vive en Ajustes,
 * junto a los datos de la empresa. Cualquier miembro ve nombres y roles y puede salir (salvo el titular); owner y admin ven además
 * correos, plazas, invitaciones y la traza, e invitan. Todo se lee con la sesión de la persona (`team_list` decide qué devuelve según
 * su rol). Las acciones reciben `entityId` explícito y no usan la cookie de empresa activa.
 */
export default async function Page() {
  const lang = await platformLang();
  const c = teamCopy(lang);
  const { supabase, entity } = await requireEntity("/app/ajustes/usuarios/");
  const header = <PageHeader title={c.pageTitle} description={c.lead} eyebrow={entity.legalName} back={{ href: "/app/ajustes/", label: c.back }} />;
  const listing = await listTeam(teamSessionDeps(supabase), entity.id).catch((e: unknown) => (e instanceof TeamError ? e : new TeamError("unavailable")));
  if (listing instanceof TeamError) {
    return (
      <div className="space-y-6">
        {header}
        <Alert tone="error" testId="team-unavailable">
          {c.errors[listing.code === "forbidden" ? "forbidden" : "unavailable"]}
        </Alert>
      </div>
    );
  }
  const manage = canManageTeam(listing.myRole);
  const plans = plansHref(lang);
  const inviterNames = Object.fromEntries(listing.members.map((m) => [m.userId, m.fullName?.trim() || m.email || c.members.noName]));
  return (
    <div className="space-y-6">
      {header}
      {manage && <TeamInviteForm lang={lang} entityId={entity.id} myRole={listing.myRole} seats={listing.seats} plansHref={plans} />}
      <TeamMembers lang={lang} entityId={entity.id} myRole={listing.myRole} members={listing.members} plansHref={plans} />
      {manage && <TeamInvitations lang={lang} entityId={entity.id} myRole={listing.myRole} invitations={listing.invitations} inviterNames={inviterNames} plansHref={plans} />}
      {manage && <TeamActivity lang={lang} events={listing.events} members={listing.members} invitations={listing.invitations} />}
      <TeamLeave lang={lang} entityId={entity.id} myRole={listing.myRole} plansHref={plans} />
    </div>
  );
}
