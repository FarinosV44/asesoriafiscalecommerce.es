"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteSale, deleteSalesImport } from "@/app/(plataforma)/app/sales-actions";
import { buttonClasses } from "@/components/ui/button";
import { authCopy } from "@/content/platform/auth-copy";
import { salesCopy } from "@/content/platform/sales-copy";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Borrar una entrada manual de ventas o una importación, con confirmación en dos pasos (un clic suelto no borra). Lleva `entityId` e
 * `id`: el servidor comprueba la pertenencia y el rol, y la base de datos no deja borrar a mano lo que viene de una importación. El
 * resultado se anuncia con `role="alert"` o con el aviso de la página tras recargar.
 */
export function SalesDeleteButton({ lang, kind, entityId, id, label }: { lang: PlatformLang; kind: "sale" | "import"; entityId: string; id: string; label: string }) {
  const c = salesCopy(lang);
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ask = kind === "import" ? c.imports.removeAsk : c.remove.ask;

  async function confirm() {
    setLoading(true);
    setError(null);
    const r = await (kind === "import" ? deleteSalesImport : deleteSale)({ entityId, id }).catch(() => null);
    setLoading(false);
    if (!r || !r.ok) {
      setAsking(false);
      return setError(r ? r.message : authCopy(lang).server.failed);
    }
    router.push(kind === "import" ? "/app/ventas/?notice=import-removed" : "/app/ventas/?notice=removed");
    router.refresh();
  }

  if (!asking) {
    return (
      <div>
        <button type="button" className={buttonClasses({ variant: "ghost", size: "md", className: "w-full whitespace-nowrap sm:w-auto" })} onClick={() => setAsking(true)} aria-label={kind === "import" ? c.imports.remove(label) : c.entries.remove(label)}>
          {kind === "import" ? c.imports.removeButton : c.remove.button}
        </button>
        {error && (
          <p role="alert" className="text-danger-700 mt-2 text-sm font-medium">
            {error}
          </p>
        )}
      </div>
    );
  }
  return (
    <div role="group" aria-label={ask} className="min-w-[14rem] space-y-2">
      <p className="text-sm font-semibold">{ask}</p>
      {kind === "import" && <p className="text-ink-700 text-sm">{c.imports.removeNote}</p>}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <button type="button" className={buttonClasses({ variant: "secondary", size: "md", className: "w-full whitespace-nowrap sm:w-auto" })} onClick={confirm} disabled={loading} aria-busy={loading} autoFocus>
          {loading ? c.remove.removing : c.remove.confirm}
        </button>
        <button type="button" className={buttonClasses({ variant: "ghost", size: "md", className: "w-full whitespace-nowrap sm:w-auto" })} onClick={() => setAsking(false)} disabled={loading}>
          {c.remove.cancel}
        </button>
      </div>
    </div>
  );
}
