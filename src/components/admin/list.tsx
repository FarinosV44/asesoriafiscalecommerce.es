import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { buttonSecondary } from "./ui";

/** Piezas comunes de los listados del panel (filtros por GET, paginación por clave, avisos de resultado). */

export const inputClass = "border-sand-500 min-h-10 w-full rounded-md border bg-white px-3 text-sm";

export function FilterField({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`grid gap-1 text-xs ${className ?? ""}`}>
      <span className="text-ink-700 font-medium">{label}</span>
      {children}
    </label>
  );
}

/** Paginación por clave (sin OFFSET): «Primera página» y «Siguiente», sin recuento total. */
export function Pager({ shown, isFirst, firstHref, nextHref }: { shown: number; isFirst: boolean; firstHref: string; nextHref: string | null }) {
  return (
    <nav aria-label="Paginación" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
      <p className="text-ink-500" aria-live="polite">{shown} {shown === 1 ? "fila" : "filas"} en esta página</p>
      <div className="flex gap-2">
        {!isFirst ? <Link href={firstHref} className={buttonSecondary}>Primera página</Link> : null}
        {nextHref ? <Link href={nextHref} className={buttonSecondary} rel="next">Siguiente</Link> : null}
      </div>
    </nav>
  );
}

/** Aviso tras una acción (el resultado viaja en `?r=` y solo se pinta si es uno de los conocidos). */
export function ResultNotice({ result, messages }: { result: string | undefined; messages: Record<string, { tone: "ok" | "error"; text: string }> }) {
  // Solo claves propias: «constructor» o «__proto__» en ?r= no deben resolver a nada del prototipo.
  const m = result && Object.hasOwn(messages, result) ? messages[result] : undefined;
  if (!m) return null;
  const error = m.tone === "error";
  return (
    <p role={error ? "alert" : "status"} className={cn("adm-notice mb-4 items-center text-sm", error ? "adm-notice-danger" : "adm-notice-success")}>
      <Icon name={error ? "alert" : "check"} className="size-4.5 shrink-0" />
      <span className="min-w-0">{m.text}</span>
    </p>
  );
}
