import Link from "next/link";
import { JsonLd } from "@/components/seo/json-ld";
import { Breadcrumbs, CtaBand, Eyebrow, FaqList } from "@/components/sections/blocks";
import { feesByEsSlug, formatFee } from "@/content/fees";
import { pricesByEsSlug } from "@/content/prices";
import { pages, pathOf } from "@/content/registry";
import type { ContentPage } from "@/content/schema";
import { faqLd, meta } from "@/lib/seo";

export const metadata = meta({
  title: "Tarifas de asesoría fiscal y EPR para ecommerce | Precios",
  description: "Honorarios orientativos sin IVA: asesoría fiscal para tiendas online, IVA en otros países, OSS e IOSS, EPR de envases, GPSR, textos legales y Amazon.",
  path: "/tarifas/",
  index: true,
});

const groups: { title: string; kinds: ContentPage["kind"][] }[] = [
  { title: "Servicios", kinds: ["servicio"] },
  { title: "Problemas concretos", kinds: ["solucion"] },
];

const faqs = [
  { q: "¿Los precios llevan IVA?", a: "No. Todos los importes son sin IVA. Al presupuesto se le suma el 21 % de IVA cuando corresponde." },
  { q: "¿Qué no está incluido?", a: "Las tasas oficiales, las contribuciones a los sistemas colectivos de envases o aparatos (SCRAP), los impuestos que tengas que ingresar y los honorarios de profesionales de otros países. Si alguno interviene, lo verás desglosado en el presupuesto." },
  { q: "¿Por qué pone «desde»?", a: "Porque el precio final depende del volumen de operaciones, de los países y de cómo llegue la documentación. Antes de empezar te mandamos un presupuesto cerrado por escrito y no cambia sin tu aprobación." },
];

type Row = { label: string; value: string };

function rowsFor(p: ContentPage): Row[] {
  if (p.offer && feesByEsSlug[p.slug]) {
    return p.offer.modalities.map((m, i) => ({ label: m.name, value: formatFee(feesByEsSlug[p.slug]![i], "es") }));
  }
  return (pricesByEsSlug[p.slug] ?? []).map((it) => ({ label: it.label, value: it.note ?? formatFee(it.fee, "es") }));
}

export default function Tarifas() {
  return (
    <>
      <JsonLd data={faqLd(faqs)} />
      <section className="container-page pt-8 pb-12 lg:pt-12">
        <Breadcrumbs items={[{ name: "Inicio", path: "/" }, { name: "Tarifas", path: "/tarifas/" }]} />
        <div className="mt-8 max-w-3xl">
          <Eyebrow>Tarifas</Eyebrow>
          <h1 className="text-display-lg font-bold">Lo que cuesta cada servicio</h1>
          <p className="text-ink-700 mt-6 text-lg leading-relaxed">
            Precios orientativos y sin IVA, para que sepas por dónde va a ir el presupuesto antes de escribirnos. Las tasas oficiales y los costes de terceros van aparte y siempre desglosados.
          </p>
        </div>
      </section>
      {groups.map((g) => {
        const list = pages.filter((p) => g.kinds.includes(p.kind)).map((p) => ({ p, rows: rowsFor(p) })).filter((x) => x.rows.length);
        return (
          <section key={g.title} className="container-page pb-14">
            <h2 className="text-display-md font-bold">{g.title}</h2>
            <div className="mt-6 grid gap-6 lg:grid-cols-2">
              {list.map(({ p, rows }) => (
                <article key={p.slug} className="border-sand-300 bg-cream-50 rounded-[var(--radius-card)] border p-6" data-testid="tariff-card">
                  <h3 className="font-display text-lg font-semibold">
                    <Link href={pathOf(p)} className="hover:underline">{p.navLabel}</Link>
                  </h3>
                  <dl className="divide-sand-300 mt-4 divide-y">
                    {rows.map((r) => (
                      <div key={r.label} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                        <dt className="text-ink-700 text-[0.95rem]">{r.label}</dt>
                        <dd className="text-coral-600 font-display shrink-0 font-semibold sm:text-right">{r.value}</dd>
                      </div>
                    ))}
                  </dl>
                </article>
              ))}
            </div>
          </section>
        );
      })}
      <section className="container-page grid gap-10 pb-16 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <h2 className="text-display-md font-bold">Dudas sobre los precios</h2>
        </div>
        <div className="lg:col-span-8">
          <FaqList faqs={faqs} />
        </div>
      </section>
      <CtaBand title="Pídenos el presupuesto cerrado" text="Cuéntanos qué vendes, dónde y por qué canales. Te contestamos con el precio exacto." />
    </>
  );
}
