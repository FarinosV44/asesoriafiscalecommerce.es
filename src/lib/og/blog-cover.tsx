import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";
import { COVER_GRID, COVER_H, COVER_W, coverColors, coverMotifs } from "@/components/blog/cover-art";
import { categoryName, categoryOf, type BlogPost } from "@/content/blog";

/**
 * Imagen Open Graph de un artículo (D-098), 1200 × 630 con next/og: el mismo fondo, cuadrícula y motivo de ruta que la portada
 * en página (`PostCover`), más la categoría, el título y el monograma aprobado sin tocar. Sin fotos de personas. Usa la fuente
 * que trae next/og: satori no lee las variables .woff2 de @fontsource, y una Outfit estática sería un recurso nuevo que
 * decide el propietario (docs/DESIGN.md, blog).
 */
export const COVER_SIZE = { width: COVER_W, height: COVER_H } as const;

let markUri: string | null = null;
/** Monograma ECC aprobado (public/brand/ecc-mark-negative.svg), sin texto: se incrusta como imagen. */
function mark(): string {
  markUri ??= `data:image/svg+xml;base64,${readFileSync(path.join(process.cwd(), "public", "brand", "ecc-mark-negative.svg")).toString("base64")}`;
  return markUri;
}

export const titleSize = (title: string): number => (title.length > 90 ? 48 : title.length > 60 ? 56 : 64);

export function blogCoverResponse(post: BlogPost): ImageResponse {
  const { ink, cream, coral } = coverColors;
  const m = coverMotifs[categoryOf(post)];
  const title = post.page.h1;
  const lines = [
    ...Array.from({ length: Math.floor(COVER_W / COVER_GRID) }, (_, i) => ({ left: (i + 1) * COVER_GRID, top: 0, w: 1, h: COVER_H })),
    ...Array.from({ length: Math.floor(COVER_H / COVER_GRID) }, (_, i) => ({ left: 0, top: (i + 1) * COVER_GRID, w: COVER_W, h: 1 })),
  ];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: ink, color: cream }}>
        {lines.map((l, i) => (
          <div key={i} style={{ position: "absolute", left: l.left, top: l.top, width: l.w, height: l.h, background: "rgba(255,251,245,0.07)" }} />
        ))}
        <svg width={COVER_W} height={COVER_H} viewBox={`0 0 ${COVER_W} ${COVER_H}`} style={{ position: "absolute", left: 0, top: 0 }}>
          {m.edges.map(([a, b]) => (
            <line key={`${a}-${b}`} x1={m.nodes[a][0]} y1={m.nodes[a][1]} x2={m.nodes[b][0]} y2={m.nodes[b][1]} stroke={coral} strokeWidth={4} strokeLinecap="round" strokeDasharray="1 14" />
          ))}
          {m.nodes.map(([x, y], i) => (
            <g key={i}>
              <circle cx={x} cy={y} r={20} fill={ink} stroke={coral} strokeWidth={4} />
              <circle cx={x} cy={y} r={7} fill={coral} />
            </g>
          ))}
        </svg>
        <div style={{ position: "absolute", left: 0, top: COVER_H - 10, width: COVER_W, height: 10, background: coral }} />
        <div style={{ position: "absolute", left: 0, top: 0, width: COVER_W, height: COVER_H - 10, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "60px 72px 52px" }}>
          <div style={{ display: "flex" }}>
            <div style={{ display: "flex", background: coral, color: ink, fontWeight: 700, fontSize: 26, letterSpacing: 2, padding: "10px 22px", borderRadius: 999 }}>
              {categoryName(post.lang, categoryOf(post)).toUpperCase()}
            </div>
          </div>
          <div style={{ display: "flex", fontWeight: 700, fontSize: titleSize(title), lineHeight: 1.1, letterSpacing: -1.5, maxWidth: 680 }}>{title}</div>
          <div style={{ display: "flex", alignItems: "center", fontSize: 24, color: "#F3E9DA" }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- imagen de next/og (satori), no un <img> de la página */}
            <img src={mark()} width={140} height={60} alt="" style={{ marginRight: 24 }} />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontWeight: 700, color: cream }}>European Commerce Compliance</div>
              <div style={{ display: "flex" }}>asesoriafiscalecommerce.es</div>
            </div>
          </div>
        </div>
      </div>
    ),
    { ...COVER_SIZE, headers: { "cache-control": "public, max-age=86400, s-maxage=86400" } },
  );
}
