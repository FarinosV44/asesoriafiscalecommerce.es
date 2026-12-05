import { z } from "zod";

/**
 * Motivos de baja de Control (PLANUI, docs/BILLING.md): lista cerrada, la misma en la pantalla, en la acción de servidor, en la
 * tabla `subscription_events` (check) y en el `cancellation_details.feedback` de Stripe. Módulo PURO (sin servidor): lo importan la
 * pantalla, la acción y las pruebas. El motivo es obligatorio; el comentario, opcional y de 500 caracteres como mucho.
 */
export const CANCEL_REASONS = ["too_expensive", "low_volume", "missing_feature", "other_solution", "temporary", "technical", "other"] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number];

export const CANCEL_COMMENT_MAX = 500;

/** Lo que Stripe acepta en `cancellation_details.feedback`. */
export type StripeFeedback = "too_expensive" | "unused" | "missing_features" | "switched_service" | "low_quality" | "other";

export const STRIPE_FEEDBACK: Readonly<Record<CancelReason, StripeFeedback>> = {
  too_expensive: "too_expensive",
  low_volume: "unused",
  missing_feature: "missing_features",
  other_solution: "switched_service",
  temporary: "unused",
  technical: "low_quality",
  other: "other",
};

/** Alternativa que se enseña según el motivo (antes de confirmar): quedarse en Gratis conservando los datos, o pedir ayuda. */
export type CancelAlternative = "free" | "help";
export function alternativesFor(reason: CancelReason | null): CancelAlternative[] {
  switch (reason) {
    case "too_expensive":
    case "low_volume":
    case "temporary":
      return ["free"];
    case "technical":
    case "missing_feature":
    case "other_solution":
      return ["help"];
    default:
      return [];
  }
}

const Input = z.object({
  reason: z.enum(CANCEL_REASONS),
  comment: z
    .string()
    .optional()
    // El texto libre se normaliza: sin mitades sueltas de pareja Unicode (el SDK de Stripe y JSON las rechazan), sin caracteres de
    // control, sin espacios sobrantes y recortado al tope POR PUNTOS DE CÓDIGO (como `char_length` de la base de datos), no por
    // unidades UTF-16, para no partir un emoji.
    .transform((v) => Array.from((v ?? "").toWellFormed().replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim()).slice(0, CANCEL_COMMENT_MAX).join("").trim()),
});

export type CancelInput = { reason: CancelReason; comment: string | null };

/** Valida el formulario de baja: motivo de la lista cerrada (obligatorio) y comentario opcional. null = entrada no válida. */
export function parseCancelInput(raw: { reason: unknown; comment?: unknown }): CancelInput | null {
  const r = Input.safeParse({ reason: raw.reason, comment: typeof raw.comment === "string" ? raw.comment : undefined });
  return r.success ? { reason: r.data.reason, comment: r.data.comment || null } : null;
}
