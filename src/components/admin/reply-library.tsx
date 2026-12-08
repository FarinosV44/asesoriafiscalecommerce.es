"use client";

import { useMemo, useRef, useState } from "react";
import { PremiumSelect } from "@/components/app/ui";
import type { ReplyLang, ReplyTemplate } from "@/content/admin/reply-templates";
import { fillReply, frameReply, pendingVariables, splitPending, type ReplyLibrary } from "@/lib/reply-fill";
import { FilterField, inputClass } from "./list";
import { buttonPrimary, buttonSecondary, EmptyState, Panel, Pill } from "./ui";

/**
 * Biblioteca de respuestas tipo (D-088): lista con búsqueda y filtros por categoría e idioma, vista previa con las variables rellenadas desde
 * campos pequeños y botón «Copiar». Los textos llegan del servidor ya guardados por requireAdmin(); este componente no importa contenido
 * (solo tipos). Las variables sin rellenar se resaltan y se avisa antes de copiar: la respuesta no es definitiva hasta que el personal las
 * cierra. Ninguna respuesta está revisada (docs/LEGAL-REVIEW.md): la insignia «Pendiente de revisión» va siempre a la vista.
 */
const LANG_LABEL: Record<ReplyLang, string> = { es: "Español", en: "English" };

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function ReviewBadge({ review }: { review: ReplyTemplate["review"] }) {
  return review.status === "pending" ? <Pill tone="warning">Pendiente de revisión</Pill> : <Pill tone="success">Revisada</Pill>;
}

export function ReplyLibraryBrowser({ library }: { library: ReplyLibrary }) {
  const [lang, setLang] = useState<ReplyLang>("es");
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>(library.templates[0]?.id ?? "");
  const [values, setValues] = useState<Record<string, string>>({});
  const [withFrame, setWithFrame] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "ok" | "error">("idle");
  const previewRef = useRef<HTMLDivElement>(null);

  const shown = useMemo(() => {
    const q = fold(query.trim());
    return library.templates.filter((t) => (!category || t.category === category) && (!q || fold(`${t.title[lang]} ${t.body[lang]}`).includes(q)));
  }, [library.templates, category, query, lang]);

  // La selección se deriva: si la respuesta elegida queda fuera del filtro, se enseña la primera que cumple.
  const selected = shown.find((t) => t.id === selectedId) ?? shown[0];
  const auto = library.autoValues;
  const allValues = { ...values, ...auto };

  const frame = library.frame[lang];
  const base = selected ? selected.body[lang] : "";
  const text = selected ? fillReply(withFrame ? frameReply(base, frame) : base, allValues) : "";
  const autoSet = new Set<string>(library.autoVariables);
  const labels: Record<string, Record<ReplyLang, string> | undefined> = library.variables;
  const inputVars = selected ? pendingVariables(withFrame ? frameReply(base, frame) : base).filter((v) => !autoSet.has(v)) : [];
  const leftover = pendingVariables(text);
  const referralBlocked = selected ? library.referralOff && pendingVariables(base).some((v) => autoSet.has(v)) : false;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopyState("ok");
    } catch {
      setCopyState("error");
      const node = previewRef.current;
      if (node) {
        const range = document.createRange();
        range.selectNodeContents(node);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    }
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
      <Panel title="Respuestas" description={`${shown.length} de ${library.templates.length}`}>
        <div className="grid gap-3">
          <div role="group" aria-label="Idioma de la respuesta" className="flex gap-2">
            {(["es", "en"] as const).map((l) => (
              <button key={l} type="button" aria-pressed={lang === l} onClick={() => { setLang(l); setCopyState("idle"); }} className={lang === l ? buttonPrimary : buttonSecondary}>
                {LANG_LABEL[l]}
              </button>
            ))}
          </div>
          <PremiumSelect
            label="Categoría"
            value={category}
            onChange={(v) => setCategory(v)}
            options={[{ value: "", label: "Todas las categorías" }, ...library.categories.map((c) => ({ value: c.id, label: c.label.es }))]}
          />
          <FilterField label="Buscar en títulos y textos">
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} className={inputClass} autoComplete="off" />
          </FilterField>
        </div>
        {shown.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="Ninguna respuesta coincide">Cambia la categoría o la búsqueda.</EmptyState>
          </div>
        ) : (
          <ul className="mt-4 grid gap-2" aria-label="Lista de respuestas">
            {shown.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  aria-current={selected?.id === t.id ? "true" : undefined}
                  onClick={() => { setSelectedId(t.id); setCopyState("idle"); }}
                  className={`hover:bg-cream-100 grid min-h-11 w-full gap-1 border p-2 text-left text-sm ${selected?.id === t.id ? "border-ink-900 bg-cream-100" : "border-sand-300 bg-white"}`}
                >
                  <span className="text-ink-900 font-medium [overflow-wrap:anywhere]">{t.title[lang]}</span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="text-ink-500 text-xs">{library.categories.find((c) => c.id === t.category)?.label.es}</span>
                    <ReviewBadge review={t.review} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {selected ? (
        <Panel title={selected.title[lang]} actions={<ReviewBadge review={selected.review} />}>
          {inputVars.length > 0 ? (
            <fieldset className="mb-4 grid gap-3 sm:grid-cols-2">
              <legend className="text-ink-500 mb-2 text-xs">Datos del caso (lo que dejes vacío queda marcado en el texto)</legend>
              {inputVars.map((v) => (
                <FilterField key={v} label={labels[v]?.es ?? v}>
                  <input
                    type="text"
                    value={values[v] ?? ""}
                    onChange={(e) => { setValues((s) => ({ ...s, [v]: e.target.value })); setCopyState("idle"); }}
                    className={inputClass}
                    autoComplete="off"
                    maxLength={400}
                  />
                </FilterField>
              ))}
            </fieldset>
          ) : null}

          <label className="mb-3 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={withFrame} onChange={(e) => { setWithFrame(e.target.checked); setCopyState("idle"); }} />
            Incluir saludo y despedida
          </label>

          {referralBlocked ? (
            <p role="note" className="border-warning-700 mb-3 border bg-[#f5ebd8] p-3 text-sm">
              La derivación a Asesoría Fiscal Digital está apagada (NEXT_PUBLIC_SISTER_LIVE): el enlace queda sin rellenar. No envíes esta respuesta con el enlace hasta que el propietario la encienda.
            </p>
          ) : null}

          <div ref={previewRef} lang={lang} className="border-sand-300 min-h-32 border bg-white p-3 text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]" aria-label="Vista previa de la respuesta" role="region">
            {splitPending(text).map((part, i) =>
              part.pending ? (
                <mark key={i} className="bg-[#f5ebd8] px-0.5">{part.text}</mark>
              ) : (
                <span key={i}>{part.text}</span>
              ),
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" onClick={copy} className={buttonPrimary}>Copiar</button>
            <p role="status" aria-live="polite" className="text-sm">
              {copyState === "ok" ? "Copiado al portapapeles." : null}
              {copyState === "error" ? "El navegador no ha dejado copiar: el texto queda seleccionado, cópialo con Ctrl+C." : null}
            </p>
          </div>
          {leftover.length > 0 ? (
            <p className="text-warning-700 mt-2 text-sm">
              Quedan {leftover.length} {leftover.length === 1 ? "dato" : "datos"} sin rellenar ({leftover.map((v) => `{{${v}}}`).join(", ")}). Ciérralos o bórralos antes de enviar.
            </p>
          ) : null}

          <div className="border-sand-300 mt-5 border-t pt-3">
            <h3 className="text-ink-900 text-sm font-bold">Fuentes que hay que comprobar antes de enviar</h3>
            <ul className="text-ink-700 mt-1 list-disc pl-5 text-xs">
              {selected.sources.map((s) => (
                <li key={s} className="[overflow-wrap:anywhere]">{s}</li>
              ))}
            </ul>
            <p className="text-ink-500 mt-2 text-xs">Revisor: {selected.review.reviewer ?? "sin asignar"} · Última revisión: {selected.review.lastReviewed ?? "nunca"}</p>
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
