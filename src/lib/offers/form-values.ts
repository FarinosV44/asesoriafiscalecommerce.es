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
  /** Tipo de la partida: honorario de ECC (por defecto) o suplido (gasto de terceros, informativo, sin IVA de ECC). */
  kind?: "fee" | "suplido";
}

/** Descuento de paquete sobre los honorarios (solo pago único): en porcentaje o en euros fijos, nunca sobre los suplidos. */
export type DiscountMode = "" | "percent" | "fixed";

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
  /** Idioma de la oferta (es, en): el del catálogo y el de los textos por defecto del descuento y del precio de entrada. No se guarda. */
  lang: string;
  discount_mode: string;
  /** Porcentaje («10» o «12,5») o euros sin IVA, según `discount_mode`. */
  discount_value: string;
  /** Texto de la línea de descuento; vacío = el de por defecto en el idioma de la oferta. */
  discount_label: string;
  /** Precio reducido de entrada por periodo (euros sin IVA) y número de periodos (cuotas mensuales o trimestrales). */
  intro_price: string;
  intro_periods: string;
  /** Límites propios del plan Empresa: entities, seats, storageMb, importsPerMonth (texto; «sin» = sin tope) y apiPrivate («», on, off). */
  limits: Record<string, string>;
}

export const OFFER_LIMIT_FIELDS = ["entities", "seats", "storageMb", "importsPerMonth", "apiPrivate"] as const;

export const emptyOfferItem = (kind: "fee" | "suplido" = "fee"): OfferFormItemValues => ({ description: "", quantity: "1", price: "", kind });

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
    lang: "es",
    discount_mode: "",
    discount_value: "",
    discount_label: "",
    intro_price: "",
    intro_periods: "",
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
