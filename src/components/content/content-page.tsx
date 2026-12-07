import Link from "next/link";
import { QuickQuote } from "@/components/forms/quick-quote";
import { IntlQuote } from "@/components/intl/intl-quote";
import { ui } from "@/content/intl/ui";
import { feesByEsSlug, formatFee } from "@/content/fees";
import { type PriceItem, pricesByEsSlug } from "@/content/prices";
import { JsonLd } from "@/components/seo/json-ld";
import { SisterReferral } from "@/components/content/sister-referral";
import { sisterLive } from "@/lib/sister";
import { Breadcrumbs, CtaBand, Eyebrow, FaqList, SourceList } from "@/components/sections/blocks";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { formatDate, pageByPath, pages, pathOf } from "@/content/registry";
import { categoryLabel, kindBase, kindLabel, type ContentPage } from "@/content/schema";
import { site } from "@/content/site";
import { getTool } from "@/content/tools";
import { breadcrumbLd, faqLd } from "@/lib/seo";

const providerNote: Record<ContentPage["provider"], string> = {
  directo: "Lo presta directamente el equipo de Praetoria Abogados.",
  colaborador: "Lo coordinamos desde España con profesionales locales del país cuando su normativa lo exige. Te indicamos quién interviene antes de empezar.",
  mixto: "La parte española la presta Praetoria Abogados; los trámites en otros países, con profesionales locales que te identificamos en el presupuesto.",
};

/**
 * Datos ya resueltos de una página inglesa (D-083): migas, relacionadas y herramientas apuntan a rutas /en/… y solo a páginas que
 * existen. Sin esta vista, la página es la española de siempre.
 */
export type EnView = {
  crumbs: { name: string; path: string }[];
  related: { path: string; label: string; kind: string }[];
  tools: { href: string; name: string }[];
  /** Importes del bloque de honorarios (mismos datos que prices.ts) con la etiqueta ya en inglés. */
  prices: PriceItem[] | null;
  /** Necesidad del formulario internacional que precarga la página. */
  need: string;
};

const providerNoteEn: Record<ContentPage["provider"], string> = {
  directo: "Provided directly by the Praetoria Abogados team.",
  colaborador: "We coordinate it from Spain with local professionals in the country when its rules require it. We tell you who is involved before we start.",
  mixto: "The Spanish part is provided by Praetoria Abogados; procedures in other countries are handled with local professionals whom we name in the quote.",
};

export function ContentPageView({ page, path, en }: { page: ContentPage; path: string; en?: EnView }) {
  const isEn = Boolean(en);
  const u = ui[isEn ? "en" : "es"];
  const crumbs = en
    ? en.crumbs
    : [
        { name: "Inicio", path: "/" },
        { name: kindLabel[page.kind], path: `${kindBase[page.kind]}/` },
        { name: page.navLabel, path },
      ];
  const related = en ? [] : page.related.map((r) => ({ path: r, page: pageByPath(r) })).filter((r) => r.page);
  const tools = en ? [] : page.tools.map(getTool).filter(Boolean);
  // Enlazado interno (D-057): en artículos, otros de la misma categoría; en el resto, las guías que remiten a esta página.
  const taken = new Set([path, ...page.related]);
  const guides = en
    ? []
    : pages
    .filter((p) => p.kind === "articulo" && !taken.has(pathOf(p)))
    .filter((p) => (page.article ? p.article?.category === page.article.category : p.related.includes(path)))
    .sort((a, b) => (b.article?.publishedAt ?? "").localeCompare(a.article?.publishedAt ?? ""))
    .slice(0, 4);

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
            ...(isEn ? { inLanguage: "en" } : {}),
            name: page.h1,
            description: page.metaDescription,
            provider: { "@id": `${site.url}/#org` },
            areaServed: page.review.jurisdiction,
            url: `${site.url}${path}`,
          },
        ]}
      />
      <section className="relative overflow-x-clip">
        <div className="container-page grid gap-10 pt-8 pb-14 lg:grid-cols-12 lg:gap-12 lg:pt-12 lg:pb-20">
          <div className="lg:sticky lg:top-28 lg:col-span-7 lg:self-start">
            <Breadcrumbs items={crumbs} {...(isEn ? { label: "Breadcrumb" } : {})} />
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
              {isEn ? "Prefer to talk?" : "¿Prefieres hablar?"} {site.phone}
            </a>
          </div>
          <div className="lg:col-span-5">
            {en ? <IntlQuote locale="en" need={en.need} context="europe" /> : page.offer?.need ? <IntlQuote locale="es" need={page.offer.need} /> : <QuickQuote preset={page.quote} />}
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
                {s.table ? (
                  <div className="border-sand-300 mt-6 max-w-3xl overflow-x-auto rounded-xl border">
                    <table className="w-full min-w-[34rem] border-collapse text-left text-[0.95rem]">
                      <caption className="text-ink-500 px-4 pt-3 text-left text-sm">{s.table.caption}</caption>
                      <thead>
                        <tr className="border-sand-300 border-b">
                          {s.table.head.map((h) => (
                            <th key={h} scope="col" className="font-display px-4 py-3 font-semibold">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {s.table.rows.map((r) => (
                          <tr key={r.join("|")} className="border-sand-300 border-b last:border-b-0">
                            {r.map((c, i) =>
                              i === 0 ? (
                                <th key={i} scope="row" className="px-4 py-3 align-top font-semibold">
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
                ) : null}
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
                {s.cta ? (
                  <div className="border-coral-500 bg-cream-100 mt-6 max-w-3xl rounded-r-xl border-l-4 p-4 sm:p-5">
                    <p className="text-ink-900 leading-relaxed">{s.cta.text}</p>
                    <Link href={s.cta.href} className="text-coral-700 mt-2 inline-flex items-center gap-1.5 font-semibold underline underline-offset-4" data-cta="article">
                      {s.cta.label}
                      <Icon name="arrowRight" className="size-4 shrink-0" />
                    </Link>
                  </div>
                ) : null}
              </div>
            ))}
            {page.referral && sisterLive ? (
              <SisterReferral place={page.referral.place} title={page.referral.title} text={page.referral.text} linkLabel={page.referral.linkLabel} className="mt-12 max-w-3xl" />
            ) : null}
          </article>
          <aside className="grid content-start gap-6 lg:col-span-4">
            <div className="bg-cream-100 rounded-[var(--radius-card)] p-6">
              <p className="font-display font-semibold">{isEn ? u.providerTitle : page.article ? "Si necesitas ayuda con esto" : "Quién presta el servicio"}</p>
              <p className="text-ink-700 mt-2 text-[0.95rem] leading-relaxed">{page.providerText ?? (isEn ? providerNoteEn : providerNote)[page.provider]}</p>
              {page.offer || isEn ? <p className="text-ink-900 mt-3 text-[0.95rem] font-semibold">{u.served}</p> : null}
            </div>
            {en && en.tools.length ? (
              <div className="bg-ink-900 text-cream-50 rounded-[var(--radius-card)] p-6">
                <p className="font-display font-semibold">Check it for free</p>
                <ul className="mt-3 grid gap-2">
                  {en.tools.map((t) => (
                    <li key={t.href}>
                      <Link href={t.href} className="text-cream-50 flex items-start gap-2.5 leading-snug font-medium underline-offset-4 hover:underline">
                        <Icon name="checklist" className="text-coral-500 mt-0.5 size-4.5 shrink-0" />
                        {t.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {tools.length ? (
              <div className="bg-ink-900 text-cream-50 rounded-[var(--radius-card)] p-6">
                <p className="font-display font-semibold">Compruébalo gratis</p>
                <ul className="mt-3 grid gap-2">
                  {tools.map((t) => (
                    <li key={t!.slug}>
                      <Link href={`/herramientas/${t!.slug}/`} className="text-cream-50 flex items-start gap-2.5 leading-snug font-medium underline-offset-4 hover:underline">
                        <Icon name="checklist" className="text-coral-500 mt-0.5 size-4.5 shrink-0" />
                        {t!.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <SourceList sources={page.sources} updatedAt={page.review.updatedAt} {...(isEn ? { title: u.sourcesTitle, updatedLabel: "Updated on", locale: "en-GB" } : {})} />
          </aside>
        </div>
      </section>

      {page.offer ? <OfferBlock offer={page.offer} slug={page.slug} /> : null}
      {en ? (
        en.prices ? <PriceBox items={en.prices} locale="en" /> : null
      ) : !page.offer && page.kind !== "articulo" && pricesByEsSlug[page.slug] ? (
        <PriceBox items={pricesByEsSlug[page.slug]!} />
      ) : null}

      <section className="container-page grid gap-10 py-16 lg:grid-cols-12 lg:py-20">
        <div className="lg:col-span-4">
          <Eyebrow>{isEn ? "FAQ" : "Preguntas frecuentes"}</Eyebrow>
          <h2 className="text-display-md font-bold">{isEn ? u.faqTitle : "Lo que suelen preguntarnos"}</h2>
        </div>
        <div className="lg:col-span-8">
          <FaqList faqs={page.faqs} />
        </div>
      </section>

      {en && en.related.length ? (
        <section className="container-page pb-4">
          <p className="font-display text-xl font-semibold">You may also be interested in</p>
          <ul className={`mt-5 grid gap-4 sm:grid-cols-2 ${en.related.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
            {en.related.map((r) => (
              <li key={r.path}>
                <Link href={r.path} className="group border-sand-300 bg-cream-50 hover:border-ink-900 flex h-full flex-col justify-between rounded-[var(--radius-card)] border p-6 transition-colors">
                  <span className="text-ink-500 text-xs font-semibold tracking-[0.12em] uppercase">{r.kind}</span>
                  <span className="font-display mt-2 text-lg font-semibold">{r.label}</span>
                  <Icon name="arrowRight" className="text-coral-600 mt-4 size-5 transition-transform group-hover:translate-x-1" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {related.length ? (
        <section className="container-page pb-4">
          <p className="font-display text-xl font-semibold">También te puede interesar</p>
          <ul className={`mt-5 grid gap-4 sm:grid-cols-2 ${related.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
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

      {guides.length ? (
        <section className="container-page pt-10 pb-4" aria-labelledby="guias">
          <p id="guias" className="font-display text-xl font-semibold">{page.article ? `Más guías de ${categoryLabel[page.article.category]}` : "Guías relacionadas"}</p>
          <ul className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2" data-testid="related-guides">
            {guides.map((g) => (
              <li key={g.slug}>
                <Link href={pathOf(g)} className="text-ink-900 hover:text-coral-700 underline-offset-4 hover:underline">{g.h1}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {en ? (
        <CtaBand title="Tell us your case and we will send you a fixed quote" text="No obligation and no sign-up. We reply during office hours; if it is urgent, call us." href="#quote" cta={u.quoteCta} orCall={u.orCall} />
      ) : (
        <CtaBand title="Cuéntanos tu caso y te enviamos un presupuesto cerrado" text="Sin compromiso y sin registro. Contestamos en horario laboral; si es urgente, llámanos." />
      )}
    </>
  );
}

const t = ui.es;

/** Honorarios orientativos de los servicios sin bloque de oferta (D-040). */
export function PriceBox({ items, locale = "es" }: { items: PriceItem[]; locale?: "es" | "en" }) {
  if (locale === "en") {
    return (
      <section className="bg-cream-50 border-sand-300 border-y" aria-labelledby="fees">
        <div className="container-page grid gap-8 py-14 lg:grid-cols-12 lg:py-16">
          <div className="lg:col-span-4">
            <Eyebrow>Fees</Eyebrow>
            <h2 id="fees" className="text-display-md font-bold">What it costs</h2>
            <p className="text-ink-700 mt-4 leading-relaxed">Indicative amounts, excluding VAT. Official fees, contributions to collective schemes and third-party costs are charged separately. Before we start we send you a fixed quote in writing.</p>
          </div>
          <ul className="divide-sand-300 border-sand-300 divide-y self-start border-y lg:col-span-8" data-testid="price-box">
            {items.map((it) => (
              <li key={it.label} className="flex flex-col gap-1 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                <span className="text-ink-900">{it.label}</span>
                <span className="text-coral-600 font-display shrink-0 font-semibold sm:text-right">{it.note ?? formatFee(it.fee, "en")}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  }
  return (
    <section className="bg-cream-50 border-sand-300 border-y" aria-labelledby="honorarios">
      <div className="container-page grid gap-8 py-14 lg:grid-cols-12 lg:py-16">
        <div className="lg:col-span-4">
          <Eyebrow>Honorarios</Eyebrow>
          <h2 id="honorarios" className="text-display-md font-bold">Cuánto cuesta</h2>
          <p className="text-ink-700 mt-4 leading-relaxed">Importes orientativos, sin IVA. Las tasas oficiales, las contribuciones a sistemas colectivos y los costes de terceros van aparte. Antes de empezar te enviamos un presupuesto cerrado por escrito.</p>
          <p className="mt-4"><Link href="/tarifas/" className="text-coral-700 font-semibold underline underline-offset-4">Ver todas las tarifas</Link></p>
        </div>
        <ul className="divide-sand-300 border-sand-300 divide-y self-start border-y lg:col-span-8" data-testid="price-box">
          {items.map((it) => (
            <li key={it.label} className="flex flex-col gap-1 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
              <span className="text-ink-900">{it.label}</span>
              <span className="text-coral-600 font-display shrink-0 font-semibold sm:text-right">{it.note ?? formatFee(it.fee, "es")}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Checks({ items }: { items: string[] }) {
  return (
    <ul className="mt-5 grid gap-3">
      {items.map((x) => (
        <li key={x} className="text-ink-700 flex gap-3 leading-relaxed">
          <Icon name="check" className="text-coral-600 mt-1 size-4.5 shrink-0" />
          <span>{x}</span>
        </li>
      ))}
    </ul>
  );
}

/** Bloque comercial de los servicios de representación (#61–#63). Sin precios: honorarios separados de costes externos. */
function OfferBlock({ offer, slug }: { offer: NonNullable<ContentPage["offer"]>; slug: string }) {
  const cols = { 2: "", 3: "lg:grid-cols-3", 4: "xl:grid-cols-4" }[offer.modalities.length] ?? "";
  return (
    <>
      <section className="container-page grid gap-12 py-16 lg:grid-cols-2 lg:py-20">
        <div>
          <h2 className="text-display-md font-bold">{t.forWhomTitle}</h2>
          <Checks items={offer.forWhom} />
        </div>
        <div>
          <h2 className="text-display-md font-bold">Cuándo puede ser obligatorio</h2>
          <Checks items={offer.whenMandatory} />
        </div>
      </section>

      <section className="bg-ink-900 text-cream-50 py-16 lg:py-20">
        <div className="container-page">
          <Eyebrow>Un único interlocutor en España</Eyebrow>
          <h2 className="text-display-md font-bold">{t.modalitiesTitle}</h2>
          <ul className={`mt-8 grid gap-5 md:grid-cols-2 ${cols}`}>
            {offer.modalities.map((m, i) => (
              <li key={m.name} className="border-cream-50/15 rounded-[var(--radius-card)] border p-6">
                <p className="font-display text-lg font-semibold">{m.name}</p>
                <p className="text-coral-500 font-display mt-1 font-semibold">{formatFee(feesByEsSlug[slug]?.[i], "es")}</p>
                <p className="text-cream-200 mt-2 leading-relaxed">{m.text}</p>
              </li>
            ))}
          </ul>
          <p className="text-cream-200/90 mt-8 max-w-3xl text-[0.95rem] leading-relaxed">{t.feesNote}</p>
          <div className="mt-8">
            <a href="#quote" className={buttonClasses({ size: "lg" })}>
              Solicitar presupuesto
              <Icon name="arrowRight" className="size-4.5" />
            </a>
          </div>
        </div>
      </section>

      <section className="container-page grid gap-12 py-16 lg:grid-cols-2 lg:py-20">
        <div>
          <h2 className="text-display-md font-bold">{t.outcomesTitle}</h2>
          <Checks items={offer.outcomes} />
          <p className="border-coral-500 text-ink-700 mt-6 border-l-2 pl-4 leading-relaxed">{t.acceptanceNote}</p>
        </div>
        <div>
          <h2 className="text-display-md font-bold">{t.documentsTitle}</h2>
          <Checks items={offer.documents} />
          <p className="text-ink-500 mt-4 text-sm">{t.documentsNote}</p>
        </div>
      </section>

      <section className="container-page pb-16 lg:pb-20">
        <h2 className="text-display-md font-bold">{t.processTitle}</h2>
        <ol className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {offer.process.map((s, i) => (
            <li key={s.title} className="border-sand-300 rounded-[var(--radius-card)] border p-6">
              <span className="text-coral-700 font-display text-sm font-semibold tabular-nums">0{i + 1}</span>
              <p className="font-display mt-2 text-lg font-semibold">{s.title}</p>
              <p className="text-ink-700 mt-2 leading-relaxed">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="container-page grid gap-8 pb-4 lg:grid-cols-2">
        <div className="border-sand-300 rounded-[var(--radius-card)] border p-8">
          <h2 className="font-display text-2xl font-semibold">{t.notThisTitle}</h2>
          <p className="text-ink-700 mt-4 leading-relaxed">{offer.notThis}</p>
        </div>
        <div className="bg-cream-100 rounded-[var(--radius-card)] p-8">
          <h2 className="font-display text-2xl font-semibold">Servicios que suelen ir juntos</h2>
          <ul className="mt-4 grid gap-2">
            {offer.complementary.map((c) => (
              <li key={c.href}>
                <Link href={c.href} className="text-ink-900 hover:text-coral-700 inline-flex items-center gap-2 font-medium underline-offset-4 hover:underline">
                  <Icon name="arrowRight" className="text-coral-600 size-4" />
                  {c.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
