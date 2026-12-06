"use client";

import { useState } from "react";
import { downloadDocument } from "@/app/(plataforma)/app/documents-actions";
import { AppIcon } from "@/components/app/ui/icons";
import { buttonClasses } from "@/components/ui/button";
import { documentsCopy } from "@/content/platform/documents-copy";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Descarga de un documento: pide un enlace firmado de un minuto a la acción de servidor y navega a él. El enlace fuerza
 * `Content-Disposition: attachment`, así que el navegador descarga y nunca muestra el archivo dentro del sitio. El error se
 * anuncia en una región `role="alert"` junto al botón.
 */
export function DownloadButton({ lang, entityId, documentId, name, variant = "ghost", className = "" }: { lang: PlatformLang; entityId: string; documentId: string; name: string; variant?: "ghost" | "secondary"; className?: string }) {
  const c = documentsCopy(lang);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await downloadDocument({ entityId, documentId }).catch(() => ({ ok: false as const, message: c.errors.failed }));
    setBusy(false);
    if (!r.ok) return setError(r.message);
    window.location.assign(r.url);
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" className={buttonClasses({ variant, className: `w-full whitespace-nowrap sm:w-auto ${className}` })} onClick={go} aria-disabled={busy} aria-busy={busy} data-testid="document-download">
        <AppIcon name="download" className="size-4" />
        {busy ? c.list.downloading : c.list.download}
        <span className="sr-only"> {name}</span>
      </button>
      {error && (
        <span role="alert" className="text-danger-700 text-sm font-medium">
          {error}
        </span>
      )}
    </span>
  );
}
