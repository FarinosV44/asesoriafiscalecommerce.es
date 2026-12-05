import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { AppIcon, type AppIconName } from "./icons";

export type AlertTone = "info" | "warn" | "error" | "success";

const TONE: Record<AlertTone, { box: string; icon: AppIconName; iconTone: string; role: "status" | "alert" }> = {
  info: { box: "border-sand-300 bg-cream-200", icon: "info", iconTone: "text-ink-700", role: "status" },
  warn: { box: "border-warning-700/35 bg-warning-50", icon: "alert", iconTone: "text-warning-700", role: "status" },
  error: { box: "border-danger-700/35 bg-danger-50", icon: "alert", iconTone: "text-danger-700", role: "alert" },
  success: { box: "border-success-700/30 bg-success-50", icon: "check", iconTone: "text-success-700", role: "status" },
};

/** Aviso en una caja con icono: información, atención, error o confirmación. */
export function Alert({ tone = "info", title, children, className, live = true, testId }: { tone?: AlertTone; title?: string; children?: ReactNode; className?: string; live?: boolean; testId?: string }) {
  const t = TONE[tone];
  return (
    <div role={live ? t.role : undefined} data-testid={testId} className={cn("text-ink-900 flex gap-3 rounded-card border p-4", t.box, className)}>
      <AppIcon name={t.icon} className={cn("mt-0.5 size-5 shrink-0", t.iconTone)} />
      <div className="wrap-anywhere min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn("text-ink-700 text-[0.95rem]", title && "mt-0.5")}>{children}</div>}
      </div>
    </div>
  );
}
