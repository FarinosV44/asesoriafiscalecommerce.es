"use client";

import { useActionState, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { SendOfferState } from "@/lib/offers/form-values";
import { OFFER_NOTICES } from "@/server/offers/labels";
import { PremiumSelect } from "@/components/app/ui";
import { FilterField } from "./list";
import { SubmitButton } from "./submit-button";
import { buttonPrimary, buttonSecondary, Panel } from "./ui";

/** Id del contenedor (renderizado por la ficha, encima de la rejilla) donde se muestra el enlace de un solo uso a todo el ancho. */
export const OFFER_LINK_HOST_ID = "enlace-oferta";

const DELIVERY: Record<NonNullable<Extract<SendOfferState, { ok: true }>["delivery"]>, { tone: "ok" | "error"; text: string }> = {
  sent: { tone: "ok", text: "Correo enviado al destinatario con el enlace." },
  disabled: { tone: "error", text: "El envío de correo no está configurado en este entorno: copia el enlace y envíaselo tú." },
  skipped: { tone: "error", text: "La dirección del destinatario no es válida para enviar correo: copia el enlace y envíaselo tú." },
  duplicate: { tone: "ok", text: "Este envío ya constaba como mandado: no se ha vuelto a enviar el correo." },
  suppressed: { tone: "error", text: "Se ha alcanzado el tope diario de correos de oferta: copia el enlace y envíaselo tú." },
  failed: { tone: "error", text: "El correo no ha podido salir: copia el enlace y envíaselo tú, o vuelve a reenviar (genera otro enlace)." },
};

const noSubscribe = () => () => {};
const hostSnapshot = () => document.getElementById(OFFER_LINK_HOST_ID);
const noHost = () => null;

/**
 * Enviar y reenviar una oferta, y entregar UNA vez el enlace en claro a quien la envía (para copiarlo). El enlace vive solo en el estado
 * de este formulario: no se guarda, no va en la URL y se pierde al salir de la pantalla; para otro, se reenvía (el anterior deja de valer).
 * El aviso con el enlace se pinta a todo el ancho encima de la rejilla de la ficha (contenedor `#enlace-oferta`); sin él, dentro del panel.
 */
export function SendOfferPanel({
  action,
  offerId,
  mode,
  sendCount,
  updatedAt,
  blockedReason,
}: {
  action: (prev: SendOfferState, form: FormData) => Promise<SendOfferState>;
  offerId: string;
  mode: "send" | "resend";
  /** Envíos que llevaba la oferta al pintar la pantalla y su `updated_at`: viajan en campos ocultos y la base los comprueba al enviar (L1, N2). */
  sendCount: number;
  updatedAt: string;
  /** Si la oferta no se puede enviar ahora (p. ej. cuota recurrente con la puerta cerrada): se explica y no hay botón. */
  blockedReason: string | null;
}) {
  const [state, formAction] = useActionState(action, null);
  const [copied, setCopied] = useState<"ok" | "manual" | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const host = useSyncExternalStore(noSubscribe, hostSnapshot, noHost);
  const resend = mode === "resend";

  // Al llegar el enlace, el foco va al aviso: quien usa lector de pantalla o teclado no se queda en el botón con el enlace fuera de vista.
  const sentOk = state?.ok === true;
  useEffect(() => {
    if (sentOk) notice.current?.focus();
  }, [sentOk, state]);

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("ok");
    } catch {
      input.current?.select();
      setCopied("manual");
    }
  }

  const linkNotice: ReactNode = state?.ok ? (
    <div ref={notice} tabIndex={-1} role="status" className="border-sand-300 scroll-mt-16 mb-5 grid gap-3 rounded-md border-2 bg-white p-4 outline-none focus-visible:ring-2 focus-visible:ring-coral-700">
      <p className="text-sm font-bold">{state.resend ? "Reenviada" : "Enviada"}: {state.reference}</p>
      <p className={`text-sm ${DELIVERY[state.delivery].tone === "error" ? "text-danger-700" : ""}`}>{DELIVERY[state.delivery].text}</p>
      <FilterField label="Enlace de la oferta (solo se muestra ahora)">
        <textarea ref={input} readOnly rows={3} value={state.url} onFocus={(e) => e.currentTarget.select()} aria-describedby="enlace-ayuda" className="border-sand-500 w-full resize-none border bg-white p-2 font-mono text-xs [overflow-wrap:anywhere]" />
      </FilterField>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => copy(state.url)} className={buttonSecondary}>
          Copiar enlace
        </button>
        <span aria-live="polite" className="text-ink-500 text-xs">
          {copied === "ok" ? "Enlace copiado." : copied === "manual" ? "Selecciónalo y cópialo con Ctrl+C." : ""}
        </span>
      </div>
      <p id="enlace-ayuda" className="text-ink-500 text-xs">
        Es un enlace personal: quien lo tenga puede ver la oferta. No se guarda en ningún sitio ni se vuelve a mostrar; si lo pierdes, reenvía la oferta (se genera otro y este deja de valer).
      </p>
    </div>
  ) : null;

  return (
    <>
      {linkNotice ? (host ? createPortal(linkNotice, host) : <div className="mb-3">{linkNotice}</div>) : null}
      <Panel
        id="enviar"
        title={resend ? "Reenviar" : "Enviar al destinatario"}
        description={
          resend
            ? "Genera un enlace nuevo, renueva la caducidad y manda otro correo. El enlace anterior deja de valer."
            : "Congela el contenido, genera el enlace personal y manda el correo al destinatario. Después ya no se puede editar."
        }
      >
        {blockedReason ? (
          <p role="status" className="border-warning-700 border bg-[#f5ebd8] p-3 text-sm">
            {blockedReason}
          </p>
        ) : (
          <form action={formAction} className="grid gap-3">
            <input type="hidden" name="id" value={offerId} />
            <input type="hidden" name="mode" value={mode} />
            <input type="hidden" name="expect_send_count" value={sendCount} />
            <input type="hidden" name="expect_updated_at" value={updatedAt} />
            <PremiumSelect
              key={`lang-${sendCount}`}
              name="lang"
              label="Idioma del correo"
              defaultValue="es"
              options={[
                { value: "es", label: "Español" },
                { value: "en", label: "Inglés" },
              ]}
            />
            {resend ? (
              <label className="flex min-h-11 items-start gap-2 text-sm">
                <input type="checkbox" name="confirm_resend" required className="mt-1 size-4" />
                <span>Entiendo que el enlace anterior dejará de valer y que el destinatario recibirá otro correo</span>
              </label>
            ) : null}
            <div>
              <SubmitButton className={buttonPrimary} pendingLabel="Enviando…">
                {resend ? "Reenviar con un enlace nuevo" : "Enviar la oferta"}
              </SubmitButton>
            </div>
          </form>
        )}

        {state && !state.ok ? (
          <p role="alert" className="border-danger-700 mt-3 border bg-[#f5e1df] p-3 text-sm">
            {OFFER_NOTICES[state.notice]?.text ?? OFFER_NOTICES.error!.text}
          </p>
        ) : null}
      </Panel>
    </>
  );
}
