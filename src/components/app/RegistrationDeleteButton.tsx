"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteRegistration } from "@/app/(plataforma)/app/registration-actions";
import { buttonClasses } from "@/components/ui/button";
import { authCopy } from "@/content/platform/auth-copy";
import { registrationsCopy } from "@/content/platform/registrations-copy";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Borrar un registro propio, con confirmación en dos pasos (un clic suelto no borra). Lleva `entityId` e `id`: el servidor comprueba la
 * pertenencia y el rol, y la base de datos no deja borrar los que lleva ECC. El resultado se anuncia con `role="status"`.
 */
export function RegistrationDeleteButton({ lang, entityId, id, label }: { lang: PlatformLang; entityId: string; id: string; label: string }) {
  const c = registrationsCopy(lang);
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setLoading(true);
    setError(null);
    const r = await deleteRegistration({ entityId, id }).catch(() => null);
    setLoading(false);
    if (!r || !r.ok) {
      setAsking(false);
      return setError(r ? r.message : authCopy(lang).server.failed);
    }
    router.push("/app/paises/?notice=removed");
    router.refresh();
  }

  if (!asking) {
    return (
      <div>
        <button type="button" className={buttonClasses({ variant: "ghost", size: "md", className: "w-full whitespace-nowrap sm:w-auto" })} onClick={() => setAsking(true)} aria-label={c.table.remove(label)}>
          {c.remove.button}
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
    <div role="group" aria-label={c.remove.ask} className="min-w-[14rem] space-y-2">
      <p className="text-sm font-semibold">{c.remove.ask}</p>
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
