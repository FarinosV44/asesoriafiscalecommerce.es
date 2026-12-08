import { BlogIndex } from "@/components/blog/blog-index";
import { blogCopy } from "@/components/blog/copy";
import { blogPosts } from "@/content/blog";
import { alternatesForEsPath } from "@/content/intl";
import { isEnBlogNavVisible } from "@/content/intl/en-blog";
import { meta } from "@/lib/seo";

const t = blogCopy.es.index;

export const metadata = meta({
  title: t.metaTitle,
  description: t.metaDescription,
  path: "/blog/",
  // Con blog inglés, el par /blog/ ↔ /en/blog/ con x-default en inglés (D-066); sin él, el hreflang español de siempre.
  languages: alternatesForEsPath("/blog/"),
});

export default function BlogPage() {
  // El enlace al blog inglés solo existe con artículos ingleses (D-098): nunca un enlace a un índice que da 404.
  return <BlogIndex lang="es" posts={blogPosts("es")} showOtherLanguage={isEnBlogNavVisible()} />;
}
