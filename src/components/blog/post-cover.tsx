import type { ArticleCategory } from "@/content/schema";
import { cn } from "@/lib/cn";
import { COVER_GRID, COVER_H, COVER_W, coverMotifs } from "./cover-art";

/** Cuadrícula fina como fondo CSS (no pesa en el HTML): 48 px de un lienzo de 1200 × 630, al 7 % de crema. */
const gridStyle = {
  backgroundImage: "linear-gradient(to right, rgb(255 251 245 / 0.07) 1px, transparent 1px), linear-gradient(to bottom, rgb(255 251 245 / 0.07) 1px, transparent 1px)",
  backgroundSize: `${(COVER_GRID / COVER_W) * 100}% ${(COVER_GRID / COVER_H) * 100}%`,
} as const;

/**
 * Portada generada de un artículo (1200 × 630, decorativa): fondo tinta, cuadrícula fina y el motivo de ruta de su categoría en un
 * SVG en línea. Sin texto, para que el título no se repita y no haya imágenes que cargar. La imagen con título para redes es la OG.
 * `align="right"` ancla el recorte a la derecha (los motivos viven en la mitad derecha): para marcos más altos que 1200 × 630.
 */
export function PostCover({ category, className, align = "center" }: { category: ArticleCategory; className?: string; align?: "center" | "right" }) {
  const m = coverMotifs[category];
  return (
    <div aria-hidden="true" className={cn("bg-ink-900 relative aspect-[1200/630] w-full overflow-hidden", className)} style={gridStyle}>
      <svg viewBox={`0 0 ${COVER_W} ${COVER_H}`} preserveAspectRatio={align === "right" ? "xMaxYMid slice" : "xMidYMid slice"} focusable="false" className="absolute inset-0 block size-full">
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
    </div>
  );
}
