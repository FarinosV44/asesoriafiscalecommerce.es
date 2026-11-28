import { llmsTxt } from "@/lib/agent/markdown";

/**
 * Índice para asistentes de IA (llmstxt.org). Antes listaba todas las páginas, también las que
 * llevan noindex por estar sin revisar; ahora sale del mismo catálogo que el sitemap.
 */
export function GET() {
  return new Response(llmsTxt(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
