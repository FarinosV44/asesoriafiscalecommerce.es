import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const TONE = { neutral: "text-ink-900", accent: "text-copper-600", success: "text-success-700", warning: "text-warning-700", danger: "text-danger-700" } as const;

export type StatTone = keyof typeof TONE;

/** Cifra clave con su etiqueta y una línea de contexto. Se usa dentro de una `<dl>` (StatGrid). */
export function StatCard({ label, value, hint, tone = "neutral", extra }: { label: string; value: ReactNode; hint?: ReactNode; tone?: StatTone; extra?: ReactNode }) {
  return (
    <div className="border-sand-300 bg-paper-50 shadow-soft min-w-0 rounded-card border p-4 sm:p-5">
      <dt className="text-ink-700 text-sm font-medium">{label}</dt>
      <dd className={cn("font-display wrap-anywhere mt-1 text-[1.75rem] leading-tight font-semibold tabular-nums", TONE[tone])}>{value}</dd>
      {hint && <dd className="text-ink-500 mt-1 text-sm">{hint}</dd>}
      {extra && <dd className="mt-2">{extra}</dd>}
    </div>
  );
}

export function StatGrid({ children, columns = 4, label }: { children: ReactNode; columns?: 2 | 3 | 4; label?: string }) {
  const cols = columns === 2 ? "sm:grid-cols-2" : columns === 3 ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2 xl:grid-cols-4";
  return (
    <dl aria-label={label} className={cn("grid gap-3", cols)}>
      {children}
    </dl>
  );
}
