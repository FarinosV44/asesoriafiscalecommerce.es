import { blogPosts, getBlogPost, type BlogLang } from "@/content/blog";
import { blogCoverResponse } from "@/lib/og/blog-cover";

/**
 * /og/blog/<es|en>/<slug>.png: imagen Open Graph generada de cada artículo (D-098), prerrenderizada con `generateStaticParams`.
 * La extensión .png evita que el proxy la trate como página con negociación de Markdown (no añade `Vary: Accept`).
 */
export const dynamicParams = false;

export function generateStaticParams() {
  return (["es", "en"] as const).flatMap((lang) => blogPosts(lang).map((p) => ({ lang, file: `${p.page.slug}.png` })));
}

export async function GET(_req: Request, { params }: { params: Promise<{ lang: string; file: string }> }) {
  const { lang, file } = await params;
  const slug = file.endsWith(".png") ? file.slice(0, -4) : "";
  const post = lang === "es" || lang === "en" ? getBlogPost(lang as BlogLang, slug) : undefined;
  if (!post) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex" } });
  return blogCoverResponse(post);
}
