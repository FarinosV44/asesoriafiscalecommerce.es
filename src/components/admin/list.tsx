import Link from "next/link";
import type { ReactNode } from "react";
import { buttonSecondary } from "./ui";

/** Piezas comunes de los listados del panel (filtros por GET, paginación por clave, avisos de resultado). */

export const inputClass = "border-sand-500 min-h-9 w-full border bg-white px-2 text-sm";

export function FilterField({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`grid gap-1 text-xs ${className ?? ""}`}>
      <span className="text-ink-500">{label}</span>
      {children}
    </label>
  );
}

/** Paginación por clave (sin OFFSET): «Primera página» y «Siguiente», sin recuento total. */
export function Pager({ shown, isFirst, firstHref, nextHref }: { shown: number; isFirst: boolean; firstHref: string; nextHref: string | null }) {
  return (
    <nav aria-label="Paginación" className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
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
  return (
    <p role={m.tone === "error" ? "alert" : "status"} className={`mb-4 border p-3 text-sm ${m.tone === "error" ? "border-danger-700 bg-[#f5e1df]" : "border-sand-300 bg-white"}`}>
      {m.text}
    </p>
  );
}
