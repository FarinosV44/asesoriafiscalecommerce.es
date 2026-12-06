import type { Metadata } from "next";
import { HomeServiceBlocks } from "@/components/app/services/HomeServiceBlocks";
import { Alert, AppLink, Card, EmptyState, PageHeader } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { appCopy } from "@/content/platform/app-copy";
import { countryName } from "@/lib/auth/company";
import { hasVerifiedTotp } from "@/lib/mfa-gate";
import { platformLang } from "@/lib/platform-i18n";
import { requireEntity } from "@/server/app/entity";

export async function generateMetadata(): Promise<Metadata> {
  return { title: appCopy(await platformLang()).home.title };
}

export const dynamic = "force-dynamic";

/**
 * Inicio. En esta unidad es el marco: datos de la empresa activa (D4, `requireEntity`) y el aviso de seguridad. El estado por país, los plazos y las tareas
 * (docs/APP-DESIGN.md §1.2) los añade la unidad de Inicio de dominio; hasta entonces no se muestra nada que no exista.
 */
export default async function Page() {
  const lang = await platformLang();
  const c = appCopy(lang).home;
  const { supabase, user, entity, canManage } = await requireEntity("/app/");
  const mfaOn = hasVerifiedTotp(user.factors);
  const rows: Array<[string, string]> = [
    [c.company, entity.legalName],
    [c.country, countryName(entity.country, lang)],
    [c.vat, entity.vatNumber ?? c.vatNone],
  ];
  return (
    <div className="space-y-6">
      <PageHeader title={c.titleNamed(entity.legalName)} description={c.lead} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card id="empresa" title={c.companyTitle} fill>
          <dl className="grid items-baseline gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr]" data-testid="company-summary">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-ink-700 text-sm font-semibold">{k}</dt>
                <dd className="wrap-anywhere">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-auto pt-6">
            <AppLink href="/app/ajustes/empresa/" className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
              {c.edit}
            </AppLink>
          </div>
        </Card>
        <Card id="siguientes" title={c.nextTitle} fill>
          <div className="space-y-4">
            {mfaOn ? (
              <Alert live={false} tone="success" title={c.securityOnTitle}>
                {c.securityOnText}
              </Alert>
            ) : (
              <Alert live={false} tone="info" title={c.securityTitle}>
                {c.securityText}
              </Alert>
            )}
            <EmptyState title={c.nextEmptyTitle}>{c.nextEmptyText}</EmptyState>
          </div>
          {/* La acción al pie, a la misma altura que «Editar» de la tarjeta de al lado. */}
          {!mfaOn && (
            <div className="mt-auto pt-6">
              <AppLink href="/app/seguridad/" className={buttonClasses({ size: "md", className: "w-full sm:w-auto" })}>
                {c.securityCta}
              </AppLink>
            </div>
          )}
        </Card>
      </div>
      {/* D9: bloques «Tareas» y «Tus encargos» (APP-DESIGN §1.2). Punto de integración de D5: pasarle `extraTasks`. */}
      <HomeServiceBlocks lang={lang} supabase={supabase} userId={user.id} entityId={entity.id} canManage={canManage} />
    </div>
  );
}
