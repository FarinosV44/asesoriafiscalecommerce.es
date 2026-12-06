"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { removeProduct } from "@/app/(plataforma)/app/product-actions";
import { buttonClasses } from "@/components/ui/button";
import { authCopy } from "@/content/platform/auth-copy";
import { productsCopy } from "@/content/platform/products-copy";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Quitar un producto, con confirmación en dos pasos (un clic suelto no borra). Lleva `entityId` e `id`: el servidor comprueba la
 * pertenencia, el rol, el plan y la RLS. Si falla, el resultado se anuncia con `role="alert"`; si sale bien, se vuelve a la lista con
 * el aviso «Producto quitado».
 */
export function ProductRemoveButton({ lang, entityId, id, name }: { lang: PlatformLang; entityId: string; id: string; name: string }) {
  const c = productsCopy(lang).card.remove;
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setLoading(true);
    setError(null);
    const r = await removeProduct({ entityId, id }).catch(() => null);
    setLoading(false);
    setAsking(false);
    if (!r || !r.ok) return setError(r ? r.message : authCopy(lang).server.failed);
    router.replace("/app/productos/?notice=removed");
    router.refresh();
  }

  if (!asking) {
    return (
      <div className="min-w-0">
        <button type="button" className={buttonClasses({ variant: "ghost", size: "md", className: "w-full whitespace-nowrap sm:w-auto" })} onClick={() => setAsking(true)} aria-label={c.aria(name)} data-testid="product-remove">
          {c.button}
        </button>
        {error && (
          <p role="alert" className="text-danger-700 mt-2 max-w-xs text-sm font-medium">
            {error}
          </p>
        )}
      </div>
    );
  }
  return (
    <div role="group" aria-label={c.ask} className="min-w-0 space-y-2" data-testid="product-remove-confirm">
      <p className="text-sm font-semibold">{c.ask}</p>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <button type="button" className={buttonClasses({ variant: "secondary", size: "md", className: "w-full whitespace-nowrap sm:w-auto" })} onClick={confirm} disabled={loading} aria-busy={loading} autoFocus data-testid="product-remove-yes">
          {loading ? c.removing : c.confirm}
        </button>
        <button type="button" className={buttonClasses({ variant: "ghost", size: "md", className: "w-full whitespace-nowrap sm:w-auto" })} onClick={() => setAsking(false)} disabled={loading}>
          {c.cancel}
        </button>
      </div>
    </div>
  );
}
