import type { Metadata } from "next";
import { ObligationsCard } from "@/components/app/ObligationsCard";
import { RegistrationForm } from "@/components/app/RegistrationForm";
import { RegistrationsTable } from "@/components/app/RegistrationsTable";
import { Alert, AppLink, Card, EmptyState, PageHeader } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { registrationsCopy } from "@/content/platform/registrations-copy";
import { EMPTY_REGISTRATION_INPUT, inputFromRow, prefillInput } from "@/lib/app/registration-input";
import { platformLang } from "@/lib/platform-i18n";
import { countryLabel } from "@/rules/countries";
import { UUID_RE } from "@/server/app/entity-core";
import { requireEntity } from "@/server/app/entity";
import { displayRegistrations, paginate } from "@/server/app/status-core";
import { loadStatusView } from "@/server/app/status-data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: registrationsCopy(await platformLang()).meta.title };
}

export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/**
 * Países y registros (unidad D5): lo que indican las respuestas de la empresa (requisitos de D2 con su situación), la lista de
 * registros (`country_registrations`) con alta, edición y borrado, y los que lleva ECC en solo lectura. Escribir exige ser member, admin
 * u owner de la empresa activa (`canEdit`); viewer solo lee. Las acciones de servidor no usan la cookie de empresa: reciben `entityId`.
 * La dirección (`?add=1&country=&kind=&stream=` y `?edit=<id>`) solo abre el formulario: nada de ella se guarda sin pasar por la acción.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const lang = await platformLang();
  const c = registrationsCopy(lang);
  const sp = await searchParams;
  const ctx = await requireEntity("/app/paises/");
  const { entity, canEdit, canManage } = ctx;
  const { view, data } = await loadStatusView(ctx, lang);
  const all = displayRegistrations(data.registrations, view.today, lang);

  const editId = first(sp.edit);
  const editRow = canEdit && editId && UUID_RE.test(editId) ? all.find((r) => r.id === editId.toLowerCase() && r.editable) : undefined;
  const raw = editRow ? (data.registrations as Array<Record<string, unknown>>).find((r) => r.id === editRow.id) : undefined;
  const editInput = raw ? inputFromRow(raw) : null;
  const showAdd = canEdit && !editInput && first(sp.add) === "1";
  const notice = first(sp.notice);

  const countriesWithRows = [...new Set(all.map((r) => r.country))];
  const filter = first(sp.filter);
  const activeFilter = filter && countriesWithRows.includes(filter) ? filter : undefined;
  const filtered = activeFilter ? all.filter((r) => r.country === activeFilter) : all;
  const pageInfo = paginate(filtered, first(sp.p));
  const formOpen = Boolean(editInput || showAdd);
  const pageHref = (p: number) => `/app/paises/?${new URLSearchParams({ ...(activeFilter ? { filter: activeFilter } : {}), ...(p > 1 ? { p: String(p) } : {}) }).toString()}#registros`.replace("?#", "#");

  const empty = activeFilter ? (
    <EmptyState icon="globe" title={c.empty.filtered}>
      {c.page.filterNone(countryLabel(activeFilter, lang))}
    </EmptyState>
  ) : (
    <EmptyState
      icon="globe"
      title={c.empty.title}
      action={
        // Con el formulario abierto, la única acción principal es «Guardar».
        canEdit && !formOpen ? (
          <AppLink href="/app/paises/?add=1#registro" className={buttonClasses({ className: "w-full sm:w-auto" })}>
            {c.page.add}
          </AppLink>
        ) : undefined
      }
    >
      {c.empty.text}
    </EmptyState>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={c.page.title}
        description={c.page.lead}
        actions={
          canEdit && (
            // Una sola acción principal por pantalla: con el formulario abierto, «Añadir» pasa a secundaria.
            <AppLink href="/app/paises/?add=1#registro" className={buttonClasses({ variant: formOpen ? "ghost" : "primary", className: "w-full sm:w-auto" })}>
              {c.page.add}
            </AppLink>
          )
        }
      />
      {notice === "saved" && (
        <Alert tone="success" testId="registration-notice">
          {c.form.saved}
        </Alert>
      )}
      {notice === "removed" && (
        <Alert tone="success" testId="registration-notice">
          {c.page.removed}
        </Alert>
      )}
      {!canEdit && (
        <Alert live={false} tone="info">
          {c.page.readOnly}
        </Alert>
      )}
      {(editInput || showAdd) && (
        <RegistrationForm
          key={editRow?.id ?? `add:${[first(sp.country), first(sp.kind), first(sp.stream)].join("|")}`}
          lang={lang}
          entityId={entity.id}
          registrationId={editRow?.id}
          initial={editInput ?? prefillInput({ country: first(sp.country), kind: first(sp.kind), stream: first(sp.stream) }) ?? EMPTY_REGISTRATION_INPUT}
        />
      )}
      <ObligationsCard statuses={view.statuses} today={view.today} versions={view.versions} lang={lang} profileComplete={view.profileComplete} canEdit={canEdit} canManage={canManage} />
      <Card
        id="registros"
        title={c.table.caption}
        actions={
          countriesWithRows.length > 1 ? (
            <form method="get" action="/app/paises/" className="flex flex-wrap items-end gap-2" data-testid="country-filter">
              <div>
                <label htmlFor="filter" className="form-label">
                  {c.page.filterLabel}
                </label>
                <select id="filter" name="filter" defaultValue={activeFilter ?? ""} className="form-input">
                  <option value="">{c.page.filterAll}</option>
                  {countriesWithRows
                    .map((code) => ({ code, name: countryLabel(code, lang) }))
                    .sort((a, b) => a.name.localeCompare(b.name, lang))
                    .map((o) => (
                      <option key={o.code} value={o.code}>
                        {o.name}
                      </option>
                    ))}
                </select>
              </div>
              <button type="submit" className={buttonClasses({ variant: "ghost", size: "md" })}>
                {c.page.filterApply}
              </button>
              {activeFilter && (
                <AppLink href="/app/paises/" className={buttonClasses({ variant: "ghost", size: "md" })}>
                  {c.page.filterClear}
                </AppLink>
              )}
            </form>
          ) : undefined
        }
      >
        <RegistrationsTable rows={pageInfo.items} lang={lang} entityId={entity.id} canEdit={canEdit} empty={empty} />
        {pageInfo.pages > 1 && (
          <nav aria-label={c.page.pagination.label} className="mt-4 flex flex-wrap items-center justify-between gap-3" data-testid="registrations-pagination">
            <p className="text-ink-700 text-sm" aria-live="polite">
              {c.page.pagination.range(pageInfo.from, pageInfo.to, pageInfo.total)}
            </p>
            <div className="flex gap-2">
              {pageInfo.page > 1 ? (
                <AppLink href={pageHref(pageInfo.page - 1)} rel="prev" className={buttonClasses({ variant: "ghost", size: "md" })}>
                  {c.page.pagination.previous}
                </AppLink>
              ) : null}
              {pageInfo.page < pageInfo.pages ? (
                <AppLink href={pageHref(pageInfo.page + 1)} rel="next" className={buttonClasses({ variant: "ghost", size: "md" })}>
                  {c.page.pagination.next}
                </AppLink>
              ) : null}
            </div>
          </nav>
        )}
      </Card>
    </div>
  );
}
