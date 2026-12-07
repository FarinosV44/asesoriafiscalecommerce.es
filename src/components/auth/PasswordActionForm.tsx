"use client";

import { useActionState, useState } from "react";
import { FormAlert, SubmitButton, TextField } from "@/components/ui/form";

/** Estado que devuelve la acción: un código cerrado (el texto lo trae `labels.errors`). */
export interface PasswordActionState {
  error?: string;
}

export interface PasswordActionLabels {
  label: string;
  help: string;
  submit: string;
  checking: string;
  /** Texto por código de error de la acción; un código desconocido usa `fallback`. */
  errors: Record<string, string>;
  fallback: string;
}

/**
 * Formulario genérico de una sola contraseña que envía una acción de servidor. NO sabe para qué sirve: el servidor le pasa la acción y todos
 * los textos como propiedades, y solo lo pinta cuando la opción existe para esa persona, así que ningún texto propio llega al JavaScript
 * del navegador de nadie más (docs/DECISIONS.md, D-085). El campo no se autocompleta ni se ofrece guardarlo junto a la contraseña de la
 * cuenta (`autoComplete="off"`) y se vacía tras un fallo; el error se anuncia con role="alert".
 */
export function PasswordActionForm({ action, labels }: { action: (prev: PasswordActionState, data: FormData) => Promise<PasswordActionState>; labels: PasswordActionLabels }) {
  const [password, setPassword] = useState("");
  const [state, formAction, pending] = useActionState<PasswordActionState, FormData>(async (prev, data) => {
    const next = await action(prev, data);
    if (next.error) setPassword("");
    return next;
  }, {});
  return (
    <form action={formAction} className="space-y-5">
      <TextField label={labels.label} name="password" type="password" value={password} onChange={setPassword} autoComplete="off" maxLength={512} hint={labels.help} />
      {state.error && <FormAlert>{labels.errors[state.error] ?? labels.fallback}</FormAlert>}
      <SubmitButton loading={pending} loadingLabel={labels.checking}>
        {labels.submit}
      </SubmitButton>
    </form>
  );
}
