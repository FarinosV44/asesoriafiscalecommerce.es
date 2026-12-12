import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/seo/json-ld";
import { Breadcrumbs, CtaBand, Eyebrow, FaqList, SourceList } from "@/components/sections/blocks";
import { ShareButton } from "@/components/tools/share-button";
import { ToolSwitch } from "@/components/tools/tool-switch";
import { toolEnForEsSlug } from "@/content/intl/tools-en";
import { pagesUsingTool, pathOf } from "@/content/registry";
import { getTool, tools } from "@/content/tools";
import Link from "next/link";
import { esToolAlternates } from "@/lib/tools-en-seo";
import { indexUnreviewed, site } from "@/content/site";
import { breadcrumbLd, faqLd, meta } from "@/lib/seo";
import { RULES_REVIEW_STATUS } from "@/rules/engine";

type Params = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => tools.map((t) => ({ slug: t.slug }));

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const t = getTool((await params).slug);
  if (!t) return {};
  const en = toolEnForEsSlug(t.slug);
  return meta({
    title: t.metaTitle,
    description: t.metaDescription,
    path: `/herramientas/${t.slug}/`,
    index: RULES_REVIEW_STATUS === "approved" || indexUnreviewed,
    // hreflang recíproco con la versión inglesa, si existe y se indexa (D-024).
    languages: en ? esToolAlternates(en) : undefined,
  });
}

export default async function ToolPage({ params }: Params) {
  const t = getTool((await params).slug);
  if (!t) notFound();
  const path = `/herramientas/${t.slug}/`;
  // El comprobador de VIES es un formulario corto: se reparte en 5/7, con «cómo leer el resultado» bajo el formulario y las fuentes abajo.
  const short = t.kind === "vies";
  const guides = pagesUsingTool(t.slug);
  const crumbs = [
    { name: "Inicio", path: "/" },
    { name: "Herramientas", path: "/herramientas/" },
    { name: t.name, path },
  ];
  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd(crumbs),
          faqLd(t.faqs),
          { "@context": "https://schema.org", "@type": "WebApplication", name: t.name, applicationCategory: "BusinessApplication", operatingSystem: "Web", offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" }, url: `${site.url}${path}` },
        ]}
      />
      <section className="container-page grid gap-10 pt-8 pb-16 lg:grid-cols-12 lg:pt-12">
        <div className={short ? "lg:col-span-5" : "lg:col-span-4"}>
          <Breadcrumbs items={crumbs} />
          <div className="mt-8">
            <Eyebrow>Herramienta gratuita</Eyebrow>
          </div>
          <h1 className="text-display-md font-bold">{t.h1}</h1>
          <p className="text-ink-700 mt-5 text-lg leading-relaxed">{t.intro}</p>
          <div className="mt-6 print:hidden">
            <ShareButton title={t.name} path={path} />
          </div>
          <div className={short ? "mt-8 hidden print:hidden" : "mt-8 hidden lg:block print:hidden"}>
            <SourceList sources={t.sources} />
          </div>
        </div>
        <div className={short ? "lg:col-span-7" : "lg:col-span-8"}>
          <ToolSwitch tool={t} />
        </div>
      </section>
      <section className="container-page grid gap-10 pb-8 lg:grid-cols-12 print:hidden">
        <div className={short ? "lg:col-span-5" : "lg:col-span-4"}>
          <h2 className="text-display-md font-bold">Preguntas frecuentes</h2>
        </div>
        <div className={short ? "lg:col-span-7" : "lg:col-span-8"}>
          <FaqList faqs={t.faqs} />
          <div className={short ? "mt-8" : "mt-8 lg:hidden"}>
            <SourceList sources={t.sources} />
          </div>
        </div>
      </section>
      {guides.length > 0 ? (
        <section aria-labelledby="tool-guides-h" className="container-page grid gap-10 pb-12 lg:grid-cols-12 print:hidden">
          <div className={short ? "lg:col-span-5" : "lg:col-span-4"}>
            <h2 id="tool-guides-h" className="text-display-md font-bold">Guías y servicios relacionados</h2>
          </div>
          <ul className={`${short ? "lg:col-span-7" : "lg:col-span-8"} grid gap-4 sm:grid-cols-2`}>
            {guides.map((g) => (
              <li key={pathOf(g)} className="border-sand-300 bg-cream-50 rounded-[var(--radius-card)] border p-5">
                <Link href={pathOf(g)} className="text-ink-900 decoration-sand-500 hover:decoration-ink-900 font-semibold underline underline-offset-4">
                  {g.h1}
                </Link>
                <p className="text-ink-700 mt-2 text-[0.93rem] leading-relaxed">{g.metaDescription}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="print:hidden">
        <CtaBand title="¿Prefieres que lo revise un profesional?" text="Te damos un diagnóstico de tu caso concreto y un presupuesto cerrado." />
      </div>
    </>
  );
}
