import { llmsFullTxt } from "@/lib/agent/markdown";

/** Todo el contenido publicado en un único Markdown, para asistentes de IA. */
export function GET() {
  return new Response(llmsFullTxt(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
