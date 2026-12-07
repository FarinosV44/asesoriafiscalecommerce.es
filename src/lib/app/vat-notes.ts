import { vatCopy } from "@/content/platform/vat-copy";
import type { ImportNotesTotals } from "@/lib/app/import-notes";
import { formatEuros } from "@/lib/app/format";
import type { PlatformLang } from "@/lib/platform-lang";
import { countryLabel } from "@/rules/countries";
import type { VatEstimate } from "@/rules/vat-estimate";
import type { VatCoreResult } from "@/server/vat/core";

/**
 * Avisos sobre los datos de entrada de la estimación de IVA (totales anuales que no entran, filas ilegibles, manual y archivo en el
 * mismo mes y país, stock de otros países tratado como local, stock en «otros países de la UE» sin nombrar). UNA sola fuente: la pantalla
 * `/app/iva/` (`VatDataNotes`) y los informes (`src/server/reports/build.ts`) la usan, así que lo que la pantalla avisa no puede
 * quedarse fuera del informe. No incluye el aviso de perfil incompleto, que lleva un enlace en la pantalla (`profileNote`).
 */
export type VatDataNote = {
  key: "annual" | "unreadable" | "overlap" | "stock" | "stock-other-eu" | "departure-other-eu";
  text: string;
  tone: "info" | "warn";
};

export function vatDataNotes(
  data: Pick<VatCoreResult, "aggregation" | "stockCountries" | "stockOtherEu"> & { importNotes?: ImportNotesTotals },
  lang: PlatformLang,
): VatDataNote[] {
  const copy = vatCopy(lang);
  const c = copy.data;
  const { aggregation: a } = data;
  const notes: VatDataNote[] = [];
  if (a.annualRows > 0)
    notes.push({ key: "annual", text: c.annual(a.annualRows), tone: "warn" });
  if (a.unreadableRows > 0)
    notes.push({
      key: "unreadable",
      text: c.unreadable(a.unreadableRows),
      tone: "warn",
    });
  if (a.overlappingSources)
    notes.push({ key: "overlap", text: c.overlap, tone: "warn" });
  if (data.stockCountries.length > 0)
    notes.push({
      key: "stock",
      text: c.stock(
        data.stockCountries.map((k) => countryLabel(k, lang)).join(", "),
      ),
      tone: "info",
    });
  // Stock en «otros países de la UE» sin nombrar: no se puede tratar como local. Se dice, con el matiz del art. 73 LIVA que ya da el módulo.
  if (data.stockOtherEu)
    notes.push({
      key: "stock-other-eu",
      text: `${c.stockOtherEu} ${copy.notes.stock_in_other_state_threshold_nuance}`,
      tone: "warn",
    });
  // Importaciones con filas que salen de otro Estado de la UE (IMPORT-UI): el umbral puede no aplicar (art. 73 LIVA). Mismo matiz que el del stock.
  const departure = data.importNotes?.departureOtherEu ?? 0;
  if (departure > 0)
    notes.push({
      key: "departure-other-eu",
      text: `${c.departureImported(departure)} ${copy.notes.stock_in_other_state_threshold_nuance}`,
      tone: "warn",
    });
  return notes;
}

const BUCKETS = [
  "b2b",
  "outsideEu",
  "imports",
  "stockTransfers",
  "services",
  "tbeServices",
  "likelyDeemedSupplier",
  "deemedSupplier",
] as const;
const ROW_ONLY = ["nonEur", "invalid", "future"] as const;

/** Lo que el módulo deja fuera (todos los años) con su motivo y su cifra. Misma lista para la pantalla y para los informes. */
export function vatExcludedItems(
  estimate: Pick<VatEstimate, "excluded">,
  lang: PlatformLang,
): Array<{ key: string; label: string; detail: string }> {
  const c = vatCopy(lang).excluded;
  const ex = estimate.excluded;
  return [
    ...BUCKETS.filter((k) => ex[k].rows > 0).map((k) => ({
      key: k,
      label: c.buckets[k],
      detail: `${c.rows(ex[k].rows)} · ${formatEuros(ex[k].cents, lang)}`,
    })),
    ...ROW_ONLY.filter((k) => ex[k].rows > 0).map((k) => ({
      key: k,
      label: c.buckets[k],
      detail: c.rows(ex[k].rows),
    })),
  ];
}

/** Aviso de perfil incompleto (sin el enlace de la pantalla). */
export const vatProfileNote = (lang: PlatformLang): string =>
  vatCopy(lang).data.profile;
