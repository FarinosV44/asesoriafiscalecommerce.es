import type { Metadata } from "next";
import { ViesUpsell } from "@/components/app/vies/ViesUpsell";
import { ViesWatchForm } from "@/components/app/vies/ViesWatchForm";
import { ViesWatchList } from "@/components/app/vies/ViesWatchList";
import { Alert, AppLink, Card, EmptyState, PageHeader } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { viesCopy, VIES_WATCH_MAX } from "@/content/platform/vies-copy";
import { platformLang } from "@/lib/platform-i18n";
import { VIES_COUNTRIES, viesCode } from "@/lib/vies/format";
import { countryLabel } from "@/rules/countries";
import { requireEntity } from "@/server/app/entity";
import { featureAccess, loadEntityEntitlements } from "@/server/billing/entitlements";
import { loadWatches, supabaseViesWatchRepo } from "@/server/vies/watch-service";

export async function generateMetadata(): Promise<Metadata> {
  return { title: viesCopy(await platformLang()).meta.title };
}

export const dynamic = "force-dynamic";

const XI_LABEL = { es: "Irlanda del Norte", en: "Northern Ireland" } as const;
const CHECKER = { es: "/herramientas/comprobar-nif-iva-vies/", en: "/en/tools/vies-vat-number-checker/" } as const;

/**
 * Vigilancia VIES (D-097): los números de IVA de la empresa que se comprueban cada día en el VIES, con aviso por correo si cambian de estado.
 * Función del plan Control (`vigilancia_vies`): el derecho se comprueba AQUÍ, en el servidor, ANTES de leer ningún dato de vigilancia, y otra
 * vez en la acción de alta (y en la base de datos). Sin derecho solo se pinta la oferta del plan. Leer exige ser miembro de la empresa (RLS);
 * añadir y quitar, ser owner o admin. La empresa activa es la de la cookie validada por `requireEntity`; las acciones reciben su id explícito.
 */
export default async function Page() {
  const lang = await platformLang();
  const c = viesCopy(lang);
  const ctx = await requireEntity("/app/vies/");
  const { entity, canManage, supabase } = ctx;
  const access = featureAccess(await loadEntityEntitlements(supabase, entity.id), "vigilancia_vies");

  if (!access.allowed) {
    return (
      <div className="space-y-6">
        <PageHeader title={c.page.title} description={c.page.lead} />
        <ViesUpsell lang={lang} />
      </div>
    );
  }

  const { rows, history } = await loadWatches(supabaseViesWatchRepo(supabase), entity.id);
  const countries = VIES_COUNTRIES.map((code) => ({ value: code, label: `${code === "XI" ? XI_LABEL[lang] : countryLabel(code, lang)} (${viesCode(code)})` })).sort((a, b) => a.label.localeCompare(b.label, lang));
  const full = rows.length >= VIES_WATCH_MAX;

  return (
    <div className="space-y-6">
      <PageHeader
        title={c.page.title}
        description={c.page.lead}
        actions={
          <AppLink href={CHECKER[lang]} className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
            {c.page.checkerLink}
          </AppLink>
        }
      />
      {!canManage && (
        <Alert live={false} tone="info" testId="vies-read-only">
          {c.page.readOnly}
        </Alert>
      )}
      <Card title={c.list.title} description={c.list.count(rows.length, VIES_WATCH_MAX)} testId="vies-numbers">
        {rows.length === 0 ? (
          <EmptyState icon="shield" title={c.list.empty}>
            {c.list.emptyText}
          </EmptyState>
        ) : (
          <ViesWatchList lang={lang} entityId={entity.id} rows={rows} history={history} canManage={canManage} />
        )}
      </Card>
      {canManage && (
        <Card title={c.add.title} testId="vies-add">
          <ViesWatchForm lang={lang} entityId={entity.id} countries={countries} full={full} />
        </Card>
      )}
      <Card title={c.page.howItWorks} surface="tint" testId="vies-how">
        <ul className="text-ink-700 list-disc space-y-2 pl-5">
          {c.page.how.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="text-ink-700 mt-4 text-sm" data-testid="vies-team-notice">{c.page.team}</p>
        <p className="text-ink-700 mt-2 text-sm">{c.page.caveat}</p>
      </Card>
    </div>
  );
}
