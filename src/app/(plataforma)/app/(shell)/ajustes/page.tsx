import type { Metadata } from "next";
import { AppIcon, AppLink, Card, PageHeader } from "@/components/app/ui";
import { CompanyProfileForm } from "@/components/app/CompanyProfileForm";
import { LanguageSwitcher } from "@/components/auth/LanguageSwitcher";
import { appCopy } from "@/content/platform/app-copy";
import { platformLang } from "@/lib/platform-i18n";
import { requireAppUser } from "@/server/app/guard";

export async function generateMetadata(): Promise<Metadata> {
  return { title: appCopy(await platformLang()).settings.title };
}

export const dynamic = "force-dynamic";

/** Ajustes: datos de la empresa (`profiles`), correo de la cuenta e idioma. Plan, avisos y derechos de datos llegan con sus unidades. */
export default async function Page() {
  const lang = await platformLang();
  const c = appCopy(lang).settings;
  const { user, profile } = await requireAppUser("/app/ajustes/");
  return (
    <div className="space-y-6">
      <PageHeader title={c.title} description={c.lead} />
      <Card id="empresa" title={c.companyTitle} description={c.companyLead}>
        <CompanyProfileForm
          lang={lang}
          mode="settings"
          initial={{ fullName: profile?.full_name ?? null, companyName: profile?.company_name ?? null, country: profile?.country_of_establishment ?? null, vatNumber: profile?.vat_number ?? null }}
        />
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card id="cuenta" title={c.accountTitle} fill>
          <p className="text-ink-700 text-sm font-semibold">{c.accountEmail}</p>
          <p className="wrap-anywhere" data-testid="settings-email">
            {user.email}
          </p>
          <p className="mt-auto pt-4">
            <AppLink href="/app/seguridad/" className="text-coral-600 hover:text-coral-700 inline-flex items-center gap-2 py-1 font-semibold underline underline-offset-2">
              <AppIcon name="shield" className="size-4" />
              {c.accountSecurityLink}
            </AppLink>
          </p>
        </Card>
        <Card id="idioma" title={c.languageTitle} description={c.languageLead} fill>
          <div className="mt-auto pt-4">
            <LanguageSwitcher lang={lang} />
          </div>
        </Card>
      </div>
    </div>
  );
}
