/**
 * Etiqueta CERRADA de un error de procesado de evento (módulo puro, sin E/S). `stripe_webhook_events.last_error` guarda lo que
 * pasó para poder reprocesar, pero un mensaje de excepción puede llevar texto de Stripe o de Postgres (valores, nombres): no se
 * guarda ni se pinta tal cual. Se queda con el prefijo anterior al primer «:» —las claves propias del código
 * («service_payment_amount_mismatch», «subscriptions update»)— si tiene forma de etiqueta (letras, cifras, espacio, «_», «.», «-»,
 * hasta 60 caracteres), y con el código de la excepción (de Stripe o SQLSTATE de Postgres) si tiene forma de código. Lo demás es
 * «error».
 */
const LABEL = /^[A-Za-z][A-Za-z0-9_ .-]{0,59}$/;
const CODE = /^[A-Za-z0-9_]{1,40}$/;
export const UNCLASSIFIED = "error";

function labelOf(message: string): string | null {
  const prefix = message.split(":")[0]?.trim() ?? "";
  return LABEL.test(prefix) ? prefix : null;
}

/** Lo que se guarda en `last_error` al fallar un evento: «etiqueta» o «etiqueta: CÓDIGO». */
export function closedErrorCode(e: unknown): string {
  const label = labelOf(e instanceof Error ? e.message : "") ?? UNCLASSIFIED;
  const raw = (e as { code?: unknown } | null)?.code;
  const code = typeof raw === "string" && CODE.test(raw) ? raw : null;
  return code ? `${label}: ${code}` : label;
}

/**
 * Lo que se pinta en pantalla de un `last_error` guardado (también el de filas antiguas, que pueden llevar un mensaje libre):
 * siempre una etiqueta cerrada, nunca el texto tal cual.
 */
export function errorLabel(raw: string | null | undefined): string {
  if (!raw) return "";
  const [head, ...rest] = raw.split(":");
  const label = labelOf(head ?? "");
  if (!label) return UNCLASSIFIED;
  const code = rest.join(":").trim();
  return CODE.test(code) ? `${label} · ${code}` : label;
}
