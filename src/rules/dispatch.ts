/**
 * Selección y ejecución de reglas por tipo de evaluación. Sale de `run()` de tool-runner.tsx (U0) para que la
 * interfaz web, el servidor MCP (U1) y las herramientas en inglés (U2) usen exactamente la misma lógica.
 *
 * Puro: sin React, sin Next, sin estado. No define criterios: solo elige qué función de `engine.ts` se ejecuta y,
 * en los selectores de presentación (`oss`, `expansion`, `es-vat`, `packaging`), qué hallazgos de esa función se
 * muestran. Cualquier cambio de criterio sigue entrando por `engine.ts` y sube `RULES_VERSION`.
 */
import type { ToolKind } from "@/content/tools";
import { evaluateAll, evaluateAmazon, evaluateEPR, evaluateFiscal, evaluateProduct, type Answers, type Finding } from "./engine";

export type EvalKind = "integral" | "oss" | "epr" | "gpsr" | "fiscal" | "amazon" | "expansion" | "es-vat" | "packaging";

/** Ids de `evaluateFiscal` que muestra el evaluador OSS/IOSS (más cualquier `vat-*`). Era la lista de tool-runner.tsx:59. */
export const OSS_IDS: readonly string[] = ["oss", "ioss", "non-eu-seller", "rep-es", "stock-transfers"];
export const isOssId = (id: string): boolean => OSS_IDS.includes(id) || id.startsWith("vat-");

/**
 * Ids de `evaluateFiscal` que responden a «¿necesito alta en el IVA español?» (herramienta `es-vat`).
 * Selector de presentación, no criterio nuevo. Propuesta pendiente de validar por el fiscalista (architecture.md 1.3).
 */
export const ES_VAT_IDS: readonly string[] = ["vat-es", "vat-ES", "rep-es", "non-eu-seller", "oss", "ioss", "dac7", "paneu", "stock-transfers"];

/** Ids de `evaluateEPR` del régimen de envases: `pack-*`, representante autorizado del PPWR y el «no aplica». */
export const isPackagingId = (id: string): boolean => id.startsWith("pack-") || id === "ppwr-ar" || id === "epr-na";

/**
 * Tipo de evaluación que corresponde a una herramienta del catálogo. Las herramientas sin regla propia sobre
 * `Answers` (calendario, IVA, DAC7, representante fiscal, margen, etiquetado, auditoría) caen en `integral`,
 * igual que el `default` del antiguo `run()`.
 */
export const evalKindByTool: Record<ToolKind, EvalKind> = {
  integral: "integral",
  oss: "oss",
  epr: "epr",
  gpsr: "gpsr",
  fiscal: "fiscal",
  amazon: "amazon",
  expansion: "expansion",
  audit: "integral",
  calendar: "integral",
  vat: "integral",
  dac7: "integral",
  "fiscal-rep": "integral",
  margin: "integral",
  labelling: "integral",
  roadmap: "integral",
  vies: "integral",
};

/** Exhaustivo: si se añade un `ToolKind` y no se asigna aquí, no compila. */
export const evalKindForTool = (kind: ToolKind): EvalKind => evalKindByTool[kind];

/** Ejecuta las reglas de `kind` sobre las respuestas. Mismo resultado y orden que el antiguo `run()` de tool-runner. */
export function runEvaluation(kind: EvalKind, a: Answers): Finding[] {
  switch (kind) {
    case "oss":
      return evaluateFiscal(a).filter((f) => isOssId(f.id));
    case "epr":
      return evaluateEPR(a);
    case "gpsr":
      return evaluateProduct(a);
    case "fiscal":
      return evaluateFiscal(a);
    case "amazon":
      return evaluateAmazon(a);
    case "expansion":
      return evaluateFiscal(a).filter((f) => f.level !== "not_applicable");
    case "es-vat":
      return evaluateFiscal(a).filter((f) => ES_VAT_IDS.includes(f.id));
    case "packaging":
      return evaluateEPR(a).filter((f) => isPackagingId(f.id));
    case "integral":
      return evaluateAll(a);
  }
}
