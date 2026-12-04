import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { AppIcon, type AppIconName } from "./icons";

/** Pantalla vacía estándar: icono, título claro, una frase de qué aparecerá aquí y una acción opcional. */
export function EmptyState({ icon = "inbox", title, children, action, className }: { icon?: AppIconName; title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center gap-1 px-5 py-10 text-center", className)}>
      <span aria-hidden className="bg-cream-200 text-ink-700 mb-3 grid size-12 place-items-center rounded-full">
        <AppIcon name={icon} className="size-6" />
      </span>
      <h3 className="text-lg font-semibold">{title}</h3>
      {children && <p className="text-ink-700 max-w-[46ch]">{children}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}
