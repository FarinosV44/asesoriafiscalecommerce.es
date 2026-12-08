import type { ArticleCategory } from "@/content/schema";

/**
 * Arte de las portadas del blog (D-098): sin fotos de personas, solo los tokens de marca. Un motivo de ruta (nodos unidos por una línea
 * de puntos, como el mapa de Europa de la portada) distinto por categoría. Lo comparten la portada en página (SVG, `PostCover`) y la
 * imagen Open Graph (next/og, `src/lib/og/blog-cover.tsx`), para que la tarjeta y la vista previa en redes digan lo mismo.
 */
export const COVER_W = 1200;
export const COVER_H = 630;
export const COVER_GRID = 48;

/** Valores de los tokens de src/app/globals.css (los usa la imagen OG, que no lee CSS). */
export const coverColors = { ink: "#1B1512", cream: "#FFFBF5", coral: "#F2462E", sand: "#E8DCCB" } as const;

type Motif = { nodes: [number, number][]; edges: [number, number][] };

/** Desplazamiento a la derecha de todos los motivos: deja libre hasta x = 752 para el título de la imagen OG (72 px de margen + 680). */
const DX = 50;

const motifs: Record<ArticleCategory, Motif> = {
  // Peldaños ascendentes: la cuota que sube.
  fiscalidad: {
    nodes: [[672, 470], [780, 400], [888, 432], [996, 322], [1104, 214], [996, 480]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [3, 5]],
  },
  // Un cubo visto en isométrico: el envase.
  "envases-producto": {
    nodes: [[900, 190], [1040, 270], [1040, 430], [900, 510], [760, 430], [760, 270], [900, 350]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [6, 0], [6, 2], [6, 4]],
  },
  // Un centro y sus canales de venta.
  marketplaces: {
    nodes: [[900, 330], [740, 200], [1060, 200], [1090, 360], [980, 500], [770, 480]],
    edges: [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5]],
  },
  // La balanza: la norma.
  juridico: {
    nodes: [[900, 170], [730, 270], [1070, 270], [730, 430], [1070, 430], [900, 500]],
    edges: [[0, 1], [0, 2], [1, 3], [2, 4], [0, 5]],
  },
};

/** Todos los motivos viven en la mitad derecha, para dejar sitio al título en la imagen OG. */
export const coverMotifs = Object.fromEntries(
  Object.entries(motifs).map(([category, m]) => [category, { nodes: m.nodes.map(([x, y]) => [x + DX, y] as [number, number]), edges: m.edges }]),
) as Record<ArticleCategory, Motif>;

/** Una sola ruta SVG con todas las líneas de la cuadrícula fina. */
export function gridPath(): string {
  const parts: string[] = [];
  for (let x = COVER_GRID; x < COVER_W; x += COVER_GRID) parts.push(`M${x} 0V${COVER_H}`);
  for (let y = COVER_GRID; y < COVER_H; y += COVER_GRID) parts.push(`M0 ${y}H${COVER_W}`);
  return parts.join("");
}
