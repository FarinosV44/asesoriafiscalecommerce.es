import type { Metadata } from "next";
import Link from "next/link";
import { fitWordsStyle } from "@/lib/fit-words";
import { notFound } from "next/navigation";
import { CommitmentsSection } from "@/components/home/commitments-section";
import { PlansTeaser } from "@/components/home/plans-teaser";
import { IntlExpress } from "@/components/intl/intl-express";
import { IntlQuote } from "@/components/intl/intl-quote";
import { Eyebrow, SectionHeading } from "@/components/sections/blocks";
import { JsonLd } from "@/components/seo/json-ld";
import { Icon } from "@/components/ui/icon";
import { hubAlternates, hubCopy, hubPath, intlPagesOf, intlPath, isIntlIndexable } from "@/content/intl";
import { hubEn, TOOLS_EN_HUB } from "@/content/intl/tools-en";
import { intentPriority, isIntlLocale, ogLocale } from "@/content/intl/types";
import { ui } from "@/content/intl/ui";
import { site } from "@/content/site";
import { breadcrumbLd, meta } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isIntlLocale(locale)) return {};
  const c = hubCopy[locale];
  // El hub solo se indexa cuando lo están todas sus páginas P0.
  const index = intlPagesOf(locale).filter((p) => intentPriority[p.key] === "P0").every(isIntlIndexable);
  return meta({ title: c.metaTitle, description: c.metaDescription, path: hubPath(locale), index, languages: hubAlternates(), ogLocale: ogLocale[locale] });
}

export default async function Hub({ params }: Props) {
  const { locale } = await params;
  if (!isIntlLocale(locale)) notFound();
  const c = hubCopy[locale];
  const t = ui[locale];
  const pages = intlPagesOf(locale);
  const p0 = pages.filter((p) => intentPriority[p.key] === "P0");
  const p1 = pages.filter((p) => intentPriority[p.key] === "P1");
  const card = (p: (typeof pages)[number], big: boolean) => (
    <li key={p.slug}>
      <Link
        href={intlPath(p)}
        className="group border-sand-300 bg-cream-50 hover:border-ink-900 flex h-full flex-col rounded-[var(--radius-card)] border p-6 transition-colors"
      >
        <span className={big ? "font-display text-xl font-semibold" : "font-display text-lg font-semibold"}>{p.navLabel}</span>
        <span className="text-ink-700 mt-2 flex-1 leading-relaxed">{p.highlights[0]}</span>
        <span className="text-coral-700 mt-4 inline-flex items-center gap-1.5 font-semibold">
          {p.eyebrow}
          <Icon name="arrowRight" className="size-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </Link>
    </li>
  );
  return (
    <>
      <section className="container-page grid gap-12 pt-12 pb-16 lg:grid-cols-12 lg:pt-20 lg:pb-24">
        <div className="lg:col-span-7">
          <Eyebrow>{c.eyebrow}</Eyebrow>
          <div className="fit-words-box">
            <h1 className="text-display-xl font-bold" style={fitWordsStyle(c.h1)}>{c.h1}</h1>
          </div>
          <p className="text-ink-700 mt-6 max-w-2xl text-lg leading-relaxed">{c.intro}</p>
          <p className="text-ink-900 mt-4 font-semibold">{t.served}</p>
          <dl className="mt-10 grid gap-5 sm:grid-cols-2">
            {c.trust.map(([k, v]) => (
              <div key={k} className="border-coral-500 border-l-2 pl-4">
                <dt className="font-semibold">{k}</dt>
                <dd className="text-ink-700 mt-1 text-[0.95rem]">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="lg:col-span-5">
          <IntlQuote locale={locale} />
        </div>
      </section>

      <section className="bg-cream-200/60 py-16 lg:py-24">
        <div className="container-page">
          <SectionHeading eyebrow={t.servicesMenu} title={c.p0} />
          <ul className="mt-10 grid gap-5 sm:grid-cols-2">{p0.map((p) => card(p, true))}</ul>
          <h2 className="text-display-md mt-16 font-bold">{c.p1}</h2>
          <ul className="mt-8 grid gap-5 md:grid-cols-3">{p1.map((p) => card(p, false))}</ul>
          {locale === "en" ? (
            <Link href={TOOLS_EN_HUB} className="group border-sand-300 hover:border-ink-900 mt-12 flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-card)] border border-dashed p-7 transition-colors">
              <span>
                <span className="font-display block text-xl font-semibold">{hubEn.h1}</span>
                <span className="text-ink-700 mt-1 block">EPR, OSS and IOSS, fiscal representative, GPSR, Amazon FBA, CE marking and a compliance calendar.</span>
              </span>
              <span className="text-ink-900 inline-flex items-center gap-2 font-semibold">
                Free tools <Icon name="arrowRight" className="size-4.5 transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          ) : null}
        </div>
      </section>

      {/* Inglés, primer idioma internacional: adelanto de planes y compromisos, como en la portada española. */}
      {locale === "en" ? (
        <>
          <PlansTeaser locale="en" />
          <CommitmentsSection locale="en" />
        </>
      ) : null}

      <section className="container-page grid gap-10 py-16 lg:grid-cols-12 lg:py-24">
        <div className="lg:col-span-5">
          <h2 className="text-display-md font-bold">{t.express.title}</h2>
          <p className="text-ink-700 mt-4 text-lg leading-relaxed">{t.express.text}</p>
          <a href={site.phoneHref} className="text-ink-900 mt-6 inline-flex items-center gap-2 text-lg font-semibold">
            <Icon name="phone" className="text-coral-600 size-5" />
            {site.phone}
          </a>
        </div>
        <div className="lg:col-span-7">
          <IntlExpress locale={locale} />
        </div>
      </section>
      <JsonLd data={breadcrumbLd([{ name: t.home, path: hubPath(locale) }])} />
    </>
  );
}
