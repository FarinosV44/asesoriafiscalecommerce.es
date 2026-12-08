import type { OfferInterval, OfferStatus } from "./schema";

/**
 * Textos del backoffice para las ofertas (español, interno). Módulo puro: estados, periodicidades, tono de cada estado y los avisos
 * cerrados (`?r=`) de las pantallas. Nunca se pinta un mensaje de la base de datos ni de Stripe: solo estas claves (docs/OFFERS.md).
 */
export const STATUS_LABEL: Record<OfferStatus, string> = {
  draft: "Borrador",
  sent: "Enviada",
  viewed: "Vista",
  accepted: "Aceptada",
  paid: "Pagada",
  declined: "Rechazada",
  refunded: "Devuelta",
  expired: "Caducada",
  cancelled: "Cancelada",
};

export type StatusTone = "neutral" | "info" | "danger" | "warning" | "success";
export const STATUS_TONE: Record<OfferStatus, StatusTone> = {
  draft: "neutral",
  sent: "info",
  viewed: "info",
  accepted: "warning",
  paid: "success",
  declined: "danger",
  refunded: "neutral",
  expired: "neutral",
  cancelled: "neutral",
};

/** Qué significa cada estado, en una frase (para la ficha). */
export const STATUS_HELP: Record<OfferStatus, string> = {
  draft: "Aún no se ha enviado: se puede editar.",
  sent: "Enviada al destinatario; todavía no la ha abierto.",
  viewed: "El destinatario ha abierto el enlace.",
  accepted: "Aceptada con una cuenta; pendiente de pago.",
  paid: "Pagada. El encargo no empieza hasta que lo aceptemos (D-045).",
  declined: "Encargo rechazado tras el pago: hay que devolver el importe íntegro.",
  refunded: "Importe devuelto: oferta cerrada.",
  expired: "El enlace venció sin aceptarse.",
  cancelled: "Cancelada por el personal o por falta de pago.",
};

export const INTERVAL_LABEL: Record<OfferInterval, string> = {
  one_off: "Pago único",
  month: "Mensual",
  quarter: "Trimestral",
  year: "Anual",
};

/** «/ mes» tras el importe de una cuota. */
export const INTERVAL_SUFFIX: Record<OfferInterval, string> = { one_off: "", month: " al mes", quarter: " al trimestre", year: " al año" };

export const isOfferStatus = (v: unknown): v is OfferStatus => typeof v === "string" && Object.hasOwn(STATUS_LABEL, v);
export const isOfferInterval = (v: unknown): v is OfferInterval => typeof v === "string" && Object.hasOwn(INTERVAL_LABEL, v);

/** Motivo de cancelación del sistema (barrido de caducidad): texto fijo, no el de una persona. */
export const SYSTEM_CANCEL_REASON: Record<string, string> = {
  auto_unpaid: "Aceptada y sin pagar tras 14 días (cancelación automática)",
  auto_stale_draft: "Borrador sin tocar durante 90 días (cancelación automática)",
};

/** Avisos de la lista y de la ficha (`?r=`). Cerrados: la clave viaja en la URL, el texto sale de aquí. */
export type Notice = { tone: "ok" | "error"; text: string };
export const OFFER_NOTICES: Record<string, Notice> = {
  creada: { tone: "ok", text: "Borrador creado. Revísalo y envíalo cuando esté listo." },
  guardada: { tone: "ok", text: "Cambios guardados." },
  cancelada: { tone: "ok", text: "Oferta cancelada. El enlace deja de valer." },
  "cancelada-sin-cambio": { tone: "ok", text: "La oferta ya estaba cancelada." },
  "cancelada-pago-en-curso": {
    tone: "error",
    text: "Oferta cancelada, pero hay un pago en curso (método asíncrono sin liquidar): el dinero llegará igualmente y el webhook lo devolverá. Compruébalo en Stripe.",
  },
  "cancelada-stripe-fallo": {
    tone: "error",
    text: "Oferta cancelada, pero no se han podido caducar todas las sesiones de pago en Stripe. Caducan solas en 24 horas como mucho; si alguna se pagara, el cobro se devuelve.",
  },
  "confirmar-reenvio": { tone: "error", text: "Un reenvío genera un enlace nuevo y deja sin valor el que ya tiene el destinatario: marca la casilla para confirmarlo." },
  "confirmar-devolucion": { tone: "error", text: "Marca la casilla para confirmar que se devuelve el cobro íntegro y que no se puede deshacer." },
  "confirmar-baja": { tone: "error", text: "Marca la casilla para confirmar que se cancela la cuota y que no se puede deshacer." },
  "confirmar-pago": {
    tone: "error",
    text: "Hay un pago en curso: marca la casilla para confirmar que quieres cancelar de todos modos.",
  },
  rechazada: { tone: "ok", text: "Encargo rechazado. Se ha pedido la devolución íntegra en Stripe; cuando Stripe la confirme, la oferta pasará a «Devuelta»." },
  "rechazada-sin-stripe": {
    tone: "error",
    text: "Encargo rechazado, pero Stripe no está configurado en este entorno: hay que devolver el importe a mano en Stripe.",
  },
  "rechazada-sin-pago": {
    tone: "error",
    text: "Encargo rechazado, pero la oferta no tiene registrado el pago en Stripe (PaymentIntent): busca el cobro en Stripe y devuélvelo a mano.",
  },
  "rechazada-stripe-fallo": {
    tone: "error",
    text: "Encargo rechazado, pero no se ha podido pedir la devolución a Stripe. Usa «Reintentar la devolución» en la ficha (es seguro repetirlo: no se devuelve dos veces) o devuélvelo a mano en Stripe.",
  },
  "rechazada-sin-cambio": { tone: "ok", text: "La oferta ya estaba rechazada; se ha vuelto a comprobar la devolución." },
  "cuota-cancelada": { tone: "ok", text: "Baja de la cuota pedida a Stripe (marcada antes como baja iniciada por ECC). Consta como pendiente de confirmar hasta que Stripe avise de la cancelación." },
  "cuota-sin-stripe": { tone: "error", text: "Stripe no está configurado en este entorno: no se ha marcado ni cancelado nada." },
  "cuota-fallo": { tone: "error", text: "No se ha podido cancelar la cuota en Stripe. Es seguro repetirlo." },
  "cuota-no-aplica": { tone: "error", text: "Esta oferta no tiene una cuota activa que cancelar." },
  anonimizada: { tone: "ok", text: "Oferta anonimizada: correo, nombre, condiciones y motivos borrados." },
  "anonimizada-sin-cambio": { tone: "ok", text: "La oferta ya estaba anonimizada." },
  "no-borrable-vivo": { tone: "error", text: "No se puede anonimizar: la oferta sigue viva. Cancélala primero o espera a que termine." },
  "no-borrable-plazo": { tone: "error", text: "No se puede anonimizar todavía: una oferta con dinero se conserva el plazo legal (6 años, provisional)." },
  "no-editable": { tone: "error", text: "Solo se pueden editar los borradores." },
  "huecos-sin-completar": { tone: "error", text: "La oferta aún tiene huecos {{…}} sin rellenar en el título, las partidas o las condiciones: edítala, complétalos y vuelve a enviarla." },
  "no-enviable": { tone: "error", text: "Esta oferta ya no se puede enviar ni reenviar (caducada, cancelada o cerrada). Crea otra." },
  "no-cancelable": { tone: "error", text: "Esta oferta ya no se puede cancelar (tiene dinero: se rechaza el encargo y se devuelve)." },
  "no-rechazable": { tone: "error", text: "Solo se puede rechazar el encargo de una oferta pagada." },
  "recurrente-bloqueado": {
    tone: "error",
    text: "Las ofertas recurrentes (mensual, trimestral o anual) están cerradas hasta que el portal de Stripe deje de permitir al cliente cancelar la cuota (unidad PLANUI). Usa pago único.",
  },
  "limite-uso": { tone: "error", text: "Demasiadas acciones seguidas. Espera unos minutos y vuelve a intentarlo." },
  "no-existe": { tone: "error", text: "La oferta no existe." },
  "contenido-cambiado": { tone: "error", text: "La oferta se ha modificado desde que abriste la ficha: recárgala, revisa el contenido y vuelve a enviarla." },
  "error-estado": { tone: "error", text: "El estado de la oferta ha cambiado: recarga la ficha y vuelve a intentarlo." },
  error: { tone: "error", text: "No se ha podido completar la operación. Inténtalo de nuevo; si persiste, mira el estado del sistema." },
};

/** Errores del formulario de oferta (clave → texto). Los devuelve la acción como estado, nunca como texto del navegador. */
export const OFFER_FORM_ERRORS: Record<string, string> = {
  correo: "Escribe un correo válido para el destinatario (sin espacios, como mucho 254 caracteres).",
  nombre: "El nombre del destinatario no puede pasar de 120 caracteres.",
  titulo: "El título es obligatorio y no puede pasar de 200 caracteres.",
  partidas: "Añade al menos una partida (hasta 20), con descripción, cantidad e importe.",
  descripcion: "Cada partida necesita una descripción de hasta 200 caracteres.",
  cantidad: "La cantidad de cada partida es un entero entre 1 y 100.",
  importe: "El importe de cada partida debe ser un importe válido en euros, sin IVA (por ejemplo 900 o 1.234,50), de al menos 0,01 €.",
  total: "El total de la oferta no puede pasar de 1.000.000,00 € (sin IVA).",
  huecos: "Completa los huecos {{…}} antes de guardar: el título, las partidas o las condiciones aún llevan texto entre dobles llaves sin rellenar.",
  "demasiadas-partidas": "Una oferta admite como mucho 20 líneas y el descuento o el precio de entrada cuentan como una: quita alguna partida.",
  "sin-honorarios": "Añade al menos un honorario de ECC: una oferta solo de suplidos no tiene nada que cobrar.",
  descuento: "El descuento no es válido: elige porcentaje (de 0,01 a 99,99) o euros, y que sea menor que los honorarios. Nunca se aplica a los suplidos.",
  "descuento-texto": "El texto de la línea de descuento no puede pasar de 200 caracteres.",
  "descuento-recurrente": "El descuento de paquete solo vale en pago único. Para una cuota usa el precio reducido de entrada.",
  "entrada-periodicidad": "El precio reducido de entrada solo vale en cuotas mensuales o trimestrales.",
  "entrada-periodos": "Los periodos de precio reducido son un entero de 1 a 12 meses, o de 1 a 4 trimestres (como mucho 12 meses).",
  "entrada-precio": "El precio reducido de entrada debe ser un importe válido, menor que la cuota normal (suma de los honorarios), sin IVA.",
  periodicidad: "Elige una periodicidad válida.",
  plan: "El plan incluido no es válido.",
  limites: "Algún límite del plan no es válido: usa enteros entre 0 y 10.000.000, o «sin» en empresas y usuarios. Los límites solo valen con el plan Empresa.",
  plantilla: "La plantilla de encargo solo admite minúsculas, cifras y guiones (hasta 60 caracteres).",
  condiciones: "Las condiciones no pueden pasar de 8.000 caracteres.",
  vigencia: "La vigencia del enlace es de 1 a 90 días.",
  "recurrente-bloqueado": OFFER_NOTICES["recurrente-bloqueado"]!.text,
  "no-editable": OFFER_NOTICES["no-editable"]!.text,
  "limite-uso": OFFER_NOTICES["limite-uso"]!.text,
  error: "No se ha podido guardar la oferta. Inténtalo de nuevo; si persiste, mira el estado del sistema.",
};
