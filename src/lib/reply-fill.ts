import type { ReplyCategory, ReplyLang, ReplyTemplate, ReplyVariable } from "@/content/admin/reply-templates";

/**
 * Utilidades puras de las respuestas tipo del panel (D-088): sustituir variables, enmarcar con saludo y despedida y añadir texto a un campo
 * con tope. Sin dependencias ni acceso a contenido: las usan el servidor y los componentes del navegador del panel. Los TEXTOS no viven
 * aquí: llegan ya filtrados por requireAdmin() desde el servidor (src/server/admin/reply-library.ts).
 */

/** Lo que el panel entrega al navegador: las plantillas y lo mínimo para pintarlas (nada que no sea del personal). */
export interface ReplyLibrary {
  templates: ReplyTemplate[];
  categories: { id: ReplyCategory; label: Record<ReplyLang, string> }[];
  /** Etiqueta de cada variable (en español y en inglés). */
  variables: Record<ReplyVariable, Record<ReplyLang, string>>;
  /** Variables que rellena el sistema: no se piden en la pantalla. */
  autoVariables: ReplyVariable[];
  /** Su valor (si no hay, queda sin rellenar y se ve: el personal no debe inventarlo). */
  autoValues: Partial<Record<ReplyVariable, string>>;
  /** La derivación a Asesoría Fiscal Digital está apagada (sisterLive): la respuesta que la usa no debe enviarse con su enlace. */
  referralOff: boolean;
  frame: Record<ReplyLang, { open: string; close: string }>;
}

const VAR = /\{\{([a-z_]+)\}\}/g;

/** Nombre de cada idioma en la interfaz (una sola copia para la biblioteca y el selector de la oferta). */
export const REPLY_LANG_LABEL: Record<ReplyLang, string> = { es: "Español", en: "English" };

/** Minúsculas y sin tildes: para buscar «nomina» y encontrar «nómina». */
export const foldText = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Un Enter en un campo de búsqueda dentro de un formulario lo enviaría: se descarta (la búsqueda ya filtra al escribir). */
export function preventEnterSubmit(e: { key: string; preventDefault(): void }): void {
  if (e.key === "Enter") e.preventDefault();
}

/** Sustituye las variables con valor (no vacío, sin espacios sobrantes); las demás se dejan tal cual para que se vean. */
export function fillReply(text: string, values: Partial<Record<string, string>>): string {
  return text.replace(VAR, (whole, name: string) => {
    const v = Object.hasOwn(values, name) ? values[name]?.trim() : "";
    return v ? v : whole;
  });
}

/** Nombres de las variables que hay en un texto (las que siguen sin rellenar, si ya se ha rellenado), sin repetir y por orden. */
export function pendingVariables(text: string): string[] {
  return [...new Set([...text.matchAll(VAR)].map((m) => m[1]))];
}

/** Parte un texto en trozos de texto y variables sin rellenar (para resaltarlas en la vista previa). */
export function splitPending(text: string): { text: string; pending: boolean }[] {
  const out: { text: string; pending: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(VAR)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), pending: false });
    out.push({ text: m[0], pending: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), pending: false });
  return out;
}

export const frameReply = (body: string, frame: { open: string; close: string }): string => `${frame.open}\n\n${body}\n\n${frame.close}`;

/** Largo con el que cuenta el servidor: el navegador envía los saltos de línea como CRLF, así que cada \n pesa 2. */
export const submittedLength = (s: string): number => s.replace(/\r?\n/g, "\r\n").length;

/**
 * Añade un texto al final de un campo con tope de caracteres, separado por una línea en blanco. Si no cabe devuelve null (no se corta una
 * respuesta a medias: quien escribe decide qué quitar). El tope se mide como lo mide el servidor (cada salto de línea cuenta 2).
 */
export function appendReplyText(current: string, text: string, max: number): string | null {
  const base = current.trimEnd();
  const next = base === "" ? text : `${base}\n\n${text}`;
  return submittedLength(next) <= max ? next : null;
}
