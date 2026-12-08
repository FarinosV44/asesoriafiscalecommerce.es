import { JsonLd } from "@/components/seo/json-ld";
import { Breadcrumbs, Eyebrow, FaqList } from "@/components/sections/blocks";
import { INSTANT_QUOTE_COPY, type QuoteLang } from "@/content/instant-quote";
import { faqLd } from "@/lib/seo";
import { InstantQuote } from "./instant-quote";

/** Cuerpo común de las dos páginas (español e inglés): migas, introducción, la herramienta y las preguntas frecuentes. */
export function InstantQuotePage({ lang }: { lang: QuoteLang }) {
  const c = INSTANT_QUOTE_COPY[lang];
  const pageHref = lang === "es" ? "/presupuesto/instantaneo/" : "/en/quote/instant/";
  return (
    <>
      <JsonLd data={faqLd(c.faq.items)} />
      <section className="container-page pt-8 pb-10 lg:pt-12 print:hidden">
        <Breadcrumbs
          label={c.nav.breadcrumbLabel}
          items={[
            { name: c.nav.home, path: c.nav.homePath },
            { name: c.nav.section, path: c.nav.sectionPath },
            { name: c.nav.page, path: pageHref },
          ]}
        />
        <div className="mt-8 max-w-3xl">
          <Eyebrow>{c.hero.eyebrow}</Eyebrow>
          <h1 className="text-display-lg font-bold text-balance">{c.hero.h1}</h1>
          <p className="text-ink-700 mt-6 text-lg leading-relaxed">{c.hero.intro}</p>
        </div>
      </section>
      <section className="container-page pb-14">
        <InstantQuote lang={lang} />
      </section>
      <section className="container-page pb-20 print:hidden">
        <h2 className="text-display-md font-bold">{c.faq.heading}</h2>
        <div className="mt-6 max-w-3xl">
          <FaqList faqs={c.faq.items} />
        </div>
      </section>
    </>
  );
}
