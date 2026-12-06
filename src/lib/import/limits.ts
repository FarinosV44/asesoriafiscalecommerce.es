/**
 * Topes del CSV genérico de ventas (`/app/ventas/`, unidad D7). Sin dependencias, para poder importarlo también desde el cliente
 * (el aviso previo a la subida) sin arrastrar el lector.
 *
 * Son más bajos que los duros del lector (`STREAM_CSV_LIMITS`: 30 MB y 300.000 filas, pensados para los informes de Amazon y Shopify
 * de IMPORTS): la plantilla del CSV genérico es una fila por mes y país de destino (con 36 meses y 27 países, unas mil filas), de modo
 * que 5 MB y 50.000 filas dan holgura a quien pegue ahí un volcado por día o por pedido sin que cada subida retenga decenas de
 * megabytes ni sostenga al proceso durante segundos (auditoría de D7, M1 y B1; D-076 punto 8).
 */
export const GENERIC_SALES_LIMITS = {
  maxBytes: 5 * 1024 * 1024,
  maxRows: 50_000,
} as const;
