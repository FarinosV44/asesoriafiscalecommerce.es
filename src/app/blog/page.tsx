import Link from "next/link";
import { Breadcrumbs, CtaBand, Eyebrow } from "@/components/sections/blocks";
import { Icon } from "@/components/ui/icon";
import { articlesByDate, formatDate, pathOf } from "@/content/registry";
import { categoryLabel } from "@/content/schema";
import { meta } from "@/lib/seo";

export const metadata = meta({
  title: "Blog de fiscalidad y normativa para ecommerce | ECC",
  description:
    "Artículos sobre IVA, OSS, DAC7, envases y obligaciones legales para tiendas online y vendedores de Amazon, con fuentes oficiales y fecha de revisión.",
  path: "/blog/",
});

export default function BlogIndex() {
  const list = articlesByDate();
  return (
    <>
      <section className="container-page pt-8 pb-12 lg:pt-12">
        <Breadcrumbs items={[{ name: "Inicio", path: "/" }, { name: "Blog", path: "/blog/" }]} />
        <div className="mt-8 max-w-3xl">
          <Eyebrow>Blog</Eyebrow>
          <h1 className="text-display-lg font-bold">Fiscalidad y normativa para vender online</h1>
          <p className="text-ink-700 mt-5 text-lg leading-relaxed">
            Casos que vemos en el despacho, explicados con la norma concreta y la fecha en que lo revisamos.
          </p>
        </div>
      </section>
      <section aria-label="Artículos" className="container-page pb-8">
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => (
            <li key={p.slug}>
              <Link href={pathOf(p)} className="group border-sand-300 bg-cream-50 hover:border-ink-900 flex h-full flex-col rounded-[var(--radius-card)] border p-7 transition-colors">
                <span className="text-coral-700 text-xs font-semibold tracking-[0.12em] uppercase">{categoryLabel[p.article!.category]}</span>
                <span className="font-display mt-3 text-xl leading-snug font-semibold">{p.h1}</span>
                <span className="text-ink-700 mt-3 line-clamp-3 text-[0.95rem] leading-relaxed">{p.metaDescription}</span>
                <span className="text-ink-500 mt-5 text-sm">
                  <time dateTime={p.article!.publishedAt}>{formatDate(p.article!.publishedAt)}</time> · {p.article!.readingMinutes} min
                </span>
                <Icon name="arrowRight" className="text-coral-600 mt-4 size-5 transition-transform group-hover:translate-x-1" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <CtaBand title="¿Tu caso no encaja en ningún artículo?" text="Cuéntanoslo y te decimos qué obligaciones tienes y cuánto cuesta ponerte al día." />
    </>
  );
}
