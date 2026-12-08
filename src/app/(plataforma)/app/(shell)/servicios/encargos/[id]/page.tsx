import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RegistrationTracker } from "@/components/app/services/RegistrationTracker";
import { Alert, PageHeader } from "@/components/app/ui";
import { trackerCopy } from "@/content/platform/registration-tracker-copy";
import { platformLang } from "@/lib/platform-i18n";
import { requireEntity } from "@/server/app/entity";
import { loadTracker } from "@/server/registration/data";
import { isCaseId } from "@/server/services/core";

export async function generateMetadata(): Promise<Metadata> {
  return { title: trackerCopy(await platformLang()).metaTitle };
}

export const dynamic = "force-dynamic";

/**
 * Seguimiento del alta de un encargo (D-095), solo lectura: fases con fecha, estado, nota del equipo y plazo legal donde hay fuente oficial, y la
 * lista de documentos del tipo de empresa. Los encargos solo los ve el owner o admin de la empresa (RLS de `engagements` y de las tablas del
 * seguimiento); cualquier otro caso, o un encargo en borrador o de otra empresa, es 404. Todo se lee con la sesión de la persona.
 */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lang = await platformLang();
  const c = trackerCopy(lang);
  if (!isCaseId(id)) notFound();
  const { supabase, entity, canManage } = await requireEntity(`/app/servicios/encargos/${id}/`);
  if (!canManage) notFound();
  const tracker = await loadTracker(supabase, entity.id, id.toLowerCase());
  if (!tracker) notFound();
  const closed = ["ended", "declined", "cancelled"].includes(tracker.engagement.status);

  return (
    <div className="space-y-6">
      <PageHeader title={c.title(tracker.engagement.reference)} description={c.lead} back={{ href: "/app/servicios/", label: c.back }} />
      {closed ? (
        <Alert tone="info" testId="tracker-closed">
          {c.closed}
        </Alert>
      ) : null}
      <RegistrationTracker lang={lang} tracker={tracker} />
    </div>
  );
}
