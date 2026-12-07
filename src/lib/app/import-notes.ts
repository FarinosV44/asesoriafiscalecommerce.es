import type { ImportNotes } from "@/lib/import/types";

/**
 * Avisos de las importaciones que no descartan filas (`ImportNotes`: salida desde otro Estado de la UE, cobro del IVA sin determinar). Se
 * guardan en `sales_imports.skipped` junto a los descartes y aquí se leen y se suman sobre las importaciones VIGENTES. Puro.
 */
export const IMPORT_NOTE_KEYS = ["departure_other_eu", "collection_unknown"] as const satisfies ReadonlyArray<keyof ImportNotes>;

/** Recuentos saneados: solo claves conocidas con enteros seguros positivos. Cualquier otra forma da un objeto vacío. */
export function parseImportNotes(v: unknown): ImportNotes {
  const out: ImportNotes = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const key of IMPORT_NOTE_KEYS) {
    const n = Number((v as Record<string, unknown>)[key]);
    if (Number.isSafeInteger(n) && n > 0) out[key] = n;
  }
  return out;
}

export interface ImportNotesTotals {
  /** Filas vigentes con salida desde otro Estado de la UE distinto del de establecimiento. */
  departureOtherEu: number;
  /** ¿Alguna importación vigente de Amazon guardó filas sin saber quién cobra el IVA (vendedor o mercado)? */
  amazonCollectionUnknown: boolean;
}

export function importNotesOf(imports: ReadonlyArray<{ status: string; source: string; notes: ImportNotes }>): ImportNotesTotals {
  let departureOtherEu = 0;
  let amazonCollectionUnknown = false;
  for (const i of imports) {
    if (i.status !== "completed") continue;
    departureOtherEu += i.notes.departure_other_eu ?? 0;
    if (i.source === "amazon_vtr" && (i.notes.collection_unknown ?? 0) > 0) amazonCollectionUnknown = true;
  }
  return { departureOtherEu, amazonCollectionUnknown };
}
