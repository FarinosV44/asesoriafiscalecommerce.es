import type { Metadata } from "next";
import { selectEntity } from "@/app/(plataforma)/app/entity-actions";
import { Alert, AppIcon, AppLink, Card, PageHeader, Pill } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { entityCopy } from "@/content/platform/entity-copy";
import { countryName } from "@/lib/auth/company";
import { platformLang } from "@/lib/platform-i18n";
import { canManageRole } from "@/server/app/entity-core";
import { requireEntity } from "@/server/app/entity";

export async function generateMetadata(): Promise<Metadata> {
  return { title: entityCopy(await platformLang()).list.title };
}

export const dynamic = "force-dynamic";

const ACTION = "w-full sm:w-auto";

/**
 * Empresas de la cuenta (docs/APP-DESIGN.md §1.2): una tarjeta por empresa con su país, NIF-IVA y el rol de la persona, la activa
 * marcada, y «Añadir una empresa». Cambiar de empresa es un formulario con acción de servidor (sin JavaScript): la acción comprueba
 * la pertenencia. Las tarjetas de una fila tienen la misma altura y las acciones quedan al pie. Usuarios e invitaciones llegan con
 * la unidad de equipo y no se muestran hasta que existan.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ switch?: string | string[] }> }) {
  const lang = await platformLang();
  const c = entityCopy(lang).list;
  const { entities, entity: active } = await requireEntity("/app/equipo/");
  const sp = await searchParams;
  const switchFailed = (Array.isArray(sp.switch) ? sp.switch[0] : sp.switch) === "failed";
  return (
    <div className="space-y-6">
      <PageHeader
        title={c.title}
        description={`${c.lead} ${c.countLabel(entities.length)}.`}
        actions={
          <AppLink href="/app/equipo/nueva/" className={buttonClasses({ className: ACTION })} data-testid="entity-add">
            <AppIcon name="plus" className="size-4" />
            {c.add}
          </AppLink>
        }
      />
      {switchFailed && (
        <Alert tone="error" testId="entity-switch-failed">
          {c.switchFailed}
        </Alert>
      )}
      <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3" data-testid="entity-list">
        {entities.map((e) => {
          const isActive = e.id === active.id;
          const manage = canManageRole(e.role);
          return (
            <li key={e.id} className="min-w-0" data-testid="entity-card" data-active={isActive ? "true" : "false"}>
              <Card title={e.legalName} id={`empresa-${e.id}`} fill headingLevel={2} actions={isActive ? <Pill tone="ok">{c.active}</Pill> : undefined}>
                <dl className="grid gap-y-0.5">
                  <dt className="text-ink-700 text-sm font-semibold">{c.country}</dt>
                  <dd className="wrap-anywhere mb-3">{countryName(e.country, lang)}</dd>
                  <dt className="text-ink-700 text-sm font-semibold">{c.vat}</dt>
                  <dd className="wrap-anywhere">{e.vatNumber ?? c.vatNone}</dd>
                </dl>
                <p className="mt-3">
                  <Pill tone="neutral">{c.role[e.role]}</Pill>
                </p>
                <div className="mt-auto flex flex-col gap-3 pt-6 sm:flex-row sm:flex-wrap">
                  {!isActive && (
                    <form action={selectEntity} className="contents">
                      <input type="hidden" name="entityId" value={e.id} />
                      <input type="hidden" name="redirectTo" value="/app/equipo/" />
                      <button type="submit" className={buttonClasses({ variant: "ghost", className: ACTION })}>
                        {c.use}
                        <span className="sr-only"> {e.legalName}</span>
                      </button>
                    </form>
                  )}
                  {manage &&
                    (isActive ? (
                      <AppLink href="/app/ajustes/empresa/" className={buttonClasses({ variant: "secondary", className: ACTION })}>
                        {c.edit}
                        <span className="sr-only"> {e.legalName}</span>
                      </AppLink>
                    ) : (
                      <form action={selectEntity} className="contents">
                        <input type="hidden" name="entityId" value={e.id} />
                        <input type="hidden" name="redirectTo" value="/app/ajustes/empresa/" />
                        <button type="submit" className={buttonClasses({ variant: "secondary", className: ACTION })}>
                          {c.edit}
                          <span className="sr-only"> {e.legalName}</span>
                        </button>
                      </form>
                    ))}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
