import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContentPageView } from "@/components/content/content-page";
import { Breadcrumbs, CtaBand, Eyebrow } from "@/components/sections/blocks";
import { Icon } from "@/components/ui/icon";
import { enAlternates, enHubAlternates, enHubCopy, enHubPath, enKindLabel, enPagesOf, enPathOf, getEnPage, isEnHubIndexable, isEnIndexable, type EnKind } from "@/content/intl/en-content";
import { resolveEnView } from "@/content/intl/en-view";
import { enQuoteHref } from "@/content/intl/en-nav";
import { ogLocale } from "@/content/intl/types";
import { ui } from "@/content/intl/ui";
import { meta } from "@/lib/seo";

type SlugProps = { params: Promise<{ locale: string; slug: string }> };
type HubProps = { params: Promise<{ locale: string }> };

/**
 * Rutas inglesas de países, marketplaces y soluciones (D-083): /en/countries/, /en/marketplaces/, /en/solutions/ y sus páginas.
 * Solo existen en inglés; con `dynamicParams = false` en cada ruta, /fr/countries/… da 404. Reutilizan `ContentPageView` con la vista inglesa.
 */
export function enContentRoute(kind: EnKind) {
  return {
    generateStaticParams: () => enPagesOf(kind).map((p) => ({ locale: "en", slug: p.slug })),
    generateMetadata: async ({ params }: SlugProps): Promise<Metadata> => {
      const { locale, slug } = await params;
      const p = locale === "en" ? getEnPage(kind, slug) : undefined;
      if (!p) return {};
      return meta({ title: p.metaTitle, description: p.metaDescription, path: enPathOf(p), index: isEnIndexable(p), languages: enAlternates(p), ogLocale: ogLocale.en });
    },
    Page: async function Page({ params }: SlugProps) {
      const { locale, slug } = await params;
      const p = locale === "en" ? getEnPage(kind, slug) : undefined;
      if (!p) notFound();
      return <ContentPageView page={p} path={enPathOf(p)} en={resolveEnView(p)} />;
    },
  };
}

export function enHubRoute(kind: EnKind) {
  const c = enHubCopy[kind];
  const path = enHubPath(kind);
  return {
    generateStaticParams: () => [{ locale: "en" }],
    generateMetadata: async ({ params }: HubProps): Promise<Metadata> => {
      if ((await params).locale !== "en") return {};
      return meta({ title: c.metaTitle, description: c.metaDescription, path, index: isEnHubIndexable(kind), languages: enHubAlternates(kind), ogLocale: ogLocale.en });
    },
    Page: async function Hub({ params }: HubProps) {
      if ((await params).locale !== "en") notFound();
      const list = enPagesOf(kind);
      return (
        <>
          <section className="container-page pt-8 pb-12 lg:pt-12">
            <Breadcrumbs label="Breadcrumb" items={[{ name: ui.en.home, path: "/en/" }, { name: enKindLabel[kind], path }]} />
            <div className="mt-8 max-w-3xl">
              <Eyebrow>{enKindLabel[kind]}</Eyebrow>
              <h1 className="text-display-lg font-bold">{c.h1}</h1>
              <p className="text-ink-700 mt-5 text-lg leading-relaxed">{c.intro}</p>
            </div>
          </section>
          <section className="container-page pb-8">
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((p) => (
                <li key={p.slug}>
                  <Link href={enPathOf(p)} className="group border-sand-300 bg-cream-50 hover:border-ink-900 flex h-full flex-col rounded-[var(--radius-card)] border p-7 transition-colors">
                    <span className="text-coral-700 text-xs font-semibold tracking-[0.12em] uppercase">{p.eyebrow}</span>
                    <span className="font-display mt-3 text-xl leading-snug font-semibold">{p.navLabel}</span>
                    <span className="text-ink-700 mt-3 line-clamp-3 text-[0.95rem] leading-relaxed">{p.metaDescription}</span>
                    <Icon name="arrowRight" className="text-coral-600 mt-auto size-5 pt-0 transition-transform group-hover:translate-x-1" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <CtaBand title="Can't find your case?" text="Tell us what you sell and where. We tell you what you need and what it costs." href={enQuoteHref()} cta={ui.en.quoteCta} orCall={ui.en.orCall} />
        </>
      );
    },
  };
}
