"use client";

import { createContext, useContext, type ReactNode } from "react";
import { toolLabelsEs, type ToolLabels, type ToolLocale } from "@/content/intl/tool-labels";
import type { RulesCatalog } from "@/rules/i18n/core";
import type { RoadmapText } from "@/rules/roadmap";
import type { ViesText } from "@/lib/vies/text";

/**
 * Idioma, textos de interfaz y catálogo de reglas de las herramientas. Sin proveedor es español (herramientas españolas y widgets),
 * y no importa nada inglés: el inglés lo aporta `ToolSwitchEn`, que solo cargan las páginas /en/tools/.
 */
export type ToolI18n = { locale: ToolLocale; L: ToolLabels; catalog: RulesCatalog | undefined; /** Textos de la hoja de ruta; sin ellos, español. */ roadmap?: RoadmapText; /** Textos del comprobador de NIF-IVA (VIES); sin ellos, español. */ vies?: ViesText };

const Ctx = createContext<ToolI18n>({ locale: "es", L: toolLabelsEs, catalog: undefined });

export const ToolI18nProvider = ({ value, children }: { value: ToolI18n; children: ReactNode }) => <Ctx.Provider value={value}>{children}</Ctx.Provider>;
export const useToolI18n = (): ToolI18n => useContext(Ctx);
