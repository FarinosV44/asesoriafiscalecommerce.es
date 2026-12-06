import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountManagerCard } from "@/components/app/services/AccountManagerCard";
import { EngagementList } from "@/components/app/services/EngagementList";
import { Alert, AppIcon, AppLink, Card, EmptyState, PageHeader, Pill, type PillTone } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { servicesCopy, type CaseStatus } from "@/content/platform/services-copy";
import { onEmpresaPlan } from "@/content/plan-limits";
import { resolveServiceParam, serviceById } from "@/content/service-catalog";
import { platformLang } from "@/lib/platform-i18n";
import { requireEntity } from "@/server/app/entity";
import { loadEntityEntitlements } from "@/server/billing/entitlements";
import { loadAccountManager, loadCasesPage, loadContacts, loadEngagements } from "@/server/services/data";
import { formatDay } from "@/server/services/views";

export async function generateMetadata(): Promise<Metadata> {
  return { title: servicesCopy(await platformLang()).metaTitle };
}

export const dynamic = "force-dynamic";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const STATUS_TONE: Record<CaseStatus, PillTone> = { requested: "info", quoted: "info", accepted: "ok", in_progress: "info", waiting_client: "warn", closed: "neutral", cancelled: "neutral" };

/**
 * Servicios y encargos (docs/APP-DESIGN.md §1.2): tus encargos con ECC (solo lectura; owner y admin), tus solicitudes (expedientes) con su
 * conversación y tu contacto. La acción principal de la pantalla es «Pedir un servicio». Nada se presenta como aceptado hasta que el
 * equipo lo acepta, y esta pantalla no escribe ni cobra: la vuelta de Stripe (`?pago=`) solo muestra un aviso, nunca marca nada como
 * pagado. `?servicio=` (enlaces de las páginas públicas y de Inicio, D-051) lleva al formulario con el servicio elegido.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lang = await platformLang();
  const c = servicesCopy(lang);
  const sp = await searchParams;
  const wanted = resolveServiceParam(sp.servicio);
  if (wanted) redirect(`/app/servicios/solicitar/?servicio=${encodeURIComponent(wanted)}`);
  const { supabase, user, entity, canManage, canEdit } = await requireEntity("/app/servicios/");
  const [engagements, cases, contacts] = await Promise.all([
    canManage ? loadEngagements(supabase, entity.id) : Promise.resolve([]),
    loadCasesPage(supabase, entity.id, user.id, sp.pagina),
    loadContacts(supabase, entity.id),
  ]);
  // Plan Empresa (derechos del propietario de facturación): su gestor de cuenta, siempre. Los demás planes siguen con «Tu contacto». Si no se
  // puede leer el plan, se queda en «Tu contacto» (falla cerrado respecto a lo de pago).
  const empresa = await loadEntityEntitlements(supabase, entity.id).then(onEmpresaPlan, () => false);
  const manager = empresa ? await loadAccountManager(supabase, entity.id) : null;
  const pago = first(sp.pago);
  const o = c.overview;
  const href = (page: number) => `/app/servicios/${page > 1 ? `?pagina=${page}` : ""}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={o.title}
        description={o.lead}
        actions={
          canEdit ? (
            <AppLink href="/app/servicios/solicitar/" className={buttonClasses({ className: "w-full sm:w-auto" })} data-testid="request-cta">
              <AppIcon name="plus" className="size-4" />
              {o.requestCta}
            </AppLink>
          ) : undefined
        }
      />
      {pago === "ok" && (
        <Alert tone="info" testId="pay-notice-ok">
          {o.notice.paid}
        </Alert>
      )}
      {pago === "cancelado" && (
        <Alert tone="info" testId="pay-notice-cancelled">
          {o.notice.cancelled}
        </Alert>
      )}
      {first(sp.error) && (
        <Alert tone="error" testId="pay-notice-error">
          {o.notice.error}
        </Alert>
      )}

      <Card id="encargos" title={o.engagements.title} description={o.engagements.lead}>
        {!canManage ? (
          <p className="text-ink-700" data-testid="engagements-restricted">
            {o.engagements.restricted}
          </p>
        ) : engagements.length === 0 ? (
          <EmptyState icon="briefcase" title={o.engagements.empty}>
            {o.engagements.emptyHint}
          </EmptyState>
        ) : (
          <EngagementList lang={lang} engagements={engagements} />
        )}
      </Card>

      <Card id="solicitudes" title={o.requests.title} description={o.requests.lead}>
        {cases.total === 0 ? (
          <EmptyState icon="inbox" title={o.requests.empty}>
            {o.requests.emptyHint}
          </EmptyState>
        ) : (
          <>
            <ul className="space-y-3" data-testid="case-list">
              {cases.cases.map((k) => {
                const title = serviceById(k.serviceId) ? serviceById(k.serviceId)!.title[lang] : k.serviceId === "general" ? c.request.general.title : k.title;
                return (
                  <li key={k.id} className="border-sand-300 flex flex-col gap-3 rounded-card border p-4 sm:flex-row sm:items-center sm:justify-between" data-testid="case-item" data-status={k.status}>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <h3 className="wrap-anywhere font-semibold">{title}</h3>
                        <Pill tone={STATUS_TONE[k.status]}>{o.requests.status[k.status]}</Pill>
                      </div>
                      <p className="text-ink-700 mt-1 text-sm">
                        {o.requests.opened(formatDay(k.createdAt, lang))}. {o.requests.updated(formatDay(k.updatedAt, lang))}
                      </p>
                      {!k.own && <p className="text-ink-700 mt-1 text-sm">{o.requests.colleague}</p>}
                    </div>
                    {k.own && (
                      <AppLink href={`/app/servicios/expedientes/${k.id}/`} className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto sm:shrink-0" })}>
                        {o.requests.open}
                        <span className="sr-only">: {title}</span>
                      </AppLink>
                    )}
                  </li>
                );
              })}
            </ul>
            {cases.pages > 1 && (
              <nav aria-label={o.requests.pagination} className="mt-5 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between" data-testid="case-pagination">
                {cases.page > 1 ? (
                  <AppLink href={href(cases.page - 1)} className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })} rel="prev">
                    {o.requests.prev}
                  </AppLink>
                ) : (
                  <span className="hidden sm:block sm:w-24" aria-hidden />
                )}
                <span className="text-ink-700 text-center text-sm">{o.requests.page(cases.page, cases.pages)}</span>
                {cases.page < cases.pages ? (
                  <AppLink href={href(cases.page + 1)} className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })} rel="next">
                    {o.requests.next}
                  </AppLink>
                ) : (
                  <span className="hidden sm:block sm:w-24" aria-hidden />
                )}
              </nav>
            )}
          </>
        )}
      </Card>

      {empresa && <AccountManagerCard lang={lang} manager={manager} canRequest={canEdit} />}

      {(!empresa || contacts.length > 0) && (
      <Card id="contacto" title={o.contact.title} description={o.contact.lead}>
        {contacts.length === 0 ? (
          <p className="text-ink-700" data-testid="contact-empty">
            {o.contact.empty}
          </p>
        ) : (
          <ul className="space-y-3" data-testid="contact-list">
            {contacts.map((p) => (
              <li key={p.name} className="wrap-anywhere">
                <span className="font-semibold">{p.name}</span>
                {p.credential && (
                  <span className="text-ink-700 block text-sm">
                    {o.contact.credential}: {p.credential}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      )}
    </div>
  );
}
