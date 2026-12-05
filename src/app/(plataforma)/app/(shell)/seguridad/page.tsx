import type { Metadata } from "next";
import { AppIcon, Card, PageHeader } from "@/components/app/ui";
import { ChangePasswordForm } from "@/components/app/ChangePasswordForm";
import { TwoFactorSettings } from "@/components/app/TwoFactorSettings";
import { buttonClasses } from "@/components/ui/button";
import { appCopy } from "@/content/platform/app-copy";
import { platformLang } from "@/lib/platform-i18n";
import { requireAppUser } from "@/server/app/guard";
import { formatInstant, signInMethods } from "@/server/app/security-view";
import { signOutEverywhere } from "../../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: appCopy(await platformLang()).security.title };
}

export const dynamic = "force-dynamic";

/**
 * Seguridad: cambio de contraseña, verificación en dos pasos, actividad de acceso (último acceso y formas de entrar, lo único que
 * Supabase Auth expone a la propia persona) y «Cerrar sesión en todas partes».
 */
export default async function Page() {
  const lang = await platformLang();
  const c = appCopy(lang).security;
  const { user } = await requireAppUser("/app/seguridad/");
  const last = formatInstant(user.last_sign_in_at, lang);
  const methods = signInMethods(user.app_metadata);
  return (
    <div className="space-y-6">
      <PageHeader title={c.title} description={c.lead} />
      <Card id="contrasena" title={c.passwordTitle} description={c.passwordLead}>
        <ChangePasswordForm lang={lang} />
      </Card>
      <Card id="dos-pasos" title={c.mfaTitle}>
        <TwoFactorSettings lang={lang} />
      </Card>
      <Card id="actividad" title={c.accessTitle} description={c.accessLead}>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr]">
          <dt className="text-ink-700 text-sm font-semibold">{c.lastSignIn}</dt>
          <dd data-testid="last-sign-in">{last ?? c.lastSignInUnknown}</dd>
          <dt className="text-ink-700 text-sm font-semibold">{c.methods}</dt>
          <dd data-testid="sign-in-methods">{methods.length ? methods.map((m) => c.methodNames[m]).join(", ") : c.lastSignInUnknown}</dd>
        </dl>
        <div className="border-sand-300 mt-6 border-t pt-5">
          <h3 className="text-base font-semibold">{c.signOutAllTitle}</h3>
          <p className="text-ink-700 mt-1 max-w-2xl">{c.signOutAllText}</p>
          <form action={signOutEverywhere} className="mt-4">
            <button type="submit" className={buttonClasses({ variant: "ghost" })} data-testid="sign-out-everywhere">
              <AppIcon name="logout" className="size-4" />
              {c.signOutAll}
            </button>
          </form>
        </div>
      </Card>
    </div>
  );
}
