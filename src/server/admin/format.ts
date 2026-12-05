/** Formato de fechas del backoffice: siempre hora de Madrid, "dd/mm/aaaa hh:mm". Puro (se prueba con vitest). */
const DATE_TIME = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const DATE = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric" });

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : DATE_TIME.format(d).replace(",", "");
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : DATE.format(d);
}

/**
 * Enlace mailto: con la dirección y el asunto codificados. La dirección viene de un formulario público: sin codificar,
 * «a@b.es?bcc=otra@x.es&body=…» añadiría cabeceras al correo que abre el administrador. La «@» se deja tal cual (RFC 6068).
 */
export function mailtoHref(email: string, subject?: string): string {
  const addr = encodeURIComponent(email).replace(/%40/g, "@");
  return subject ? `mailto:${addr}?subject=${encodeURIComponent(subject)}` : `mailto:${addr}`;
}
