import { productsCopy } from "@/content/platform/products-copy";
import type { ProductsSummary } from "@/lib/app/product-input";
import type { PlatformLang } from "@/lib/platform-lang";
import { StatCard } from "../ui/stat-card";

/** Cifras de arriba: productos, los que tienen todos los puntos marcados por la empresa y los que tienen algo por revisar. */
export function ProductsStats({ summary, lang }: { summary: ProductsSummary; lang: PlatformLang }) {
  const c = productsCopy(lang).stats;
  return (
    // Tres cifras: una fila desde `sm` (con StatGrid la tercera quedaba sola a 768 px).
    <dl aria-label={c.label} className="grid gap-3 sm:grid-cols-3" data-testid="products-stats">
      <StatCard label={c.total} value={summary.total} hint={c.totalHint(summary.outOfScope)} />
      <StatCard label={c.complete} value={summary.complete} hint={c.completeHint} tone={summary.complete > 0 ? "success" : "neutral"} />
      <StatCard label={c.pending} value={summary.pending} hint={c.pendingHint} tone={summary.pending > 0 ? "warning" : "neutral"} />
    </dl>
  );
}
