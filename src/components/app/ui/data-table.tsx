import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { EmptyState } from "./empty-state";
import { SkeletonBlock } from "./skeleton";

export interface Column<T> {
  key: string;
  header: string;
  /** Importes y cifras: alineadas a la derecha, cifras tabulares, sin partir. */
  align?: "right";
  cell: (row: T) => ReactNode;
  /** Primera columna de la tarjeta móvil (título). Si ninguna lo marca, la primera hace de título. */
  primary?: boolean;
  /** Oculta esta columna en la tarjeta móvil (p. ej. datos secundarios). */
  hideOnCard?: boolean;
  /** Clases extra de la celda (anchos máximos, etc.). */
  className?: string;
  /** Cabecera de fila (th scope="row"): lo que identifica el renglón. */
  rowHeader?: boolean;
}

/**
 * Tabla densa con cabecera fija, región desplazable y enfocable (teclado), y tarjetas apiladas en móvil: ninguna
 * columna obliga a desplazarse de lado en un teléfono. Estados vacío y de carga incluidos.
 * Server component: las funciones `cell` se ejecutan en el servidor.
 */
export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  empty,
  loading = false,
  footer,
  maxHeight = "max-h-[min(72vh,46rem)]",
  minWidth = "min-w-[40rem]",
  cardsBelow = "md",
  stackCardPairs = false,
  rowClassName,
}: {
  caption: string;
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  empty?: ReactNode;
  loading?: boolean;
  /** Fila de totales (se pinta como `<tfoot>`; en móvil, bajo las tarjetas). */
  footer?: { label: string; cells: Record<string, ReactNode> };
  maxHeight?: string;
  minWidth?: string;
  /** Punto de corte desde el que se ve la tabla (por debajo, tarjetas). */
  cardsBelow?: "md" | "lg" | "xl" | "2xl";
  /** En la tarjeta, las cifras (columnas a la derecha) van una por línea por debajo de 400 px, en vez de dos por fila (etiquetas largas que se parten). */
  stackCardPairs?: boolean;
  /** Clases extra por fila (resaltar el periodo elegido, una fila de totales…). */
  rowClassName?: (row: T) => string;
}) {
  const tableShow = cardsBelow === "2xl" ? "hidden 2xl:block" : cardsBelow === "xl" ? "hidden xl:block" : cardsBelow === "lg" ? "hidden lg:block" : "hidden md:block";
  const cardsShow = cardsBelow === "2xl" ? "2xl:hidden" : cardsBelow === "xl" ? "xl:hidden" : cardsBelow === "lg" ? "lg:hidden" : "md:hidden";
  if (loading) {
    return (
      <div aria-busy="true" className="border-sand-300 bg-cream-50 rounded-card space-y-2 border p-4">
        <p role="status" className="sr-only">
          Cargando…
        </p>
        {Array.from({ length: 5 }, (_, i) => (
          <SkeletonBlock key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }
  if (rows.length === 0) {
    return <div className="border-sand-300 bg-cream-50 rounded-card border">{empty ?? <EmptyState title="Sin resultados" />}</div>;
  }
  const title = columns.find((c) => c.primary) ?? columns[0];
  const rest = columns.filter((c) => c !== title && !c.hideOnCard);
  return (
    <div>
      <div role="region" aria-label={`${caption} (se puede desplazar)`} tabIndex={0} className={cn(tableShow, maxHeight, "border-sand-300 bg-cream-50 shadow-soft rounded-card overflow-auto border")}>
        <table className={cn("w-full border-separate border-spacing-0 text-left text-[0.95rem]", minWidth)}>
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={cn("border-sand-300 bg-cream-200 text-ink-700 sticky top-0 z-10 border-b px-4 py-3 text-xs font-semibold tracking-wide uppercase", c.align === "right" && "text-right")}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={rowKey(r)} className={cn("group hover:bg-cream-200/50", rowClassName?.(r))}>
                {columns.map((c) => {
                  const cls = cn("border-cream-200 px-4 py-3 group-last:border-b-0 border-b", /\balign-(?:top|middle|bottom|baseline)\b/.test(c.className ?? "") ? undefined : "align-top", c.align === "right" ? "text-right whitespace-nowrap tabular-nums" : "wrap-anywhere", c.className);
                  return c.rowHeader ? (
                    <th key={c.key} scope="row" className={cn(cls, "font-normal")}>
                      {c.cell(r)}
                    </th>
                  ) : (
                    <td key={c.key} className={cls}>
                      {c.cell(r)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          {footer && (
            <tfoot>
              <tr className="font-semibold">
                {columns.map((c, i) =>
                  i === 0 ? (
                    <th key={c.key} scope="row" className="border-sand-300 bg-cream-200 sticky bottom-0 border-t px-4 py-3 text-left">
                      {footer.label}
                    </th>
                  ) : (
                    <td key={c.key} className={cn("border-sand-300 bg-cream-200 sticky bottom-0 border-t px-4 py-3", c.align === "right" && "text-right whitespace-nowrap tabular-nums")}>
                      {footer.cells[c.key] ?? null}
                    </td>
                  ),
                )}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <ul className={cn(cardsShow, "space-y-3")} aria-label={caption}>
        {rows.map((r) => (
          <li key={rowKey(r)} className={cn("border-sand-300 bg-cream-50 shadow-soft rounded-card border p-4", rowClassName?.(r))}>
            <div className="wrap-anywhere font-semibold">{title.cell(r)}</div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 text-[0.95rem]">
              {rest.map((c) => {
                const content = c.cell(r);
                // Una celda sin contenido (p. ej. «Añadir» donde ya hay registro) no deja una etiqueta huérfana en la tarjeta móvil.
                if (content === null || content === undefined || content === false) return null;
                return (
                  <div key={c.key} className={cn("min-w-0", c.align === "right" ? (stackCardPairs ? "col-span-2 text-left min-[400px]:col-span-1" : "text-left") : "col-span-2")}>
                    <dt className="text-ink-500 text-xs font-medium tracking-wide uppercase">{c.header}</dt>
                    <dd className={cn("wrap-anywhere", c.align === "right" && "tabular-nums")}>{content}</dd>
                  </div>
                );
              })}
            </dl>
          </li>
        ))}
        {footer && (
          <li className="border-sand-300 bg-cream-200 rounded-card border p-4 font-semibold">
            <p>{footer.label}</p>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
              {columns
                .filter((c, i) => i > 0 && footer.cells[c.key] != null)
                .map((c) => (
                  <div key={c.key} className={cn(stackCardPairs && "col-span-2 min-[400px]:col-span-1")}>
                    <dt className="text-ink-500 text-xs font-medium tracking-wide uppercase">{c.header}</dt>
                    <dd className="tabular-nums">{footer.cells[c.key]}</dd>
                  </div>
                ))}
            </dl>
          </li>
        )}
      </ul>
    </div>
  );
}
