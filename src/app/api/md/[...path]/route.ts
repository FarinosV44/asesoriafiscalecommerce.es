import { pageMarkdown } from "@/lib/agent/markdown";

/**
 * /api/md/<ruta>/: versión Markdown de una página publicada. `/api/md/index/` es la portada.
 * También se llega pidiendo cualquier URL con `Accept: text/markdown` (src/proxy.ts).
 */
export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const route = path.length === 1 && path[0] === "index" ? "/" : `/${path.join("/")}/`;
  const md = pageMarkdown(route);
  if (md === null) return new Response("No disponible\n", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex" } });
  return new Response(md, { headers: { "Content-Type": "text/markdown; charset=utf-8", "X-Robots-Tag": "noindex", "Cache-Control": "public, max-age=3600" } });
}
