"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteOwnDeadline } from "@/app/(plataforma)/app/(shell)/calendario/actions";
import { Card } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { calendarCopy } from "@/content/platform/calendar-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import type { CalendarBundle } from "@/server/calendar/items";
import { formatDate } from "./format";

/**
 * Aviso de filas que la base de datos devolvió pero que el calendario no puede leer (unidad D6): se omiten del calendario, del .ics y
 * de los recordatorios (una fila mala no deja sin calendario a toda la empresa) y aquí se ve cuántas son y se pueden borrar las
 * propias. Los registros se corrigen en Países. Quien solo ve la empresa lee el aviso, sin botones.
 */
export function InvalidRows({ lang, entityId, canEdit, rejected }: { lang: PlatformLang; entityId: string; canEdit: boolean; rejected: CalendarBundle["rejected"] }) {
  const c = calendarCopy(lang).invalid;
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  async function remove(id: string) {
    setBusy(id);
    setFailed(null);
    const r = await deleteOwnDeadline({ entityId, id }).catch(() => null);
    setBusy(null);
    if (r?.ok) router.refresh();
    else setFailed(r && !r.ok ? r.message : calendarCopy(lang).actions.failed);
  }
  return (
    <Card id="invalidos" title={c.title} surface="accent" testId="invalid-rows" headingLevel={2}>
      <div className="space-y-3">
        {rejected.custom.length > 0 && (
          <div>
            <p className="wrap-anywhere">{c.custom(rejected.custom.length)}</p>
            <ul className="mt-3 space-y-2">
              {rejected.custom.map((r) => (
                <li key={r.id} className="border-sand-300 bg-cream-50 rounded-card flex flex-col gap-3 border p-3 sm:flex-row sm:items-center sm:justify-between" data-testid="invalid-custom">
                  <p className="wrap-anywhere min-w-0 text-sm">
                    <span className="font-semibold">{r.label || "…"}</span>
                    {r.due ? ` · ${c.due(formatDate(r.due, lang))}` : ""}
                  </p>
                  {canEdit && (
                    <button type="button" className={buttonClasses({ variant: "secondary", className: "w-full sm:w-40 sm:shrink-0" })} onClick={() => remove(r.id)} disabled={busy !== null} aria-label={c.removeLabel(r.label || "…")} data-testid="invalid-delete">
                      {busy === r.id ? calendarCopy(lang).actions.busy : c.remove}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {!canEdit && <p className="text-ink-700 mt-2 text-sm">{c.viewerOnly}</p>}
          </div>
        )}
        {rejected.customOther > 0 && <p className="wrap-anywhere">{c.unnamed(rejected.customOther)}</p>}
        {rejected.registrations > 0 && <p className="wrap-anywhere">{c.registrations(rejected.registrations)}</p>}
        {failed && <p role="alert" className="text-danger-700 font-semibold">{failed}</p>}
      </div>
    </Card>
  );
}
