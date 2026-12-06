"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/**
 * Botón de envío que se desactiva mientras el formulario está en curso: un doble clic no repite la acción (enviar un correo, pedir una
 * devolución). La acción del servidor sigue siendo idempotente donde importa; esto evita además el segundo envío de la misma pantalla.
 */
export function SubmitButton({ children, className, pendingLabel, name, value, formNoValidate }: { children: ReactNode; className: string; pendingLabel?: string; name?: string; value?: string; formNoValidate?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={name} value={value} formNoValidate={formNoValidate} disabled={pending} aria-disabled={pending} className={className}>
      {pending ? (pendingLabel ?? children) : children}
    </button>
  );
}
