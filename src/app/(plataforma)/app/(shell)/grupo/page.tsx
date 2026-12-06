import type { Metadata } from "next";
import { GroupCard, OpenCompany } from "@/components/app/group/GroupCard";
import { Alert, AppLink, Card, EmptyState, PageHeader } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { groupCopy } from "@/content/platform/group-copy";
import { plansHref } from "@/lib/platform";
import { platformLang } from "@/lib/platform-i18n";
import { requireEntity } from "@/server/app/entity";
import { featureAccess, loadMyEntitlements } from "@/server/billing/entitlements";
import { loadGroup } from "@/server/group/data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: groupCopy(await platformLang()).meta.title };
}

export const dynamic = "force-dynamic";

/**
 * Vista de grupo (D-078, plan Empresa, `empresa.multinational`): para el propietario de facturación, todas sus empresas en una pantalla,
 * con sus países, el recuento de registros por estado, los próximos plazos y el estado del umbral. NO hay reglas nuevas: cada fila sale
 * de `loadStatusView` (el de Inicio y Países y registros, D5, D6 y D7), con el cliente de sesión bajo RLS y solo para las empresas de las
 * que la persona es propietaria (`entity_members`). La función `grupo` del plan Empresa se comprueba AQUÍ, en el servidor, ANTES de leer
 * ningún dato de empresa; sin ella solo se pinta la oferta del plan. Solo lectura: sin acciones propias salvo «Abrir empresa», que cambia
 * la empresa activa con la acción de siempre (comprueba pertenencia). Es una estimación según los datos introducidos.
 */
export default async function Page() {
  const lang = await platformLang();
  const c = groupCopy(lang);
  const { supabase, entities } = await requireEntity("/app/grupo/");
  const access = featureAccess(await loadMyEntitlements(supabase), "grupo");

  if (!access.allowed) {
    return (
      <div className="space-y-6">
        <PageHeader title={c.title} description={c.lead} />
        <Card testId="group-upsell" title={c.upsell.title} description={c.upsell.text}>
          <AppLink href={plansHref(lang)} className={buttonClasses({ className: "w-full sm:w-auto" })}>
            {c.upsell.cta}
          </AppLink>
        </Card>
      </div>
    );
  }

  const { entries, total } = await loadGroup(supabase, entities, lang);
  return (
    <div className="space-y-6">
      <PageHeader title={c.title} description={`${c.lead} ${c.summary(total)}.`} />
      {total === 0 ? (
        <div className="border-sand-300 bg-cream-50 rounded-card border" data-testid="group-empty">
          <EmptyState icon="building" title={c.empty}>
            {c.noOwner}
          </EmptyState>
        </div>
      ) : (
        <ul className="grid items-stretch gap-6 lg:grid-cols-2" data-testid="group-list">
          {entries.map((e) =>
            e.ok ? (
              <li key={e.row.id} className="min-w-0" data-testid="group-company" data-company={e.row.id}>
                <GroupCard row={e.row} lang={lang} />
              </li>
            ) : (
              <li key={e.id} className="min-w-0" data-testid="group-company-unavailable">
                <Card title={e.name} headingLevel={2} fill>
                  <Alert tone="warn" live={false}>
                    {c.unavailable}
                  </Alert>
                  <OpenCompany id={e.id} name={e.name} lang={lang} />
                </Card>
              </li>
            ),
          )}
        </ul>
      )}
      {total > entries.length && (
        <Alert tone="info" live={false} testId="group-capped">
          {c.capped(entries.length, total)}
        </Alert>
      )}
      <p className="text-ink-700 text-sm">{c.estimate}</p>
    </div>
  );
}
