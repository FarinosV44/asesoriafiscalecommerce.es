"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icon";

const defaultLabels = { share: "Compartir esta herramienta", copied: "Enlace copiado", shared: "Compartido" };

/**
 * Comparte la dirección de la herramienta, nunca su resultado: las respuestas hablan de la empresa
 * de quien la usa y se quedan en su navegador (como en Mobility). `labels` permite otro idioma.
 */
export function ShareButton({ path, title, labels = defaultLabels }: { path: string; title: string; labels?: typeof defaultLabels }) {
  const [done, setDone] = useState<null | "shared" | "copied">(null);
  return (
    <button
      type="button"
      onClick={async () => {
        const url = new URL(path, window.location.origin).toString();
        const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
        try {
          if (nav.share) {
            await nav.share({ title, url });
            setDone("shared");
          } else {
            await navigator.clipboard.writeText(url);
            setDone("copied");
          }
          setTimeout(() => setDone(null), 2000);
        } catch {
          /* la persona ha cancelado */
        }
      }}
      className="text-ink-900 ring-sand-500 hover:bg-cream-200 rounded-pill inline-flex min-h-11 items-center gap-2 px-5 font-semibold ring-1 ring-inset print:hidden"
    >
      <Icon name="arrowUpRight" className="size-4" />
      <span aria-live="polite">{done === "copied" ? labels.copied : done === "shared" ? labels.shared : labels.share}</span>
    </button>
  );
}
