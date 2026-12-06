import type { Metadata } from "next";
import { RequestServiceForm, type ServiceOption } from "@/components/app/services/RequestServiceForm";
import { PageHeader } from "@/components/app/ui";
import { servicesCopy } from "@/content/platform/services-copy";
import { SERVICE_CATALOG, eligibleFor, priceView, resolveServiceParam } from "@/content/service-catalog";
import { platformLang } from "@/lib/platform-i18n";
import { requireEntity } from "@/server/app/entity";
import { isEu27 } from "@/rules/countries";

export async function generateMetadata(): Promise<Metadata> {
  return { title: servicesCopy(await platformLang()).request.title };
}

export const dynamic = "force-dynamic";

/**
 * Pedir un servicio. El catálogo sale de `service-catalog.ts` con el importe de la fuente única (`fees.ts`, `prices.ts`, sin IVA), el
 * modo (directo, con colaborador, mixto) y la marca de «sujeto a aceptación del encargo» de la matriz jurídica. La elegibilidad se calcula
 * con el país de la empresa activa; el servidor vuelve a comprobarla al enviar. Solo owner, admin y member envían; el visor lo lee.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lang = await platformLang();
  const c = servicesCopy(lang).request;
  const { entity, canEdit } = await requireEntity("/app/servicios/solicitar/");
  const sp = await searchParams;
  const eu = isEu27(entity.country);
  const options: ServiceOption[] = SERVICE_CATALOG.map((s) => {
    const price = priceView(s, lang);
    const eligible = eligibleFor(s, entity.country, eu);
    return { id: s.id, area: s.area, title: s.title[lang], mode: s.mode, prior: s.prior, priceKind: price.kind, priceText: price.text, eligible, reason: eligible ? undefined : s.eligibility?.reason[lang] };
  });
  return (
    <div className="space-y-6">
      <PageHeader title={c.title} description={c.lead} back={{ href: "/app/servicios/", label: c.back }} />
      <RequestServiceForm lang={lang} entityId={entity.id} options={options} initial={resolveServiceParam(sp.servicio)} canRequest={canEdit} />
    </div>
  );
}
