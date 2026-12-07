"use client";

import { useActionState, useState } from "react";
import { submitBackupPassword, type BackupState } from "@/app/(plataforma)/(acceso)/acceso/mfa/backup-actions";
import { FormAlert, SubmitButton, TextField } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Formulario de la contraseña de emergencia (D-085): acción de servidor con formulario nativo (se envía sin JavaScript). El campo es
 * de contraseña para que el gestor la reconozca, no se autocompleta y se vacía tras un fallo; el error se anuncia con role="alert".
 */
export function BackupPasswordForm({ lang }: { lang: PlatformLang }) {
  const copy = authCopy(lang).backup;
  const [password, setPassword] = useState("");
  const [state, action, pending] = useActionState<BackupState, FormData>(async (prev, data) => {
    const next = await submitBackupPassword(prev, data);
    if (next.error) setPassword("");
    return next;
  }, {});
  return (
    <form action={action} className="space-y-5">
      <TextField label={copy.label} name="password" type="password" value={password} onChange={setPassword} autoComplete="off" maxLength={512} hint={copy.help} />
      {state.error && <FormAlert>{state.error === "locked" ? copy.locked : copy.failed}</FormAlert>}
      <SubmitButton loading={pending} loadingLabel={copy.checking}>
        {copy.submit}
      </SubmitButton>
    </form>
  );
}
