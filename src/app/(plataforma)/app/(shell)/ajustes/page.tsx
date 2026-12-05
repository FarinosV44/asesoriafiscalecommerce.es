import type { Metadata } from "next";
import { AppIcon, AppLink, Card, PageHeader } from "@/components/app/ui";
import { CompanyProfileForm } from "@/components/app/CompanyProfileForm";
import { LanguageSwitcher } from "@/components/auth/LanguageSwitcher";
import { appCopy } from "@/content/platform/app-copy";
import { entityCopy } from "@/content/platform/entity-copy";
import { countryName } from "@/lib/auth/company";
import { buttonClasses } from "@/components/ui/button";
import { platformLang } from "@/lib/platform-i18n";
import { loadEntityState } from "@/server/app/entity";
import { requireAppUser } from "@/server/app/guard";

export async function generateMetadata(): Promise<Metadata> {
  return { title: appCopy(await platformLang()).settings.title };
}

export const dynamic = "force-dynamic";

/** Ajustes: datos de la empresa (`profiles`), correo de la cuenta e idioma. Plan, avisos y derechos de datos llegan con sus unidades. */
export default async function Page() {
  const lang = await platformLang();
  const c = appCopy(lang).settings;
  const { supabase, user, profile } = await requireAppUser("/app/ajustes/");
  const e = entityCopy(lang).settings;
  const { active } = await loadEntityState(supabase, user.id).catch(() => ({ active: null }));
  return (
    <div className="space-y-6">
      <PageHeader title={c.title} description={c.lead} />
      <Card id="empresa-activa" title={e.summaryTitle} description={e.summaryLead} testId="settings-entity">
        {active ? (
          <>
            <dl className="grid gap-y-0.5 sm:grid-cols-[auto_1fr] sm:items-baseline sm:gap-x-6 sm:gap-y-3">
              <dt className="text-ink-700 text-sm font-semibold">{entityCopy(lang).form.legalName}</dt>
              <dd className="wrap-anywhere mb-3 sm:mb-0">{active.legalName}</dd>
              <dt className="text-ink-700 text-sm font-semibold">{entityCopy(lang).form.country}</dt>
              <dd>{countryName(active.country, lang)}</dd>
            </dl>
            <p className="mt-5">
              <AppLink href="/app/ajustes/empresa/" className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
                {e.summaryCta}
              </AppLink>
            </p>
          </>
        ) : (
          <p className="text-ink-700">{e.summaryEmpty}</p>
        )}
      </Card>
      <Card id="empresa" title={e.billingTitle} description={e.billingLead}>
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
