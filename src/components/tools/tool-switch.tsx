import { CalendarTool } from "@/components/tools/calendar-tool";
import { Dac7Tool, FiscalRepTool, LabellingTool, MarginTool } from "@/components/tools/quick-tools";
import { RoadmapTool } from "@/components/tools/roadmap-tool";
import { ViesTool } from "@/components/tools/vies-tool";
import { ToolRunner } from "@/components/tools/tool-runner";
import { VatTool } from "@/components/tools/vat-tool";
import type { IntentNeed } from "@/content/intl/tool-links";
import type { Tool } from "@/content/tools";

/**
 * Componente de interfaz de una herramienta según su `kind`. Un único conmutador para la página, el widget embebido y las páginas
 * en inglés. El idioma lo da el contexto (`tool-i18n.tsx`): sin proveedor es español; `ToolSwitchEn` lo pone en inglés. En inglés
 * solo hay herramientas con textos traducidos: DAC7, margen e IVA siguen siendo españolas.
 */
export function ToolSwitch({ tool, need, withPlan }: { tool: Tool; need?: IntentNeed; withPlan?: boolean }) {
  switch (tool.kind) {
    case "calendar":
      return <CalendarTool />;
    case "vat":
      return <VatTool />;
    case "dac7":
      return <Dac7Tool />;
    case "fiscal-rep":
      return <FiscalRepTool />;
    case "margin":
      return <MarginTool />;
    case "labelling":
      return <LabellingTool />;
    case "vies":
      return <ViesTool />;
    case "roadmap":
      return <RoadmapTool />;
    default:
      return <ToolRunner tool={tool} need={need} withPlan={withPlan} />;
  }
}
