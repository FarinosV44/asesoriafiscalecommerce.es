import { Breadcrumbs, CtaBand, Eyebrow, SectionHeading } from "@/components/sections/blocks";
import { JsonLd } from "@/components/seo/json-ld";
import { site } from "@/content/site";
import { meta } from "@/lib/seo";

export const metadata = meta({
  title: "Quiénes somos | European Commerce Compliance y Praetoria",
  description: "European Commerce Compliance es la línea de Praetoria para empresas de comercio electrónico: fiscalidad, EPR, cumplimiento de productos y servicios jurídicos.",
  path: "/quienes-somos/",
});

export default function About() {
  const p = site.provider;
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Person",
          name: p.lawyer,
          jobTitle: `Abogado colegiado n.º ${p.barNumber} del ${p.bar}`,
          worksFor: { "@type": "LegalService", name: p.tradeName, legalName: p.legalName, taxID: p.taxId },
          alumniOf: { "@type": "CollegeOrUniversity", name: "Universitat de València" },
          url: `${site.url}/quienes-somos/`,
        }}
      />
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
            <p className="text-ink-700 mt-3 leading-relaxed">
              Puedes conocer el despacho y sus otras áreas en la web de{" "}
              <a href={site.legalBackingUrl} className="text-coral-700 font-semibold underline underline-offset-4">
                Praetoria Abogados en Valencia
              </a>
              .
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
      <section className="container-page grid gap-10 py-16 lg:grid-cols-12 lg:py-20" aria-labelledby="letrado">
        <div className="lg:col-span-4">
          <Eyebrow>Quién firma</Eyebrow>
          <h2 id="letrado" className="text-display-md font-bold">{p.lawyer}</h2>
          <p className="text-ink-700 mt-3 font-medium">Abogado colegiado n.º {p.barNumber} del {p.bar}</p>
        </div>
        <div className="text-ink-700 grid gap-4 leading-relaxed lg:col-span-8">
          <p>
            Es el letrado responsable de los servicios jurídicos y fiscales de European Commerce Compliance y administrador de {p.legalName}, la sociedad que los presta con el nombre comercial {p.tradeName}.
          </p>
          <p>
            Licenciado en Derecho por la Universitat de València y colegiado en el Colegio de Abogados de Valencia desde 2008. Cada expediente lo revisa y lo firma un abogado; cuando un trámite exige un profesional de otro país, te decimos quién es antes de empezar.
          </p>
          <p>
            Puedes comprobar la colegiación en el{" "}
            <a href="https://www.abogacia.es/" rel="noopener noreferrer" target="_blank" className="text-coral-700 font-semibold underline underline-offset-4">censo de letrados del Consejo General de la Abogacía (abogacia.es)</a>.
          </p>
        </div>
      </section>
      <CtaBand title="¿Hablamos de tu caso?" text="Te contestamos con un diagnóstico y un presupuesto cerrado." />
    </>
  );
}
