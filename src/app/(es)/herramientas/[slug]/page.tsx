import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/seo/json-ld";
import { Breadcrumbs, CtaBand, Eyebrow, FaqList, SourceList } from "@/components/sections/blocks";
import { CalendarTool } from "@/components/tools/calendar-tool";
import { ShareButton } from "@/components/tools/share-button";
import { Dac7Tool, FiscalRepTool, LabellingTool, MarginTool } from "@/components/tools/quick-tools";
import { ToolRunner } from "@/components/tools/tool-runner";
import { VatTool } from "@/components/tools/vat-tool";
import { getTool, tools } from "@/content/tools";
import { indexUnreviewed, site } from "@/content/site";
import { breadcrumbLd, faqLd, meta } from "@/lib/seo";
import { RULES_REVIEW_STATUS } from "@/rules/engine";

type Params = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => tools.map((t) => ({ slug: t.slug }));

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const t = getTool((await params).slug);
  if (!t) return {};
  return meta({ title: t.metaTitle, description: t.metaDescription, path: `/herramientas/${t.slug}/`, index: RULES_REVIEW_STATUS === "approved" || indexUnreviewed });
}

export default async function ToolPage({ params }: Params) {
  const t = getTool((await params).slug);
  if (!t) notFound();
  const path = `/herramientas/${t.slug}/`;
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
        <div className="lg:col-span-4">
          <Breadcrumbs items={crumbs} />
          <div className="mt-8">
            <Eyebrow>Herramienta gratuita</Eyebrow>
          </div>
          <h1 className="text-display-md font-bold">{t.h1}</h1>
          <p className="text-ink-700 mt-5 text-lg leading-relaxed">{t.intro}</p>
          <div className="mt-6 print:hidden">
            <ShareButton title={t.name} path={path} />
          </div>
          <div className="mt-8 hidden lg:block print:hidden">
            <SourceList sources={t.sources} />
          </div>
        </div>
        <div className="lg:col-span-8">
          {t.kind === "calendar" ? <CalendarTool /> : t.kind === "vat" ? <VatTool /> : t.kind === "dac7" ? <Dac7Tool /> : t.kind === "fiscal-rep" ? <FiscalRepTool /> : t.kind === "margin" ? <MarginTool /> : t.kind === "labelling" ? <LabellingTool /> : <ToolRunner tool={t} />}
        </div>
      </section>
      <section className="container-page grid gap-10 pb-8 lg:grid-cols-12 print:hidden">
        <div className="lg:col-span-4">
          <h2 className="text-display-md font-bold">Preguntas frecuentes</h2>
        </div>
        <div className="lg:col-span-8">
          <FaqList faqs={t.faqs} />
          <div className="mt-8 lg:hidden">
            <SourceList sources={t.sources} />
          </div>
        </div>
      </section>
      <div className="print:hidden">
        <CtaBand title="¿Prefieres que lo revise un profesional?" text="Te damos un diagnóstico de tu caso concreto y un presupuesto cerrado." />
      </div>
    </>
  );
}
