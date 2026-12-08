import Link from "next/link";
import { PremiumSelect } from "@/components/app/ui";
import type { OfferLang } from "@/lib/offers/catalog";
import { PRICE_PLACEHOLDER, type BuiltOfferTemplate, type OfferTemplateListEntry } from "@/server/offers/templates";
import { buttonSecondary, Disclosure, Panel, Pill } from "./ui";

/**
 * «Plantilla» de la nueva oferta (D-092) y «Usar plantilla» de la lista. Son componentes de SERVIDOR (sin JavaScript propio): los
 * reciben páginas que ya superaron requireAdmin(), y el texto de las plantillas solo viaja en esa respuesta, nunca en un paquete estático.
 * Elegir una plantilla recarga la página con `?plantilla=` e `?idioma=`: el formulario se vuelve a montar con los importes vigentes de
 * la fuente única. Los selectores son del navegador (PremiumSelect) y el envío es un GET normal con el botón «Aplicar plantilla».
 */
const INTERVAL_TEXT: Record<OfferTemplateListEntry["billingInterval"], string> = {
  one_off: "Pago único",
  month: "Cuota mensual",
  quarter: "Cuota trimestral",
  year: "Cuota anual",
};

const LANG_OPTIONS = [
  { value: "es", label: "Español" },
  { value: "en", label: "Inglés" },
];

export const templateHref = (id: string, lang: OfferLang): string => `/admin/ofertas/nueva/?plantilla=${encodeURIComponent(id)}${lang === "en" ? "&idioma=en" : ""}`;

export function OfferTemplatePicker({ templates, selected, lang }: { templates: readonly OfferTemplateListEntry[]; selected: string | null; lang: OfferLang }) {
  return (
    <Panel title="Plantilla de presupuesto" description="Parte de un paquete tipo con los importes vigentes del catálogo y ajústalo. Cambiar de plantilla sustituye lo que ya hayas escrito.">
      <form method="get" action="/admin/ofertas/nueva/" aria-label="Elegir plantilla de oferta" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] items-end gap-3">
        <PremiumSelect
          name="plantilla"
          label="Plantilla de presupuesto"
          defaultValue={selected ?? ""}
          className="sm:col-span-2"
          options={[{ value: "", label: "Sin plantilla (formulario vacío)" }, ...templates.map((t) => ({ value: t.id, label: t.name.es, description: `${INTERVAL_TEXT[t.billingInterval]} · ${t.summary}` }))]}
        />
        <PremiumSelect name="idioma" label="Idioma de la plantilla" defaultValue={lang} options={LANG_OPTIONS} />
        <div>
          <button type="submit" className={buttonSecondary}>Aplicar plantilla</button>
        </div>
      </form>
    </Panel>
  );
}

/** Avisos de la plantilla aplicada: qué completar, qué confirmar y las notas internas. Región viva fija para que se anuncie al cargar. */
export function OfferTemplateNotes({ built }: { built: BuiltOfferTemplate }) {
  const { pending, approximate, staffNotes, recurringClosed } = built;
  return (
    <Panel title={`Plantilla aplicada: ${built.name.es}`} description="Estos avisos son internos: no forman parte de la oferta.">
      <div role="status" className="grid gap-3 text-sm">
        {pending.length > 0 ? (
          <div>
            <p className="font-semibold">Importes por completar ({pending.length})</p>
            <p className="text-ink-500 mt-0.5 text-xs">
              No tienen precio publicado, así que salen sin importe y con {PRICE_PLACEHOLDER} en la descripción. La oferta no se guarda hasta que pongas el importe y borres el marcador, o quites la partida.
            </p>
            <ul className="mt-1 list-disc pl-5">
              {pending.map((p) => (
                <li key={p} className="[overflow-wrap:anywhere]">{p}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {approximate.length > 0 ? (
          <div>
            <p className="font-semibold">Importes de partida a confirmar ({approximate.length})</p>
            <p className="text-ink-500 mt-0.5 text-xs">El precio publicado es «desde» o un rango: se ha puesto el importe base. Ajústalo al caso.</p>
            <ul className="mt-1 list-disc pl-5">
              {approximate.map((a) => (
                <li key={a.label} className="[overflow-wrap:anywhere]">
                  {a.label}: <span className="text-ink-500">{a.priceText}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {recurringClosed ? (
          <p>
            <Pill tone="warning">Cuota recurrente cerrada</Pill> Las cuotas siguen cerradas hasta que el portal de Stripe impida cancelarlas al cliente: esta plantilla no se puede guardar mientras el cobro sea una cuota.
          </p>
        ) : null}
        {staffNotes.length > 0 ? (
          <div>
            <p className="font-semibold">Antes de enviar</p>
            <ul className="mt-1 list-disc pl-5">
              {staffNotes.map((n) => (
                <li key={n} className="[overflow-wrap:anywhere]">{n}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}

/** «Usar plantilla» en el listado de ofertas. */
export function OfferTemplateList({ templates, open }: { templates: readonly OfferTemplateListEntry[]; open?: boolean }) {
  return (
    <Disclosure title="Usar plantilla" open={open} className="mb-5">
      <p className="text-ink-500 mb-3 text-sm">Paquetes tipo de las consultas habituales: abren una oferta nueva ya rellenada para que la ajustes.</p>
      <ul className="bg-sand-300 grid gap-px md:grid-cols-2">
        {templates.map((t) => (
          <li key={t.id} className="grid content-start gap-1.5 bg-white p-3.5">
            <p className="text-sm font-semibold [overflow-wrap:anywhere]">{t.name.es}</p>
            <p className="text-ink-500 text-xs [overflow-wrap:anywhere]">{t.summary}</p>
            <div className="flex flex-wrap items-center gap-1.5">
              <Pill>{INTERVAL_TEXT[t.billingInterval]}</Pill>
              {t.pendingCount > 0 ? <Pill tone="warning">{t.pendingCount === 1 ? "1 importe por completar" : `${t.pendingCount} importes por completar`}</Pill> : null}
            </div>
            <p className="flex flex-wrap gap-2 pt-0.5">
              <Link href={templateHref(t.id, "es")} className={buttonSecondary}>
                Usar en español<span className="sr-only">: {t.name.es}</span>
              </Link>
              <Link href={templateHref(t.id, "en")} className={buttonSecondary}>
                Usar en inglés<span className="sr-only">: {t.name.es}</span>
              </Link>
            </p>
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}
