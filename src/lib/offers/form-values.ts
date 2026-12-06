/**
 * Valores en bruto (texto) del formulario de oferta del backoffice. Es lo que la acción devuelve al navegador si algo no valida, para
 * que no se pierda lo escrito, y lo que el formulario precarga al editar un borrador. Módulo puro y sin dependencias: lo comparten
 * el servidor y el componente del navegador.
 */
export interface OfferFormItemValues {
  description: string;
  quantity: string;
  /** Importe unitario en euros SIN IVA, como lo escribe una persona («900,00»). */
  price: string;
}

export interface OfferFormValues {
  recipient_email: string;
  recipient_name: string;
  title: string;
  billing_interval: string;
  grants_plan: string;
  engagement_template: string;
  conditions: string;
  validity_days: string;
  items: OfferFormItemValues[];
  /** Límites propios del plan Empresa: entities, seats, storageMb, importsPerMonth (texto; «sin» = sin tope) y apiPrivate («», on, off). */
  limits: Record<string, string>;
}

export const OFFER_LIMIT_FIELDS = ["entities", "seats", "storageMb", "importsPerMonth", "apiPrivate"] as const;

export const emptyOfferItem = (): OfferFormItemValues => ({ description: "", quantity: "1", price: "" });

export function emptyOfferForm(): OfferFormValues {
  return {
    recipient_email: "",
    recipient_name: "",
    title: "",
    billing_interval: "one_off",
    grants_plan: "",
    engagement_template: "",
    conditions: "",
    validity_days: "30",
    items: [emptyOfferItem(), emptyOfferItem()],
    limits: { entities: "", seats: "", storageMb: "", importsPerMonth: "", apiPrivate: "" },
  };
}

/** Estado que devuelven las acciones de crear y editar (useActionState): nada o un error con lo escrito. */
export type OfferFormState = { error: string; values: OfferFormValues; /** Fila (desde 0) a la que se refiere el error de una partida. */ row?: number } | null;

/** Resultado de enviar o reenviar (useActionState). El enlace en claro se entrega UNA vez, a la pantalla de quien envía: no se guarda ni se registra. */
export type SendOfferState =
  | { ok: true; url: string; reference: string; resend: boolean; expiresAt: string; delivery: "sent" | "disabled" | "skipped" | "duplicate" | "suppressed" | "failed" }
  | { ok: false; notice: string }
  | null;
