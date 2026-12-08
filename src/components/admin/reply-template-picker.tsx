"use client";

import { useId, useRef, useState } from "react";
import { loadReplyLibraryAction } from "@/app/admin/(panel)/respuestas/actions";
import type { ReplyLang } from "@/content/admin/reply-templates";
import { appendReplyText, fillReply, foldText, pendingVariables, preventEnterSubmit, REPLY_LANG_LABEL, type ReplyLibrary } from "@/lib/reply-fill";
import { inputClass } from "./list";
import { ReviewBadge } from "./reply-library";
import { buttonPrimary, buttonSecondary } from "./ui";

/**
 * «Insertar respuesta tipo» del campo de condiciones del formulario de ofertas (D-088). Autocontenido para convivir con el resto del
 * formulario: recibe el texto actual, el tope y una función que guarda el nuevo texto. Los textos no están en el JavaScript del navegador:
 * se piden a la acción de /admin/respuestas (origen propio y requireAdmin) la primera vez que se abre. La oferta no tiene campo de
 * idioma, así que el idioma de la respuesta se elige aquí (español por defecto). Se añade al final, con una línea en blanco de por
 * medio; si no cabe en el tope (medido como lo mide el servidor: cada salto de línea cuenta 2), no se corta: se avisa. El nombre del
 * destinatario rellena {{empresa}} (las ofertas van a sociedades) y {{cliente}}. Las condiciones las ve el destinatario, de modo que las
 * variables sin rellenar se señalan al insertar y una nota fija recuerda que los textos están pendientes de revisión.
 * Estando dentro de un formulario, Enter en el buscador no lo envía.
 */
const LANGS: ReplyLang[] = ["es", "en"];

export function ReplyTemplatePicker({ value, max, onChange, clientName }: { value: string; max: number; onChange: (next: string) => void; clientName?: string }) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [library, setLibrary] = useState<ReplyLibrary | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [lang, setLang] = useState<ReplyLang>("es");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  async function toggle() {
    const next = !open;
    setOpen(next);
    setNotice(null);
    if (next && !library && !loading) {
      setLoading(true);
      setFailed(false);
      try {
        setLibrary(await loadReplyLibraryAction());
      } catch {
        setFailed(true);
      } finally {
        setLoading(false);
      }
    }
  }

  function insert(id: string) {
    const t = library?.templates.find((x) => x.id === id);
    if (!library || !t) return;
    const name = clientName?.trim() ?? "";
    const filled = fillReply(t.body[lang], { ...library.autoValues, empresa: name, cliente: name });
    const next = appendReplyText(value, filled, max);
    if (next === null) {
      setNotice({ tone: "error", text: `No cabe: el campo admite hasta ${max.toLocaleString("es-ES")} caracteres (cada salto de línea cuenta 2). Quita texto o elige una respuesta más corta.` });
      return;
    }
    onChange(next);
    const left = pendingVariables(filled);
    setNotice({
      tone: "ok",
      text: left.length
        ? `Insertada. Quedan datos por cerrar entre llaves (${left.map((v) => `{{${v}}}`).join(", ")}): complétalos antes de enviar la oferta, la ve el destinatario.`
        : "Insertada al final de las condiciones.",
    });
  }

  const q = foldText(query.trim());
  const shown = library?.templates.filter((t) => !q || foldText(`${t.title[lang]} ${t.body[lang]}`).includes(q)) ?? [];

  return (
    <div className="mt-2">
      <button
        ref={trigger}
        type="button"
        className={buttonSecondary}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggle}
      >
        Insertar respuesta tipo
      </button>
      {open ? (
        <div
          id={panelId}
          className="border-sand-300 mt-2 grid gap-3 border bg-white p-3"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              trigger.current?.focus();
            }
          }}
        >
          <p className="border-warning-700 border bg-[#f5ebd8] p-2 text-xs">Textos pendientes de revisión jurídica: revisa y completa los huecos {"{{…}}"} antes de enviar.</p>
          <div className="flex flex-wrap items-end gap-3">
            <div role="group" aria-label="Idioma de la respuesta" className="flex gap-2">
              {LANGS.map((l) => (
                <button key={l} type="button" aria-pressed={lang === l} onClick={() => { setLang(l); setNotice(null); }} className={lang === l ? buttonPrimary : buttonSecondary}>
                  {REPLY_LANG_LABEL[l]}
                </button>
              ))}
            </div>
            <label className="grid min-w-48 flex-1 gap-1 text-xs">
              <span className="text-ink-500">Buscar</span>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={preventEnterSubmit} className={inputClass} autoComplete="off" />
            </label>
          </div>
          {library && shown.length === 0 ? <p className="text-ink-500 text-sm">Ninguna respuesta coincide.</p> : null}
          {library && shown.length > 0 ? (
            <ul className="grid max-h-72 gap-2 overflow-y-auto" aria-label="Respuestas tipo">
              {shown.map((t) => (
                <li key={t.id} className="border-sand-300 grid gap-1 border p-2 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <div className="min-w-0">
                    <p className="text-ink-900 font-medium [overflow-wrap:anywhere]">{t.title[lang]}</p>
                    <div className="mt-1"><ReviewBadge review={t.review} /></div>
                  </div>
                  <button type="button" className={buttonSecondary} aria-label={`Insertar: ${t.title[lang]}`} onClick={() => insert(t.id)}>
                    Insertar
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {/* Dos regiones vivas fijas (siempre en el DOM, también con el panel cerrado): una de errores y otra de estado. */}
      <p role="alert" className="text-danger-700 mt-2 text-sm empty:hidden">
        {failed ? "No se han podido cargar las respuestas. Cierra y vuelve a abrir el selector." : notice?.tone === "error" ? notice.text : null}
      </p>
      <p role="status" className="mt-2 text-sm empty:hidden">
        {loading ? "Cargando respuestas…" : notice?.tone === "ok" ? notice.text : null}
      </p>
    </div>
  );
}
