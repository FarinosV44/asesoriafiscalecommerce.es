import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticleView } from "@/components/blog/article-view";
import { BlogIndex } from "@/components/blog/blog-index";
import { blogCopy } from "@/components/blog/copy";
import { blogPosts, getBlogPost, modifiedOf } from "@/content/blog";
import { enBlogHubAlternates, enBlogPosts, enPostAlternates, enPostPath, getEnPost, isEnBlogHubIndexable, isEnBlogLive, EN_BLOG_HUB } from "@/content/intl/en-blog";
import { isEnIndexable } from "@/content/intl/en-content";
import { ogLocale } from "@/content/intl/types";
import { meta } from "@/lib/seo";

type PostProps = { params: Promise<{ locale: string; slug: string }> };
type HubProps = { params: Promise<{ locale: string }> };

/**
 * Rutas del blog inglés (D-098): /en/blog/ y /en/blog/<slug>/. Solo existen en inglés; con `dynamicParams = false` en cada ruta,
 * /fr/blog/… da 404. Sin artículos ingleses no hay índice (404) ni artículos: ninguna página vacía ni «próximamente».
 */
export const enBlogRoute = {
  generateStaticParams: () => enBlogPosts().map((p) => ({ locale: "en", slug: p.slug })),
  generateMetadata: async ({ params }: PostProps): Promise<Metadata> => {
    const { locale, slug } = await params;
    const p = locale === "en" ? getEnPost(slug) : undefined;
    if (!p) return {};
    return meta({
      title: p.metaTitle,
      description: p.metaDescription,
      path: enPostPath(p),
      index: isEnIndexable(p),
      languages: enPostAlternates(p.slug),
      ogLocale: ogLocale.en,
      image: `/og/blog/en/${p.slug}.png`,
      article: { publishedTime: p.article!.publishedAt, modifiedTime: modifiedOf(p) },
    });
  },
  Page: async function Page({ params }: PostProps) {
    const { locale, slug } = await params;
    const post = locale === "en" ? getBlogPost("en", slug) : undefined;
    if (!post) notFound();
    return <ArticleView post={post} />;
  },
};

export const enBlogHubRoute = {
  generateStaticParams: () => [{ locale: "en" }],
  generateMetadata: async ({ params }: HubProps): Promise<Metadata> => {
    if ((await params).locale !== "en" || !isEnBlogLive()) return {};
    const t = blogCopy.en.index;
    return meta({ title: t.metaTitle, description: t.metaDescription, path: EN_BLOG_HUB, index: isEnBlogHubIndexable(), languages: enBlogHubAlternates(), ogLocale: ogLocale.en });
  },
  Page: async function Hub({ params }: HubProps) {
    if ((await params).locale !== "en" || !isEnBlogLive()) notFound();
    return <BlogIndex lang="en" posts={blogPosts("en")} />;
  },
};
