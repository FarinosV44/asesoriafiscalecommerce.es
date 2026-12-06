import type { PlatformLang } from "@/lib/platform-lang";
import { GENERIC_HEADER_MAP } from "./generic-sales";

/**
 * Plantilla descargable del CSV genérico de ventas (D7). Solo la fila de cabecera: sin filas de ejemplo, para que nadie importe
 * por error cifras de muestra. Los nombres son los primeros alias de `GENERIC_HEADER_MAP` (inglés) o los españoles de la lista; una
 * prueba comprueba que el lector reconoce las dos cabeceras. La versión española usa punto y coma y BOM de UTF-8, que es lo que abre
 * bien Excel en una configuración regional española; el lector detecta el separador y quita el BOM.
 */
const HEADERS: Record<PlatformLang, readonly string[]> = {
  en: [GENERIC_HEADER_MAP.period[0], GENERIC_HEADER_MAP.country[0], GENERIC_HEADER_MAP.net[0], GENERIC_HEADER_MAP.currency[0], GENERIC_HEADER_MAP.customer[0]],
  es: [GENERIC_HEADER_MAP.period[1], GENERIC_HEADER_MAP.country[1], GENERIC_HEADER_MAP.net[1], GENERIC_HEADER_MAP.currency[1], GENERIC_HEADER_MAP.customer[1]],
};

export function salesTemplateCsv(lang: PlatformLang): string {
  const sep = lang === "es" ? ";" : ",";
  return `﻿${HEADERS[lang].join(sep)}\r\n`;
}

export const salesTemplateFileName = (lang: PlatformLang): string => (lang === "es" ? "plantilla-ventas.csv" : "sales-template.csv");
