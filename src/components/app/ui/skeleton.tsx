import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Marcador de carga: opacidad pulsante (se desactiva con «reducir movimiento»). Oculto a lectores de pantalla. */
export function SkeletonBlock({ className }: { className?: string }) {
  return <span aria-hidden className={cn("bg-paper-200 block animate-[app-pulse_1.6s_ease-in-out_infinite] rounded-md motion-reduce:animate-none", className)} />;
}

export function SkeletonCard({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <div aria-hidden className={cn("border-sand-300 bg-paper-50 rounded-card border p-5", className)}>
      {children}
    </div>
  );
}
