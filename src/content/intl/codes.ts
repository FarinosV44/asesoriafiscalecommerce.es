/**
 * Códigos del formulario internacional, sin textos de interfaz: módulo ligero para el navegador
 * (src/lib/prefill-light.ts). Los textos por idioma están en ui.ts, que reexporta estas listas.
 */
export const needCodes = ["epr-rep", "packaging", "vat", "fiscal-rep", "gpsr", "lawyer", "amazon", "unsure"] as const;

/** Países de establecimiento habituales de las empresas que venden en España. */
export const countryCodes = [
  "DE", "FR", "IT", "PT", "NL", "BE", "AT", "IE", "PL", "SE", "DK", "FI", "CZ", "LU",
  "GB", "CH", "NO", "US", "CA", "CN", "HK", "TW", "KR", "JP", "TR", "IN", "AU", "AE", "IL", "OTHER",
] as const;
