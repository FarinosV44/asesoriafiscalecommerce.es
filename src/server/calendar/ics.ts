import { calendarCopy } from "@/content/platform/calendar-copy";
import { statusCatalog, type Lang } from "@/rules/status-text";
import { isOpen, type CalendarItem } from "./items";

/**
 * Archivo iCalendar (RFC 5545) del enlace .ics personal (unidad D6). Módulo PURO. A diferencia de `toIcs` de `calendar.ts` (que
 * sirve a las herramientas públicas y pliega por caracteres), aquí:
 *  - el texto se escapa por completo (`\`, `;`, `,`, saltos de línea) y se quitan los caracteres de control, de modo que un título
 *    propio no puede inyectar propiedades ni eventos;
 *  - las líneas se pliegan a 75 OCTETOS (no caracteres) sin partir un carácter UTF-8;
 *  - solo salen los plazos abiertos: marcar uno como presentado, no aplicable o hecho lo quita del calendario en la siguiente
 *    actualización;
 *  - cada plazo calculado lleva en su descripción la nota de estimación (la de `statusCatalog`, D2) y la de que no es
 *    asesoramiento; los propios dicen que los ha puesto la persona;
 *  - el UID es estable (`ecc-<empresa>-<plazo>@dominio`) y no lleva datos personales; la fecha de la marca de tiempo se inyecta.
 * El resumen nombra el modelo y el periodo, sin afirmar ninguna obligación.
 */
const DOMAIN = "asesoriafiscalecommerce.es";
const MAX_NAME = 80;
const LINE_BREAKS = /\r\n|\r|\n|\u2028|\u2029|\u0085/g;
// Controles C0 salvo tabulador, y DEL. Los saltos de línea ya se han convertido antes.
// eslint-disable-next-line no-control-regex
const CONTROLS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/**
 * Marcas de dirección (U+202A-202E, U+2066-2069, U+200E/F, U+061C) y caracteres invisibles o de relleno: reordenan o esconden el
 * nombre en la lista de calendarios. Los mismos rangos que `TITLE_FORBIDDEN` (items.ts) sin los controles C0, que ya quita `CONTROLS`;
 * U+200C y U+200D se conservan (escrituras y emoji compuestos).
 */
const INVISIBLES = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFF8\u{1BCA0}-\u{1BCA3}\u{1D173}-\u{1D17A}\u{E0000}-\u{E0FFF}]/gu;

/** Valor TEXT de RFC 5545 §3.3.11. */
export function icsEscape(text: string): string {
  return text
    .replace(LINE_BREAKS, "\n")
    .replace(CONTROLS, "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

const encoder = new TextEncoder();

/** Pliega una línea lógica a 75 octetos como máximo por línea física (RFC 5545 §3.1); las continuaciones empiezan por un espacio. */
export function foldLine(line: string): string {
  if (encoder.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = encoder.encode(ch).length;
    if (bytes + b > limit) {
      out.push(cur);
      cur = "";
      bytes = 0;
      limit = 74; // el espacio inicial de la continuación ocupa un octeto
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.map((l, i) => (i ? ` ${l}` : l)).join("\r\n");
}

const dateOnly = (iso: string) => iso.replace(/-/g, "");
const nextDay = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10).replace(/-/g, "");
};
const stampOf = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
/** Nombre en una sola línea y de a lo sumo `MAX_NAME` caracteres (por puntos de código, sin partir un par sustituto). */
const shortName = (s: string) => [...s.replace(LINE_BREAKS, " ").replace(CONTROLS, "").replace(INVISIBLES, "").trim()].slice(0, MAX_NAME).join("");

export interface FeedInput {
  /** Razón social de la empresa (se recorta y se escapa). */
  calendarName: string;
  items: readonly CalendarItem[];
  /** Marca de tiempo del archivo (DTSTAMP). */
  stamp: Date;
  lang: Lang;
  entityId: string;
  calendarVersion: string;
  /** Origen del sitio, sin barra final. */
  baseUrl: string;
}

export function buildFeed(input: FeedInput): string {
  const copy = calendarCopy(input.lang);
  const notes = statusCatalog(input.lang).notes;
  const name = copy.ics.calendarName(shortName(input.calendarName));
  const stamp = stampOf(input.stamp);
  const base = input.baseUrl.replace(/\/+$/, "");
  const modelNote = [copy.ics.estimate, notes.calendar, notes.noFiling].join("\n");
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//European Commerce Compliance//Deadline calendar//" + input.lang.toUpperCase(),
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(name)}`,
    `NAME:${icsEscape(name)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:P1D",
    "X-PUBLISHED-TTL:P1D",
    `X-ECC-CALENDAR-VERSION:${icsEscape(input.calendarVersion)}`,
  ];
  for (const it of input.items.filter(isOpen)) {
    const summary = it.kind === "model" && it.model ? `${/^\d/.test(it.model) ? copy.ics.form : ""}${it.model} · ${it.title} (${it.period ?? ""})` : it.title;
    lines.push(
      "BEGIN:VEVENT",
      `UID:ecc-${input.entityId}-${it.id}@${DOMAIN}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${dateOnly(it.date)}`,
      `DTEND;VALUE=DATE:${nextDay(it.date)}`,
      `SUMMARY:${icsEscape(summary)}`,
      `DESCRIPTION:${icsEscape(it.kind === "custom" ? copy.ics.own : modelNote)}`,
      `URL:${base}/app/calendario/`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
