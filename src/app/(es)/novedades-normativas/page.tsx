import Link from "next/link";
import { Breadcrumbs, CtaBand, Eyebrow } from "@/components/sections/blocks";
import { Icon } from "@/components/ui/icon";
import { legalWatch, legalWatchReview } from "@/content/legal-watch";
import { formatDate } from "@/content/registry";
import { indexUnreviewed } from "@/content/site";
import { meta } from "@/lib/seo";

export const metadata = meta({
  title: "Novedades normativas para tiendas online y marketplaces",
  description:
    "Fechas de aplicación de las normas que afectan a la venta online en la UE: DAC7, GPSR, accesibilidad, envases (PPWR) y la reforma del IVA digital (ViDA).",
  path: "/novedades-normativas/",
  index: legalWatchReview.status === "approved" || indexUnreviewed,
});

export default function LegalWatchPage() {
  // Se evalúa al compilar: cada despliegue recalcula qué está ya en vigor.
  const today = new Date().toISOString().slice(0, 10);
  const items = [...legalWatch].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      <section className="container-page pt-8 pb-12 lg:pt-12">
        <Breadcrumbs items={[{ name: "Inicio", path: "/" }, { name: "Novedades normativas", path: "/novedades-normativas/" }]} />
        <div className="mt-8 max-w-3xl">
          <Eyebrow>Calendario normativo</Eyebrow>
          <h1 className="text-display-lg font-bold">Normas que cambian la venta online en Europa</h1>
          <p className="text-ink-700 mt-5 text-lg leading-relaxed">
            Qué norma, desde cuándo y a quién afecta. Lo actualizamos cuando cambia algo; la última revisión es del {formatDate(legalWatchReview.updatedAt)}.
          </p>
        </div>
      </section>
      <section className="container-page pb-8">
        <ol className="border-sand-300 relative ml-3 grid gap-10 border-l pl-8">
          {items.map((it) => {
            const inForce = it.date <= today;
            return (
              <li key={it.id} className="relative">
                <span aria-hidden="true" className={`absolute top-1.5 -left-[2.4rem] size-3.5 rounded-full ring-4 ring-cream-100 ${inForce ? "bg-ink-900" : "bg-coral-500"}`} />
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
                  <time dateTime={it.date} className="text-ink-900 font-semibold">{formatDate(it.date)}</time>
                  <span className={`rounded-pill px-2.5 py-0.5 text-xs font-semibold ${inForce ? "bg-ink-900 text-cream-50" : "bg-coral-500 text-ink-900"}`}>{inForce ? "En vigor" : "Próximamente"}</span>
                  {it.verified ? null : <span className="text-ink-500 text-xs">Fecha pendiente de verificación</span>}
                </p>
                <h2 className="font-display mt-2 text-2xl font-semibold">{it.title}</h2>
                <p className="text-ink-700 mt-3 max-w-3xl leading-relaxed">{it.summary}</p>
                <p className="text-ink-700 mt-2 max-w-3xl text-[0.95rem]">
                  <strong className="text-ink-900 font-semibold">A quién afecta:</strong> {it.affects}
                </p>
                <p className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                  <a href={it.source.url} target="_blank" rel="noopener" className="text-ink-700 inline-flex items-center gap-1 underline underline-offset-4">
                    {it.source.label} <Icon name="external" className="size-3.5" />
                  </a>
                  {it.link ? (
                    <Link href={it.link} className="text-coral-700 inline-flex items-center gap-1 font-semibold underline-offset-4 hover:underline">
                      Qué hacer <Icon name="arrowRight" className="size-4" />
                    </Link>
                  ) : null}
                </p>
              </li>
            );
          })}
        </ol>
      </section>
      <CtaBand title="¿No sabes si alguna de estas normas te toca?" text="Te lo decimos con tu caso concreto y un presupuesto cerrado para ponerte al día." />
    </>
  );
}
