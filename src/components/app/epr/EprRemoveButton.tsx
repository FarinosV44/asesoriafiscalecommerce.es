"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { removeEprQuantity } from "@/app/(plataforma)/app/epr-actions";
import { buttonClasses } from "@/components/ui/button";
import { authCopy } from "@/content/platform/auth-copy";
import { eprCopy } from "@/content/platform/epr-copy";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Quitar una cantidad de EPR, con confirmación en dos pasos (un clic suelto no borra). Lleva `entityId` e `id`: el servidor comprueba
 * la pertenencia, el rol, el plan y la RLS. El resultado se anuncia con `role="alert"` si falla.
 */
export function EprRemoveButton({ lang, entityId, id, material, period }: { lang: PlatformLang; entityId: string; id: string; material: string; period: string }) {
  const c = eprCopy(lang).quantities.remove;
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setLoading(true);
    setError(null);
    const r = await removeEprQuantity({ entityId, id }).catch(() => null);
    setLoading(false);
    setAsking(false);
    if (!r || !r.ok) return setError(r ? r.message : authCopy(lang).server.failed);
    router.refresh();
  }

  if (!asking) {
    return (
      <div>
        <button type="button" className={buttonClasses({ variant: "ghost", size: "md", className: "w-full whitespace-nowrap sm:w-auto" })} onClick={() => setAsking(true)} aria-label={c.aria(material, period)}>
          {c.button}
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
    <div role="group" aria-label={c.ask} className="min-w-[12rem] space-y-2">
      <p className="text-sm font-semibold">{c.ask}</p>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <button type="button" className={buttonClasses({ variant: "secondary", size: "md", className: "w-full whitespace-nowrap sm:w-auto" })} onClick={confirm} disabled={loading} aria-busy={loading} autoFocus>
          {loading ? c.removing : c.confirm}
        </button>
        <button type="button" className={buttonClasses({ variant: "ghost", size: "md", className: "w-full whitespace-nowrap sm:w-auto" })} onClick={() => setAsking(false)} disabled={loading}>
          {c.cancel}
        </button>
      </div>
    </div>
  );
}
