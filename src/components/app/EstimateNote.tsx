import { homeCopy } from "@/content/platform/home-copy";
import { cn } from "@/lib/cn";
import type { PlatformLang } from "@/lib/platform-lang";
import { statusCatalog, type StatusNoteKey, type VersionsLike } from "@/rules/status-text";
import { AppIcon } from "./ui/icons";

/**
 * Nota de estimación (docs/APP-DESIGN.md §4.7 y §6). OBLIGATORIA junto a cada estimación o estado jurídico del área privada: estado por
 * país, plazos, umbral OSS, obligaciones y fichas. Dice que es una estimación según los datos introducidos, que no es una declaración
 * ni asesoramiento, el texto del criterio que corresponde (`kinds`, de `status-text.ts`) y las versiones del criterio con las que se
 * calculó. No muestra la marca de revisión jurídica (D-005). No lleva importes ni afirma que algo esté en regla.
 *
 * Componente de servidor sin estado: puede pintarse desde una página o desde un componente de cliente.
 */
export function EstimateNote({ lang, versions, kinds = ["status"], className }: { lang: PlatformLang; versions: VersionsLike; kinds?: readonly StatusNoteKey[]; className?: string }) {
  const c = homeCopy(lang).estimate;
  const catalog = statusCatalog(lang);
  return (
    <div role="note" aria-label={c.label} data-testid="estimate-note" className={cn("border-sand-300 bg-cream-100 text-ink-700 rounded-card flex gap-3 border p-4 text-sm", className)}>
      <AppIcon name="info" className="text-ink-500 mt-0.5 size-4" />
      <div className="wrap-anywhere min-w-0 space-y-1.5">
        <p>
          <strong className="text-ink-900 font-semibold">{c.label}.</strong> {kinds.map((k) => catalog.notes[k]).join(" ")} {c.advice}
        </p>
        <p className="text-ink-500 text-xs" data-testid="estimate-versions">
          {catalog.versions(versions)}
        </p>
      </div>
    </div>
  );
}
