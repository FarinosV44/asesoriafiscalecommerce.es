"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { sendCaseMessage } from "@/app/(plataforma)/app/(shell)/servicios/actions";
import { Alert } from "@/components/app/ui";
import { FormAlert, SubmitButton, TextField } from "@/components/ui/form";
import { servicesCopy } from "@/content/platform/services-copy";
import { CASE_BODY_MAX, cleanCaseText } from "@/lib/app/case-text";
import type { PlatformLang } from "@/lib/platform-lang";

/** Respuesta en una conversación: texto plano, validado aquí y en el servidor; `entityId` y `caseId` explícitos. Un solo botón principal. */
export function ReplyForm({ lang, entityId, caseId }: { lang: PlatformLang; entityId: string; caseId: string }) {
  const c = servicesCopy(lang).thread;
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFailed(null);
    setSent(false);
    if (!cleanCaseText(body).ok) {
      setError(c.errors.invalid);
      return ref.current?.focus();
    }
    setError(null);
    setLoading(true);
    const r = await sendCaseMessage({ entityId, caseId, body }).catch(() => null);
    setLoading(false);
    if (!r) return setFailed(c.errors.unavailable);
    if (!r.ok) {
      if (r.code === "invalid") {
        setError(c.errors.invalid);
        return ref.current?.focus();
      }
      return setFailed(c.errors[r.code === "ineligible" || r.code === "daily_limit" ? "unavailable" : r.code]);
    }
    setBody("");
    setSent(true);
    router.refresh();
  }

  return (
    <form className="max-w-3xl space-y-5" noValidate onSubmit={submit} data-testid="reply-form">
      <TextField label={c.replyLabel} multiline rows={5} value={body} onChange={(v) => { setBody(v); if (error) setError(null); }} error={error} hint={c.replyHint(CASE_BODY_MAX)} maxLength={CASE_BODY_MAX} inputRef={(el) => void (ref.current = el)} />
      {sent && (
        <Alert tone="success" testId="reply-sent">
          {c.sent}
        </Alert>
      )}
      {failed && <FormAlert>{failed}</FormAlert>}
      <SubmitButton loading={loading} loadingLabel={c.sending}>
        {c.send}
      </SubmitButton>
    </form>
  );
}
