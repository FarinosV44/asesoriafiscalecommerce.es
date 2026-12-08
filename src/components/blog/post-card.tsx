import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { categoryName, categoryOf, excerptOf, isReviewed, type BlogPost } from "@/content/blog";
import { cn } from "@/lib/cn";
import { blogCopy, formatBlogDate } from "./copy";
import { PostCover } from "./post-cover";

type Heading = "h2" | "h3";

/** Chip de categoría: texto tinta sobre crema-200 con filete (contraste de sobra), nunca solo color. */
export function CategoryChip({ children, tone = "light" }: { children: React.ReactNode; tone?: "light" | "coral" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-pill px-3 py-1 text-xs font-semibold tracking-[0.08em] uppercase",
        tone === "coral" ? "bg-coral-500 text-ink-900" : "bg-cream-200 text-ink-900 ring-sand-300 ring-1 ring-inset",
      )}
    >
      {children}
    </span>
  );
}

/** «Revisado por un abogado»: solo se pinta con revisión aprobada y revisor con nombre. Sin revisión no hay marca: el artículo explica su estado. */
export function ReviewedPill({ label }: { label: string }) {
  return (
    <span className="bg-success-50 text-success-700 inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 text-xs font-semibold">
      <Icon name="shield" className="size-3.5 shrink-0" />
      {label}
    </span>
  );
}

/**
 * Tarjeta de artículo: portada generada, categoría, fecha, tiempo de lectura, título (único enlace, con el área completa clicable),
 * extracto y pie. Todas las tarjetas de una fila miden lo mismo (`h-full` y pie con `mt-auto`).
 */
export function PostCard({ post, heading = "h2", index = 0, filterable = false }: { post: BlogPost; heading?: Heading; index?: number; filterable?: boolean }) {
  const lang = post.lang;
  const t = blogCopy[lang];
  const a = post.page.article!;
  const H = heading;
  const approved = isReviewed(post.page);
  return (
    <li
      {...(filterable ? { "data-topic": categoryOf(post) } : {})}
      className="animate-[rise-in_520ms_var(--ease-out-soft)_both]"
      style={{ animationDelay: `${Math.min(index, 8) * 70}ms` }}
    >
      <article className="group border-sand-300 bg-cream-50 has-[a:focus-visible]:outline-ink-900 hover:border-ink-900 relative flex h-full flex-col overflow-hidden rounded-[var(--radius-card)] border transition-colors has-[a:focus-visible]:outline-3 has-[a:focus-visible]:outline-offset-2">
        <PostCover category={categoryOf(post)} className="transition-transform duration-500 group-hover:scale-[1.02] motion-reduce:transition-none" />
        <div className="flex flex-1 flex-col p-6">
          <p className="text-ink-500 flex flex-col items-start gap-2 text-sm">
            <CategoryChip>{categoryName(lang, categoryOf(post))}</CategoryChip>
            <span>
              <time dateTime={a.publishedAt}>{formatBlogDate(a.publishedAt, lang)}</time>
              <span aria-hidden="true"> · </span>
              <span className="sr-only">, </span>
              {t.card.readMinutes(a.readingMinutes)}
            </span>
          </p>
          <H className="font-display mt-4 text-xl leading-snug font-semibold">
            <Link href={post.path} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
              {post.page.h1}
            </Link>
          </H>
          <p className="text-ink-700 mt-3 line-clamp-3 text-[0.95rem] leading-relaxed">{excerptOf(post.page)}</p>
          <div className="text-ink-500 mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-5 text-sm">
            <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span>{t.card.team}</span>
              {approved ? <ReviewedPill label={t.card.reviewed} /> : null}
            </span>
            <span aria-hidden="true" className="text-coral-600 inline-flex items-center gap-1.5 font-semibold">
              {t.card.read}
              <Icon name="arrowRight" className="size-4 transition-transform group-hover:translate-x-1 motion-reduce:transition-none" />
            </span>
          </div>
        </div>
      </article>
    </li>
  );
}

/** Tarjeta destacada del índice: portada a la izquierda (7/12) y texto a la derecha; apiladas en móvil. Va dentro del conjunto filtrable. */
export function FeaturedCard({ post }: { post: BlogPost }) {
  const lang = post.lang;
  const t = blogCopy[lang];
  const a = post.page.article!;
  const approved = isReviewed(post.page);
  return (
    <div data-topic={categoryOf(post)} className="animate-[rise-in_520ms_var(--ease-out-soft)_both]">
      <article className="group border-sand-300 bg-cream-50 has-[a:focus-visible]:outline-ink-900 hover:border-ink-900 relative grid overflow-hidden rounded-[var(--radius-card)] border transition-colors has-[a:focus-visible]:outline-3 has-[a:focus-visible]:outline-offset-2 md:grid-cols-12">
        <div className="md:col-span-7">
          <PostCover category={categoryOf(post)} align="right" className="h-full md:aspect-auto md:min-h-80" />
        </div>
        <div className="flex flex-col justify-center p-6 sm:p-8 md:col-span-5 lg:p-10">
          <p className="text-ink-500 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            <CategoryChip tone="coral">{t.index.featured}</CategoryChip>
            <CategoryChip>{categoryName(lang, categoryOf(post))}</CategoryChip>
          </p>
          <h2 className="text-display-md mt-5 font-bold">
            <Link href={post.path} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
              {post.page.h1}
            </Link>
          </h2>
          <p className="text-ink-700 mt-4 line-clamp-4 leading-relaxed">{excerptOf(post.page)}</p>
          <p className="text-ink-500 mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            <time dateTime={a.publishedAt}>{formatBlogDate(a.publishedAt, lang)}</time>
            <span aria-hidden="true">·</span>
            <span>{t.card.readMinutes(a.readingMinutes)}</span>
            {approved ? <ReviewedPill label={t.card.reviewed} /> : null}
          </p>
          <span aria-hidden="true" className="text-coral-600 mt-5 inline-flex items-center gap-1.5 font-semibold">
            {t.card.read}
            <Icon name="arrowRight" className="size-4 transition-transform group-hover:translate-x-1 motion-reduce:transition-none" />
          </span>
        </div>
      </article>
    </div>
  );
}
