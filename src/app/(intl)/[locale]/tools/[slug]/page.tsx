import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/seo/json-ld";
import { Breadcrumbs, CtaBand, Eyebrow, FaqList, SourceList } from "@/components/sections/blocks";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { ShareButton } from "@/components/tools/share-button";
// El catálogo inglés y los textos ingleses solo entran por aquí: ni las páginas españolas ni /embed/ importan tool-switch-en.tsx
// (lo comprueba tests/unit/import-graph.test.ts). La separación viene de partir los módulos, no de `next/dynamic`.
import { ToolSwitchEn } from "@/components/tools/tool-switch-en";
import { hubPath, intlByKey, intlPath } from "@/content/intl";
import { esToolOf, getToolEn, quotePathEn, TOOLS_EN_HUB, toolEnPath, toolLocales, toolsEn } from "@/content/intl/tools-en";
import { ogLocale } from "@/content/intl/types";
import { ui } from "@/content/intl/ui";
import { site } from "@/content/site";
import { toolsIndexable } from "@/lib/agent/catalog";
import { toolAlternates } from "@/lib/tools-en-seo";
import { breadcrumbLd, faqLd, meta } from "@/lib/seo";

type Props = { params: Promise<{ locale: string; slug: string }> };

/**
 * Solo los idiomas de `toolLocales` (hoy el inglés) tienen herramientas; con `dynamicParams = false`, /fr/tools/x/, /de/tools/x/...
 * dan 404 (generate-static-params.md, «Disable rendering for unspecified paths»). Se devuelven los dos parámetros (`locale` y
 * `slug`) desde la página: la variante «de arriba abajo», que lee `params.locale` del layout y devuelve solo `slug`, no generaba
 * ninguna página en `next build` (Next 16.4: la tabla de rutas quedaba sin hijos de /[locale]/tools/[slug]).
 */
export const dynamicParams = false;
export const generateStaticParams = () => toolLocales.flatMap((locale) => toolsEn.map((t) => ({ locale, slug: t.slug })));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const t = locale === "en" ? getToolEn(slug) : undefined;
  if (!t) return {};
  return meta({ title: t.metaTitle, description: t.metaDescription, path: toolEnPath(t), index: toolsIndexable(), languages: toolAlternates(t), ogLocale: ogLocale.en });
}

export default async function ToolPageEn({ params }: Props) {
  const { locale, slug } = await params;
  const t = locale === "en" ? getToolEn(slug) : undefined;
  if (!t) notFound();
  const u = ui.en;
  const es = esToolOf(t);
  const path = toolEnPath(t);
  // El comprobador de VIES es un formulario corto: se reparte en 5/7, con «cómo leer el resultado» bajo el formulario y las fuentes abajo.
  const short = es.kind === "vies";
  const crumbs = [
    { name: u.home, path: hubPath("en") },
    { name: "Free tools", path: TOOLS_EN_HUB },
    { name: t.name, path },
  ];
  const service = intlByKey("en", t.need);
  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd(crumbs),
          faqLd(t.faqs),
          { "@context": "https://schema.org", "@type": "WebApplication", name: t.name, applicationCategory: "BusinessApplication", operatingSystem: "Web", inLanguage: "en", offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" }, url: `${site.url}${path}` },
        ]}
      />
      <section className="container-page grid gap-10 pt-8 pb-16 lg:grid-cols-12 lg:pt-12">
        <div className={short ? "lg:col-span-5" : "lg:col-span-4"}>
          <Breadcrumbs items={crumbs} label="Breadcrumb" />
          <div className="mt-8">
            <Eyebrow>Free tool</Eyebrow>
          </div>
          <h1 className="text-display-md font-bold">{t.h1}</h1>
          <p className="text-ink-700 mt-5 text-lg leading-relaxed">{t.intro}</p>
          <p className="text-ink-500 mt-4 text-sm leading-relaxed">{t.scope}</p>
          {t.link ? (
            <p className="text-ink-700 mt-4 text-sm leading-relaxed">
              {t.link.text}{" "}
              <Link href={t.link.href} className="text-coral-700 font-semibold underline underline-offset-4">
                {t.link.label}
              </Link>
              .
            </p>
          ) : null}
          <div className="mt-6 print:hidden">
            <ShareButton title={t.name} path={path} labels={{ share: "Share this tool", copied: "Link copied", shared: "Shared" }} />
          </div>
          <div className={short ? "mt-8 hidden print:hidden" : "mt-8 hidden lg:block print:hidden"}>
            <SourceList sources={t.sources} updatedAt={t.review.sourcesCheckedAt} title={u.sourcesTitle} updatedLabel={u.updated} locale="en-GB" />
          </div>
        </div>
        <div className={short ? "lg:col-span-7" : "lg:col-span-8"}>
          <ToolSwitchEn tool={es} need={t.need} withPlan={t.withPlan} />
        </div>
      </section>
      <section className="container-page grid gap-10 pb-8 lg:grid-cols-12 print:hidden">
        <div className={short ? "lg:col-span-5" : "lg:col-span-4"}>
          <h2 className="text-display-md font-bold">{u.faqTitle}</h2>
        </div>
        <div className={short ? "lg:col-span-7" : "lg:col-span-8"}>
          <FaqList faqs={t.faqs} />
          <div className={short ? "mt-8" : "mt-8 lg:hidden"}>
            <SourceList sources={t.sources} updatedAt={t.review.sourcesCheckedAt} title={u.sourcesTitle} updatedLabel={u.updated} locale="en-GB" />
          </div>
          {service ? (
            <p className="mt-8">
              <Link href={intlPath(service)} className={buttonClasses({ variant: "ghost" })}>
                {service.navLabel}
                <Icon name="arrowRight" className="size-4" />
              </Link>
            </p>
          ) : null}
        </div>
      </section>
      <div className="print:hidden">
        <CtaBand title={u.ctaTitle} text={u.ctaText} href={`${quotePathEn(t)}?need=${t.need}#quote`} cta={u.quoteCta} orCall={u.orCall} />
      </div>
    </>
  );
}
