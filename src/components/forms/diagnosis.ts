import type { Finding } from "@/rules/engine";

/** Selección del presupuesto rápido (los códigos de src/content/catalog.ts). */
export type QuoteSelection = {
  establishment: string[];
  markets: string[];
  situation: string[];
  services: string[];
  channels: string[];
  volume: string;
};

/** Diagnóstico de una herramienta gratuita que viaja al formulario de presupuesto por sessionStorage. Sin datos personales. */
export type Diagnosis = { slug: string; name: string; rulesVersion: string; findings: Finding[]; selection: Partial<QuoteSelection> };

/** Clave de sessionStorage. Antes vivía en quick-quote.tsx. */
export const DIAGNOSIS_STORE = "ecc-diagnosis";

export function saveDiagnosis(d: Diagnosis): void {
  try {
    sessionStorage.setItem(DIAGNOSIS_STORE, JSON.stringify(d));
  } catch {}
}

export function readDiagnosis(): Diagnosis | null {
  try {
    return JSON.parse(sessionStorage.getItem(DIAGNOSIS_STORE) ?? "null") as Diagnosis | null;
  } catch {
    return null;
  }
}
