import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumbs, CtaBand, Eyebrow } from "@/components/sections/blocks";
import { JsonLd } from "@/components/seo/json-ld";
import { Icon } from "@/components/ui/icon";
import { hubPath } from "@/content/intl";
import { hubEn, TOOLS_EN_HUB, toolEnPath, toolLocales, toolsEn } from "@/content/intl/tools-en";
import { ogLocale } from "@/content/intl/types";
import { ui } from "@/content/intl/ui";
import { site } from "@/content/site";
import { toolsIndexable } from "@/lib/agent/catalog";
import { hubToolsAlternates } from "@/lib/tools-en-seo";
import { breadcrumbLd, meta } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

/** Solo existe /en/tools/. Los demás idiomas dan 404 (ver tools/[slug]/page.tsx). */
export const dynamicParams = false;
export const generateStaticParams = () => toolLocales.map((locale) => ({ locale }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (locale !== "en") return {};
  return meta({ title: hubEn.metaTitle, description: hubEn.metaDescription, path: TOOLS_EN_HUB, index: toolsIndexable(), languages: hubToolsAlternates(), ogLocale: ogLocale.en });
}

export default async function ToolsHubEn({ params }: Props) {
  const { locale } = await params;
  if (locale !== "en") notFound();
  const u = ui.en;
  const crumbs = [
    { name: u.home, path: hubPath("en") },
    { name: "Free tools", path: TOOLS_EN_HUB },
  ];
  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd(crumbs),
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: hubEn.h1,
            inLanguage: "en",
            itemListElement: toolsEn.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.name, url: `${site.url}${toolEnPath(t)}` })),
          },
        ]}
      />
      <section className="container-page pt-8 pb-12 lg:pt-12">
        <Breadcrumbs items={crumbs} label="Breadcrumb" />
        <div className="mt-8 max-w-3xl">
          <Eyebrow>{hubEn.eyebrow}</Eyebrow>
          <h1 className="text-display-lg font-bold">{hubEn.h1}</h1>
          <p className="text-ink-700 mt-5 text-lg leading-relaxed">{hubEn.intro}</p>
        </div>
      </section>
      <section className="container-page">
        <ul className="grid gap-4 md:grid-cols-2">
          {toolsEn.map((t) => (
            <li key={t.slug}>
              <Link href={toolEnPath(t)} className="group border-sand-300 bg-cream-50 hover:border-ink-900 flex h-full flex-col rounded-[var(--radius-card)] border p-7 transition-colors">
                <span className="text-coral-700 text-xs font-semibold tracking-[0.12em] uppercase">
                  {t.minutes} {t.minutes === 1 ? "minute" : "minutes"}
                </span>
                <span className="font-display mt-3 text-2xl font-semibold">{t.name}</span>
                <span className="text-ink-700 mt-3 leading-relaxed">{t.intro}</span>
                <span className="text-ink-900 mt-6 inline-flex items-center gap-2 font-semibold">
                  Start <Icon name="arrowRight" className="size-4.5 transition-transform group-hover:translate-x-1" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="text-ink-500 mt-8 max-w-3xl text-sm leading-relaxed">{hubEn.disclaimer}</p>
      </section>
      <CtaBand title={hubEn.cta.title} text={hubEn.cta.text} href={`${hubPath("en")}#quote`} cta={u.quoteCta} orCall={u.orCall} />
    </>
  );
}
