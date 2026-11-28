import Link from "next/link";
import { QuickQuote } from "@/components/forms/quick-quote";
import { JsonLd } from "@/components/seo/json-ld";
import { Breadcrumbs, CtaBand, Eyebrow, FaqList, SourceList } from "@/components/sections/blocks";
import { Icon } from "@/components/ui/icon";
import { formatDate, pageByPath } from "@/content/registry";
import { categoryLabel, kindBase, kindLabel, type ContentPage } from "@/content/schema";
import { site } from "@/content/site";
import { getTool } from "@/content/tools";
import { breadcrumbLd, faqLd } from "@/lib/seo";

const providerNote: Record<ContentPage["provider"], string> = {
  directo: "Lo presta directamente el equipo de Praetoria Abogados.",
  colaborador: "Lo coordinamos desde España con profesionales locales del país cuando su normativa lo exige. Te indicamos quién interviene antes de empezar.",
  mixto: "La parte española la presta Praetoria Abogados; los trámites en otros países, con profesionales locales que te identificamos en el presupuesto.",
};

export function ContentPageView({ page, path }: { page: ContentPage; path: string }) {
  const crumbs = [
    { name: "Inicio", path: "/" },
    { name: kindLabel[page.kind], path: `${kindBase[page.kind]}/` },
    { name: page.navLabel, path },
  ];
  const related = page.related.map((r) => ({ path: r, page: pageByPath(r) })).filter((r) => r.page);
  const tools = page.tools.map(getTool).filter(Boolean);

  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd(crumbs),
          faqLd(page.faqs),
          page.article
            ? {
                "@context": "https://schema.org",
                "@type": "Article",
                headline: page.h1,
                description: page.metaDescription,
                datePublished: page.article.publishedAt,
                dateModified: page.review.updatedAt,
                articleSection: categoryLabel[page.article.category],
                publisher: { "@id": `${site.url}/#org` },
                mainEntityOfPage: `${site.url}${path}`,
                inLanguage: "es-ES",
              }
            : {
            "@context": "https://schema.org",
            "@type": "Service",
            name: page.h1,
            description: page.metaDescription,
            provider: { "@id": `${site.url}/#org` },
            areaServed: page.review.jurisdiction,
            url: `${site.url}${path}`,
          },
        ]}
      />
      <section className="relative overflow-hidden">
        <div className="container-page grid gap-10 pt-8 pb-14 lg:grid-cols-12 lg:gap-12 lg:pt-12 lg:pb-20">
          <div className="lg:col-span-7">
            <Breadcrumbs items={crumbs} />
            <div className="mt-8">
              <Eyebrow>{page.eyebrow}</Eyebrow>
            </div>
            <h1 className="text-display-lg animate-[settle-in_600ms_var(--ease-out-soft)_both] font-bold">{page.h1}</h1>
            {page.article ? (
              <p className="text-ink-500 mt-4 text-sm">
                <time dateTime={page.article.publishedAt}>Publicado el {formatDate(page.article.publishedAt)}</time> · {page.article.readingMinutes} min de lectura
              </p>
            ) : null}
            <p className="text-ink-700 mt-6 max-w-2xl text-lg leading-relaxed sm:text-xl">{page.intro}</p>
            <ul className="text-ink-700 mt-8 grid gap-3 sm:grid-cols-2">
              {page.highlights.map((h) => (
                <li key={h} className="flex gap-2.5">
                  <Icon name="check" className="text-coral-600 mt-0.5 size-5 shrink-0" />
                  {h}
                </li>
              ))}
            </ul>
            <a href={site.phoneHref} className="text-ink-900 mt-8 inline-flex items-center gap-2 font-semibold">
              <Icon name="phone" className="text-coral-600 size-4.5" />
              ¿Prefieres hablar? {site.phone}
            </a>
          </div>
          <div className="lg:col-span-5">
            <QuickQuote preset={page.quote} />
          </div>
        </div>
      </section>

      <section className="bg-cream-50 border-sand-300 border-y">
        <div className="container-page grid gap-12 py-16 lg:grid-cols-12 lg:py-20">
          <article className="lg:col-span-8">
            {page.sections.map((s) => (
              <div key={s.h2} className="mb-12 last:mb-0">
                <h2 className="text-display-md font-bold">{s.h2}</h2>
                {s.body.map((p) => (
                  <p key={p.slice(0, 40)} className="text-ink-700 mt-4 max-w-3xl text-[1.06rem] leading-relaxed">
                    {p}
                  </p>
                ))}
                {s.bullets ? (
                  <ul className="mt-5 grid max-w-3xl gap-2.5">
                    {s.bullets.map((b) => (
                      <li key={b} className="text-ink-700 flex gap-3">
                        <span aria-hidden="true" className="bg-coral-500 mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full" />
                        {b}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </article>
          <aside className="grid content-start gap-6 lg:col-span-4">
            <div className="bg-cream-100 rounded-[var(--radius-card)] p-6">
              <p className="font-display font-semibold">{page.article ? "Si necesitas ayuda con esto" : "Quién presta el servicio"}</p>
              <p className="text-ink-700 mt-2 text-[0.95rem] leading-relaxed">{providerNote[page.provider]}</p>
            </div>
            {tools.length ? (
              <div className="bg-ink-900 text-cream-50 rounded-[var(--radius-card)] p-6">
                <p className="font-display font-semibold">Compruébalo gratis</p>
                <ul className="mt-3 grid gap-2">
                  {tools.map((t) => (
                    <li key={t!.slug}>
                      <Link href={`/herramientas/${t!.slug}/`} className="text-cream-50 inline-flex items-center gap-2 font-medium underline-offset-4 hover:underline">
                        <Icon name="checklist" className="text-coral-500 size-4.5" />
                        {t!.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <SourceList sources={page.sources} updatedAt={page.review.updatedAt} />
          </aside>
        </div>
      </section>

      <section className="container-page grid gap-10 py-16 lg:grid-cols-12 lg:py-20">
        <div className="lg:col-span-4">
          <Eyebrow>Preguntas frecuentes</Eyebrow>
          <h2 className="text-display-md font-bold">Lo que suelen preguntarnos</h2>
        </div>
        <div className="lg:col-span-8">
          <FaqList faqs={page.faqs} />
        </div>
      </section>

      {related.length ? (
        <section className="container-page pb-4">
          <p className="font-display text-xl font-semibold">También te puede interesar</p>
          <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {related.map(({ path: p, page: rp }) => (
              <li key={p}>
                <Link href={p} className="group border-sand-300 bg-cream-50 hover:border-ink-900 flex h-full flex-col justify-between rounded-[var(--radius-card)] border p-6 transition-colors">
                  <span className="text-ink-500 text-xs font-semibold tracking-[0.12em] uppercase">{kindLabel[rp!.kind]}</span>
                  <span className="font-display mt-2 text-lg font-semibold">{rp!.navLabel}</span>
                  <Icon name="arrowRight" className="text-coral-600 mt-4 size-5 transition-transform group-hover:translate-x-1" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <CtaBand title="Cuéntanos tu caso y te enviamos un presupuesto cerrado" text="Sin compromiso y sin registro. Contestamos en horario laboral; si es urgente, llámanos." />
    </>
  );
}
