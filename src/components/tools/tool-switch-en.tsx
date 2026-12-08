"use client";

import { ToolI18nProvider } from "@/components/tools/tool-i18n";
import { ToolSwitch } from "@/components/tools/tool-switch";
import { roadmapEn } from "@/content/intl/roadmap-en";
import { viesEn } from "@/content/intl/vies-en";
import { toolLabelsEn } from "@/content/intl/tool-labels-en";
import type { IntentNeed } from "@/content/intl/tool-links";
import type { Tool } from "@/content/tools";
import { en } from "@/rules/i18n/en";

/**
 * Herramienta en inglés. Este módulo es el único que importa el catálogo inglés de reglas y los textos de interfaz ingleses, y solo
 * lo importan las páginas /en/tools/: el resto del sitio no los alcanza (la separación viene de partir los módulos, no de cargar
 * en diferido; según la doc de Next, `next/dynamic` desde un Server Component no divide el código).
 * `tool` es la herramienta española (tipo de evaluación y pasos).
 */
export function ToolSwitchEn({ tool, need, withPlan }: { tool: Tool; need?: IntentNeed; withPlan?: boolean }) {
  return (
    <ToolI18nProvider value={{ locale: "en", L: toolLabelsEn, catalog: en, roadmap: roadmapEn, vies: viesEn }}>
      <ToolSwitch tool={tool} need={need} withPlan={withPlan} />
    </ToolI18nProvider>
  );
}
