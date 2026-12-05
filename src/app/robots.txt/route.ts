import { connection } from "next/server";
import { isProduction, site } from "@/content/site";
import { robotsTxt } from "@/lib/robots";

/** robots.txt (src/lib/robots.ts). Fuera de producción, cerrado a todos. */
export async function GET() {
  await connection(); // se lee el entorno del servidor en cada petición, no el del momento de compilar
  return new Response(robotsTxt(isProduction, site.url), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
