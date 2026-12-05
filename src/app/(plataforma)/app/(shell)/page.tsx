import type { Metadata } from "next";
import { Alert, AppLink, Card, EmptyState, PageHeader } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { appCopy } from "@/content/platform/app-copy";
import { countryName } from "@/lib/auth/company";
import { hasVerifiedTotp } from "@/lib/mfa-gate";
import { platformLang } from "@/lib/platform-i18n";
import { requireAppUser } from "@/server/app/guard";

export async function generateMetadata(): Promise<Metadata> {
  return { title: appCopy(await platformLang()).home.title };
}

export const dynamic = "force-dynamic";

/**
 * Inicio. En esta unidad es el marco: datos de la empresa y el aviso de seguridad. El estado por país, los plazos y las tareas
 * (docs/APP-DESIGN.md §1.2) los añade la unidad de Inicio de dominio; hasta entonces no se muestra nada que no exista.
 */
export default async function Page() {
  const lang = await platformLang();
  const c = appCopy(lang).home;
  const { user, profile } = await requireAppUser("/app/");
  const mfaOn = hasVerifiedTotp(user.factors);
  const rows: Array<[string, string]> = [
    [c.company, profile?.company_name ?? ""],
    [c.country, profile?.country_of_establishment ? countryName(profile.country_of_establishment, lang) : ""],
    [c.vat, profile?.vat_number ?? c.vatNone],
  ];
  return (
    <div className="space-y-6">
      <PageHeader title={c.titleNamed(profile?.company_name ?? "")} description={c.lead} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card id="empresa" title={c.companyTitle} actions={<AppLink href="/app/ajustes/" className={buttonClasses({ variant: "ghost" })}>{c.edit}</AppLink>}>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr]" data-testid="company-summary">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-ink-700 text-sm font-semibold">{k}</dt>
                <dd className="wrap-anywhere">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card id="siguientes" title={c.nextTitle}>
          <div className="space-y-4">
            {mfaOn ? (
              <Alert live={false} tone="success" title={c.securityOnTitle}>
                {c.securityOnText}
              </Alert>
            ) : (
              <Alert live={false} tone="info" title={c.securityTitle}>
                <p>{c.securityText}</p>
                <p className="mt-3">
                  <AppLink href="/app/seguridad/" className={buttonClasses({ size: "md" })}>
                    {c.securityCta}
                  </AppLink>
                </p>
              </Alert>
            )}
            <EmptyState title={c.nextEmptyTitle}>{c.nextEmptyText}</EmptyState>
          </div>
        </Card>
      </div>
    </div>
  );
}
