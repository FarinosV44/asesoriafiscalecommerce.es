import { site } from "@/content/site";
import { toolsIndexable } from "@/lib/agent/catalog";
import { mcpServerCard } from "@/lib/agent/mcp";

export function GET() {
  return Response.json(mcpServerCard(site.url, toolsIndexable()));
}
