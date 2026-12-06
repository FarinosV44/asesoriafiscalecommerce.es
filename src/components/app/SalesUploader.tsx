"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { CheckField, SubmitButton } from "@/components/ui/form";
import { salesCopy, UPLOAD_ERROR_CODES, type UiImportCode } from "@/content/platform/sales-copy";
import { GENERIC_SALES_LIMITS } from "@/lib/import/limits";
import { IMPORT_ERROR_CODES, type ImportWarning, type SkipReason } from "@/lib/import/types";
import { periodLabel } from "@/lib/app/sales-format";
import type { PlatformLang } from "@/lib/platform-lang";
import { Alert } from "./ui/alert";

/** Mismo tope que el lector del CSV genérico (`GENERIC_SALES_LIMITS`): solo avisa antes de subir; el servidor lo vuelve a exigir. */
const MAX_MB = GENERIC_SALES_LIMITS.maxBytes / (1024 * 1024);

type Done = { outcome: "created" | "duplicate"; months: number; rowsUsed: number; skipped: Partial<Record<SkipReason, number>>; warnings: ImportWarning[] };
const KNOWN = new Set<string>([...IMPORT_ERROR_CODES, ...UPLOAD_ERROR_CODES]);

/**
 * Subida del CSV genérico de ventas. Envía el archivo a `/api/app/upload/ventas/?entity=<id>` (multipart) con la confirmación del
 * aviso de encargado: el servidor exige `notice=accepted` y vuelve a comprobar sesión, rol, plan, tamaño y contenido. Si el archivo
 * deja meses a medias, el servidor responde 409 y aquí se pide confirmar antes de reenviar el mismo archivo con `confirmPartial=1`.
 * Los avisos y los descartes se enseñan por código (nunca valores del archivo).
 */
export function SalesUploader({ lang, entityId, dpaHref }: { lang: PlatformLang; entityId: string; dpaHref: string }) {
  const c = salesCopy(lang).importCard;
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [notice, setNotice] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [partial, setPartial] = useState<string[] | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  async function send(confirmPartial: boolean) {
    setError(null);
    setDone(null);
    if (!file) return setError(c.noFile);
    if (!notice) return setError(c.noNotice);
    if (file.size > MAX_MB * 1024 * 1024) return setError(c.errors.too_large);
    setLoading(true);
    const body = new FormData();
    body.set("file", file);
    body.set("notice", "accepted");
    if (confirmPartial) body.set("confirmPartial", "1");
    let res: Response | null = null;
    try {
      res = await fetch(`/api/app/upload/ventas/?entity=${encodeURIComponent(entityId)}`, { method: "POST", body });
    } catch {
      res = null;
    }
    const json = (await res?.json().catch(() => null)) as { ok?: boolean; code?: string; message?: string; periods?: string[]; outcome?: "created" | "duplicate"; months?: number; rowsUsed?: number; skipped?: Done["skipped"]; warnings?: ImportWarning[] } | null;
    setLoading(false);
    if (!json || typeof json !== "object") return setError(c.errors.upload_failed);
    if (json.ok === true && (json.outcome === "created" || json.outcome === "duplicate")) {
      setPartial(null);
      setDone({ outcome: json.outcome, months: json.months ?? 0, rowsUsed: json.rowsUsed ?? 0, skipped: json.skipped ?? {}, warnings: json.warnings ?? [] });
      if (json.outcome === "created") {
        setFile(null);
        setNotice(false);
        if (inputRef.current) inputRef.current.value = "";
      }
      // El resultado se queda en esta tarjeta (el estado del cliente sobrevive al refresco); las tablas y el contador se recargan.
      return router.refresh();
    }
    if (json.code === "partial_period" && Array.isArray(json.periods)) return setPartial(json.periods.filter((p) => typeof p === "string").slice(0, 36));
    setPartial(null);
    setError(json.code && KNOWN.has(json.code) ? c.errors[json.code as UiImportCode] : c.errors.failed);
  }

  const skipped = done ? (Object.entries(done.skipped) as Array<[SkipReason, number]>).filter(([, n]) => n > 0) : [];
  return (
    <form
      noValidate
      className="flex flex-1 flex-col gap-4"
      data-testid="sales-uploader"
      onSubmit={(e) => {
        e.preventDefault();
        void send(false);
      }}
    >
      <div>
        <label htmlFor="sales-file" className="form-label">
          {c.fileLabel}
        </label>
        <input
          ref={inputRef}
          id="sales-file"
          type="file"
          accept=".csv,text/csv"
          className="form-input w-full file:mr-3 file:rounded-lg file:border-0 file:bg-transparent file:font-semibold"
          aria-describedby="sales-file-hint"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setError(null);
            setPartial(null);
          }}
        />
        <p id="sales-file-hint" className="form-hint">
          {c.fileHint(MAX_MB)}
        </p>
      </div>
      <div role="group" aria-labelledby="sales-notice-h" className="border-sand-300 bg-cream-100 rounded-card border p-4 text-sm" data-testid="processor-notice">
        <p id="sales-notice-h" className="text-ink-900 font-semibold">
          {c.noticeTitle}
        </p>
        <p className="text-ink-700 mt-1">
          {c.notice(dpaHref).map((part, i) =>
            "link" in part ? (
              <a key={i} href={part.link.href} className="text-ink-900 font-medium underline underline-offset-4" target="_blank" rel="noopener">
                {part.link.label}
              </a>
            ) : (
              <span key={i}>{part.text}</span>
            ),
          )}
        </p>
        <CheckField label={c.noticeCheck} checked={notice} onChange={(v) => { setNotice(v); setError(null); }} name="notice" />
      </div>
      {partial && (
        <Alert tone="warn" title={c.partialTitle} testId="sales-partial">
          <p>{c.partialText(partial.map((p) => periodLabel(p, lang)).join(", "))}</p>
          <button type="button" className={buttonClasses({ variant: "secondary", size: "md", className: "mt-3 w-full sm:w-auto" })} onClick={() => void send(true)} disabled={loading}>
            {c.partialConfirm}
          </button>
        </Alert>
      )}
      {error && (
        <p role="alert" className="text-danger-700 text-sm font-medium wrap-anywhere" data-testid="sales-upload-error">
          {error}
        </p>
      )}
      {done && (
        <div role="status" className="border-sand-300 bg-cream-100 rounded-card text-ink-900 space-y-2 border p-4 text-sm" data-testid="sales-upload-result">
          <p className="font-semibold">{done.outcome === "duplicate" ? c.duplicate : c.done(done.months, done.rowsUsed)}</p>
          {skipped.length > 0 && (
            <p>
              {c.skipped} {skipped.map(([k, n]) => `${n} ${c.skipReason[k]}`).join("; ")}.
            </p>
          )}
          {done.warnings.length > 0 && (
            <ul className="list-disc space-y-1 pl-5">
              {done.warnings.map((w) => (
                <li key={w}>{c.warning[w]}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="mt-auto sm:w-56">
        <SubmitButton loading={loading} loadingLabel={c.uploading}>
          {c.submit}
        </SubmitButton>
      </div>
    </form>
  );
}
