"use client";

import { useId, useRef, useState } from "react";
import { loadReplyLibraryAction } from "@/app/admin/(panel)/respuestas/actions";
import type { ReplyLang } from "@/content/admin/reply-templates";
import { appendReplyText, fillReply, pendingVariables, type ReplyLibrary } from "@/lib/reply-fill";
import { inputClass } from "./list";
import { ReviewBadge } from "./reply-library";
import { buttonPrimary, buttonSecondary } from "./ui";

/**
 * «Insertar respuesta tipo» del campo de condiciones del formulario de ofertas (D-088). Autocontenido para convivir con el resto del
 * formulario: recibe el texto actual, el tope y una función que guarda el nuevo texto. Los textos no están en el JavaScript del navegador:
 * se piden a la acción de /admin/respuestas (origen propio y requireAdmin) la primera vez que se abre. La oferta no tiene campo de
 * idioma, así que el idioma de la respuesta se elige aquí (español por defecto). Se añade al final, con una línea en blanco de por
 * medio; si no cabe en el tope, no se corta: se avisa. Las condiciones las ve el destinatario, de modo que las variables sin rellenar
 * se señalan al insertar.
 */
const LANGS: { id: ReplyLang; label: string }[] = [
  { id: "es", label: "Español" },
  { id: "en", label: "English" },
];

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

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
    const filled = fillReply(t.body[lang], { ...library.autoValues, cliente: clientName ?? "" });
    const next = appendReplyText(value, filled, max);
    if (next === null) {
      setNotice({ tone: "error", text: `No cabe: el campo admite hasta ${max.toLocaleString("es-ES")} caracteres. Quita texto o elige una respuesta más corta.` });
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

  const q = fold(query.trim());
  const shown = library?.templates.filter((t) => !q || fold(`${t.title[lang]} ${t.body[lang]}`).includes(q)) ?? [];

  return (
    <div className="mt-2">
      <button
        ref={trigger}
        type="button"
        className={buttonSecondary}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) setOpen(false);
        }}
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
          <div className="flex flex-wrap items-end gap-3">
            <div role="group" aria-label="Idioma de la respuesta" className="flex gap-2">
              {LANGS.map((l) => (
                <button key={l.id} type="button" aria-pressed={lang === l.id} onClick={() => { setLang(l.id); setNotice(null); }} className={lang === l.id ? buttonPrimary : buttonSecondary}>
                  {l.label}
                </button>
              ))}
            </div>
            <label className="grid min-w-48 flex-1 gap-1 text-xs">
              <span className="text-ink-500">Buscar</span>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} className={inputClass} autoComplete="off" />
            </label>
          </div>
          {loading ? <p role="status" className="text-ink-500 text-sm">Cargando respuestas…</p> : null}
          {failed ? <p role="alert" className="text-danger-700 text-sm">No se han podido cargar las respuestas. Cierra y vuelve a abrir el selector.</p> : null}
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
          <p role={notice?.tone === "error" ? "alert" : "status"} aria-live="polite" className={`text-sm ${notice?.tone === "error" ? "text-danger-700" : ""}`}>
            {notice?.text}
          </p>
        </div>
      ) : null}
    </div>
  );
}
