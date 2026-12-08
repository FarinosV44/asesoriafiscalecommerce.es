import type { Level } from "@/rules/engine";

/** Colores de la etiqueta de nivel de un hallazgo o paso (mismo criterio en las herramientas rápidas y en la hoja de ruta). */
export const toneCls: Record<Level, string> = {
  identified: "bg-coral-600 text-cream-50",
  possible: "bg-ink-900 text-cream-50",
  review: "bg-sand-300 text-ink-900",
  not_applicable: "bg-cream-200 text-ink-700",
};
