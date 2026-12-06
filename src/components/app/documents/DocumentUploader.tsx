"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { Card } from "@/components/app/ui/card";
import { SelectField, TextField, FormAlert } from "@/components/ui/form";
import { buttonClasses } from "@/components/ui/button";
import { documentsCopy, type DocErrorCode } from "@/content/platform/documents-copy";
import { DOCUMENT_CATEGORIES, formatBytes, MAX_FILE_BYTES, MAX_TITLE_LENGTH, titleFromFileName } from "@/lib/documents/rules";
import type { PlatformLang } from "@/lib/platform-lang";

type FieldName = "file" | "title" | "category" | "expiresOn";
const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";

interface ServerAnswer {
  ok?: boolean;
  id?: string;
  title?: string;
  code?: DocErrorCode;
  message?: string;
  field?: FieldName;
}

/**
 * Subida de un documento (D8). El archivo viaja por `POST /api/app/upload/documentos/?entity=<uuid>` (multipart, XMLHttpRequest para
 * tener el progreso): una acción de servidor no sirve porque el proxy trunca cuerpos de más de 128 KB. El servidor comprueba de nuevo
 * todo (tipo real por los bytes, tamaño, rol, topes); lo de aquí solo ahorra un viaje con el tamaño y avisa del campo con error.
 * Accesible: el archivo y los campos tienen etiqueta, el progreso es un `<progress>` con texto, el resultado y los errores se anuncian
 * (`role="status"` y `role="alert"`) y el foco va al primer campo con error.
 */
export function DocumentUploader({ lang, entityId }: { lang: PlatformLang; entityId: string }) {
  const c = documentsCopy(lang);
  const router = useRouter();
  const fileId = useId();
  const hintId = `${fileId}-hint`;
  const errId = `${fileId}-err`;
  const fileRef = useRef<HTMLInputElement | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [titleEdited, setTitleEdited] = useState(false);
  const [category, setCategory] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const categoryRef = useRef<HTMLSelectElement | null>(null);
  const dateRef = useRef<HTMLInputElement | null>(null);

  const categoryOptions = DOCUMENT_CATEGORIES.map((k) => ({ value: k, label: c.categories[k] })).sort((a, b) => a.label.localeCompare(b.label, lang));

  function pick(f: File | null) {
    setFile(f);
    setDone(null);
    setFailure(null);
    setErrors({});
    if (f && !titleEdited) setTitle(titleFromFileName(f.name, ""));
  }

  function reset() {
    setFile(null);
    setTitle("");
    setTitleEdited(false);
    setCategory("");
    setExpiresOn("");
    setPct(0);
    if (fileRef.current) fileRef.current.value = "";
  }

  function focusField(field: FieldName) {
    const el = { file: fileRef.current, title: titleRef.current, category: categoryRef.current, expiresOn: dateRef.current }[field];
    el?.focus();
  }

  function fail(answer: ServerAnswer) {
    const message = answer.message || c.errors.failed;
    if (answer.field) {
      setErrors({ [answer.field]: message });
      const field = answer.field;
      setTimeout(() => focusField(field), 0);
    } else setFailure(message);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    // Sin `disabled` en el botón (un botón que se desactiva al enviar le quita el foco a quien usa el teclado): aquí se ignora el segundo envío.
    if (busy) return;
    setFailure(null);
    setDone(null);
    const found: Partial<Record<FieldName, string>> = {};
    if (!file) found.file = c.upload.chooseFile;
    else if (file.size === 0) found.file = c.errors.empty;
    else if (file.size > MAX_FILE_BYTES) found.file = c.errors.too_large;
    if (!category) found.category = c.errors.category_invalid;
    if (title.trim().length > MAX_TITLE_LENGTH) found.title = c.errors.title_long;
    setErrors(found);
    const first = (["file", "title", "category", "expiresOn"] as const).find((f) => found[f]);
    if (first) return focusField(first);
    if (!file) return;

    const body = new FormData();
    body.set("file", file);
    body.set("title", title.trim());
    body.set("category", category);
    body.set("expiresOn", expiresOn);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/app/upload/documentos/?entity=${encodeURIComponent(entityId)}`);
    xhr.responseType = "json";
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) setPct(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
    };
    xhr.onerror = xhr.ontimeout = () => {
      setBusy(false);
      fail({ message: c.errors.unavailable });
    };
    xhr.onload = () => {
      setBusy(false);
      const answer = (xhr.response && typeof xhr.response === "object" ? xhr.response : {}) as ServerAnswer;
      if (xhr.status === 201 && answer.ok) {
        setDone(answer.title ?? title);
        reset();
        router.refresh();
        return;
      }
      fail(answer);
    };
    xhr.timeout = 120_000;
    setPct(0);
    setBusy(true);
    xhr.send(body);
  }

  return (
    <Card id="subir" title={c.upload.title} description={c.upload.lead}>
      <p className="text-ink-700 mb-5 max-w-xl text-sm" data-testid="document-upload-resaved">
        {c.upload.resaved}
      </p>
      <form className="max-w-xl space-y-5" noValidate onSubmit={submit} data-testid="document-upload-form">
        <div>
          <label htmlFor={fileId} className="form-label">
            {c.upload.file}
          </label>
          <input
            id={fileId}
            ref={fileRef}
            type="file"
            accept={ACCEPT}
            className="form-input file:bg-cream-200 file:text-ink-900 cursor-pointer py-2 file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:px-4 file:py-1.5 file:font-semibold"
            aria-invalid={errors.file ? true : undefined}
            aria-describedby={[hintId, errors.file ? errId : null].filter(Boolean).join(" ")}
            onChange={(e) => pick(e.target.files?.[0] ?? null)}
            data-testid="document-file"
          />
          <p id={hintId} className="form-hint">
            {file ? c.upload.fileChosen(file.name, formatBytes(file.size, lang)) : c.upload.fileHint}
          </p>
          {errors.file && (
            <p id={errId} className="form-error" data-testid="document-file-error">
              <span>{errors.file}</span>
            </p>
          )}
        </div>
        <TextField
          label={c.upload.name}
          optional
          value={title}
          onChange={(v) => {
            setTitle(v);
            setTitleEdited(true);
          }}
          error={errors.title}
          hint={c.upload.nameHint}
          maxLength={MAX_TITLE_LENGTH + 40}
          inputRef={(el) => void (titleRef.current = el as HTMLInputElement | null)}
        />
        <SelectField label={c.upload.category} placeholder={c.upload.categoryPlaceholder} options={categoryOptions} value={category} onChange={setCategory} error={errors.category} inputRef={(el) => void (categoryRef.current = el)} />
        <TextField label={c.upload.expires} optional type="date" value={expiresOn} onChange={setExpiresOn} error={errors.expiresOn} hint={c.upload.expiresHint} inputRef={(el) => void (dateRef.current = el as HTMLInputElement | null)} />
        {busy && (
          <div role="status" data-testid="document-progress">
            <label htmlFor={`${fileId}-p`} className="text-ink-700 mb-1 block text-sm font-semibold">
              {c.upload.progress(pct)}
            </label>
            <progress id={`${fileId}-p`} className="accent-ink-900 h-2 w-full" max={100} value={pct} />
          </div>
        )}
        {failure && <FormAlert>{failure}</FormAlert>}
        {done && (
          <p role="status" className="border-success-700/30 bg-success-50 text-success-700 rounded-card border p-3.5 font-medium" data-testid="document-uploaded">
            {c.upload.done(done)}
          </p>
        )}
        <button type="submit" className={buttonClasses({ size: "lg", className: "w-full sm:w-auto" })} aria-disabled={busy} aria-busy={busy} data-testid="document-submit">
          {busy ? c.upload.uploading : c.upload.submit}
        </button>
      </form>
    </Card>
  );
}
