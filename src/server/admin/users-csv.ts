import { PLAN_LABEL, STATUS_LABEL } from "./query";

/**
 * CSV de usuarios para hojas de cálculo en español: UTF-8 con BOM, separador «;», CRLF. Solo metadatos de cuenta (sin
 * NIF-IVA). Protección frente a inyección de fórmulas (OWASP): una celda de texto que empiece por = + - @ tabulador o
 * retorno de carro se antepone con una comilla simple, de modo que la hoja la trate como texto.
 */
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
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvText(value: string | null | undefined): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (FORMULA_START.test(s)) s = `'${s}`;
  return /[",;\t\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : "");

export function usersCsv(rows: readonly UserCsvRow[]): string {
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
  return `﻿${lines.join("\r\n")}\r\n`;
}
