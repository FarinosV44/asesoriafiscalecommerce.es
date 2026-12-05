import { PLAN_LABEL, STATUS_LABEL } from "./query";

/**
 * CSV de usuarios para hojas de cálculo en español: UTF-8 con BOM, separador «;», CRLF. Solo metadatos de cuenta (sin
 * NIF-IVA). Protección frente a inyección de fórmulas (OWASP): una celda de texto que empiece por = + - @ tabulador o
 * retorno de carro (también tras espacios, y si lo que sigue a un separador o salto de línea dentro de la celda lo hace) se
 * antepone con una comilla simple, de modo que la hoja la trate como texto. Las fechas van en hora de Madrid (como el panel).
 */

/** Tope de filas por exportación: el CSV lleva correos, así que no se vuelca la base entera de una vez. */
export const EXPORT_MAX_ROWS = 5000;
export interface UserCsvRow {
  id: string;
  email: string | null;
  full_name: string | null;
  company_name: string | null;
  country_of_establishment: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  plan: string;
  status: string;
  cases: number;
}

const HEADERS = ["ID", "Correo", "Nombre", "Empresa", "País", "Alta", "Último acceso", "Plan", "Suscripción", "Expedientes"] as const;
// Inicio de fórmula: al comienzo de la celda (tras espacios) o justo tras un separador o salto interno, por si un importador
// parte la celda por «;» o «,» y ve la fórmula en el segundo trozo.
const FORMULA_START = /^[\t\r]|(^|[;,\t\r\n])[\s\u0000-\u001f]*[=+\-@]/;

export function csvText(value: string | null | undefined): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (FORMULA_START.test(s)) s = `'${s}`;
  return /[",;\t\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// «aaaa-mm-dd» en hora de Madrid (en-CA da ese formato): a las 23:30 UTC ya es el día siguiente en España.
const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" });
const day = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : DAY.format(d);
};

/** `truncated`: la consulta topó con el máximo; se añade una última fila de aviso visible en la propia hoja. */
export function usersCsv(rows: readonly UserCsvRow[], opts: { truncated?: boolean } = {}): string {
  const lines = [HEADERS.map(csvText).join(";")];
  for (const r of rows) {
    lines.push(
      [
        r.id,
        r.email,
        r.full_name,
        r.company_name,
        r.country_of_establishment,
        day(r.created_at),
        day(r.last_sign_in_at),
        PLAN_LABEL[r.plan] ?? r.plan,
        STATUS_LABEL[r.status as keyof typeof STATUS_LABEL] ?? r.status,
        String(r.cases),
      ]
        .map(csvText)
        .join(";"),
    );
  }
  if (opts.truncated) lines.push(csvText(`AVISO: exportación incompleta, máximo ${EXPORT_MAX_ROWS} filas. Afina el filtro para obtener el resto.`));
  return `﻿${lines.join("\r\n")}\r\n`;
}
