"use client";

import { ToolI18nProvider } from "@/components/tools/tool-i18n";
import { ToolSwitch } from "@/components/tools/tool-switch";
import { toolLabelsEn } from "@/content/intl/tool-labels-en";
import type { IntentNeed } from "@/content/intl/tool-links";
import type { Tool } from "@/content/tools";
import { en } from "@/rules/i18n/en";

/**
 * Herramienta en inglés. Este módulo es el único que trae el catálogo inglés de reglas y los textos de interfaz ingleses al
 * navegador; las páginas /en/tools/ lo cargan con `next/dynamic` y el resto del sitio, no.
 * `tool` es la herramienta española (tipo de evaluación y pasos).
 */
export function ToolSwitchEn({ tool, need, withPlan }: { tool: Tool; need?: IntentNeed; withPlan?: boolean }) {
  return (
    <ToolI18nProvider value={{ locale: "en", L: toolLabelsEn, catalog: en }}>
      <ToolSwitch tool={tool} need={need} withPlan={withPlan} />
    </ToolI18nProvider>
  );
}
