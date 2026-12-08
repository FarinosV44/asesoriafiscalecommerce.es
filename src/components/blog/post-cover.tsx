import type { ArticleCategory } from "@/content/schema";
import { cn } from "@/lib/cn";
import { COVER_H, COVER_W, coverMotifs, gridPath } from "./cover-art";

const GRID = gridPath();

/**
 * Portada generada de un artículo (SVG en línea, 1200 × 630, decorativa): fondo tinta, cuadrícula fina y el motivo de ruta de su
 * categoría. Sin texto, para que el título no se repita y no haya imágenes que cargar. La imagen con título para redes es la OG.
 */
export function PostCover({ category, className }: { category: ArticleCategory; className?: string }) {
  const m = coverMotifs[category];
  return (
    <svg
      viewBox={`0 0 ${COVER_W} ${COVER_H}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      className={cn("bg-ink-900 block aspect-[1200/630] w-full", className)}
    >
      <path d={GRID} className="stroke-cream-50/[0.07]" strokeWidth={1} fill="none" />
      <g className="stroke-coral-500" strokeWidth={4} strokeLinecap="round" strokeDasharray="1 14" fill="none">
        {m.edges.map(([a, b]) => (
          <line key={`${a}-${b}`} x1={m.nodes[a][0]} y1={m.nodes[a][1]} x2={m.nodes[b][0]} y2={m.nodes[b][1]} />
        ))}
      </g>
      {m.nodes.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={20} className="fill-ink-900 stroke-coral-500" strokeWidth={4} />
          <circle cx={x} cy={y} r={7} className="fill-coral-500" />
        </g>
      ))}
      <rect x={0} y={COVER_H - 10} width={COVER_W} height={10} className="fill-coral-500" />
    </svg>
  );
}
