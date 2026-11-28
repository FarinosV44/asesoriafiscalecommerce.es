import { site } from "@/content/site";
import { mcpServerCard } from "@/lib/agent/mcp";

export function GET() {
  return Response.json(mcpServerCard(site.url));
}
