import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArticleView } from "@/components/blog/article-view";
import { ContentPageView } from "@/components/content/content-page";
import { getBlogPost, modifiedOf } from "@/content/blog";
import { Breadcrumbs, CtaBand, Eyebrow } from "@/components/sections/blocks";
import { Icon } from "@/components/ui/icon";
import { getPage, isIndexable, pagesOf, pathOf } from "@/content/registry";
import { kindBase, kindLabel, type PageKind } from "@/content/schema";
import { meta } from "@/lib/seo";
import { alternatesForEsPath } from "@/content/intl";

type Params = { params: Promise<{ slug: string }> };

export function contentRoute(kind: PageKind) {
  return {
    generateStaticParams: () => pagesOf(kind).map((p) => ({ slug: p.slug })),
    generateMetadata: async ({ params }: Params): Promise<Metadata> => {
      const p = getPage(kind, (await params).slug);
      if (!p) return {};
      // Artículos (D-098): imagen Open Graph propia y og:type article con sus fechas.
      const article = p.article ? { image: `/og/blog/es/${p.slug}.png`, article: { publishedTime: p.article.publishedAt, modifiedTime: modifiedOf(p) } } : {};
      return meta({ title: p.metaTitle, description: p.metaDescription, path: pathOf(p), index: isIndexable(p), languages: alternatesForEsPath(pathOf(p)), ...article });
    },
    Page: async function Page({ params }: Params) {
      const p = getPage(kind, (await params).slug);
      if (!p) notFound();
      // Los artículos usan su propia plantilla (D-098); el resto, la de páginas comerciales.
      if (kind === "articulo") {
        const post = getBlogPost("es", p.slug);
        if (!post) notFound();
        return <ArticleView post={post} />;
      }
      return <ContentPageView page={p} path={pathOf(p)} />;
    },
  };
}

const hubCopy: Record<Exclude<PageKind, "articulo">, { title: string; h1: string; intro: string; description: string }> = {
  servicio: {
    title: "Servicios fiscales, EPR y jurídicos para ecommerce | ECC",
    h1: "Servicios para vender online en España y Europa",
    intro: "Fiscalidad, envases y responsabilidad del productor, seguridad de productos y servicios jurídicos. Cada servicio con su alcance y quién lo presta.",
    description: "Catálogo de servicios para tiendas online y vendedores de marketplaces: IVA internacional, OSS, EPR, GPSR, representación fiscal y abogados ecommerce.",
  },
  pais: {
    title: "Obligaciones para vender online por países | ECC",
    h1: "Vender online en cada país europeo",
    intro: "IVA, envases y particularidades de cada mercado. Empezamos por los países donde más venden las empresas españolas.",
    description: "IVA, EPR y obligaciones para vender online en España, Alemania, Francia, Italia, Portugal, Reino Unido y Países Bajos.",
  },
  marketplace: {
    title: "Asesoría para vendedores de Amazon, Shopify y TikTok Shop",
    h1: "Asesoría según tu canal de venta",
    intro: "Cada canal cambia quién cobra el IVA, dónde está el stock y qué te pide la plataforma.",
    description: "Obligaciones fiscales y legales según el canal de venta: Amazon FBA, Pan-European FBA, Shopify y TikTok Shop.",
  },
  solucion: {
    title: "Problemas frecuentes de vendedores online y cómo resolverlos",
    h1: "Tengo un problema con mi tienda o mi cuenta",
    intro: "Cuentas suspendidas, fondos retenidos, requerimientos de Hacienda o registros que te pide Amazon. Lo que hay que hacer y en qué orden.",
    description: "Soluciones para incidencias de vendedores online: cuenta de Amazon suspendida, fondos retenidos, registro LUCID, inspecciones y adaptación legal.",
  },
};

export function hubRoute(kind: Exclude<PageKind, "articulo">) {
  const c = hubCopy[kind];
  const path = `${kindBase[kind]}/`;
  return {
    metadata: meta({ title: c.title, description: c.description, path, languages: alternatesForEsPath(path) }),
    Page: function Hub() {
      const list = pagesOf(kind);
      return (
        <>
          <section className="container-page pt-8 pb-12 lg:pt-12">
            <Breadcrumbs items={[{ name: "Inicio", path: "/" }, { name: kindLabel[kind], path }]} />
            <div className="mt-8 max-w-3xl">
              <Eyebrow>{kindLabel[kind]}</Eyebrow>
              <h1 className="text-display-lg font-bold">{c.h1}</h1>
              <p className="text-ink-700 mt-5 text-lg leading-relaxed">{c.intro}</p>
            </div>
          </section>
          <section className="container-page pb-8">
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((p) => (
                <li key={p.slug}>
                  <Link href={pathOf(p)} className="group border-sand-300 bg-cream-50 hover:border-ink-900 flex h-full flex-col rounded-[var(--radius-card)] border p-7 transition-colors">
                    <span className="text-coral-700 text-xs font-semibold tracking-[0.12em] uppercase">{p.eyebrow}</span>
                    <span className="font-display mt-3 text-xl leading-snug font-semibold">{p.navLabel}</span>
                    <span className="text-ink-700 mt-3 line-clamp-3 text-[0.95rem] leading-relaxed">{p.metaDescription}</span>
                    <Icon name="arrowRight" className="text-coral-600 mt-auto size-5 pt-0 transition-transform group-hover:translate-x-1" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <CtaBand title="¿No encuentras tu caso?" text="Cuéntanos qué vendes y dónde. Te decimos qué necesitas y cuánto cuesta." />
        </>
      );
    },
  };
}
