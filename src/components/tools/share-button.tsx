"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icon";

/**
 * Comparte la dirección de la herramienta, nunca su resultado: las respuestas hablan de la empresa
 * de quien la usa y se quedan en su navegador (como en Mobility).
 */
export function ShareButton({ path, title }: { path: string; title: string }) {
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
      <span aria-live="polite">{done === "copied" ? "Enlace copiado" : done === "shared" ? "Compartido" : "Compartir esta herramienta"}</span>
    </button>
  );
}
