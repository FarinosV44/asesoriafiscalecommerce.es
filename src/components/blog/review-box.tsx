import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { isReviewed, type BlogLang } from "@/content/blog";
import type { ContentPage } from "@/content/schema";
import { cn } from "@/lib/cn";
import { blogCopy, formatBlogDate } from "./copy";

/**
 * Ficha honesta de revisión jurídica (D-098). Todo sale de `review` y nunca se inventa: «aprobado» solo si la ficha lo dice y
 * muestra a quien la firmó; «pendiente» lo dice con todas las letras; y una adaptación inglesa de un artículo español aprobado
 * recuerda que el original lo revisó alguien pero que la versión inglesa espera su propia revisión (D-083). El autor es la
 * organización (`review.author`), sin personas ni fotos inventadas.
 */
export function ReviewBox({ lang, review, twin, className }: { lang: BlogLang; review: ContentPage["review"]; twin?: ContentPage; className?: string }) {
  const t = blogCopy[lang];
  const r = t.review;
  // «Revisado» exige estado aprobado y revisor con nombre: sin uno de los dos no se afirma una revisión que no consta.
  const approved = review.status === "approved" && Boolean(review.reviewer);
  const twinApproved = !approved && twin ? isReviewed(twin) : false;
  return (
    <section aria-labelledby="review-box-h" className={cn("border-sand-300 bg-cream-50 rounded-[var(--radius-card)] border p-6", className)}>
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="bg-ink-900 text-cream-50 font-display flex size-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold tracking-wide italic">
          ECC
        </span>
        <div className="min-w-0">
          <h2 id="review-box-h" className="font-display font-semibold">
            {r.title}
          </h2>
          <p
            className={cn(
              "mt-2 inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 text-xs font-semibold",
              approved ? "bg-success-50 text-success-700" : "bg-warning-50 text-warning-700",
            )}
          >
            <Icon name={approved ? "shield" : "alert"} className="size-3.5 shrink-0" />
            {approved ? r.approved : r.pending}
          </p>
        </div>
      </div>
      <div className="text-ink-700 mt-4 grid gap-2 text-[0.93rem] leading-relaxed">
        {approved ? (
          <p>{r.approvedLine(review.reviewer!, formatBlogDate(review.updatedAt, lang))}</p>
        ) : (
          <p>{r.pendingText}</p>
        )}
        {twinApproved ? <p>{r.twinApproved(twin!.review.reviewer!, formatBlogDate(twin!.review.updatedAt, lang))}</p> : null}
        <p>{r.writtenBy(review.author)}</p>
        {!approved ? <p>{r.updatedOn(formatBlogDate(review.updatedAt, lang))}</p> : null}
        {review.nextReview ? <p>{r.nextReview(formatBlogDate(review.nextReview, lang))}</p> : null}
      </div>
      <p className="mt-4 text-sm">
        <Link href={t.article.aboutHref} className="text-coral-700 font-semibold underline underline-offset-4">
          {t.article.aboutLabel}
        </Link>
      </p>
    </section>
  );
}
