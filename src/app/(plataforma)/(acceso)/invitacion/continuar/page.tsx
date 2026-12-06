import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { InvitationAccept } from "@/components/team/InvitationAccept";
import { buttonClasses } from "@/components/ui/button";
import { teamCopy } from "@/content/platform/team-copy";
import { withNext } from "@/lib/auth/next";
import { limitIp } from "@/lib/client-ip";
import { formatTeamDate } from "@/lib/app/team-ui";
import { mfaChallengeUrl } from "@/lib/mfa-gate";
import { platformLang } from "@/lib/platform-i18n";
import { isWellFormedLinkToken } from "@/lib/security/link-token";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createSessionClient } from "@/lib/supabase/server";
import { allowInvitationLookup, allowInvitationLookupUser } from "@/server/auth/limiters";
import { teamServiceDeps } from "@/server/team/deps";
import { INVITATION_CONTINUE_PATH, invitationCookieName, singleInvitationCookie } from "@/server/team/links";
import { lookupInvitation, type PublicInvitation } from "@/server/team/service";

export async function generateMetadata(): Promise<Metadata> {
  const c = teamCopy(await platformLang()).invitationPage;
  // `referrer`: nada de esta página sale en el Referer hacia otro sitio (el proxy también pone la cabecera).
  return { title: c.titleGeneric, robots: { index: false, follow: false }, referrer: "no-referrer", alternates: { canonical: INVITATION_CONTINUE_PATH } };
}

// Dinámica: lee la cookie de la invitación y la sesión, y lleva el nonce de la CSP por petición (src/proxy.ts).
export const dynamic = "force-dynamic";

type View = { kind: "found"; invitation: PublicInvitation } | { kind: "not_found" } | { kind: "unavailable"; hint: "expired" | "revoked" | "accepted" | "other" } | { kind: "busy" } | { kind: "error" };

/**
 * Qué ve quien llega con la cookie de invitación (`__Host-ecc_invite` con https, `ecc_invite` en local; ver `server/team/links.ts`). Un GET NO cambia nada (M2): lee la invitación (cliente de service_role, antes de
 * iniciar sesión, solo `team_invitation_lookup` con el limitador por delante), enseña empresa, rol y quién invita (nombres saneados con
 * `cleanUserText` dentro de `lookupInvitation`) y deja que sea el botón «Aceptar» (POST, `acceptInvitationAction`) quien acepte. Sin
 * sesión: entrar o crear la cuenta con destino de vuelta aquí (el token NO va en `?next=`: sigue en la cookie). Una invitación que ya
 * no está pendiente solo dice que no se puede usar, sin nombrar la empresa.
 */
async function load(token: string | null | undefined, userId: string | null): Promise<View> {
  if (!isWellFormedLinkToken(token)) return { kind: "not_found" };
  // Limitador ANTES de la lectura de la base de datos. Con sesión, el cupo es de la persona: no gasta el del anónimo (IP y global), que
  // una avalancha anónima podría agotar para dejar sin ver su invitación a quien ya está dentro.
  const allowed = userId ? allowInvitationLookupUser(userId) : allowInvitationLookup(limitIp(await headers()));
  if (!allowed) return { kind: "busy" };
  const service = teamServiceDeps();
  if (!service) return { kind: "error" };
  const invitation = await lookupInvitation(service, token).catch(() => "error" as const);
  if (invitation === "error") return { kind: "error" };
  if (!invitation) return { kind: "not_found" };
  if (invitation.status !== "pending") return { kind: "unavailable", hint: invitation.status };
  return { kind: "found", invitation };
}

export default async function Page() {
  const lang = await platformLang();
  const t = teamCopy(lang);
  const c = t.invitationPage;

  // Sesión (sin redirigir al acceso: aquí un anónimo es un caso normal). Con el segundo factor pendiente, primero el desafío.
  const supabase = await createSessionClient();
  const state = supabase ? await sessionMfaState(supabase).catch(() => null) : null;
  if (state?.blocked) redirect(mfaChallengeUrl(INVITATION_CONTINUE_PATH));
  const email = state?.user.email ?? null;
  // Cookie única: con dos cookies de invitación (otra plantada desde un subdominio) no se sabe cuál es la nuestra → «no encontrada».
  const token = singleInvitationCookie((await headers()).get("cookie"), (await cookies()).get(invitationCookieName())?.value);
  const view = await load(token, state?.user.id ?? null);

  if (view.kind === "found") {
    const i = view.invitation;
    // Una empresa cuyo nombre queda vacío al sanearlo (solo había caracteres invisibles) se rotula con un texto de reserva.
    const company = i.legalName || c.companyFallback;
    return (
      <AuthShell spacious lang={lang} title={c.title} lead={c.lead(company, i.inviterName)} footer={c.contact} testId="invitation-page">
        <dl className="border-sand-300 bg-cream-100 grid gap-y-0.5 rounded-card border p-4 sm:grid-cols-[auto_1fr] sm:items-baseline sm:gap-x-6 sm:gap-y-3" data-testid="invitation-details">
          <dt className="text-ink-700 text-sm font-semibold">{c.company}</dt>
          <dd className="wrap-anywhere mb-3 font-semibold sm:mb-0" data-testid="invitation-company">
            {company}
          </dd>
          <dt className="text-ink-700 text-sm font-semibold">{c.role}</dt>
          <dd className="mb-3 sm:mb-0">{t.role[i.role]}</dd>
          {i.inviterName && (
            <>
              <dt className="text-ink-700 text-sm font-semibold">{c.invitedBy}</dt>
              <dd className="wrap-anywhere mb-3 sm:mb-0" data-testid="invitation-inviter">
                {i.inviterName}
              </dd>
            </>
          )}
          <dt className="text-ink-700 text-sm font-semibold">{c.validUntil}</dt>
          <dd>{formatTeamDate(i.expiresAt, lang, true)}</dd>
        </dl>
        <div className="mt-6 space-y-5">
          {state ? (
            <>
              <p className="text-ink-700 wrap-anywhere text-sm">{c.signedInAs(email ?? "")}</p>
              <InvitationAccept lang={lang} />
            </>
          ) : (
            <>
              <p className="text-ink-700 text-pretty">{c.signInFirst}</p>
              <div className="flex flex-col gap-3 sm:flex-row">
                <a href={withNext("/acceso/", INVITATION_CONTINUE_PATH)} className={buttonClasses({ className: "w-full sm:w-auto" })} data-testid="invitation-signin">
                  {c.signIn}
                </a>
                <a href={withNext("/registro/", INVITATION_CONTINUE_PATH)} className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })} data-testid="invitation-signup">
                  {c.createAccount}
                </a>
              </div>
              <p className="text-ink-700 text-sm">{c.sameAddress}</p>
            </>
          )}
        </div>
      </AuthShell>
    );
  }

  const home = state ? "/app/" : withNext("/acceso/", INVITATION_CONTINUE_PATH);
  const homeLabel = state ? c.goToApp : c.signIn;
  const cta = (
    <p className="mt-2">
      <a href={home} className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
        {homeLabel}
      </a>
    </p>
  );
  const e = t.errors;
  if (view.kind === "unavailable")
    return (
      <AuthShell spacious lang={lang} title={c.unavailableTitle} lead={c.unavailable[view.hint]} footer={c.contact} testId="invitation-unavailable">
        {cta}
      </AuthShell>
    );
  // Consulta saturada: aceptar no depende de ella (el token está en la cookie y la acción tiene su propio límite), así que con sesión sigue
  // el botón de aceptar.
  if (view.kind === "busy")
    return (
      <AuthShell spacious lang={lang} title={c.busyTitle} lead={c.busyText} testId="invitation-busy">
        {state ? (
          <div className="mt-2 space-y-5">
            <p className="text-ink-700 wrap-anywhere text-sm">{c.signedInAs(email ?? "")}</p>
            <InvitationAccept lang={lang} />
          </div>
        ) : (
          cta
        )}
      </AuthShell>
    );
  if (view.kind === "error")
    return (
      <AuthShell spacious lang={lang} title={c.titleGeneric} lead={e.unavailable} testId="invitation-error">
        {null}
      </AuthShell>
    );
  return (
    <AuthShell spacious lang={lang} title={c.notFoundTitle} lead={c.notFoundText} footer={c.contact} testId="invitation-not-found">
      {cta}
    </AuthShell>
  );
}
