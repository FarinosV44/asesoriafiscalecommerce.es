import { Breadcrumbs, CtaBand, Eyebrow, SectionHeading } from "@/components/sections/blocks";
import { site } from "@/content/site";
import { meta } from "@/lib/seo";

export const metadata = meta({
  title: "Quiénes somos | European Commerce Compliance y Praetoria",
  description: "European Commerce Compliance es la línea de Praetoria para empresas de comercio electrónico: fiscalidad, EPR, cumplimiento de productos y servicios jurídicos.",
  path: "/quienes-somos/",
});

export default function About() {
  return (
    <>
      <section className="container-page pt-8 pb-16 lg:pt-12">
        <Breadcrumbs items={[{ name: "Inicio", path: "/" }, { name: "Quiénes somos", path: "/quienes-somos/" }]} />
        <div className="mt-8 max-w-3xl">
          <Eyebrow>Quiénes somos</Eyebrow>
          <h1 className="text-display-lg font-bold">Una línea de Praetoria dedicada al comercio electrónico</h1>
          <p className="text-ink-700 mt-6 text-lg leading-relaxed">
            Vimos que los vendedores online acababan con tres o cuatro asesores distintos: uno para el IVA español, otro para Alemania, nadie para los envases y un abogado distinto cuando Amazon bloqueaba la cuenta. European Commerce Compliance junta todo eso en un solo equipo.
          </p>
        </div>
      </section>
      <section className="bg-cream-50 border-sand-300 border-y">
        <div className="container-page grid gap-10 py-16 lg:grid-cols-2 lg:py-20">
          <div>
            <SectionHeading eyebrow="Respaldo jurídico" title={site.legalBacking} />
            <p className="text-ink-700 mt-5 leading-relaxed">
              Despacho de abogados que presta y firma los servicios jurídicos y fiscales. Cuando un trámite exige un profesional del país de destino, lo coordinamos y te decimos quién interviene antes de empezar.
            </p>
          </div>
          <div>
            <SectionHeading eyebrow="Tecnología" title={site.techPartner} />
            <p className="text-ink-700 mt-5 leading-relaxed">
              Desarrolla la plataforma, las herramientas gratuitas y, más adelante, el área privada desde la que nuestros clientes seguirán sus expedientes y vencimientos.
            </p>
          </div>
        </div>
      </section>
      {/* Pendiente: fichas del equipo con nombre, colegiación y especialidad, una vez validadas (docs/LEGAL-REVIEW.md). */}
      <CtaBand title="¿Hablamos de tu caso?" text="Te contestamos con un diagnóstico y un presupuesto cerrado." />
    </>
  );
}
