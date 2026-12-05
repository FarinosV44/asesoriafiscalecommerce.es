/**
 * Errores explícitos de las ofertas. La base de datos responde con mensajes estables (`offer_*`, `permission denied`); aquí se
 * traducen a códigos que la capa de arriba (admin, página pública, webhook) puede tratar sin leer texto de Postgres, y lo que se
 * registra nunca incluye valores (correos, condiciones, tokens): solo el código y el principio del mensaje.
 */
export type OfferErrorCode =
  | "invalid" // datos no válidos (también: token mal formado)
  | "not_found" // no existe (o no es de quien lo pide: misma respuesta)
  | "not_available" // existe pero ya no se puede aceptar: caducada, cancelada, ya aceptada por otra cuenta
  | "not_editable" // solo los borradores se editan
  | "not_sendable"
  | "not_cancellable"
  | "not_payable"
  | "session_mismatch"
  | "email_mismatch" // la cuenta no es la del destinatario ni administra la empresa de la oferta
  | "entity_forbidden"
  | "forbidden" // sin permiso (no es administrador)
  | "unavailable"; // fallo de infraestructura: reintentar

export class OfferError extends Error {
  constructor(
    readonly code: OfferErrorCode,
    /** Pista no sensible de la base (estado de origen, campo), si la hay. */
    readonly hint?: string,
  ) {
    super(`offer_${code}`);
    this.name = "OfferError";
  }
}

interface DbError {
  message?: string;
  code?: string;
  hint?: string;
}

const BY_MESSAGE: [RegExp, OfferErrorCode][] = [
  [/offer_invalid_data|offer_invalid_items|offer_amount_mismatch/, "invalid"],
  [/offer_not_found/, "not_found"],
  [/offer_not_available/, "not_available"],
  [/offer_not_editable/, "not_editable"],
  [/offer_not_sendable/, "not_sendable"],
  [/offer_not_cancellable/, "not_cancellable"],
  [/offer_not_payable/, "not_payable"],
  [/offer_session_mismatch/, "session_mismatch"],
  [/offer_email_mismatch/, "email_mismatch"],
  [/offer_entity_forbidden/, "entity_forbidden"],
  [/permission denied/, "forbidden"],
];

/** Mensaje apto para el registro: solo si es corto y sencillo (letras, cifras, espacios y _ . : -); lo demás (comillas, @, paréntesis: podrían ser valores del cliente) sale como [redacted]. */
const scrub = (m: string) => (/^[A-Za-z0-9_ .:-]{1,80}$/.test(m) ? m : "[redacted]");

/** Traduce el error de una RPC. Los de restricción de fila (22023, 23xxx) son datos no válidos; lo demás, indisponibilidad. */
export function offerErrorFrom(fn: string, error: DbError): OfferError {
  const message = error.message ?? "";
  for (const [re, code] of BY_MESSAGE) if (re.test(message)) return new OfferError(code, error.hint);
  if (error.code === "22023" || error.code === "23514" || error.code === "23505" || error.code === "22P02") return new OfferError("invalid");
  console.error("[offers]", fn, error.code ?? "", scrub(message));
  return new OfferError("unavailable");
}
