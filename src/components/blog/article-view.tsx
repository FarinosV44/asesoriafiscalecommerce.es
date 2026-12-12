import Link from "next/link";
import { CtaBand, FaqList } from "@/components/sections/blocks";
import { JsonLd } from "@/components/seo/json-ld";
import { Icon, type IconName } from "@/components/ui/icon";
import { ButtonLink } from "@/components/ui/button";
import type { EnView } from "@/components/content/content-page";
import { categoryName, categoryOf, isReviewed, KEEP_READING, modifiedOf, relatedPosts, type BlogPost } from "@/content/blog";
import { enRelatedByPath, enTools } from "@/content/intl/en-view";
import { pageByPath } from "@/content/registry";
import { kindLabel, type ContentPage } from "@/content/schema";
import { site } from "@/content/site";
import { getTool } from "@/content/tools";
import { sisterLive } from "@/lib/sister";
import { SisterReferral } from "@/components/content/sister-referral";
import { breadcrumbLd, faqLd } from "@/lib/seo";
import { cn } from "@/lib/cn";
import { CopyLink, ReadingProgress, StickyCta, TocDesktop, type TocItem } from "./article-client";
import { blogCopy, formatBlogDate, type BlogCopy } from "./copy";
import { sectionIds } from "./ids";
import { CategoryChip, PostCard } from "./post-card";
import { ReviewBox } from "./review-box";

const ARTICLE_ID = "article-body";
const END_ID = "article-end";

/** Cuadrícula fina del héroe: 6 % de crema sobre tinta, a 48 px como las portadas. */
const heroGrid = {
  backgroundImage: "linear-gradient(to right, rgb(255 251 245 / 0.06) 1px, transparent 1px), linear-gradient(to bottom, rgb(255 251 245 / 0.06) 1px, transparent 1px)",
  backgroundSize: "48px 48px",
} as const;

/** Anillo de foco crema: el global (tinta) no se ve sobre la banda oscura. */
const onInk = "focus-visible:outline-cream-50";

const calloutStyle: Record<"note" | "deadline" | "rule", { box: string; title: string; icon: IconName; iconClass: string }> = {
  note: { box: "bg-cream-100 border-coral-500 border-l-4 rounded-r-xl", title: "text-ink-900", icon: "info", iconClass: "text-coral-600" },
  deadline: { box: "bg-warning-50 border-warning-700 border-l-4 rounded-r-xl", title: "text-warning-700", icon: "calendar", iconClass: "text-warning-700" },
  rule: { box: "bg-cream-200 border-sand-300 border rounded-xl", title: "text-ink-900", icon: "scale", iconClass: "text-ink-900" },
};

function Callout({ c, label }: { c: NonNullable<ContentPage["sections"][number]["callout"]>; label: string }) {
  const s = calloutStyle[c.tone];
  return (
    <div role="note" className={cn("mt-6 p-5", s.box)}>
      <p className={cn("font-display flex items-center gap-2 font-semibold", s.title)}>
        <Icon name={s.icon} className={cn("size-5 shrink-0", s.iconClass)} />
        <span className="sr-only">{label}: </span>
        {c.title}
      </p>
      <p className="text-ink-900 mt-2 leading-relaxed">{c.text}</p>
    </div>
  );
}

function DataTable({ table, hint }: { table: NonNullable<ContentPage["sections"][number]["table"]>; hint: string }) {
  return (
    <div className="mt-6">
      <div role="region" tabIndex={0} aria-label={table.caption} className="border-sand-300 bg-cream-50 overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[34rem] border-collapse text-left text-[0.95rem]">
          <caption className="text-ink-500 px-4 pt-3 text-left text-sm">{table.caption}</caption>
          <thead>
            <tr className="bg-cream-200">
              {table.head.map((h, i) => (
                <th key={h} scope="col" className={cn("font-display px-4 py-3 font-semibold", i === 0 && "bg-cream-200 sticky left-0 z-[1]")}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, ri) => (
              <tr key={ri} className="border-sand-300 odd:bg-cream-50 even:bg-cream-100 border-t">
                {r.map((c, i) =>
                  i === 0 ? (
                    <th key={i} scope="row" className="sticky left-0 z-[1] bg-inherit px-4 py-3 align-top font-semibold">
                      {c}
                    </th>
                  ) : (
                    <td key={i} className="text-ink-700 px-4 py-3 align-top">
                      {c}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-ink-500 mt-2 text-xs sm:hidden">{hint}</p>
    </div>
  );
}

/** Tarjeta de contacto con la nota de quién presta el servicio (LEGAL-MATRIX). Una por colocación: cada una con su propio `id`. */
function ContactCard({ t, id, provider, providerText, className }: { t: BlogCopy["article"]; id: string; provider: ContentPage["provider"]; providerText?: string; className?: string }) {
  return (
    <section aria-labelledby={id} className={cn("bg-cream-100 rounded-[var(--radius-card)] p-6", className)}>
      <h2 id={id} className="font-display font-semibold">
        {t.contactTitle}
      </h2>
      <p className="text-ink-700 mt-2 text-[0.95rem] leading-relaxed">{t.contactText}</p>
      <p className="text-ink-900 mt-4 text-sm font-semibold">{t.providerTitle}</p>
      <p className="text-ink-700 mt-1 text-sm leading-relaxed">{providerText ?? t.providerNote[provider]}</p>
      {provider !== "colaborador" ? (
        <a href={site.legalBackingUrl} rel="noopener" className="mt-3 flex items-center gap-3" data-cta="despacho">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={site.legalBackingLogo.src} width={site.legalBackingLogo.width} height={site.legalBackingLogo.height} alt={t.firmLogoAlt} loading="lazy" decoding="async" className="h-5 w-auto" />
          <span className="text-coral-700 text-sm font-semibold underline underline-offset-4">{t.firmLink}</span>
        </a>
      ) : null}
      <div className="mt-4 grid gap-3">
        <ButtonLink href={t.quoteHref} icon="arrowRight" className="w-full" data-cta="article">
          {t.quote}
        </ButtonLink>
        <a href={site.phoneHref} className="text-ink-900 inline-flex min-h-11 items-center gap-2 font-semibold">
          <Icon name="phone" className="text-coral-600 size-4.5" />
          {site.phone}
        </a>
      </div>
    </section>
  );
}

function ToolsCard({ title, items }: { title: string; items: { href: string; name: string }[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="tools-card-h" className="bg-ink-900 text-cream-50 rounded-[var(--radius-card)] p-6">
      <h2 id="tools-card-h" className="font-display font-semibold">
        {title}
      </h2>
      <ul className="mt-3 grid gap-1">
        {items.map((x) => (
          <li key={x.href}>
            <Link href={x.href} className={cn("text-cream-50 flex min-h-11 items-start gap-2.5 py-2 leading-snug font-medium underline-offset-4 hover:underline", onInk)}>
              <Icon name="checklist" className="text-coral-500 mt-0.5 size-4.5 shrink-0" />
              {x.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ShareBox({ t, url, title }: { t: BlogCopy["article"]; url: string; title: string }) {
  const enc = encodeURIComponent;
  return (
    <section aria-labelledby="share-h" className="border-sand-300 rounded-[var(--radius-card)] border p-6">
      <h2 id="share-h" className="font-display font-semibold">
        {t.share}
      </h2>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <CopyLink url={url} label={t.copyLink} done={t.copied} />
        <a
          href={`https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-ink-900 hover:bg-cream-200 ring-sand-500 inline-flex min-h-11 items-center gap-2 rounded-pill px-4 text-[0.93rem] font-semibold ring-1 ring-inset"
        >
          {t.linkedin}
          <Icon name="external" className="size-3.5" />
          <span className="sr-only">{t.opensNewTab}</span>
        </a>
        <a
          href={`mailto:?subject=${enc(t.emailSubject)}&body=${enc(`${title}\n${url}`)}`}
          className="text-ink-900 hover:bg-cream-200 ring-sand-500 inline-flex min-h-11 items-center gap-2 rounded-pill px-4 text-[0.93rem] font-semibold ring-1 ring-inset"
        >
          <Icon name="mail" className="size-4" />
          {t.email}
        </a>
      </div>
    </section>
  );
}

/**
 * Plantilla de artículo del blog, igual para español e inglés (D-098). Sustituye a la plantilla de páginas de servicio, que ponía
 * el formulario de presupuesto en el héroe y relegaba el texto. Héroe oscuro sin formulario; columna de lectura de 46 rem; lo
 * esencial, llamadas, tablas, preguntas y fuentes; a la derecha (desde 1024 px) un lateral fijo con el índice, la ficha de
 * revisión, el contacto, las herramientas y compartir; en móvil, índice plegable, contacto tras la segunda sección y barra fija.
 */
export function ArticleView({ post }: { post: BlogPost }) {
  const { page, lang } = post;
  const t = blogCopy[lang];
  const a = t.article;
  const art = page.article!;
  const cat = categoryOf(post);
  const url = `${site.url}${post.path}`;
  const hubPath = lang === "es" ? "/blog/" : "/en/blog/";
  const crumbs = [
    { name: t.home, path: t.homeHref },
    { name: t.blog, path: hubPath },
    { name: page.navLabel, path: post.path },
  ];
  const ids = sectionIds(page.sections.map((s) => s.h2), ["faq", "sources", "takeaways"]);
  const toc: TocItem[] = [...page.sections.map((s, i) => ({ id: ids[i], label: s.h2 })), { id: "faq", label: a.faq }, { id: "sources", label: a.sources }];
  const tools = lang === "en" ? enTools(page) : page.tools.flatMap((s) => getTool(s) ?? []).map((x) => ({ href: `/herramientas/${x.slug}/`, name: x.name }));
  const approvedBy = isReviewed(page) ? page.review.reviewer!.split(",")[0].trim() : null;
  const modified = modifiedOf(page);
  // «Actualizado» solo si la revisión es posterior a la publicación (algún artículo se revisó antes de su fecha editorial).
  const updated = modified > art.publishedAt;
  // Páginas que el artículo enlaza a propósito (D-057): servicios, países, marketplaces, soluciones y otras guías.
  const relatedPages: EnView["related"] =
    lang === "es"
      ? page.related.flatMap((r) => {
          const rp = pageByPath(r);
          return rp ? [{ path: r, label: rp.navLabel, kind: kindLabel[rp.kind] }] : [];
        })
      : enRelatedByPath(page.related);
  const related = relatedPosts(post, KEEP_READING, relatedPages.map((r) => r.path));
  const otherLang = a.otherLanguageLang;
  // El contacto en línea va tras la segunda sección o, si hay menos, tras la última.
  const inlineContactAt = Math.min(1, page.sections.length - 1);

  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd(crumbs),
          faqLd(page.faqs),
          {
            "@context": "https://schema.org",
            "@type": "Article",
            headline: page.h1,
            description: page.metaDescription,
            datePublished: art.publishedAt,
            dateModified: modified,
            articleSection: categoryName(lang, cat),
            inLanguage: lang === "es" ? "es-ES" : "en",
            isAccessibleForFree: true,
            author: { "@id": `${site.url}/#org` },
            publisher: { "@id": `${site.url}/#org` },
            image: `${site.url}/og/blog/${lang}/${page.slug}.png`,
            mainEntityOfPage: url,
            ...(approvedBy ? { reviewedBy: { "@type": "Person", name: approvedBy } } : {}),
          },
        ]}
      />
      <ReadingProgress targetId={ARTICLE_ID} />

      <section className="bg-ink-900 text-cream-50 relative" style={heroGrid}>
        <div className="container-page relative pt-10 pb-12 lg:pt-14 lg:pb-16">
          <div aria-hidden="true" className="bg-coral-500 absolute top-0 h-1.5 w-24 rounded-b-full" />
          <nav aria-label={t.breadcrumb} className="text-cream-200 text-sm">
            <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
              {crumbs.map((c, i) => (
                <li key={c.path} className="inline-flex items-center gap-1.5">
                  {i > 0 ? <Icon name="chevronRight" className="size-3.5 shrink-0" /> : null}
                  {i === crumbs.length - 1 ? (
                    <span aria-current="page" className="text-cream-50 line-clamp-1">
                      {c.name}
                    </span>
                  ) : (
                    <Link href={c.path} className={cn("hover:text-cream-50 underline-offset-4 hover:underline", onInk)}>
                      {c.name}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </nav>
          <div className="mt-8 max-w-4xl">
            <CategoryChip tone="coral">{categoryName(lang, cat)}</CategoryChip>
            <h1 className="text-display-lg text-cream-50 mt-5 animate-[settle-in_600ms_var(--ease-out-soft)_both] font-bold">{page.h1}</h1>
            <p className="text-cream-200 mt-6 max-w-3xl text-lg leading-relaxed sm:text-xl">{page.intro}</p>
            <p className="text-cream-200 mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span>
                {a.published} <time dateTime={art.publishedAt}>{formatBlogDate(art.publishedAt, lang)}</time>
              </span>
              {updated ? (
                <span>
                  {a.updated} <time dateTime={modified}>{formatBlogDate(modified, lang)}</time>
                </span>
              ) : null}
              <span>{a.readMinutes(art.readingMinutes)}</span>
              {post.twin ? (
                <Link
                  href={post.twin.path}
                  hrefLang={otherLang}
                  lang={otherLang}
                  className={cn("text-cream-50 inline-flex min-h-11 items-center gap-1.5 font-semibold underline underline-offset-4", onInk)}
                >
                  <Icon name="globe" className="size-4" />
                  {a.otherLanguage}
                </Link>
              ) : null}
            </p>
          </div>
        </div>
      </section>

      <div className="container-page grid gap-x-12 gap-y-10 py-10 lg:grid-cols-12 lg:py-14">
        <div className="min-w-0 lg:col-span-8">
          <details className="border-sand-300 bg-cream-50 mb-8 rounded-xl border lg:hidden">
            <summary className="font-display flex min-h-12 cursor-pointer items-center justify-between gap-3 px-4 font-semibold">
              {a.toc}
              <Icon name="chevronDown" className="size-4 shrink-0" />
            </summary>
            <ol className="border-sand-300 grid gap-1 border-t px-4 py-3">
              {toc.map((i) => (
                <li key={i.id}>
                  <a href={`#${i.id}`} className="text-ink-700 hover:text-ink-900 block min-h-11 py-2.5 text-[0.95rem] leading-snug underline-offset-4 hover:underline">
                    {i.label}
                  </a>
                </li>
              ))}
            </ol>
          </details>

          <article id={ARTICLE_ID} className="max-w-[46rem]">
            {page.highlights.length ? (
              <section aria-labelledby="takeaways" className="border-sand-300 bg-cream-50 border-l-coral-500 rounded-r-[var(--radius-card)] border border-l-4 p-6">
                <h2 id="takeaways" className="font-display text-lg font-semibold">
                  {a.takeaways}
                </h2>
                <ul className="mt-4 grid gap-3">
                  {page.highlights.map((h) => (
                    <li key={h} className="text-ink-700 flex gap-3 leading-relaxed">
                      <Icon name="check" className="text-coral-600 mt-1 size-5 shrink-0" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {page.sections.map((s, i) => (
              <section key={ids[i]} aria-labelledby={ids[i]} className="mt-14 first:mt-0">
                {/* El enlace «#» va fuera del h2: así el encabezado se lee limpio y el enlace tiene nombre propio. */}
                <div className="group flex items-baseline gap-1">
                  <h2 id={ids[i]} className="font-display text-[clamp(1.5rem,1.2rem+1vw,2rem)] leading-tight font-bold">
                    {s.h2}
                  </h2>
                  <a
                    href={`#${ids[i]}`}
                    aria-label={a.sectionLink(s.h2)}
                    className="text-coral-600 inline-block shrink-0 px-2 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 motion-reduce:transition-none max-sm:opacity-100"
                  >
                    <span aria-hidden="true">#</span>
                  </a>
                </div>
                {s.body.map((p, pi) => (
                  <p key={pi} className="text-ink-700 mt-4 text-[1.0625rem] leading-[1.7]">
                    {p}
                  </p>
                ))}
                {s.callout ? <Callout c={s.callout} label={a.callout[s.callout.tone]} /> : null}
                {s.table ? <DataTable table={s.table} hint={a.tableScroll} /> : null}
                {s.bullets ? (
                  <ul className="mt-5 grid gap-2.5">
                    {s.bullets.map((b) => (
                      <li key={b} className="text-ink-700 flex gap-3 text-[1.0625rem] leading-[1.7]">
                        <span aria-hidden="true" className="bg-coral-500 mt-[0.8rem] h-1.5 w-1.5 shrink-0 rounded-full" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {s.cta ? (
                  <div className="border-coral-500 bg-cream-100 mt-6 rounded-r-xl border-l-4 p-4 sm:p-5">
                    <p className="text-ink-900 leading-relaxed">{s.cta.text}</p>
                    <Link href={s.cta.href} className="text-coral-700 mt-2 inline-flex min-h-11 items-center gap-1.5 font-semibold underline underline-offset-4" data-cta="article">
                      {s.cta.label}
                      <Icon name="arrowRight" className="size-4 shrink-0" />
                    </Link>
                  </div>
                ) : null}
                {i === inlineContactAt ? <ContactCard t={a} id="contact-card-inline-h" provider={page.provider} providerText={page.providerText} className="mt-10 lg:hidden" /> : null}
              </section>
            ))}

            {page.referral && sisterLive ? (
              <SisterReferral place={page.referral.place} title={page.referral.title} text={page.referral.text} linkLabel={page.referral.linkLabel} className="mt-12" />
            ) : null}

            <section id="faq" aria-labelledby="faq-h" className="mt-14">
              <h2 id="faq-h" className="font-display text-[clamp(1.5rem,1.2rem+1vw,2rem)] leading-tight font-bold">
                {a.faq}
              </h2>
              <div className="mt-5">
                <FaqList faqs={page.faqs} />
              </div>
            </section>

            <section id="sources" aria-labelledby="sources-h" className="mt-14">
              <h2 id="sources-h" className="font-display text-[clamp(1.5rem,1.2rem+1vw,2rem)] leading-tight font-bold">
                {a.sources}
              </h2>
              <ul className="mt-5 grid gap-1">
                {page.sources.map((s) => (
                  <li key={s.url}>
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-ink-700 hover:text-coral-700 inline-flex min-h-11 items-start gap-1.5 py-2 text-[0.95rem] underline-offset-4 hover:underline">
                      {s.label}
                      <Icon name="external" className="mt-1 size-3.5 shrink-0" />
                      <span className="sr-only">{a.opensNewTab}</span>
                    </a>
                  </li>
                ))}
              </ul>
              <p className="text-ink-500 mt-3 text-sm">
                {a.sourcesUpdated} <time dateTime={page.review.updatedAt}>{formatBlogDate(page.review.updatedAt, lang)}</time>
              </p>
            </section>
          </article>
        </div>

        <aside className="lg:col-span-4">
          <div className="grid content-start gap-6 lg:sticky lg:top-28 lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto lg:pr-1">
            <TocDesktop items={toc} title={a.toc} />
            <ReviewBox lang={lang} review={page.review} twin={post.twin?.page} />
            <ContactCard t={a} id="contact-card-h" provider={page.provider} providerText={page.providerText} className="max-lg:hidden" />
            <ToolsCard title={a.toolsTitle} items={tools} />
            <ShareBox t={a} url={url} title={page.h1} />
          </div>
        </aside>
      </div>

      {relatedPages.length ? (
        <section aria-labelledby="related-pages-h" className="container-page pb-10">
          <h2 id="related-pages-h" className="font-display text-2xl font-bold">
            {a.relatedPages}
          </h2>
          <ul className={cn("mt-6 grid gap-4 sm:grid-cols-2", relatedPages.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3")} data-testid="related-pages">
            {relatedPages.map((r) => (
              <li key={r.path}>
                <Link href={r.path} className="group border-sand-300 bg-cream-50 hover:border-ink-900 flex h-full flex-col justify-between rounded-[var(--radius-card)] border p-6 transition-colors motion-reduce:transition-none">
                  <span className="text-ink-500 text-xs font-semibold tracking-[0.12em] uppercase">{r.kind}</span>
                  <span className="font-display mt-2 text-lg font-semibold">{r.label}</span>
                  <Icon name="arrowRight" className="text-coral-600 mt-4 size-5 transition-transform group-hover:translate-x-1 motion-reduce:transition-none" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {related.length ? (
        <section aria-labelledby="related-h" className="container-page pb-4">
          <h2 id="related-h" className="font-display text-2xl font-bold">
            {a.related}
          </h2>
          <ul className={cn("mt-6 grid gap-x-7 gap-y-9 sm:grid-cols-2", related.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
            {related.map((p, i) => (
              <PostCard key={p.path} post={p} heading="h3" index={i} />
            ))}
          </ul>
        </section>
      ) : null}

      <div id={END_ID}>
        <CtaBand title={a.cta.title} text={a.cta.text} href={a.quoteHref} cta={a.cta.cta} orCall={a.cta.orCall} />
      </div>
      <StickyCta href={a.quoteHref} label={a.stickyCta} endId={END_ID} articleId={ARTICLE_ID} />
    </>
  );
}
