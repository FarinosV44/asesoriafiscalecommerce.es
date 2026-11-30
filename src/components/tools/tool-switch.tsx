import { CalendarTool } from "@/components/tools/calendar-tool";
import { Dac7Tool, FiscalRepTool, LabellingTool, MarginTool } from "@/components/tools/quick-tools";
import { ToolRunner } from "@/components/tools/tool-runner";
import { VatTool } from "@/components/tools/vat-tool";
import type { ToolLocale } from "@/content/intl/tool-labels";
import type { IntentNeed } from "@/content/intl/tool-links";
import type { Tool } from "@/content/tools";

/**
 * Componente de interfaz de una herramienta según su `kind`. Un único conmutador para la página, el widget embebido y las páginas
 * en inglés. En inglés (`locale="en"`) solo hay herramientas con textos traducidos: DAC7, margen e IVA siguen siendo españolas.
 */
export function ToolSwitch({ tool, locale = "es", need, withPlan }: { tool: Tool; locale?: ToolLocale; need?: IntentNeed; withPlan?: boolean }) {
  switch (tool.kind) {
    case "calendar":
      return <CalendarTool locale={locale} />;
    case "vat":
      return <VatTool />;
    case "dac7":
      return <Dac7Tool />;
    case "fiscal-rep":
      return <FiscalRepTool locale={locale} />;
    case "margin":
      return <MarginTool />;
    case "labelling":
      return <LabellingTool locale={locale} />;
    default:
      return <ToolRunner tool={tool} locale={locale} need={need} withPlan={withPlan} />;
  }
}
