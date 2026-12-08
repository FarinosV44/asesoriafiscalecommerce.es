import Link from "next/link";
import { Eyebrow } from "@/components/sections/blocks";
import { Icon } from "@/components/ui/icon";
import { guidesForTopic, latestPosts } from "@/content/blog";
import { PostCard } from "./post-card";

/**
 * «Guides for this topic» en una página comercial inglesa (D-098): hasta tres guías que declaran servirla en `article.topics`.
 * Sin guías no pinta nada (ni título vacío), así que las páginas comerciales no cambian mientras no haya artículos.
 */
export function GuidesForTopic({ path, headingId = "guides-topic" }: { path: string; headingId?: string }) {
  const posts = guidesForTopic(path, 3);
  if (!posts.length) return null;
  return (
    <section aria-labelledby={headingId} className="container-page py-12 lg:py-16" data-testid="guides-for-topic">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 id={headingId} className="text-display-md font-bold">
          Guides for this topic
        </h2>
        <Link href="/en/blog/" className="text-coral-700 inline-flex min-h-11 items-center gap-1.5 font-semibold underline underline-offset-4">
          All guides
          <Icon name="arrowRight" className="size-4" />
        </Link>
      </div>
      <ul className="mt-8 grid gap-x-7 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
        {posts.map((p, i) => (
          <PostCard key={p.path} post={p} heading="h3" index={i} />
        ))}
      </ul>
    </section>
  );
}

/** «Latest guides» de la portada inglesa: las tres más recientes. Sin artículos no pinta nada. */
export function LatestGuides() {
  const posts = latestPosts("en", 3);
  if (!posts.length) return null;
  return (
    <section aria-labelledby="latest-guides" className="py-16 lg:py-20" data-testid="latest-guides">
      <div className="container-page">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-3xl">
            <Eyebrow>Guides</Eyebrow>
            <h2 id="latest-guides" className="text-display-lg font-bold">
              Latest guides
            </h2>
          </div>
          <Link href="/en/blog/" className="text-coral-700 inline-flex min-h-11 items-center gap-1.5 font-semibold underline underline-offset-4">
            All guides
            <Icon name="arrowRight" className="size-4" />
          </Link>
        </div>
        <ul className="mt-10 grid gap-x-7 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((p, i) => (
            <PostCard key={p.path} post={p} heading="h3" index={i} />
          ))}
        </ul>
      </div>
    </section>
  );
}
