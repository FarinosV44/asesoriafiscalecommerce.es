import Link from "next/link";
import { Breadcrumbs, CtaBand, Eyebrow } from "@/components/sections/blocks";
import { JsonLd } from "@/components/seo/json-ld";
import { amazonSeries, categoryName, FILTER_MIN_TOPICS, pickFeatured, SERIES_MIN_POSTS_EN, topicCounts, type BlogLang, type BlogPost } from "@/content/blog";
import { site } from "@/content/site";
import { breadcrumbLd } from "@/lib/seo";
import { blogCopy } from "./copy";
import { FeaturedCard, PostCard } from "./post-card";
import { TopicFilter } from "./topic-filter";

const GRID_ID = "blog-posts";

/** Banda oscura de una serie de guías (la de Amazon). El recuento sale de la lista, nunca del texto. */
export function SeriesBand({ lang, posts }: { lang: BlogLang; posts: BlogPost[] }) {
  const t = blogCopy[lang].series;
  return (
    <section aria-labelledby="series-heading" data-hide-on-filter className="container-page pb-12">
      <div className="bg-ink-900 text-cream-50 rounded-[var(--radius-card)] p-8 lg:p-10">
        <Eyebrow tone="dark">{t.eyebrow}</Eyebrow>
        <h2 id="series-heading" className="text-display-md font-bold">
          {t.title}
        </h2>
        <p className="text-cream-200 mt-3 max-w-3xl leading-relaxed">{t.intro(posts.length)}</p>
        <ol className="mt-6 grid gap-x-8 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((p, i) => (
            <li key={p.path}>
              <Link href={p.path} className="text-cream-50 hover:text-coral-500 focus-visible:outline-cream-50 flex min-h-11 items-center gap-2 underline-offset-4 hover:underline">
                <span className="text-coral-500 shrink-0 tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                {p.page.navLabel}
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/**
 * Índice del blog, el mismo para español e inglés (D-098): cabecera, destacado (con cuatro artículos o más), filtro por tema
 * (con dos categorías o más), banda de serie, rejilla de tarjetas del mismo alto y banda de contacto. Sin formulario ni «Próximamente».
 */
export function BlogIndex({ lang, posts, showOtherLanguage = true }: { lang: BlogLang; posts: BlogPost[]; showOtherLanguage?: boolean }) {
  const t = blogCopy[lang];
  const featured = pickFeatured(posts);
  const rest = featured ? posts.filter((p) => p.path !== featured.path) : posts;
  const topics = topicCounts(posts);
  const filtered = topics.length >= FILTER_MIN_TOPICS;
  const series = amazonSeries(lang);
  const showSeries = lang === "es" ? series.length > 0 : series.length >= SERIES_MIN_POSTS_EN;
  const hubPath = lang === "es" ? "/blog/" : "/en/blog/";
  const other = showOtherLanguage ? t.index.otherLanguage : null;
  const crumbs = [{ name: t.home, path: t.homeHref }, { name: t.blog, path: hubPath }];
  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd(crumbs),
          {
            "@context": "https://schema.org",
            "@type": "Blog",
            name: t.index.h1,
            description: t.index.metaDescription,
            url: `${site.url}${hubPath}`,
            inLanguage: lang === "es" ? "es-ES" : "en",
            publisher: { "@id": `${site.url}/#org` },
            blogPost: posts.slice(0, 20).map((p) => ({ "@type": "BlogPosting", headline: p.page.h1, url: `${site.url}${p.path}`, datePublished: p.page.article!.publishedAt })),
          },
        ]}
      />
      <section className="container-page pt-8 pb-10 lg:pt-12">
        <Breadcrumbs label={t.breadcrumb} items={crumbs} />
        <div className="mt-8 max-w-3xl">
          <Eyebrow>{t.index.eyebrow}</Eyebrow>
          <h1 className="text-display-lg font-bold">{t.index.h1}</h1>
          <p className="text-ink-700 mt-5 text-lg leading-relaxed">{t.index.lede}</p>
          {other ? (
            <p className="text-ink-500 mt-4 text-[0.95rem]">
              <span {...(other.leadLang ? { lang: other.leadLang } : {})}>{other.lead}</span>{" "}
              <Link href={other.href} hrefLang={other.labelLang} lang={other.labelLang} className="text-coral-700 font-semibold underline underline-offset-4">
                {other.label}
              </Link>
            </p>
          ) : null}
        </div>
      </section>

      {filtered ? (
        <section aria-label={t.index.filterLabel} className="container-page pb-8">
          <TopicFilter
            targetId={GRID_ID}
            total={posts.length}
            topics={topics.map((x) => ({ id: x.id, label: categoryName(lang, x.id), count: x.count }))}
            copy={{
              groupLabel: t.index.filterLabel,
              all: t.index.all,
              statusOne: t.index.status.one,
              statusMany: t.index.status.many,
              empty: t.index.empty,
              showAll: t.index.showAll,
            }}
          />
        </section>
      ) : null}

      <div id={GRID_ID}>
        {featured ? (
          <section aria-label={t.index.featured} className="container-page pb-8">
            <FeaturedCard post={featured} />
          </section>
        ) : null}
        {showSeries ? <SeriesBand lang={lang} posts={series} /> : null}
        <section aria-label={t.index.gridLabel} className="container-page pb-8">
          <ul className="grid gap-x-7 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
            {rest.map((p, i) => (
              <PostCard key={p.path} post={p} index={i} filterable />
            ))}
          </ul>
        </section>
      </div>

      <CtaBand title={t.index.ctaTitle} text={t.index.ctaText} href={t.article.quoteHref} cta={t.article.cta.cta} orCall={t.article.cta.orCall} />
    </>
  );
}
