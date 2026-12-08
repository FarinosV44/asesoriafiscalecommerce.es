import type { Metadata } from "next";
import Link from "next/link";
import { fitWordsStyle } from "@/lib/fit-words";
import { notFound } from "next/navigation";
import { GuidesForTopic } from "@/components/blog/guide-strips";
import { IntlQuote } from "@/components/intl/intl-quote";
import { Breadcrumbs, CtaBand, Eyebrow, FaqList, SourceList } from "@/components/sections/blocks";
import { JsonLd } from "@/components/seo/json-ld";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { getIntlPage, hubPath, intlAlternates, intlByKey, intlPages, intlPath, isIntlIndexable } from "@/content/intl";
import { privacyCopy } from "@/content/intl/privacy";
import { toolEnForEsSlug, toolEnPath } from "@/content/intl/tools-en";
import { htmlLang, intlLocales, isIntlLocale, ogLocale, privacySlug, type IntlLocale } from "@/content/intl/types";
import { ui } from "@/content/intl/ui";
import { legalPaths } from "@/content/legal/paths";
import { legalDocsPublished } from "@/content/legal/visibility";
import { feesByIntent, formatFee } from "@/content/fees";
import { site } from "@/content/site";
import { tools } from "@/content/tools";
import { breadcrumbLd, faqLd, meta } from "@/lib/seo";

const crumbLabel: Record<IntlLocale, string> = { en: "Breadcrumb", fr: "Fil d'Ariane", de: "Brotkrümelnavigation", it: "Percorso", nl: "Kruimelpad" };

type Props = { params: Promise<{ locale: string; slug: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return [...intlPages.map((p) => ({ locale: p.locale, slug: p.slug })), ...intlLocales.map((l) => ({ locale: l, slug: privacySlug[l] }))];
}

const privacyAlternates = () => {
  const out: Record<string, string> = Object.fromEntries(intlLocales.map((l) => [l, `${site.url}/${l}/${privacySlug[l]}/`]));
  return { ...out, "es-ES": `${site.url}/privacidad/`, "x-default": `${site.url}/privacidad/` };
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isIntlLocale(locale)) return {};
  if (slug === privacySlug[locale]) {
    const c = privacyCopy[locale]({ ...site.provider, email: site.email });
    return meta({ title: `${c.title} | European Commerce Compliance`, description: c.metaDescription, path: `/${locale}/${slug}/`, index: false, languages: privacyAlternates(), ogLocale: ogLocale[locale] });
  }
  const p = getIntlPage(locale, slug);
  if (!p) return {};
  return meta({ title: p.metaTitle, description: p.metaDescription, path: intlPath(p), index: isIntlIndexable(p), languages: intlAlternates(p.key), ogLocale: ogLocale[locale] });
}

function Privacy({ locale }: { locale: IntlLocale }) {
  const c = privacyCopy[locale]({ ...site.provider, email: site.email });
  return (
    <article className="container-page max-w-3xl py-12 lg:py-20">
      <Breadcrumbs label={crumbLabel[locale]} items={[{ name: ui[locale].home, path: hubPath(locale) }, { name: c.title, path: `/${locale}/${privacySlug[locale]}/` }]} />
      <h1 className="text-display-lg mt-6 font-bold">{c.title}</h1>
      <p className="bg-cream-200 text-ink-700 mt-6 rounded-xl p-4 text-sm">
        {c.note}{" "}
        <a href="/privacidad/" hrefLang="es" lang="es" className="text-coral-700 font-semibold underline">
          Política de privacidad
        </a>
      </p>
      <div className="mt-8 grid gap-8">
        {c.sections.map((s) => (
          <section key={s.h2}>
            <h2 className="font-display text-xl font-semibold">{s.h2}</h2>
            {s.p.map((x) => (
              <p key={x.slice(0, 40)} className="text-ink-700 mt-3 leading-relaxed">
                {x}
              </p>
            ))}
          </section>
        ))}
        {locale === "en" ? (
          <section>
            <h2 className="font-display text-xl font-semibold">Terms and data processing agreement</h2>
            {/* Borradores del letrado: solo se enlazan con la plataforma abierta o el texto aprobado (B1). */}
            {legalDocsPublished() ? (
              <p className="text-ink-700 mt-3 leading-relaxed">
                If you use the platform, the{" "}
                <Link href={legalPaths.terms.en} className="text-coral-700 underline">
                  terms of use and contracting
                </Link>{" "}
                apply. Personal data about third parties that you upload (imported sales, documents) is processed on behalf of your business under the{" "}
                <Link href={legalPaths.dpa.en} className="text-coral-700 underline">
                  data processing agreement
                </Link>
                , which includes the list of sub-processors.
              </p>
            ) : (
              <p className="text-ink-700 mt-3 leading-relaxed">
                When the platform opens, terms of use and contracting will apply, and personal data about third parties that you upload (imported sales, documents) will be processed on behalf of your business under a data processing agreement that lists the sub-processors. We will link them here when it opens.
              </p>
            )}
          </section>
        ) : null}
      </div>
    </article>
  );
}

export default async function IntlLanding({ params }: Props) {
  const { locale, slug } = await params;
  if (!isIntlLocale(locale)) notFound();
  if (slug === privacySlug[locale]) return <Privacy locale={locale} />;
  const p = getIntlPage(locale, slug);
  if (!p) notFound();
  const t = ui[locale];
  const path = intlPath(p);
  const crumbs = [
    { name: t.home, path: hubPath(locale) },
    { name: p.navLabel, path },
  ];
  const related = p.related.map((k) => intlByKey(locale, k)).filter((x): x is NonNullable<typeof x> => Boolean(x));
  const esTools = p.esTools.map((s) => tools.find((x) => x.slug === s)).filter((x): x is NonNullable<typeof x> => Boolean(x));
  // Herramientas en el idioma de la página primero (hoy solo inglés); las que solo existen en español, aparte y con su nota.
  const toolsInLocale = locale === "en" ? esTools.flatMap((x) => toolEnForEsSlug(x.slug) ?? []) : [];
  const toolsInSpanish = esTools.filter((x) => !(locale === "en" && toolEnForEsSlug(x.slug)));
  const dateLocale = { en: "en-GB", fr: "fr-FR", de: "de-DE", it: "it-IT", nl: "nl-NL" }[locale];
  const serviceLd = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: p.h1,
    serviceType: p.navLabel,
    description: p.metaDescription,
    inLanguage: htmlLang[locale],
    url: `${site.url}${path}`,
    areaServed: { "@type": "Country", name: "Spain" },
    provider: { "@id": `${site.url}/#org` },
  };
  const list = (items: string[]) => (
    <ul className="mt-5 grid gap-3">
      {items.map((x) => (
        <li key={x} className="text-ink-700 flex gap-3 leading-relaxed">
          <Icon name="check" className="text-coral-600 mt-1 size-4.5 shrink-0" />
          <span>{x}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <section className="container-page grid gap-12 pt-10 pb-16 lg:grid-cols-12 lg:pt-14 lg:pb-20">
        <div className="lg:col-span-7">
          <Breadcrumbs label={crumbLabel[locale]} items={crumbs} />
          <div className="mt-8">
            <Eyebrow>{p.eyebrow}</Eyebrow>
          </div>
          <div className="fit-words-box">
            <h1 className="text-display-xl font-bold" style={fitWordsStyle(p.h1)}>{p.h1}</h1>
          </div>
          <p className="text-ink-700 mt-6 max-w-2xl text-lg leading-relaxed">{p.intro}</p>
          {list(p.highlights)}
        </div>
        <div className="lg:col-span-5">
          <IntlQuote locale={locale} need={p.quote.need} />
        </div>
      </section>

      <section className="bg-cream-200/60 py-16 lg:py-20">
        <div className="container-page grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h2 className="text-display-md font-bold">{t.forWhomTitle}</h2>
            {list(p.forWhom)}
          </div>
          <div className="grid gap-10 lg:col-span-7">
            {p.sections.map((s) => (
              <div key={s.h2}>
                <h2 className="font-display text-2xl font-semibold">{s.h2}</h2>
                <p className="text-ink-700 mt-3 leading-relaxed">{s.body}</p>
                {s.bullets ? list(s.bullets) : null}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container-page grid gap-12 py-16 lg:grid-cols-2 lg:py-20">
        <div>
          <h2 className="text-display-md font-bold">{t.scopeTitle}</h2>
          {list(p.scope)}
        </div>
        <div>
          <h2 className="text-display-md font-bold">{t.documentsTitle}</h2>
          {list(p.documents)}
          <p className="text-ink-500 mt-4 text-sm">{t.documentsNote}</p>
        </div>
      </section>

      {p.modalities ? (
        <section className="bg-ink-900 text-cream-50 py-16 lg:py-20">
          <div className="container-page">
            <h2 className="text-display-md font-bold">{t.modalitiesTitle}</h2>
            <ul className={`mt-8 grid gap-5 md:grid-cols-2 ${{ 2: "", 3: "lg:grid-cols-3", 4: "xl:grid-cols-4" }[p.modalities.length] ?? ""}`}>
              {p.modalities.map((m, i) => (
                <li key={m.name} className="border-cream-50/15 flex flex-col rounded-[var(--radius-card)] border p-6">
                  <p className="font-display text-lg font-semibold">{m.name}</p>
                  <p className="text-coral-500 font-display mt-1 font-semibold">{formatFee(feesByIntent[p.key]?.[i], locale)}</p>
                  <p className="text-cream-200 mt-2 leading-relaxed">{m.text}</p>
                </li>
              ))}
            </ul>
            <p className="text-cream-200/90 mt-8 max-w-3xl text-[0.95rem] leading-relaxed">{t.feesNote}</p>
          </div>
        </section>
      ) : null}

      {p.outcomes ? (
        <section className="container-page py-16 lg:py-20">
          <h2 className="text-display-md font-bold">{t.outcomesTitle}</h2>
          <div className="mt-2 grid gap-8 lg:grid-cols-2">
            {list(p.outcomes)}
            <p className="border-coral-500 text-ink-700 self-start border-l-2 pl-4 leading-relaxed">{t.acceptanceNote}</p>
          </div>
        </section>
      ) : null}

      <section className="container-page pb-16 lg:pb-20">
        <h2 className="text-display-md font-bold">{t.processTitle}</h2>
        <ol className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {p.process.map((s, i) => (
            <li key={s.title} className="border-sand-300 rounded-[var(--radius-card)] border p-6">
              <span className="text-coral-700 font-display text-sm font-semibold tabular-nums">0{i + 1}</span>
              <p className="font-display mt-2 text-lg font-semibold">{s.title}</p>
              <p className="text-ink-700 mt-2 leading-relaxed">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="container-page grid gap-8 pb-16 lg:grid-cols-2 lg:pb-20">
        <div className="bg-ink-900 text-cream-50 rounded-[var(--radius-card)] p-8">
          <h2 className="font-display text-2xl font-semibold">{t.notThisTitle}</h2>
          <p className="text-cream-200 mt-4 leading-relaxed">{p.notThis}</p>
        </div>
        <div className="border-sand-300 rounded-[var(--radius-card)] border p-8">
          <h2 className="font-display text-2xl font-semibold">{t.providerTitle}</h2>
          <p className="text-ink-700 mt-4 leading-relaxed">{p.provider}</p>
          <p className="text-ink-900 mt-4 font-semibold">{t.served}</p>
        </div>
      </section>

      <section className="container-page grid gap-12 pb-16 lg:grid-cols-12 lg:pb-20">
        <div className="lg:col-span-8">
          <h2 className="text-display-md mb-6 font-bold">{t.faqTitle}</h2>
          <FaqList faqs={p.faqs} />
        </div>
        <div className="grid content-start gap-6 lg:col-span-4">
          <SourceList sources={p.sources} updatedAt={p.review.sourcesCheckedAt} title={t.sourcesTitle} updatedLabel={t.updated} locale={dateLocale} />
          {esTools.length ? (
            <aside className="border-sand-300 rounded-[var(--radius-card)] border p-6">
              <p className="font-display font-semibold">{t.toolsTitle}</p>
              {toolsInLocale.length ? (
                <ul className="mt-3 grid gap-2 text-[0.93rem]">
                  {toolsInLocale.map((x) => (
                    <li key={x.slug}>
                      <Link href={toolEnPath(x)} className="text-ink-700 hover:text-coral-700 underline-offset-4 hover:underline">
                        {x.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              {toolsInSpanish.length ? (
                <>
                  <p className={`text-ink-500 text-sm ${toolsInLocale.length ? "mt-4" : "mt-3"}`}>{t.toolsNote}</p>
                  <ul className="mt-2 grid gap-2 text-[0.93rem]">
                    {toolsInSpanish.map((x) => (
                      <li key={x.slug}>
                        <Link href={`/herramientas/${x.slug}/`} hrefLang="es" className="text-ink-700 hover:text-coral-700 underline-offset-4 hover:underline">
                          <span lang="es">{x.name}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </aside>
          ) : null}
        </div>
      </section>

      {related.length ? (
        <section className="container-page pb-4">
          <h2 className="font-display text-2xl font-semibold">{t.relatedTitle}</h2>
          <ul className="mt-5 flex flex-wrap gap-3">
            {related.map((r) => (
              <li key={r.slug}>
                <Link href={intlPath(r)} className={buttonClasses({ variant: "ghost" })}>
                  {r.navLabel}
                  <Icon name="arrowRight" className="size-4" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {locale === "en" ? <GuidesForTopic path={path} /> : null}

      <CtaBand title={t.ctaTitle} text={t.ctaText} href="#quote" cta={t.quoteCta} orCall={t.orCall} />
      <JsonLd data={[breadcrumbLd(crumbs), faqLd(p.faqs), serviceLd]} />
    </>
  );
}
