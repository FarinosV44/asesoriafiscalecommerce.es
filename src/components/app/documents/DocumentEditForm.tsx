"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { deleteDocument, updateDocument } from "@/app/(plataforma)/app/documents-actions";
import { Card } from "@/components/app/ui/card";
import { FormAlert, SelectField, SubmitButton, TextField } from "@/components/ui/form";
import { buttonClasses } from "@/components/ui/button";
import { documentsCopy } from "@/content/platform/documents-copy";
import { DOCUMENT_CATEGORIES, MAX_TITLE_LENGTH } from "@/lib/documents/rules";
import type { PlatformLang } from "@/lib/platform-lang";

type Field = "title" | "category" | "expiresOn";

/**
 * Edición y borrado de un documento (solo rol member o superior y solo lo que el cliente gestiona; la página no lo pinta si no, y las
 * acciones lo comprueban otra vez). Cada acción lleva `entityId` y `documentId` explícitos. El borrado pide confirmación en la propia
 * página (sin `window.confirm`): el botón abre un bloque con «Sí, borrarlo» y «Conservarlo»; al confirmar se vuelve a la lista.
 */
export function DocumentEditForm({ lang, entityId, documentId, initial, editable, canDelete }: { lang: PlatformLang; entityId: string; documentId: string; initial: { title: string; category: string; expiresOn: string }; editable: boolean; canDelete: boolean }) {
  const c = documentsCopy(lang);
  const router = useRouter();
  const [title, setTitle] = useState(initial.title);
  const [category, setCategory] = useState(initial.category);
  const [expiresOn, setExpiresOn] = useState(initial.expiresOn);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const confirmRef = useRef<HTMLButtonElement | null>(null);
  const openRef = useRef<HTMLButtonElement | null>(null);

  const options = DOCUMENT_CATEGORIES.map((k) => ({ value: k, label: c.categories[k] })).sort((a, b) => a.label.localeCompare(b.label, lang));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setFailed(null);
    setSaved(false);
    const found: Partial<Record<Field, string>> = {};
    if (!title.trim()) found.title = c.errors.title_required;
    else if (Array.from(title.trim()).length > MAX_TITLE_LENGTH) found.title = c.errors.title_long;
    setErrors(found);
    if (found.title) return titleRef.current?.focus();
    setSaving(true);
    const r = await updateDocument({ entityId, documentId, title, category, expiresOn }).catch(() => ({ ok: false as const, code: "failed" as const, message: c.errors.failed, field: undefined }));
    setSaving(false);
    if (!r.ok) {
      if (r.field === "title" || r.field === "category" || r.field === "expiresOn") return setErrors({ [r.field]: r.message });
      return setFailed(r.message);
    }
    setSaved(true);
    router.refresh();
  }

  async function remove() {
    if (deleting) return;
    setDeleting(true);
    setDeleteError(null);
    const r = await deleteDocument({ entityId, documentId }).catch(() => ({ ok: false as const, code: "failed" as const, message: c.errors.failed }));
    setDeleting(false);
    if (!r.ok) return setDeleteError(r.message);
    router.push("/app/documentos/?deleted=1");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {editable && (
      <form noValidate onSubmit={save} data-testid="document-edit-form">
        <Card title={c.detail.editTitle}>
          <div className="max-w-xl space-y-5">
            <TextField label={c.detail.name} value={title} onChange={(v) => (setTitle(v), setSaved(false))} error={errors.title} maxLength={MAX_TITLE_LENGTH + 40} inputRef={(el) => void (titleRef.current = el as HTMLInputElement | null)} />
            <SelectField label={c.detail.category} options={options} value={category} onChange={(v) => (setCategory(v), setSaved(false))} error={errors.category} placeholder={c.upload.categoryPlaceholder} />
            <TextField label={c.detail.expires} optional type="date" value={expiresOn} onChange={(v) => (setExpiresOn(v), setSaved(false))} error={errors.expiresOn} hint={c.detail.expiresHint} />
            {failed && <FormAlert>{failed}</FormAlert>}
            {saved && (
              <p role="status" className="border-success-700/30 bg-success-50 text-success-700 rounded-card border p-3.5 font-medium" data-testid="document-saved">
                {c.detail.saved}
              </p>
            )}
            <div className="sm:max-w-xs">
              <SubmitButton loading={saving} loadingLabel={c.detail.saving}>
                {c.detail.save}
              </SubmitButton>
            </div>
          </div>
        </Card>
      </form>
      )}

      {canDelete && (
        <Card title={c.detail.deleteTitle} description={c.detail.deleteText}>
          {!confirming ? (
            <button
              ref={openRef}
              type="button"
              className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}
              onClick={() => {
                setConfirming(true);
                setDeleteError(null);
                queueMicrotask(() => confirmRef.current?.focus());
              }}
              data-testid="document-delete"
            >
              {c.detail.delete}
            </button>
          ) : (
            <div role="group" aria-labelledby="delete-confirm-title" className="border-danger-700/35 bg-danger-50 rounded-card space-y-3 border p-4" data-testid="document-delete-confirm">
              <p id="delete-confirm-title" className="font-semibold">
                {c.detail.deleteConfirmTitle}
              </p>
              <p className="text-ink-700">{c.detail.deleteConfirmText}</p>
              {deleteError && (
                <p role="alert" className="text-danger-700 font-medium">
                  {deleteError}
                </p>
              )}
              <div className="flex flex-col gap-3 sm:flex-row">
                <button ref={confirmRef} type="button" className={buttonClasses({ variant: "secondary", className: "w-full sm:w-auto" })} onClick={remove} aria-disabled={deleting} aria-busy={deleting} data-testid="document-delete-yes">
                  {deleting ? c.detail.deleting : c.detail.deleteConfirm}
                </button>
                <button
                  type="button"
                  className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}
                  aria-disabled={deleting}
                  onClick={() => {
                    setConfirming(false);
                    queueMicrotask(() => openRef.current?.focus());
                  }}
                >
                  {c.detail.cancel}
                </button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
