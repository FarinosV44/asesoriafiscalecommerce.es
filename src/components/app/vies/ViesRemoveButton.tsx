"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { removeViesWatch } from "@/app/(plataforma)/app/(shell)/vies/actions";
import { buttonClasses } from "@/components/ui/button";
import { authCopy } from "@/content/platform/auth-copy";
import { viesCopy } from "@/content/platform/vies-copy";
import type { PlatformLang } from "@/lib/platform-lang";

/** Quitar un número de la vigilancia, con confirmación en dos pasos (un clic suelto no quita nada). El servidor comprueba rol y pertenencia. */
export function ViesRemoveButton({ lang, entityId, id, label }: { lang: PlatformLang; entityId: string; id: string; label: string }) {
  const c = viesCopy(lang).remove;
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setLoading(true);
    setError(null);
    const r = await removeViesWatch({ entityId, id }).catch(() => null);
    setLoading(false);
    setAsking(false);
    if (!r || !r.ok) return setError(r ? r.message : authCopy(lang).server.failed);
    router.refresh();
  }

  if (!asking) {
    return (
      <div>
        <button type="button" className={buttonClasses({ variant: "ghost", size: "md", className: "w-full whitespace-nowrap sm:w-auto" })} onClick={() => setAsking(true)} aria-label={c.aria(label)}>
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
      <p className="text-ink-700 text-xs">{c.note}</p>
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
