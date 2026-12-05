import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/app/ui";
import { EntityForm } from "@/components/app/EntityForm";
import { entityCopy } from "@/content/platform/entity-copy";
import { platformLang } from "@/lib/platform-i18n";
import { plansHref } from "@/lib/platform";
import { requireEntity } from "@/server/app/entity";
import { profileLabels } from "@/server/app/compliance-profile";

export async function generateMetadata(): Promise<Metadata> {
  return { title: entityCopy(await platformLang()).add.title };
}

export const dynamic = "force-dynamic";

/**
 * Añadir una empresa a la cuenta. El límite de empresas del plan lo aplica la base de datos al crearla; si se supera, el formulario
 * ofrece ver los planes (no se calcula aquí: el plan efectivo llega con la unidad de planes). La persona se hace owner de la nueva.
 */
export default async function Page() {
  const lang = await platformLang();
  const c = entityCopy(lang);
  await requireEntity("/app/equipo/nueva/");
  return (
    <div className="space-y-6">
      <PageHeader title={c.add.title} description={c.add.lead} back={{ href: "/app/equipo/", label: c.add.back }} />
      <Card>
        <EntityForm lang={lang} mode="add" initial={{ legalName: null, country: null, vatNumber: null }} labels={profileLabels(lang)} plansHref={plansHref(lang)} />
      </Card>
    </div>
  );
}
