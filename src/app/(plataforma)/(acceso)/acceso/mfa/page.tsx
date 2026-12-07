import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signOut } from "@/app/(plataforma)/actions";
import { AUTH_LINK, AuthShell } from "@/components/auth/AuthShell";
import { MfaChallengeForm } from "@/components/auth/MfaChallengeForm";
import { PasswordActionForm } from "@/components/auth/PasswordActionForm";
import { SignedInAs } from "@/components/auth/SignedInAs";
import { buttonClasses } from "@/components/ui/button";
import { authCopy } from "@/content/platform/auth-copy";
import { mfaEnrolUrl } from "@/lib/auth/mfa-urls";
import { hasVerifiedTotp, totpFresh } from "@/lib/mfa-gate";
import { platformLang } from "@/lib/platform-i18n";
import { safeNext } from "@/lib/safe-next";
import { isAdminAreaPath } from "@/lib/security/private-paths";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createSessionClient } from "@/lib/supabase/server";
import { submitBackupPassword } from "./backup-actions";
import { ADMIN_STRONG_AUTH_MAX_AGE_S, pendingStrongAuth } from "@/server/admin/access";
import { backupPasswordConfigured } from "@/server/admin/backup";
import { backupCopy } from "@/server/admin/backup-copy";
import { loadAdminFacts } from "@/server/admin/facts";

export async function generateMetadata(): Promise<Metadata> {
  const c = authCopy(await platformLang());
  return { title: c.mfa.title, robots: { index: false, follow: false } };
}

// Dinámica: lleva nonce de CSP por petición (src/proxy.ts) y lee la sesión.
export const dynamic = "force-dynamic";

/**
 * Segundo paso tras la contraseña. El destino (`next`) se valida aquí con safeNext: solo rutas internas, así que no hay
 * redirección abierta. Sin sesión → /acceso/; sin factor activado → pantalla de activación; ya verificada → directa al
 * destino. «Verificada» es aal2 y, si el destino es /admin, además con un TOTP de hace ≤ 12 h (la misma regla que
 * requireAdmin()): sin esa condición, un administrador aal2 con el código caducado rebotaría para siempre entre la guarda y
 * esta pantalla. Al verificar de nuevo, Supabase añade un `totp` con marca de tiempo nueva al amr y la guarda lo acepta.
 * Contraseña de emergencia (D-085): solo se ofrece si el destino es /admin, la opción está configurada (ADMIN_BACKUP_PASSWORD) y la
 * sesión es de un administrador al que solo le falta el segundo factor (`pendingStrongAuth`, la decisión de la guarda y el proxy).
 * Para cualquier otra persona la pantalla es la de siempre (y sin la opción configurada no se consulta nada más). Un administrador que
 * aún no tiene TOTP (sin vincular) llega aquí a mano, por /acceso/mfa/?next=/admin/ (D-084: no hay página propia del equipo) y ve
 * directamente la contraseña de emergencia en lugar de ir a la activación.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string | string[]; backup?: string | string[] }> }) {
  const lang = await platformLang();
  const sp = await searchParams;
  const next = safeNext(Array.isArray(sp.next) ? sp.next[0] : sp.next);
  const supabase = await createSessionClient();
  if (!supabase) redirect("/acceso/");
  const state = await sessionMfaState(supabase);
  if (!state) redirect(`/acceso/?next=${encodeURIComponent(next)}`);
  const toAdmin = isAdminAreaPath(next);
  const hasTotp = hasVerifiedTotp(state.user.factors);
  // Una lectura de la fila de staff propia, y solo si hay opción que ofrecer: sin ADMIN_BACKUP_PASSWORD no cambia nada.
  const offerBackup = async () => toAdmin && backupPasswordConfigured(process.env) && pendingStrongAuth(await loadAdminFacts(supabase, state));
  let backupAvailable = false;
  let forceBackup = false;
  if (!hasTotp) {
    backupAvailable = await offerBackup();
    if (!backupAvailable) redirect(mfaEnrolUrl(next));
  } else {
    const fresh = state.aal === "aal2" && (!toAdmin || totpFresh(state.amr, Math.floor(Date.now() / 1000), ADMIN_STRONG_AUTH_MAX_AGE_S));
    // Un admin con TOTP verificado pero sin vincular (o con uno de más) sigue pendiente aunque su sesión sea aal2: volver a
    // /admin crearía un bucle (el proxy lo devuelve aquí). Se le ofrece la contraseña de emergencia o se le lleva a /app/.
    const stuck = fresh && toAdmin && pendingStrongAuth(await loadAdminFacts(supabase, state));
    if (fresh && !stuck) redirect(next);
    backupAvailable = await offerBackup();
    if (stuck && !backupAvailable) redirect("/app/");
    forceBackup = stuck;
  }
  const showBackup = backupAvailable && (!hasTotp || forceBackup || sp.backup === "1");
  const copy = authCopy(lang);
  // Los textos de la opción salen de un módulo solo de servidor y solo se leen cuando se ofrece a esta persona (nunca van al navegador de otra).
  const bk = backupAvailable ? backupCopy(lang) : null;
  const here = `/acceso/mfa/?next=${encodeURIComponent(next)}`;
  // Quien no tiene el código a mano (o queda bloqueado) puede cerrar la sesión.
  const signOutForm = (
    <form action={signOut}>
      <button type="submit" className={buttonClasses({ variant: "ghost" })}>
        {copy.signOutLabel}
      </button>
    </form>
  );
  return (
    <AuthShell
      lang={lang}
      title={bk && showBackup ? bk.title : copy.mfa.title}
      lead={bk && showBackup ? bk.lead : copy.mfa.lead}
      footer={
        // Sin la opción de emergencia, el pie es exactamente el de siempre.
        !bk ? (
          signOutForm
        ) : (
          <div className="flex flex-col items-center gap-3">
            {showBackup ? (
              <a className={AUTH_LINK} href={hasTotp ? here : mfaEnrolUrl(next)}>
                {hasTotp ? bk.back : bk.enrol}
              </a>
            ) : (
              <p>
                {bk.prompt}{" "}
                <a className={AUTH_LINK} href={`${here}&backup=1`}>
                  {bk.link}
                </a>
              </p>
            )}
            {signOutForm}
          </div>
        )
      }
    >
      <SignedInAs lang={lang} email={state.user.email} />
      {bk && showBackup ? <PasswordActionForm action={submitBackupPassword} labels={{ label: bk.label, help: bk.help, submit: bk.submit, checking: bk.checking, errors: { generic: bk.failed, locked: bk.locked }, fallback: bk.failed }} /> : <MfaChallengeForm lang={lang} next={next} enrolHref={mfaEnrolUrl(next)} />}
    </AuthShell>
  );
}
