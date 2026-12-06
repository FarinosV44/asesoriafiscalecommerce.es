"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { createFeedLink, revokeFeedLink } from "@/app/(plataforma)/app/(shell)/calendario/actions";
import { AppIcon, Card } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form";
import { calendarCopy } from "@/content/platform/calendar-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import { formatInstant } from "./format";

export interface FeedStatus {
  active: boolean;
  createdAt: string | null;
  rotatedAt: string | null;
  lastUsedAt: string | null;
}

type Ask = "rotate" | "revoke" | null;

/** Móvil: a todo el ancho; desde md, el ancho de su texto (la tarjeta ocupa toda la fila y un botón de 1000 px no aporta nada). */
const BTN = "w-full md:w-auto";

/**
 * Enlace .ics personal de la persona en esta empresa (unidad D6). El servidor guarda solo el resumen del secreto: la dirección
 * completa se enseña UNA vez, justo al crearla o sustituirla, y no se puede volver a leer. Sustituir o desactivar invalida el
 * enlace anterior al instante, así que piden confirmación. No se guarda la dirección en el navegador ni en el estado de la página
 * más allá de esta visita.
 */
export function FeedCard({ lang, entityId, status }: { lang: PlatformLang; entityId: string; status: FeedStatus }) {
  const c = calendarCopy(lang).feed;
  const router = useRouter();
  const uid = useId();
  const [url, setUrl] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  async function create() {
    setBusy(true);
    setFailed(null);
    setNote(null);
    const r = await createFeedLink({ entityId }).catch(() => null);
    setBusy(false);
    setAsk(null);
    if (!r || !r.ok) return setFailed(r && !r.ok ? r.message : calendarCopy(lang).actions.failed);
    setUrl(r.url);
    router.refresh();
  }

  async function revoke() {
    setBusy(true);
    setFailed(null);
    setNote(null);
    const r = await revokeFeedLink({ entityId }).catch(() => null);
    setBusy(false);
    setAsk(null);
    if (!r || !r.ok) return setFailed(r && !r.ok ? r.message : calendarCopy(lang).actions.failed);
    setUrl(null);
    setNote(c.revoked);
    router.refresh();
  }

  async function copy() {
    const el = inputRef.current;
    if (!el || !url) return;
    try {
      await navigator.clipboard.writeText(url);
      setNote(c.copied);
    } catch {
      el.focus();
      el.select();
    }
  }

  const active = status.active || url !== null;
  return (
    <Card id="enlace" title={c.title} description={c.lead} fill testId="feed-card" headingLevel={2}>
      <div className="flex flex-1 flex-col gap-4">
        {url && (
          <div data-testid="feed-url-box">
            <label htmlFor={`${uid}-url`} className="form-label">
              {c.urlLabel}
            </label>
            {/* Un campo de varias líneas: la dirección (unos 90 caracteres) se parte en vez de cortarse dentro de una sola línea. */}
            <textarea id={`${uid}-url`} ref={inputRef} readOnly rows={2} spellCheck={false} className="form-input min-h-24 resize-none font-mono text-sm break-all [field-sizing:content] md:min-h-0" value={url} onFocus={(e) => e.currentTarget.select()} data-testid="feed-url" />
            <p className="form-hint">{c.onceNote}</p>
            <p className="form-hint">{c.howTo}</p>
            <div className="mt-3">
              <button type="button" className={buttonClasses({ variant: "ghost", className: BTN })} onClick={copy} data-testid="feed-copy">
                <AppIcon name="copy" className="size-4" />
                {c.copy}
              </button>
            </div>
          </div>
        )}
        {active && !url && (
          <div className="space-y-1" data-testid="feed-active">
            <p className="font-semibold">{c.hasLink}</p>
            <p className="text-ink-700 text-sm">{status.createdAt ? c.createdOn(formatInstant(status.rotatedAt ?? status.createdAt, lang)) : null}</p>
            <p className="text-ink-700 text-sm">{status.lastUsedAt ? c.lastUsed(formatInstant(status.lastUsedAt, lang)) : c.neverUsed}</p>
            <p className="text-ink-700 text-sm">{c.howTo}</p>
          </div>
        )}
        <p className="text-ink-700 text-sm">{c.privacy}</p>
        {failed && <FormAlert>{failed}</FormAlert>}
        <p role="status" className="text-success-700 min-h-0 font-semibold empty:-mt-4" data-testid="feed-note">
          {note}
        </p>
        {ask && (
          <div role="group" aria-labelledby={`${uid}-ask`} className="border-sand-300 bg-cream-200/70 rounded-card border p-4" data-testid="feed-confirm">
            <p id={`${uid}-ask`} className="font-semibold">
              {ask === "rotate" ? c.rotateWarn : c.revokeWarn}
            </p>
            <div className="mt-3 flex flex-col gap-2 md:flex-row md:items-center">
              <button type="button" className={buttonClasses({ variant: "secondary", className: BTN })} disabled={busy} onClick={ask === "rotate" ? create : revoke} data-testid="feed-confirm-yes">
                {busy ? calendarCopy(lang).actions.busy : ask === "rotate" ? c.confirmRotate : c.confirmRevoke}
              </button>
              <button type="button" className={buttonClasses({ variant: "ghost", className: BTN })} disabled={busy} onClick={() => setAsk(null)}>
                {c.cancel}
              </button>
            </div>
          </div>
        )}
        {!ask && (
          <div className="mt-auto flex flex-col gap-2 pt-1 md:flex-row md:items-center">
            {active ? (
              <>
                <button type="button" className={buttonClasses({ variant: "secondary", size: "lg", className: BTN })} onClick={() => setAsk("rotate")} disabled={busy} data-testid="feed-rotate">
                  {c.rotate}
                </button>
                <button type="button" className={buttonClasses({ variant: "ghost", size: "lg", className: BTN })} onClick={() => setAsk("revoke")} disabled={busy} data-testid="feed-revoke">
                  {c.revoke}
                </button>
              </>
            ) : (
              <button type="button" className={buttonClasses({ variant: "secondary", size: "lg", className: BTN })} onClick={create} disabled={busy} data-testid="feed-create">
                {busy ? c.creating : c.create}
              </button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
