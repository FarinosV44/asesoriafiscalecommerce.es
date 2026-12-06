import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { AppIcon, type AppIconName } from "./icons";

export type PillTone = "ok" | "warn" | "stop" | "info" | "neutral";

const TONE: Record<PillTone, { cls: string; icon: AppIconName | null }> = {
  ok: { cls: "bg-success-50 text-success-700 border-success-700/25", icon: "check" },
  warn: { cls: "bg-warning-50 text-warning-700 border-warning-700/30", icon: "clock" },
  stop: { cls: "bg-danger-50 text-danger-700 border-danger-700/30", icon: "alert" },
  info: { cls: "bg-cream-200 text-ink-700 border-sand-300", icon: "info" },
  neutral: { cls: "bg-cream-200 text-ink-700 border-sand-300", icon: null },
};

/** Estado como glifo más texto (nunca solo color). Se usa en tablas, tarjetas y fichas. */
export function Pill({ tone = "neutral", children, className, testId }: { tone?: PillTone; children: ReactNode; className?: string; testId?: string }) {
  const t = TONE[tone];
  return (
    <span data-testid={testId} className={cn("inline-flex max-w-full items-center gap-1 rounded-pill border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", t.cls, className)}>
      {t.icon && <AppIcon name={t.icon} className="size-3" strokeWidth={2.4} />}
      {children}
    </span>
  );
}
