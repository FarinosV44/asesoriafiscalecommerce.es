import { Pill } from "@/components/app/ui/pill";
import type { DocumentsCopy } from "@/content/platform/documents-copy";
import { expiryStatus, formatDay } from "@/lib/documents/rules";
import type { PlatformLang } from "@/lib/platform-lang";

/** Caducidad de un documento: texto, o una etiqueta (glifo y texto, nunca solo color) si está caducado o a punto de caducar. */
export function ExpiryBadge({ copy, lang, expiresOn, today }: { copy: DocumentsCopy["list"]; lang: PlatformLang; expiresOn: string | null; today: string }) {
  const s = expiryStatus(expiresOn, today);
  if (s.state === "none" || s.days === null) return <span className="text-ink-700">{copy.noExpiry}</span>;
  if (s.state === "expired") return <Pill tone="stop">{copy.expired}</Pill>;
  if (s.state === "soon") return <Pill tone="warn">{copy.expiresIn(s.days)}</Pill>;
  return <span>{copy.validUntil(formatDay(expiresOn, lang))}</span>;
}
